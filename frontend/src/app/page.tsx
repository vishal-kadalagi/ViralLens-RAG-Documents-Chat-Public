'use client';

import React, { useEffect, useState, useRef } from 'react';
import {
  FileText,
  Upload,
  Trash2,
  Send,
  ShieldCheck,
  Sparkles,
  LogOut,
  Plus,
  MessageSquare,
  BookOpen,
  X,
  CheckCircle2,
  AlertTriangle,
  History,
  Copy,
  Check,
  Download,
  Search,
  Database,
  Layers,
} from 'lucide-react';
import { api, User, DocumentItem, ChatMessage, ChatSession, Citation } from '@/lib/api';

function renderInline(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={i} className="font-semibold text-zinc-100">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code key={i} className="px-1 py-0.5 rounded bg-zinc-800 text-indigo-300 text-xs font-mono">
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={i}>{part}</React.Fragment>;
  });
}

function FormattedMessage({ content }: { content: string }) {
  const lines = content.split('\n');
  const elements: React.ReactNode[] = [];
  let listItems: string[] = [];

  const flushList = (keyPrefix: string) => {
    if (listItems.length === 0) return;
    elements.push(
      <ul key={keyPrefix} className="list-disc pl-5 space-y-1.5 my-2">
        {listItems.map((item, idx) => (
          <li key={idx} className="text-zinc-200">
            {renderInline(item)}
          </li>
        ))}
      </ul>
    );
    listItems = [];
  };

  lines.forEach((line, idx) => {
    const trimmed = line.trim();
    if (trimmed.startsWith('* ') || trimmed.startsWith('- ')) {
      listItems.push(trimmed.slice(2));
    } else {
      flushList(`list-${idx}`);
      if (trimmed === '') {
        elements.push(<div key={`sp-${idx}`} className="h-2" />);
      } else {
        elements.push(
          <p key={`p-${idx}`} className="leading-relaxed">
            {renderInline(trimmed)}
          </p>
        );
      }
    }
  });
  flushList('list-end');

  return <div className="space-y-1">{elements}</div>;
}

