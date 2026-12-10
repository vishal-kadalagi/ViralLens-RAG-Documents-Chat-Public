# DocuVault AI — Chat With Your Documents

A privacy-first, version-aware Retrieval-Augmented Generation (RAG) application built from scratch in TypeScript using **Next.js + Tailwind CSS** (frontend) and **Express** (backend).

## How to Run (One Command)

1. **Install dependencies:**
   ```bash
   npm run install:all
   ```
2. **Configure environment:**
   Copy `.env.example` to `.env` and add your `GEMINI_API_KEY` (and optionally a custom `JWT_SECRET`):
   ```bash
   cp .env.example .env
   ```
3. **Start both Frontend & Backend:**
   ```bash
   npm run dev
   ```
   - **Frontend:** http://localhost:3000
   - **Backend API:** http://localhost:4000

*(For production: `npm run build && npm start`)*

---

## How It Works

1. **Strict Multi-Tenant Isolation:**
   Every user signs up with a hashed password (`bcryptjs`) and receives a signed JWT. All database tables (`documents`, `document_versions`, `chunks`, `chat_sessions`, `chat_messages`) are keyed by `user_id`, and every retrieval query filters by `user_id` before scoring.
2. **Table-Aware Parsing & Chunking:**
   - PDFs are parsed page-by-page using `pdf-parse` with custom Y/X coordinate grouping to reconstruct table rows (`|`) rather than flattening columns into unreadable text.
   - Supports `.pdf`, `.docx`, `.csv` (converted to Markdown tables), `.md`, and `.txt`.
3. **Automatic Document Versioning:**
   Uploading a file with the same name as an existing document automatically increments the version (`v2`, `v3`, ...) and marks all previous version chunks as `is_active = 0`. Retrieval **only** queries `is_active = 1`, guaranteeing stale versions never leak into answers.
4. **Zero-Hallucination Hybrid RAG:**
   - Combines vector cosine similarity (`text-embedding-004`) with keyword overlap scoring.
   - Enforces a strict grounding prompt: every claim must cite `[1]`, `[2]`, etc., and if the answer isn't in the documents, the assistant explicitly says so with a `Low / Not Found` confidence badge.
   - Clicking any citation opens the **Source Inspector** drawer showing the exact passage, filename, version, and page number.
5. **Document Briefs for Discoverability:**
   On upload, the backend generates a 2-sentence summary, topic tags, and 3 suggested questions so users immediately know what's inside unfamiliar documents.
6. **Hard Deletion:**
   Deleting a document removes the physical file(s) from disk, all chunks/embeddings, all version records, and the document metadata.

---

## Decisions & Trade-Offs

- **SQLite (`sql.js`) vs. Postgres + pgvector:** Chose `sql.js` (pure WebAssembly SQLite) so the reviewer can run the entire stack with one command and zero external database or native C++ build dependencies. Trade-off: in-process vector cosine scan is fast up to ~50k chunks per user, after which an external vector index (pgvector/Qdrant) would be needed.
- **Hybrid Search (Vector + Keyword) vs. Vector-Only:** Pure vector search often misses exact contract numbers, SKUs, or table headers. Blending 70% vector + 30% keyword overlap significantly improves accuracy on structured/tabular documents.
- **Filename-Based Versioning:** Automatically superseding by filename keeps the UX effortless, though a future improvement would allow manual version linking for renamed files.

## What We Chose Not to Build (and Why)

- **OCR for Scanned Image PDFs:** Requires heavy native dependencies (Tesseract/Poppler) that complicate one-command local setup.
- **Real-time Streaming (SSE):** Kept request/response JSON so citations, confidence badges, and session persistence remain atomic and easy to inspect.
- **Team Sharing / Permissions:** The brief emphasized strict personal privacy (*"Nobody else should ever see them"*), so we focused on airtight single-user isolation.

## Biggest Risks in This Product

1. **Complex Multi-Page Tables:** PDFs with merged cells or rotated tables can still lose column alignment during text extraction; vision-based PDF parsing would be the next step.
2. **Embedding/LLM Rate Limits:** High-volume uploads of 100+ page PDFs can hit API rate limits; a background job queue with exponential backoff should be added for production.
3. **Prompt Injection in Uploaded Docs:** Untrusted documents written by third parties could contain adversarial instructions; strict system/user message separation mitigates but does not eliminate this.
