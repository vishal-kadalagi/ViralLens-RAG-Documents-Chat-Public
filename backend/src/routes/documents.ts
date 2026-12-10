import { Router, Response } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { v4 as uuidv4 } from 'uuid';
import { getDb, queryAll, queryOne, execute, saveDb } from '../db';
import { AuthRequest, requireAuth } from '../middleware/auth';
import { parseDocument } from '../services/parser';
import { chunkPages } from '../services/chunker';
import { embedText, generateDocumentBrief } from '../services/rag';

const router = Router();

const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const unique = `${Date.now()}-${uuidv4()}${path.extname(file.originalname)}`;
    cb(null, unique);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 25 * 1024 * 1024 }, // 25MB
  fileFilter: (_req, file, cb) => {
    const allowed = ['.pdf', '.docx', '.txt', '.md', '.csv'];
    const ext = path.extname(file.originalname).toLowerCase();
    if (allowed.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error(`Unsupported file type: ${ext}. Allowed: ${allowed.join(', ')}`));
    }
  },
});

interface DocRow {
  id: string;
  user_id: string;
  filename: string;
  mime_type: string;
  active_version: number;
  summary: string;
  tags: string;
  suggested_questions: string;
  created_at: string;
  updated_at: string;
}

interface VersionRow {
  id: string;
  document_id: string;
  version: number;
  file_path: string;
  file_size: number;
  page_count: number;
  chunk_count: number;
  is_active: number;
  created_at: string;
}

router.get('/', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const db = await getDb();
    const docs = queryAll<DocRow>(
      db,
      'SELECT * FROM documents WHERE user_id = ? ORDER BY updated_at DESC',
      [req.userId!]
    );

    const formatted = docs.map((d) => {
      const versions = queryAll<VersionRow>(
        db,
        'SELECT id, version, file_size, page_count, chunk_count, is_active, created_at FROM document_versions WHERE document_id = ? AND user_id = ? ORDER BY version DESC',
        [d.id, req.userId!]
      );
      return {
        id: d.id,
        filename: d.filename,
        mimeType: d.mime_type,
        activeVersion: d.active_version,
        summary: d.summary,
        tags: JSON.parse(d.tags || '[]'),
        suggestedQuestions: JSON.parse(d.suggested_questions || '[]'),
        createdAt: d.created_at,
        updatedAt: d.updated_at,
        versions,
      };
    });

    res.json({ documents: formatted });
  } catch (err) {
    console.error('List documents error:', err);
    res.status(500).json({ error: 'Failed to list documents' });
  }
});