export default function HomePage() {
  const [user, setUser] = useState<User | null>(null);
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [loadingAuth, setLoadingAuth] = useState(true);

  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState('');

  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | undefined>(undefined);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);

  const [inspectedCitation, setInspectedCitation] = useState<Citation | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [versionDoc, setVersionDoc] = useState<DocumentItem | null>(null);
  const [docSearch, setDocSearch] = useState('');
  const [briefDoc, setBriefDoc] = useState<DocumentItem | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const token = localStorage.getItem('docuvault_token');
    if (!token) {
      setLoadingAuth(false);
      return;
    }
    api
      .me()
      .then((res) => {
        setUser(res.user);
        return Promise.all([loadDocuments(), loadSessions()]);
      })
      .catch(() => {
        localStorage.removeItem('docuvault_token');
      })
      .finally(() => setLoadingAuth(false));
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, asking]);

  async function loadDocuments() {
    const res = await api.listDocuments();
    setDocuments(res.documents);
  }

  async function loadSessions() {
    const res = await api.listSessions();
    setSessions(res.sessions);
  }

  async function handleAuth(e: React.FormEvent) {
    e.preventDefault();
    setAuthError('');
    try {
      const res =
        authMode === 'signup'
          ? await api.signup(name, email, password)
          : await api.login(email, password);
      localStorage.setItem('docuvault_token', res.token);
      setUser(res.user);
      await Promise.all([loadDocuments(), loadSessions()]);
    } catch (err) {
      setAuthError((err as Error).message);
    }
  }

  function handleLogout() {
    localStorage.removeItem('docuvault_token');
    setUser(null);
    setDocuments([]);
    setSessions([]);
    setMessages([]);
    setActiveSessionId(undefined);
    setInspectedCitation(null);
  }

  async function uploadFile(file: File) {
    setUploading(true);
    setUploadStatus('');
    try {
      const res = await api.uploadDocument(file);
      setUploadStatus(res.message);
      await loadDocuments();
    } catch (err) {
      setUploadStatus(`Error: ${(err as Error).message}`);
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    await uploadFile(file);
  }

  async function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) await uploadFile(file);
  }

  function copyMessage(id: string, text: string) {
    navigator.clipboard.writeText(text);
    setCopiedMsgId(id);
    setTimeout(() => setCopiedMsgId(null), 2000);
  }

  function exportChatMarkdown() {
    if (messages.length === 0) return;
    const md = messages
      .map((m) => {
        const header = m.role === 'user' ? '## Question' : `## Answer (${m.confidence || 'Grounded'})`;
        const cits =
          m.citations && m.citations.length > 0
            ? '\n\n**Sources:**\n' +
              m.citations
                .map((c) => `- [${c.index}] ${c.filename} (v${c.version}, p.${c.pageNumber})`)
                .join('\n')
            : '';
        return `${header}\n\n${m.content}${cits}`;
      })
      .join('\n\n---\n\n');
    const blob = new Blob([md], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `docuvault-chat-${new Date().toISOString().slice(0, 10)}.md`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function exportChatPdf() {
    if (messages.length === 0) return;
    const printWindow = window.open('', '_blank');
    if (!printWindow) return;

    const selectedNames = documents
      .filter((d) => selectedDocIds.includes(d.id))
      .map((d) => d.filename)
      .join(', ');

    const bodyHtml = messages
      .map((m) => {
        const isUser = m.role === 'user';
        const roleLabel = isUser ? 'Question' : `Answer (${m.confidence || 'Grounded'})`;
        const citsHtml =
          m.citations && m.citations.length > 0
            ? `<div class="sources"><strong>Sources:</strong> ${m.citations
                .map((c) => `[${c.index}] ${c.filename} (v${c.version}, p.${c.pageNumber})`)
                .join(' • ')}</div>`
            : '';
        const escaped = m.content
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;');

        const formatInline = (text: string) =>
          text
            .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
            .replace(/\*([^*]+)\*/g, '<em>$1</em>')
            .replace(/`([^`]+)`/g, '<code>$1</code>');

        const lines = escaped.split('\n');
        let htmlContent = '';
        let inList = false;
        for (const line of lines) {
          const trimmed = line.trim();
          if (trimmed.startsWith('* ') || trimmed.startsWith('- ')) {
            if (!inList) {
              htmlContent += '<ul>';
              inList = true;
            }
            htmlContent += `<li>${formatInline(trimmed.slice(2))}</li>`;
          } else {
            if (inList) {
              htmlContent += '</ul>';
              inList = false;
            }
            if (trimmed) {
              htmlContent += `<p>${formatInline(trimmed)}</p>`;
            }
          }
        }
        if (inList) htmlContent += '</ul>';

        return `<div class="msg ${isUser ? 'user' : 'assistant'}">
          <div class="role">${roleLabel}</div>
          <div class="content">${htmlContent}</div>
          ${citsHtml}
        </div>`;
      })
      .join('');

    printWindow.document.write(`<!DOCTYPE html>
<html>
<head>
  <title>DocuVault AI — Chat Export</title>
  <style>
    body { font-family: Georgia, 'Times New Roman', serif; color: #18181b; max-width: 780px; margin: 40px auto; padding: 0 24px; line-height: 1.65; }
    h1 { font-size: 20px; margin-bottom: 4px; border-bottom: 2px solid #18181b; padding-bottom: 8px; }
    .meta { font-size: 12px; color: #52525b; margin-bottom: 28px; }
    .msg { margin-bottom: 22px; padding: 14px 18px; border: 1px solid #e4e4e7; border-radius: 8px; }
    .msg.user { background: #f4f4f5; }
    .role { font-size: 11px; font-weight: bold; text-transform: uppercase; letter-spacing: 0.05em; color: #52525b; margin-bottom: 6px; }
    .content { font-size: 13.5px; text-align: justify; }
    .content p { margin: 0 0 8px 0; }
    .content ul { margin: 6px 0 10px 0; padding-left: 20px; }
    .content li { margin-bottom: 5px; }
    .content code { background: #f4f4f5; padding: 1px 4px; border-radius: 4px; font-size: 12px; }
    .sources { margin-top: 10px; padding-top: 8px; border-top: 1px solid #e4e4e7; font-size: 11.5px; color: #3f3f46; text-align: justify; }
    @media print { body { margin: 20px; } }
  </style>
</head>
<body>
  <h1>DocuVault AI — Document Q&A Report</h1>
  <div class="meta">Exported on ${new Date().toLocaleString()}${selectedNames ? ` • Scoped to: ${selectedNames}` : ''}</div>
  ${bodyHtml}
  <script>window.onload = () => { window.print(); };</script>
</body>
</html>`);
    printWindow.document.close();
  }

  async function handleDeleteDoc(id: string, filename: string) {
    if (!confirm(`Permanently delete "${filename}" and all its versions & embeddings?`)) return;
    await api.deleteDocument(id);
    setSelectedDocIds((prev) => prev.filter((d) => d !== id));
    await loadDocuments();
  }

  function toggleDocScope(id: string) {
    setSelectedDocIds((prev) =>
      prev.includes(id) ? prev.filter((d) => d !== id) : [...prev, id]
    );
  }

  async function selectSession(id: string) {
    const res = await api.getSession(id);
    setActiveSessionId(id);
    setMessages(res.messages);
    setInspectedCitation(null);
  }

  function startNewChat() {
    setActiveSessionId(undefined);
    setMessages([]);
    setInspectedCitation(null);
  }

  async function handleAsk(textOverride?: string) {
    const q = (textOverride ?? question).trim();
    if (!q || asking || selectedDocIds.length === 0) return;
    if (!textOverride) setQuestion('');

    const tempUserMsg: ChatMessage = {
      id: `temp-${Date.now()}`,
      role: 'user',
      content: q,
      citations: [],
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, tempUserMsg]);
    setAsking(true);

    try {
      const res = await api.ask(
        q,
        activeSessionId,
        selectedDocIds.length > 0 ? selectedDocIds : undefined
      );
      setActiveSessionId(res.sessionId);
      setMessages((prev) => [...prev, res.message]);
      await loadSessions();
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          content: `Error: ${(err as Error).message}`,
          citations: [],
          confidence: 'Low',
          created_at: new Date().toISOString(),
        },
      ]);
    } finally {
      setAsking(false);
    }
  }

  if (loadingAuth) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-zinc-950 text-zinc-400">
        Loading DocuVault AI...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#090a0d] px-4 relative overflow-hidden">
        <div className="pointer-events-none absolute -top-40 left-1/2 -translate-x-1/2 w-[600px] h-[360px] bg-amber-500/10 blur-[120px] rounded-full" />
        <div className="w-full max-w-md bg-zinc-900/80 backdrop-blur-xl border border-zinc-800/80 rounded-2xl p-8 shadow-2xl relative z-10">
          <div className="flex items-center gap-3 mb-2">
            <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-400">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-semibold tracking-tight text-zinc-100">DocuVault AI</h1>
              <p className="text-xs text-zinc-400">Private, version-aware RAG workspace</p>
            </div>
          </div>

          <div className="flex gap-1.5 my-6 bg-zinc-950/80 p-1 rounded-xl border border-zinc-800/80">
            <button
              type="button"
              onClick={() => setAuthMode('login')}
              className={`flex-1 py-1.5 text-xs rounded-lg font-medium transition ${
                authMode === 'login'
                  ? 'bg-zinc-800 text-zinc-100 shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => setAuthMode('signup')}
              className={`flex-1 py-1.5 text-xs rounded-lg font-medium transition ${
                authMode === 'signup'
                  ? 'bg-zinc-800 text-zinc-100 shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Sign Up
            </button>
          </div>

          <form onSubmit={handleAuth} className="space-y-4">
            {authMode === 'signup' && (
              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1.5">Full Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Alex Rivera"
                  className="w-full px-3.5 py-2.5 bg-zinc-950/90 border border-zinc-800 rounded-xl text-sm text-zinc-100 focus:outline-none focus:border-amber-500/60 transition"
                />
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1.5">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="alex@company.com"
                className="w-full px-3.5 py-2.5 bg-zinc-950/90 border border-zinc-800 rounded-xl text-sm text-zinc-100 focus:outline-none focus:border-amber-500/60 transition"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1.5">Password</label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-3.5 py-2.5 bg-zinc-950/90 border border-zinc-800 rounded-xl text-sm text-zinc-100 focus:outline-none focus:border-amber-500/60 transition"
              />
            </div>

            {authError && (
              <div className="text-xs text-red-400 bg-red-500/10 border border-red-500/20 rounded-xl p-3">
                {authError}
              </div>
            )}

            <button
              type="submit"
              className="w-full py-2.5 bg-amber-500 hover:bg-amber-400 text-zinc-950 text-sm font-semibold rounded-xl transition shadow-lg shadow-amber-500/10"
            >
              {authMode === 'signup' ? 'Create Private Vault' : 'Sign In to Vault'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const allSuggestedQuestions = documents.flatMap((d) => d.suggestedQuestions || []).slice(0, 4);
  const filteredDocuments = documents.filter(
    (d) =>
      d.filename.toLowerCase().includes(docSearch.toLowerCase()) ||
      (d.tags || []).some((t) => t.toLowerCase().includes(docSearch.toLowerCase()))
  );
  const selectedDocNames = documents
    .filter((d) => selectedDocIds.includes(d.id))
    .map((d) => d.filename);

  return (
    <div
      className="h-screen flex bg-zinc-950 text-zinc-100 overflow-hidden relative"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDragging(false);
      }}
      onDrop={handleDrop}
    >
      {isDragging && (
        <div className="absolute inset-0 z-50 bg-indigo-950/80 backdrop-blur-sm border-2 border-dashed border-indigo-400 flex flex-col items-center justify-center pointer-events-none">
          <Upload className="w-10 h-10 text-indigo-300 mb-2" />
          <p className="text-sm font-medium text-indigo-100">Drop document to upload & index</p>
        </div>
      )}
      {/* Left Sidebar: Document Vault + Chat History */}
      <aside className="w-80 border-r border-zinc-800 bg-zinc-900/50 flex flex-col">
        <div className="p-4 border-b border-zinc-800/80 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded-lg bg-amber-500/10 border border-amber-500/30">
              <ShieldCheck className="w-4 h-4 text-amber-400" />
            </div>
            <div>
              <span className="font-semibold text-sm tracking-tight text-zinc-100">DocuVault</span>
              <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-400 font-mono">
                RAG
              </span>
            </div>
          </div>
          <button
            onClick={handleLogout}
            title="Sign out"
            className="p-1.5 text-zinc-400 hover:text-zinc-200 rounded-md hover:bg-zinc-800"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>

        {/* Upload Section */}
        <div className="p-3 border-b border-zinc-800/80 space-y-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.docx,.txt,.md,.csv"
            onChange={handleFileUpload}
            className="hidden"
          />
          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            className="w-full flex items-center justify-center gap-2 py-2 px-3 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 text-xs font-semibold rounded-lg transition shadow-lg shadow-amber-500/10"
          >
            <Upload className="w-4 h-4" />
            {uploading ? 'Indexing & Summarizing...' : 'Upload Document'}
          </button>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-2.5" />
            <input
              type="text"
              value={docSearch}
              onChange={(e) => setDocSearch(e.target.value)}
              placeholder="Filter vault by name or tag..."
              className="w-full pl-8 pr-2.5 py-1.5 bg-zinc-950 border border-zinc-800 rounded-lg text-xs text-zinc-200 placeholder-zinc-500 focus:outline-none focus:border-amber-500/50"
            />
          </div>
          {uploadStatus && (
            <p className="text-[11px] text-zinc-400 leading-snug">{uploadStatus}</p>
          )}
        </div>

        {/* Documents List */}
        <div className="flex-1 overflow-y-auto p-3 space-y-4">
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                Your Documents ({documents.length})
              </span>
              {selectedDocIds.length > 0 && (
                <button
                  onClick={() => setSelectedDocIds([])}
                  className="text-[11px] text-indigo-400 hover:underline"
                >
                  Clear scope
                </button>
              )}
            </div>

            {filteredDocuments.length === 0 ? (
              <p className="text-xs text-zinc-500 italic">
                {documents.length === 0
                  ? 'No documents yet. Upload a file to start.'
                  : 'No documents match your filter.'}
              </p>
            ) : (
              <div className="space-y-2">
                {filteredDocuments.map((doc) => {
                  const isSelected = selectedDocIds.includes(doc.id);
                  return (
                    <div
                      key={doc.id}
                      className={`p-2.5 rounded-lg border text-xs transition ${
                        isSelected
                          ? 'bg-indigo-500/10 border-indigo-500/40'
                          : 'bg-zinc-900 border-zinc-800 hover:border-zinc-700'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <label className="flex items-start gap-2 cursor-pointer flex-1 min-w-0">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleDocScope(doc.id)}
                            className="mt-0.5 rounded border-zinc-700 bg-zinc-950 text-indigo-500"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <FileText className="w-3.5 h-3.5 text-amber-400/80 shrink-0" />
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.preventDefault();
                                  setBriefDoc(doc);
                                }}
                                title="View AI Document Brief"
                                className="font-medium text-zinc-200 hover:text-amber-300 truncate text-left transition"
                              >
                                {doc.filename}
                              </button>
                            </div>
                            <div className="flex items-center gap-1.5 mt-1">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.preventDefault();
                                  setVersionDoc(doc);
                                }}
                                title="View version history"
                                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 text-[10px] font-medium transition"
                              >
                                <History className="w-2.5 h-2.5" /> v{doc.activeVersion}
                              </button>
                              {doc.tags?.slice(0, 2).map((tag) => (
                                <span
                                  key={tag}
                                  className="px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-400 text-[10px]"
                                >
                                  {tag}
                                </span>
                              ))}
                            </div>
                          </div>
                        </label>
                        <button
                          onClick={() => handleDeleteDoc(doc.id, doc.filename)}
                          title="Permanently delete"
                          className="p-1 text-zinc-500 hover:text-red-400 rounded"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      {doc.summary && (
                        <p className="mt-2 text-[11px] text-zinc-400 line-clamp-2 leading-relaxed">
                          {doc.summary}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Chat History */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                Chat History
              </span>
              <button
                onClick={startNewChat}
                className="flex items-center gap-1 text-[11px] text-indigo-400 hover:underline"
              >
                <Plus className="w-3 h-3" /> New Chat
              </button>
            </div>
            <div className="space-y-1">
              {sessions.map((s) => (
                <button
                  key={s.id}
                  onClick={() => selectSession(s.id)}
                  className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs text-left truncate transition ${
                    activeSessionId === s.id
                      ? 'bg-zinc-800 text-zinc-100'
                      : 'text-zinc-400 hover:bg-zinc-800/50 hover:text-zinc-200'
                  }`}
                >
                  <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{s.title}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="p-3 border-t border-zinc-800 text-[11px] text-zinc-500 flex items-center justify-between">
          <span className="truncate">{user.email}</span>
          <span className="text-emerald-500">Isolated</span>
        </div>
      </aside>

      {/* Center: Chat Area */}
      <main className="flex-1 flex flex-col min-w-0">
        <header className="h-14 border-b border-zinc-800/80 px-6 flex items-center justify-between bg-zinc-950/90">
          <div className="flex items-center gap-3 text-xs min-w-0">
            {selectedDocNames.length > 0 ? (
              <span className="font-medium text-amber-300 truncate">
                Active PDF: {selectedDocNames.join(', ')}
              </span>
            ) : (
              <span className="font-medium text-amber-400/90">
                Select a PDF from the left sidebar to start asking questions
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {messages.length > 0 && (
              <>
                <button
                  onClick={exportChatPdf}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 text-xs text-amber-300 transition"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export PDF
                </button>
                <button
                  onClick={exportChatMarkdown}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs text-zinc-300 transition"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export MD
                </button>
              </>
            )}
          </div>
        </header>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center max-w-xl mx-auto text-center">
              <div className="p-3 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 mb-4">
                <Sparkles className="w-7 h-7" />
              </div>
              <h2 className="text-lg font-semibold text-zinc-100 mb-2">
                {selectedDocNames.length > 0
                  ? `Ready to answer from ${selectedDocNames.join(', ')}`
                  : '1. Select a PDF from the left sidebar'}
              </h2>
              <p className="text-sm text-zinc-400 mb-6">
                {selectedDocNames.length > 0
                  ? 'Ask any question below. Answers are strictly grounded in your selected document(s) with page-level citations.'
                  : 'Check the box next to one or more uploaded documents on the left before asking a question.'}
              </p>

              {allSuggestedQuestions.length > 0 && (
                <div className="w-full space-y-2">
                  <p className="text-xs font-medium text-zinc-500 uppercase tracking-wider">
                    Suggested questions from your vault
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {allSuggestedQuestions.map((sq, idx) => (
                      <button
                        key={idx}
                        onClick={() => handleAsk(sq)}
                        className="p-3 text-left text-xs bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 rounded-xl text-zinc-300 transition"
                      >
                        {sq}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-3xl rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-indigo-600 text-white'
                      : 'bg-zinc-900 border border-zinc-800 text-zinc-200'
                  }`}
                >
                  {msg.role === 'assistant' && msg.confidence && (
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <div>
                        {msg.confidence === 'High' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 text-[11px] font-medium">
                            <CheckCircle2 className="w-3 h-3" /> High Confidence
                          </span>
                        ) : msg.confidence === 'Medium' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-400 text-[11px] font-medium">
                            <CheckCircle2 className="w-3 h-3" /> Medium Confidence
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-400 text-[11px] font-medium">
                            <AlertTriangle className="w-3 h-3" /> Not Found in Docs
                          </span>
                        )}
                      </div>
                      <button
                        onClick={() => copyMessage(msg.id, msg.content)}
                        title="Copy answer"
                        className="p-1 text-zinc-500 hover:text-zinc-200 rounded transition"
                      >
                        {copiedMsgId === msg.id ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  )}

                  {msg.role === 'assistant' ? (
                    <FormattedMessage content={msg.content} />
                  ) : (
                    <div className="whitespace-pre-wrap">{msg.content}</div>
                  )}

                  {msg.citations && msg.citations.length > 0 && (
                    <div className="mt-3 pt-3 border-t border-zinc-800 flex flex-wrap gap-1.5">
                      {msg.citations.map((cit) => (
                        <button
                          key={cit.chunkId}
                          onClick={() => setInspectedCitation(cit)}
                          className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition ${
                            inspectedCitation?.chunkId === cit.chunkId
                              ? 'bg-indigo-500/20 border-indigo-500 text-indigo-300'
                              : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                          }`}
                        >
                          <BookOpen className="w-3 h-3" />
                          [{cit.index}] {cit.filename} (v{cit.version}, p.{cit.pageNumber})
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
          {asking && (
            <div className="flex justify-start">
              <div className="bg-zinc-900 border border-zinc-800 rounded-2xl px-4 py-3 text-sm text-zinc-400">
                Searching your documents...
              </div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Input Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleAsk();
          }}
          className="p-4 border-t border-zinc-800 bg-zinc-950"
        >
          {selectedDocIds.length === 0 && (
            <div className="max-w-4xl mx-auto mb-2 text-xs text-amber-400 flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              Please select at least one PDF from the left sidebar to ask a question.
            </div>
          )}
          <div className="max-w-4xl mx-auto flex gap-2">
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              disabled={selectedDocIds.length === 0}
              placeholder={
                selectedDocIds.length === 0
                  ? 'Select a PDF from the left sidebar first...'
                  : `Ask a question about ${selectedDocNames.join(', ')}...`
              }
              className="flex-1 px-4 py-2.5 bg-zinc-900 border border-zinc-800 rounded-xl text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-amber-500/60 disabled:opacity-50 disabled:cursor-not-allowed"
            />
            <button
              type="submit"
              disabled={asking || !question.trim() || selectedDocIds.length === 0}
              className="px-4 py-2.5 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 disabled:cursor-not-allowed text-zinc-950 rounded-xl flex items-center gap-2 text-sm font-semibold transition"
            >
              <Send className="w-4 h-4" />
              Ask
            </button>
          </div>
        </form>
      </main>

      {/* Right Drawer: Source Inspector */}
      {inspectedCitation && (
        <aside className="w-96 border-l border-zinc-800 bg-zinc-900/70 flex flex-col">
          <div className="p-4 border-b border-zinc-800 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-indigo-400" />
              <span className="font-semibold text-sm">Source [{inspectedCitation.index}]</span>
            </div>
            <button
              onClick={() => setInspectedCitation(null)}
              className="p-1 text-zinc-400 hover:text-zinc-200 rounded"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="p-4 space-y-3 overflow-y-auto text-xs">
            <div className="p-3 rounded-lg bg-zinc-950 border border-zinc-800 space-y-1">
              <div className="text-zinc-400">
                File: <span className="text-zinc-200 font-medium">{inspectedCitation.filename}</span>
              </div>
              <div className="text-zinc-400">
                Version: <span className="text-emerald-400 font-medium">v{inspectedCitation.version}</span> • Page{' '}
                <span className="text-zinc-200 font-medium">{inspectedCitation.pageNumber}</span>
              </div>
              <div className="text-zinc-400">
                Relevance Score: <span className="text-indigo-400 font-medium">{inspectedCitation.score}</span>
              </div>
            </div>
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 mb-2">
                Extracted Passage
              </div>
              <div className="p-3 rounded-lg bg-zinc-950 border border-zinc-800 text-zinc-300 whitespace-pre-wrap leading-relaxed font-mono text-[11px]">
                {inspectedCitation.excerpt}
              </div>
            </div>
          </div>
        </aside>
      )}
      {/* Document Brief Modal */}
      {briefDoc && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-zinc-900 border border-zinc-800 rounded-2xl p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-amber-400" />
                <h3 className="text-sm font-semibold text-zinc-100 truncate max-w-[340px]">
                  {briefDoc.filename} (v{briefDoc.activeVersion})
                </h3>
              </div>
              <button
                onClick={() => setBriefDoc(null)}
                className="p-1 text-zinc-400 hover:text-zinc-200 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {briefDoc.tags?.map((tag) => (
                <span
                  key={tag}
                  className="px-2 py-0.5 rounded-full bg-amber-500/10 border border-amber-500/20 text-amber-300 text-[11px]"
                >
                  {tag}
                </span>
              ))}
            </div>
            <div className="p-3.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-300 leading-relaxed">
              {briefDoc.summary}
            </div>
            {briefDoc.suggestedQuestions && briefDoc.suggestedQuestions.length > 0 && (
              <div className="space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                  Ask about this document
                </div>
                <div className="space-y-1.5">
                  {briefDoc.suggestedQuestions.map((sq, i) => (
                    <button
                      key={i}
                      onClick={() => {
                        setBriefDoc(null);
                        handleAsk(sq);
                      }}
                      className="w-full text-left p-2.5 rounded-lg bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 text-xs text-zinc-300 transition"
                    >
                      {sq}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Version History Modal */}
      {versionDoc && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-zinc-900 border border-zinc-800 rounded-2xl p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-indigo-400" />
                <h3 className="text-sm font-semibold text-zinc-100 truncate max-w-[260px]">
                  {versionDoc.filename}
                </h3>
              </div>
              <button
                onClick={() => setVersionDoc(null)}
                className="p-1 text-zinc-400 hover:text-zinc-200 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {versionDoc.versions?.map((v) => (
                <div
                  key={v.id}
                  className="p-3 rounded-lg bg-zinc-950 border border-zinc-800 flex items-center justify-between text-xs"
                >
                  <div>
                    <div className="font-medium text-zinc-200">
                      Version {v.version}{' '}
                      {v.is_active ? (
                        <span className="ml-1.5 px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400 text-[10px]">
                          Active
                        </span>
                      ) : (
                        <span className="ml-1.5 px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-500 text-[10px]">
                          Superseded
                        </span>
                      )}
                    </div>
                    <div className="text-zinc-500 mt-0.5">
                      {v.page_count} page(s) • {v.chunk_count} chunks
                    </div>
                  </div>
                  <div className="text-[11px] text-zinc-500">
                    {new Date(v.created_at).toLocaleDateString()}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
