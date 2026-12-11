import { GoogleGenAI } from '@google/genai';
import { Database as SqlJsDatabase } from 'sql.js';
import { queryAll } from '../db';

export interface Citation {
  index: number;
  chunkId: string;
  documentId: string;
  filename: string;
  version: number;
  pageNumber: number;
  excerpt: string;
  score: number;
}

export interface RagResult {
  answer: string;
  citations: Citation[];
  confidence: 'High' | 'Medium' | 'Low';
}

export interface DocumentBrief {
  summary: string;
  tags: string[];
  suggestedQuestions: string[];
}

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'your_gemini_api_key_here') return null;
  return new GoogleGenAI({ apiKey });
}

export async function embedText(text: string): Promise<number[]> {
  const ai = getAiClient();
  if (!ai) return [];
  try {
    const response = await ai.models.embedContent({
      model: 'gemini-embedding-001',
      contents: text.slice(0, 8000),
    });
    return response.embeddings?.[0]?.values ?? [];
  } catch (err) {
    console.warn('Embedding failed, falling back to keyword search:', (err as Error).message);
    return [];
  }
}

function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || b.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

function keywordScore(query: string, content: string): number {
  const stopWords = new Set([
    'the', 'is', 'at', 'which', 'on', 'a', 'an', 'and', 'or', 'for', 'to', 'in', 'of', 'with',
    'what', 'where', 'when', 'who', 'how', 'why', 'are', 'was', 'were', 'be', 'been', 'this', 'that',
  ]);
  const terms = query
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 1 && !stopWords.has(t));

  if (terms.length === 0) return 0;
  const lowerContent = content.toLowerCase();
  let hits = 0;
  for (const term of terms) {
    if (lowerContent.includes(term)) hits++;
  }
  return hits / terms.length;
}

interface ChunkRow {
  id: string;
  document_id: string;
  filename: string;
  version: number;
  page_number: number;
  content: string;
  embedding: string;
}

export async function generateDocumentBrief(
  filename: string,
  sampleText: string
): Promise<DocumentBrief> {
  const ai = getAiClient();
  if (!ai) {
    return {
      summary: `Uploaded document "${filename}". Configure GEMINI_API_KEY to enable AI-generated summaries.`,
      tags: ['Document'],
      suggestedQuestions: [
        `What is the main topic of ${filename}?`,
        `What are the key takeaways in ${filename}?`,
        `Are there any important dates or figures in ${filename}?`,
      ],
    };
  }

  try {
    const prompt = `You are analyzing a newly uploaded document named "${filename}".
Based on the excerpt below, return a JSON object with:
1. "summary": A clear 2-sentence summary of what this document is about.
2. "tags": An array of 2 to 4 short topic tags (e.g., ["Contract", "Pricing", "SLA"]).
3. "suggestedQuestions": An array of 3 specific, useful questions a user could ask about this document.

Respond ONLY with valid JSON.

Excerpt:
${sampleText.slice(0, 6000)}`;

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: prompt,
      config: { responseMimeType: 'application/json' },
    });

    const parsed = JSON.parse(response.text || '{}') as Partial<DocumentBrief>;
    return {
      summary: parsed.summary || `Document "${filename}" indexed and ready for questions.`,
      tags: Array.isArray(parsed.tags) ? parsed.tags.slice(0, 4) : ['Document'],
      suggestedQuestions: Array.isArray(parsed.suggestedQuestions)
        ? parsed.suggestedQuestions.slice(0, 3)
        : [`What is ${filename} about?`],
    };
  } catch (err) {
    console.warn('Document brief generation failed:', (err as Error).message);
    return {
      summary: `Document "${filename}" indexed and ready for questions.`,
      tags: ['Document'],
      suggestedQuestions: [
        `What is the main topic of ${filename}?`,
        `Summarize the key points in ${filename}.`,
      ],
    };
  }
}

