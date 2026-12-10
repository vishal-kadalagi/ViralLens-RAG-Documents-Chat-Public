const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';

export interface User {
  id: string;
  email: string;
  name: string;
}

export interface DocumentVersion {
  id: string;
  version: number;
  file_size: number;
  page_count: number;
  chunk_count: number;
  is_active: number;
  created_at: string;
}

export interface DocumentItem {
  id: string;
  filename: string;
  mimeType: string;
  activeVersion: number;
  summary: string;
  tags: string[];
  suggestedQuestions: string[];
  createdAt: string;
  updatedAt: string;
  versions: DocumentVersion[];
}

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

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  citations: Citation[];
  confidence?: 'High' | 'Medium' | 'Low' | '';
  created_at: string;
}

export interface ChatSession {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = typeof window !== 'undefined' ? localStorage.getItem('docuvault_token') : null;
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string>),
  };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  if (!(options.body instanceof FormData) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  signup: (name: string, email: string, password: string) =>
    request<{ token: string; user: User }>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({ name, email, password }),
    }),
  login: (email: string, password: string) =>
    request<{ token: string; user: User }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  me: () => request<{ user: User }>('/api/auth/me'),
  listDocuments: () => request<{ documents: DocumentItem[] }>('/api/documents'),
  uploadDocument: (file: File) => {
    const form = new FormData();
    form.append('file', file);
    return request<{ message: string; document: DocumentItem }>('/api/documents/upload', {
      method: 'POST',
      body: form,
    });
  },
  deleteDocument: (id: string) =>
    request<{ message: string }>(`/api/documents/${id}`, { method: 'DELETE' }),
  listSessions: () => request<{ sessions: ChatSession[] }>('/api/chat/sessions'),
  getSession: (id: string) =>
    request<{ session: ChatSession; messages: ChatMessage[] }>(`/api/chat/sessions/${id}`),
  deleteSession: (id: string) =>
    request<{ message: string }>(`/api/chat/sessions/${id}`, { method: 'DELETE' }),
  ask: (question: string, sessionId?: string, documentIds?: string[]) =>
    request<{ sessionId: string; message: ChatMessage }>('/api/chat/ask', {
      method: 'POST',
      body: JSON.stringify({ question, sessionId, documentIds }),
    }),
};
