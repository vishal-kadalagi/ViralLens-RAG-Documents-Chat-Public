import fs from 'fs';
import path from 'path';
import pdfParse from 'pdf-parse';
import mammoth from 'mammoth';

export interface ParsedPage {
  pageNumber: number;
  text: string;
}

export interface ParsedDocument {
  pages: ParsedPage[];
  pageCount: number;
  fullText: string;
}

function formatCsvAsMarkdownTable(csvText: string): string {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return '';

  const rows = lines.map((line) =>
    line.split(',').map((cell) => cell.trim().replace(/^"|"$/g, ''))
  );
  const header = `| ${rows[0].join(' | ')} |`;
  const separator = `| ${rows[0].map(() => '---').join(' | ')} |`;
  const body = rows.slice(1).map((r) => `| ${r.join(' | ')} |`);
  return [header, separator, ...body].join('\n');
}

export async function parseDocument(filePath: string, mimeType: string): Promise<ParsedDocument> {
  const ext = path.extname(filePath).toLowerCase();

  if (ext === '.pdf' || mimeType === 'application/pdf') {
    const dataBuffer = fs.readFileSync(filePath);
    const pages: ParsedPage[] = [];

    const data = await pdfParse(dataBuffer, {
      pagerender: async (pageData: {
        pageIndex: number;
        getTextContent: () => Promise<{
          items: Array<{ str: string; transform: number[]; hasEOL?: boolean }>;
        }>;
      }) => {
        const textContent = await pageData.getTextContent();
        // Group text items by approximate Y coordinate to preserve table rows
        const linesMap = new Map<number, Array<{ x: number; str: string }>>();
        for (const item of textContent.items) {
          if (!item.str.trim()) continue;
          const y = Math.round(item.transform[5] / 4) * 4;
          const x = item.transform[4];
          if (!linesMap.has(y)) linesMap.set(y, []);
          linesMap.get(y)!.push({ x, str: item.str });
        }

        const sortedYs = Array.from(linesMap.keys()).sort((a, b) => b - a);
        const lines: string[] = [];
        for (const y of sortedYs) {
          const rowItems = linesMap.get(y)!.sort((a, b) => a.x - b.x);
          // Join with tab/pipe-like spacing if there is a large horizontal gap (table columns)
          let line = '';
          let prevX = 0;
          for (let i = 0; i < rowItems.length; i++) {
            const item = rowItems[i];
            if (i > 0 && item.x - prevX > 28) {
              line += ' | ';
            } else if (i > 0) {
              line += ' ';
            }
            line += item.str.trim();
            prevX = item.x + item.str.length * 4;
          }
          lines.push(line);
        }

        const pageText = lines.join('\n');
        pages.push({
          pageNumber: pageData.pageIndex + 1,
          text: pageText,
        });
        return pageText;
      },
    });

    const sortedPages = pages.sort((a, b) => a.pageNumber - b.pageNumber);
    const fullText = sortedPages.map((p) => `[Page ${p.pageNumber}]\n${p.text}`).join('\n\n');
    return {
      pages: sortedPages.length > 0 ? sortedPages : [{ pageNumber: 1, text: data.text }],
      pageCount: data.numpages || sortedPages.length || 1,
      fullText,
    };
  }

  if (
    ext === '.docx' ||
    mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    const result = await mammoth.extractRawText({ path: filePath });
    const text = result.value.trim();
    return {
      pages: [{ pageNumber: 1, text }],
      pageCount: 1,
      fullText: text,
    };
  }

  const rawText = fs.readFileSync(filePath, 'utf-8');
  const formatted = ext === '.csv' ? formatCsvAsMarkdownTable(rawText) : rawText;

  return {
    pages: [{ pageNumber: 1, text: formatted }],
    pageCount: 1,
    fullText: formatted,
  };
}