export async function answerQuestion(
  db: SqlJsDatabase,
  userId: string,
  question: string,
  documentIds?: string[]
): Promise<RagResult> {
  // Strict multi-tenant + active-version-only isolation
  let sql = `
    SELECT c.id, c.document_id, d.filename, c.version, c.page_number, c.content, c.embedding
    FROM chunks c
    JOIN documents d ON d.id = c.document_id
    WHERE c.user_id = ? AND c.is_active = 1
  `;
  const params: (string | number | null)[] = [userId];

  if (documentIds && documentIds.length > 0) {
    const placeholders = documentIds.map(() => '?').join(',');
    sql += ` AND c.document_id IN (${placeholders})`;
    params.push(...documentIds);
  }

  const rows = queryAll<ChunkRow>(db, sql, params);

  if (rows.length === 0) {
    return {
      answer: 'You have no active documents matching this scope. Please upload a document first.',
      citations: [],
      confidence: 'Low',
    };
  }

  const queryEmbedding = await embedText(question);

  // Hybrid scoring: combine vector similarity + keyword overlap
  const scored = rows.map((row) => {
    let vecScore = 0;
    if (queryEmbedding.length > 0 && row.embedding && row.embedding !== '[]') {
      try {
        const chunkVec = JSON.parse(row.embedding) as number[];
        vecScore = cosineSimilarity(queryEmbedding, chunkVec);
      } catch {
        vecScore = 0;
      }
    }
    const kwScore = keywordScore(question, row.content);
    const combined = queryEmbedding.length > 0 ? vecScore * 0.7 + kwScore * 0.3 : kwScore;
    return { row, combined, vecScore, kwScore };
  });

  scored.sort((a, b) => b.combined - a.combined);
  let topChunks = scored.slice(0, 6).filter((item) => item.combined > 0.05);

  // If the user asked a broad question (e.g. "what is in this document?") and keyword/vector
  // didn't match specific terms, include the first few chunks of the scoped documents.
  if (topChunks.length === 0 && rows.length > 0) {
    topChunks = scored.slice(0, 4);
  }

  if (topChunks.length === 0) {
    return {
      answer:
        "I couldn't find relevant information in your uploaded documents to answer that question.",
      citations: [],
      confidence: 'Low',
    };
  }

  const citations: Citation[] = topChunks.map((item, idx) => ({
    index: idx + 1,
    chunkId: item.row.id,
    documentId: item.row.document_id,
    filename: item.row.filename,
    version: item.row.version,
    pageNumber: item.row.page_number,
    excerpt: item.row.content,
    score: Number(item.combined.toFixed(3)),
  }));

  const contextBlock = citations
    .map(
      (c) =>
        `[${c.index}] (File: ${c.filename}, v${c.version}, Page ${c.pageNumber}):\n${c.excerpt}`
    )
    .join('\n\n---\n\n');

  const ai = getAiClient();
  if (!ai) {
    return {
      answer: `GEMINI_API_KEY is not configured, but here are the most relevant excerpts from your documents:\n\n${citations
        .map((c) => `**[${c.index}] ${c.filename} (p.${c.pageNumber}):** ${c.excerpt.slice(0, 220)}...`)
        .join('\n\n')}`,
      citations,
      confidence: 'Medium',
    };
  }

  const systemPrompt = `You are DocuVault AI, a strict, zero-hallucination document assistant.
Rules:
1. Answer ONLY using the provided numbered sources [1], [2], etc.
2. Every factual claim MUST include inline citation(s) like [1] or [1][2].
3. If the provided sources do NOT contain the answer, say: "I couldn't find this in your uploaded documents." Do NOT guess or use outside knowledge.
4. When sources contain tables (formatted with |), preserve numbers, dates, and row relationships accurately.`;

  const response = await ai.models.generateContent({
    model: 'gemini-2.5-flash',
    contents: `${systemPrompt}\n\nSources:\n${contextBlock}\n\nQuestion: ${question}`,
  });

  const answerText =
    response.text?.trim() || "I couldn't find this in your uploaded documents.";

  const notFound =
    answerText.toLowerCase().includes("couldn't find") ||
    answerText.toLowerCase().includes('not mentioned') ||
    answerText.toLowerCase().includes('no information');

  const topScore = topChunks[0].combined;
  const confidence: 'High' | 'Medium' | 'Low' = notFound
    ? 'Low'
    : topScore >= 0.45
    ? 'High'
    : 'Medium';

  return {
    answer: answerText,
    citations: notFound ? [] : citations,
    confidence,
  };
}
