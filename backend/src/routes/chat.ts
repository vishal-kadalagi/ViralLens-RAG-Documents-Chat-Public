import { Router, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { getDb, queryAll, queryOne, execute } from '../db';
import { AuthRequest, requireAuth } from '../middleware/auth';
import { answerQuestion } from '../services/rag';

const router = Router();

interface SessionRow {
  id: string;
  user_id: string;
  title: string;
  created_at: string;
  updated_at: string;
}

interface MessageRow {
  id: string;
  session_id: string;
  role: string;
  content: string;
  citations: string;
  confidence: string;
  created_at: string;
}

router.get('/sessions', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const db = await getDb();
    const sessions = queryAll<SessionRow>(
      db,
      'SELECT id, title, created_at, updated_at FROM chat_sessions WHERE user_id = ? ORDER BY updated_at DESC',
      [req.userId!]
    );
    res.json({ sessions });
  } catch (err) {
    console.error('List sessions error:', err);
    res.status(500).json({ error: 'Failed to list chat sessions' });
  }
});

router.get('/sessions/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const db = await getDb();
    const session = queryOne<SessionRow>(
      db,
      'SELECT * FROM chat_sessions WHERE id = ? AND user_id = ?',
      [String(req.params.id), req.userId!]
    );
    if (!session) {
      res.status(404).json({ error: 'Chat session not found' });
      return;
    }

    const messages = queryAll<MessageRow>(
      db,
      'SELECT id, role, content, citations, confidence, created_at FROM chat_messages WHERE session_id = ? AND user_id = ? ORDER BY created_at ASC',
      [session.id, req.userId!]
    );

    res.json({
      session,
      messages: messages.map((m) => ({
        ...m,
        citations: JSON.parse(m.citations || '[]'),
      })),
    });
  } catch (err) {
    console.error('Get session error:', err);
    res.status(500).json({ error: 'Failed to load chat session' });
  }
});

router.delete('/sessions/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const db = await getDb();
    const sessionId = String(req.params.id);
    execute(db, 'DELETE FROM chat_messages WHERE session_id = ? AND user_id = ?', [
      sessionId,
      req.userId!,
    ]);
    execute(db, 'DELETE FROM chat_sessions WHERE id = ? AND user_id = ?', [
      sessionId,
      req.userId!,
    ]);
    res.json({ message: 'Chat session deleted' });
  } catch (err) {
    console.error('Delete session error:', err);
    res.status(500).json({ error: 'Failed to delete session' });
  }
});

router.post('/ask', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { question, sessionId, documentIds } = req.body as {
      question?: string;
      sessionId?: string;
      documentIds?: string[];
    };

    if (!question || !question.trim()) {
      res.status(400).json({ error: 'Question is required' });
      return;
    }

    const db = await getDb();
    const userId = req.userId!;
    const now = new Date().toISOString();

    let activeSessionId = sessionId;
    if (!activeSessionId) {
      activeSessionId = uuidv4();
      const title = question.trim().slice(0, 60) + (question.trim().length > 60 ? '...' : '');
      execute(
        db,
        'INSERT INTO chat_sessions (id, user_id, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
        [activeSessionId, userId, title, now, now]
      );
    } else {
      execute(
        db,
        'UPDATE chat_sessions SET updated_at = ? WHERE id = ? AND user_id = ?',
        [now, activeSessionId, userId]
      );
    }

    // Save user message
    const userMsgId = uuidv4();
    execute(
      db,
      `INSERT INTO chat_messages (id, session_id, user_id, role, content, citations, confidence, created_at)
       VALUES (?, ?, ?, 'user', ?, '[]', '', ?)`,
      [userMsgId, activeSessionId, userId, question.trim(), now]
    );

    // Run RAG pipeline
    const result = await answerQuestion(db, userId, question.trim(), documentIds);

    // Save assistant message
    const assistantMsgId = uuidv4();
    const replyTime = new Date().toISOString();
    execute(
      db,
      `INSERT INTO chat_messages (id, session_id, user_id, role, content, citations, confidence, created_at)
       VALUES (?, ?, ?, 'assistant', ?, ?, ?, ?)`,
      [
        assistantMsgId,
        activeSessionId,
        userId,
        result.answer,
        JSON.stringify(result.citations),
        result.confidence,
        replyTime,
      ]
    );

    res.json({
      sessionId: activeSessionId,
      message: {
        id: assistantMsgId,
        role: 'assistant',
        content: result.answer,
        citations: result.citations,
        confidence: result.confidence,
        created_at: replyTime,
      },
    });
  } catch (err) {
    console.error('Ask error:', err);
    res.status(500).json({ error: 'Failed to generate answer' });
  }
});

export default router;