router.post('/upload', requireAuth, upload.single('file'), async (req: AuthRequest, res: Response) => {
  const file = req.file;
  if (!file) {
    res.status(400).json({ error: 'No file uploaded' });
    return;
  }

  try {
    const db = await getDb();
    const userId = req.userId!;
    const now = new Date().toISOString();

    // Parse & chunk the document
    const parsed = await parseDocument(file.path, file.mimetype);
    const chunks = chunkPages(parsed.pages);

    if (chunks.length === 0) {
      fs.unlinkSync(file.path);
      res.status(400).json({ error: 'Could not extract any readable text from this file' });
      return;
    }

    // Generate AI Document Brief (summary, tags, suggested questions)
    const brief = await generateDocumentBrief(file.originalname, parsed.fullText);

    // Check if a document with the same filename already exists for this user (Versioning!)
    const existingDoc = queryOne<DocRow>(
      db,
      'SELECT * FROM documents WHERE user_id = ? AND filename = ?',
      [userId, file.originalname]
    );

    let documentId: string;
    let newVersion: number;

    if (existingDoc) {
      documentId = existingDoc.id;
      newVersion = existingDoc.active_version + 1;

      // Supersede old versions and old chunks so stale data is NEVER retrieved
      execute(
        db,
        'UPDATE document_versions SET is_active = 0 WHERE document_id = ? AND user_id = ?',
        [documentId, userId]
      );
      execute(
        db,
        'UPDATE chunks SET is_active = 0 WHERE document_id = ? AND user_id = ?',
        [documentId, userId]
      );
      execute(
        db,
        'UPDATE documents SET active_version = ?, summary = ?, tags = ?, suggested_questions = ?, updated_at = ? WHERE id = ? AND user_id = ?',
        [
          newVersion,
          brief.summary,
          JSON.stringify(brief.tags),
          JSON.stringify(brief.suggestedQuestions),
          now,
          documentId,
          userId,
        ]
      );
    } else {
      documentId = uuidv4();
      newVersion = 1;
      execute(
        db,
        `INSERT INTO documents (id, user_id, filename, mime_type, active_version, summary, tags, suggested_questions, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          documentId,
          userId,
          file.originalname,
          file.mimetype,
          newVersion,
          brief.summary,
          JSON.stringify(brief.tags),
          JSON.stringify(brief.suggestedQuestions),
          now,
          now,
        ]
      );
    }

    const versionId = uuidv4();
    execute(
      db,
      `INSERT INTO document_versions (id, document_id, user_id, version, file_path, file_size, page_count, chunk_count, is_active, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
      [versionId, documentId, userId, newVersion, file.path, file.size, parsed.pageCount, chunks.length, now]
    );

    // Embed and store chunks
    for (const chunk of chunks) {
      const embedding = await embedText(chunk.content);
      db.run(
        `INSERT INTO chunks (id, document_id, version_id, user_id, version, is_active, page_number, chunk_index, content, embedding, created_at)
         VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)`,
        [
          uuidv4(),
          documentId,
          versionId,
          userId,
          newVersion,
          chunk.pageNumber,
          chunk.chunkIndex,
          chunk.content,
          JSON.stringify(embedding),
          now,
        ]
      );
    }
    saveDb();

    res.status(201).json({
      message: existingDoc
        ? `Uploaded v${newVersion} of "${file.originalname}" (previous version superseded)`
        : `Uploaded "${file.originalname}"`,
      document: {
        id: documentId,
        filename: file.originalname,
        activeVersion: newVersion,
        pageCount: parsed.pageCount,
        chunkCount: chunks.length,
        summary: brief.summary,
        tags: brief.tags,
        suggestedQuestions: brief.suggestedQuestions,
      },
    });
  } catch (err) {
    console.error('Upload error:', err);
    if (fs.existsSync(file.path)) fs.unlinkSync(file.path);
    res.status(500).json({ error: 'Failed to process document' });
  }
});

// Hard deletion: removes physical files, chunks, versions, and document record
router.delete('/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const db = await getDb();
    const userId = req.userId!;
    const docId = String(req.params.id);

    const doc = queryOne<DocRow>(db, 'SELECT * FROM documents WHERE id = ? AND user_id = ?', [
      docId,
      userId,
    ]);
    if (!doc) {
      res.status(404).json({ error: 'Document not found' });
      return;
    }

    const versions = queryAll<VersionRow>(
      db,
      'SELECT file_path FROM document_versions WHERE document_id = ? AND user_id = ?',
      [docId, userId]
    );

    for (const v of versions) {
      if (v.file_path && fs.existsSync(v.file_path)) {
        fs.unlinkSync(v.file_path);
      }
    }

    execute(db, 'DELETE FROM chunks WHERE document_id = ? AND user_id = ?', [docId, userId]);
    execute(db, 'DELETE FROM document_versions WHERE document_id = ? AND user_id = ?', [
      docId,
      userId,
    ]);
    execute(db, 'DELETE FROM documents WHERE id = ? AND user_id = ?', [docId, userId]);

    res.json({ message: `"${doc.filename}" and all its versions & embeddings have been permanently deleted.` });
  } catch (err) {
    console.error('Delete document error:', err);
    res.status(500).json({ error: 'Failed to delete document' });
  }
});

export default router;
