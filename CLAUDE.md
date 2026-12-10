# AI Setup & Engineering Notes

## Rules & Prompts Used (`CLAUDE.md`)

- **Stack:** TypeScript throughout, Next.js (App Router) + Tailwind CSS frontend, Express backend.
- **Zero-Config Local Run:** Avoid native C++ addons or external Docker services where possible so `npm run install:all && npm run dev` works out of the box.
- **Security:** Never trust client-supplied `userId`; always derive `userId` from verified JWTs and scope every SQL query with `WHERE user_id = ?`.
- **RAG Grounding:** Never hallucinate. If the retrieved chunks do not contain the answer, return an explicit abstention with `confidence: 'Low'`.

## One Place the AI Was Wrong (and How We Caught It)

- **The Issue:** Initially, `better-sqlite3` was considered for the backend database. On Windows without Visual Studio C++ Build Tools, native `node-gyp` compilation frequently fails for reviewers running `npm install`.
- **How We Caught It:** During stack planning, we identified the native-addon portability risk and switched to `sql.js` (pure WebAssembly SQLite) with explicit disk persistence (`saveDb()`), ensuring 100% reliable installation across Windows, macOS, and Linux.
