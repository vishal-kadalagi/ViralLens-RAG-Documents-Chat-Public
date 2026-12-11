# DocuVault AI — Chat With Your Documents

> **Privacy-first, version-aware Retrieval-Augmented Generation (RAG)** built from scratch in TypeScript using **Next.js + Tailwind CSS** (frontend) and **Express** (backend).

---

## Screenshots

### 1. Document Vault & Grounded Chat
![Document Vault and Grounded Chat](docs/screenshots/01-vault-chat.png)

### 2. Source Inspector Drawer
![Source Inspector Drawer](docs/screenshots/02-source-inspector.png)

### 3. Automatic Versioning (v2) & Export (MD / PDF)
![Automatic Versioning and Export](docs/screenshots/03-versioning-export.png)

---

## Key Capabilities

| Requirement | How DocuVault AI Solves It |
| :--- | :--- |
| **Zero-Hallucination Accuracy** | Hybrid retrieval (70% vector cosine similarity + 30% keyword overlap) with strict grounding prompts, confidence badges (`High`, `Medium`, `Not Found`), and clickable `[1]` page-level citations. |
| **Strict Multi-Tenant Privacy** | JWT authentication (`bcryptjs` + `jsonwebtoken`). Every database table and retrieval query is strictly scoped by `user_id` at the SQL layer. |
| **Automatic Document Versioning** | Uploading a file with the same name automatically increments the version (`v2`, `v3`, ...) and marks previous chunks `is_active = 0` so stale versions never leak into answers. |
| **Table-Aware PDF Parsing** | Custom Y/X coordinate row grouping reconstructs PDF tables (`\|`) instead of flattening columns; also supports `.docx`, `.csv` (Markdown tables), `.md`, and `.txt`. |
| **Document Briefs & Discovery** | On upload, automatically generates a 2-sentence summary, topic tags, and 3 clickable suggested questions. |
| **Hard Deletion** | Deleting a document permanently removes physical files from disk, all chunks/embeddings, all version records, and metadata. |
| **Export & Inspection** | Side-by-side **Source Inspector** drawer, **Version History** modal, **Export MD**, and **Export PDF** (justified print-ready report). |

---

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Frontend** | Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS, Lucide Icons |
| **Backend** | Express, TypeScript (`tsx`), Multer |
| **Database** | `sql.js` (pure WebAssembly SQLite with disk persistence) |
| **AI & Embeddings** | Google Gemini API (`gemini-2.5-flash` + `gemini-embedding-001`) via `@google/genai` |
| **Document Parsing** | `pdf-parse` (table-aware row grouping), `mammoth` (DOCX), CSV/MD/TXT |
| **Authentication** | `bcryptjs` + `jsonwebtoken` (JWT) |

---

## Prerequisites

- **Node.js** `v18+` (recommended `v20+`) and **npm**
- A **Google Gemini API Key** (get one from [Google AI Studio](https://aistudio.google.com/))

---

## Installation & Setup

1. **Clone the repository:**
   ```bash
   git clone https://github.com/vishal-kadalagi/ViralLens-RAG-Documents-Chat-Public.git
   cd ViralLens-RAG-Documents-Chat-Public
   ```

2. **Install all dependencies (root, backend, and frontend):**
   ```bash
   npm run install:all
   ```

3. **Configure environment variables:**
   Copy `.env.example` to `.env` in the root directory:
   ```bash
   cp .env.example .env
   ```
   *(On Windows PowerShell: `Copy-Item .env.example .env`)*

   Open `.env` and fill in your values:
   ```env
   # Backend Configuration
   PORT=4000
   JWT_SECRET=change-this-to-a-long-random-secret-in-production
   GEMINI_API_KEY=your_gemini_api_key_here

   # Frontend Configuration (optional, defaults to http://localhost:4000)
   NEXT_PUBLIC_API_URL=http://localhost:4000
   ```

---

## Running the Application

### Development Mode (Hot Reload)
Starts both the Express backend (`http://localhost:4000`) and Next.js frontend (`http://localhost:3000`) concurrently:
```bash
npm run dev
```

### Production Mode
Build both apps and start the production servers:
```bash
npm run build
npm start
```

- **Frontend UI:** http://localhost:3000
- **Backend API:** http://localhost:4000

---

## Supported File Formats

- **PDF** (`.pdf`) — Table-aware row grouping
- **Word** (`.docx`) — Extracted via `mammoth`
- **CSV** (`.csv`) — Converted to Markdown tables
- **Markdown & Text** (`.md`, `.txt`)

---

## API Overview

- `POST /api/auth/register` & `POST /api/auth/login` — User registration & JWT login
- `GET /api/documents` — List active documents for the authenticated user
- `POST /api/documents/upload` — Upload, parse, chunk, embed, and auto-version documents
- `GET /api/documents/:id/versions` — View version history of a document
- `DELETE /api/documents/:id` — Hard-delete document, chunks, embeddings, and files
- `POST /api/chat` — Ask grounded questions with hybrid search & page-level citations
- `GET /api/chat/sessions` — Retrieve persisted chat sessions

---

## Architecture

```text
ViralLens/
├── backend/                  # Express + TypeScript API (port 4000)
│   └── src/
│       ├── db.ts             # sql.js (WASM SQLite) with disk persistence
│       ├── middleware/       # JWT auth middleware (user_id isolation)
│       ├── routes/           # /api/auth, /api/documents, /api/chat
│       └── services/         # parser.ts, chunker.ts, rag.ts
├── frontend/                 # Next.js 15 + Tailwind CSS (port 3000)
│   └── src/
│       ├── app/              # Obsidian & Amber Vault UI + Source Inspector
│       └── lib/api.ts        # Typed API client
├── CLAUDE.md                 # AI setup, rules, and lessons learned
└── package.json              # Root runner (concurrently)
```

---

## Decisions & Trade-Offs

- **`sql.js` (WASM SQLite) vs. Postgres + pgvector:** Chosen so the entire stack runs with one command and zero external databases or native C++ build tools. Trade-off: in-process cosine scan works well up to ~50k chunks per user before an external vector index is needed.
- **Hybrid Search vs. Vector-Only:** Pure vector search can miss exact contract numbers, SKUs, or table headers. Blending 70% vector similarity (`gemini-embedding-001`) + 30% keyword overlap improves accuracy on structured documents.
- **Filename-Based Versioning:** Automatically superseding by filename keeps versioning effortless; a future enhancement would allow manual version linking for renamed files.

## What We Chose Not to Build (and Why)

- **OCR for Scanned Image PDFs:** Requires heavy native dependencies (Tesseract/Poppler) that complicate one-command local setup.
- **Real-Time Token Streaming (SSE):** Kept atomic JSON responses so citations, confidence badges, and session persistence remain consistent.
- **Team Sharing:** The brief emphasized strict personal privacy (*"Nobody else should ever see them"*), so we focused on airtight single-user isolation.

## Biggest Product Risks

1. **Complex Multi-Page Tables:** PDFs with merged cells or rotated layouts can still lose column alignment during text extraction; vision-based PDF parsing is the next step.
2. **API Rate Limits:** Large 100+ page uploads can hit embedding rate limits; a background job queue with exponential backoff should be added for production.
3. **Prompt Injection in Uploaded Docs:** Untrusted third-party documents could contain adversarial instructions; strict system/user separation mitigates but does not eliminate this.
