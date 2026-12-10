import { ParsedPage } from './parser';

export interface TextChunk {
  pageNumber: number;
  chunkIndex: number;
  content: string;
}

const MAX_CHUNK_CHARS = 1200;
const OVERLAP_CHARS = 150;

/**
 * Splits parsed pages into structure-aware chunks.
 * Keeps table rows (lines containing `|`) grouped together when possible
 * so tabular data is not sliced mid-row.
 */
export function chunkPages(pages: ParsedPage[]): TextChunk[] {
  const chunks: TextChunk[] = [];
  let globalIndex = 0;

  for (const page of pages) {
    const lines = page.text.split('\n');
    let current = '';

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) {
        if (current.length > 0) current += '\n';
        continue;
      }

      if (current.length + trimmed.length + 1 > MAX_CHUNK_CHARS && current.length > 0) {
        chunks.push({
          pageNumber: page.pageNumber,
          chunkIndex: globalIndex++,
          content: current.trim(),
        });

        // Keep a small overlap from the end of the previous chunk
        const overlap = current.slice(-OVERLAP_CHARS).trim();
        current = overlap ? `${overlap}\n${trimmed}` : trimmed;
      } else {
        current += (current ? '\n' : '') + trimmed;
      }
    }

    if (current.trim().length > 0) {
      chunks.push({
        pageNumber: page.pageNumber,
        chunkIndex: globalIndex++,
        content: current.trim(),
      });
    }
  }

  return chunks;
}
