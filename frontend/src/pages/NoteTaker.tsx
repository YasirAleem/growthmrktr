import { useState, useEffect } from 'react';
import { Trash2, Download, ChevronDown } from 'lucide-react';
import Header from '../components/layout/Header';
import { get, post, del } from '../api/client';

type NoteCategory = 'General' | 'Decision' | 'Milestone' | 'Action Item';

interface Note {
  id: string;
  client_id: string;
  content: string;
  category: NoteCategory;
  created_at: string;
}

const CATEGORIES: NoteCategory[] = ['General', 'Decision', 'Milestone', 'Action Item'];

const CATEGORY_COLORS: Record<NoteCategory, { bg: string; text: string; dot: string }> = {
  General:       { bg: 'bg-slate-700/50',   text: 'text-slate-300',  dot: '#94a3b8' },
  Decision:      { bg: 'bg-blue-900/40',    text: 'text-blue-300',   dot: '#60a5fa' },
  Milestone:     { bg: 'bg-green-900/40',   text: 'text-green-300',  dot: '#4ade80' },
  'Action Item': { bg: 'bg-orange-900/40',  text: 'text-orange-300', dot: '#fb923c' },
};

function fmtDate(iso: string) {
  const d = new Date(iso);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) +
    ' · ' + d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

const clientId = 'cheeky-denver';

export default function NoteTaker() {
  const [notes, setNotes] = useState<Note[]>([]);
  const [content, setContent] = useState('');
  const [category, setCategory] = useState<NoteCategory>('General');
  const [filter, setFilter] = useState<'All' | NoteCategory>('All');
  const [adding, setAdding] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [exportOpen, setExportOpen] = useState(false);

  const fetchNotes = async () => {
    const url = filter === 'All'
      ? `/notes?clientId=${clientId}`
      : `/notes?clientId=${clientId}&category=${encodeURIComponent(filter)}`;
    const data = await get<Note[]>(url);
    setNotes(data);
  };

  useEffect(() => { fetchNotes(); }, [filter]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleAdd = async () => {
    if (!content.trim()) return;
    setAdding(true);
    try {
      const note = await post<Note>('/notes', { clientId, content, category });
      setNotes(prev => [note, ...prev]);
      setContent('');
    } finally {
      setAdding(false);
    }
  };

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    try {
      await del(`/notes/${id}`);
      setNotes(prev => prev.filter(n => n.id !== id));
    } finally {
      setDeletingId(null);
    }
  };

  const handleExport = (format: 'txt' | 'md') => {
    setExportOpen(false);
    const lines = notes.map(n => {
      if (format === 'md') {
        return `## [${n.category}] — ${fmtDate(n.created_at)}\n\n${n.content}\n`;
      }
      return `[${n.category}] ${fmtDate(n.created_at)}\n${n.content}\n`;
    });
    const text = lines.join('\n---\n\n');
    const blob = new Blob([text], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `notes-${clientId}.${format}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const visibleNotes = notes;
  const totalAll = notes.length;

  return (
    <div className="flex flex-col h-screen">
      <Header breadcrumb={[]} showActions={false} />
      <div className="flex-1 overflow-y-auto p-8 ml-[200px]">

        {/* Page header */}
        <div className="flex items-start justify-between mb-6">
          <div>
            <h1 className="text-2xl font-semibold text-text-primary">Note Taker</h1>
            <p className="text-text-secondary text-sm mt-1">Quick notes, decisions, and milestones for this client</p>
          </div>

          {/* Export dropdown */}
          <div className="relative">
            <button
              onClick={() => setExportOpen(o => !o)}
              className="flex items-center gap-2 px-4 py-2 bg-dark-card border border-dark-border text-text-primary rounded-md text-sm hover:bg-dark-hover transition-colors"
            >
              <Download size={14} />
              Export
              <ChevronDown size={13} className={`transition-transform ${exportOpen ? 'rotate-180' : ''}`} />
            </button>
            {exportOpen && (
              <div className="absolute right-0 mt-1 w-36 bg-dark-card border border-dark-border rounded-md shadow-xl z-10 overflow-hidden">
                <button
                  onClick={() => handleExport('txt')}
                  className="w-full text-left px-4 py-2.5 text-sm text-text-primary hover:bg-dark-hover transition-colors"
                >
                  Export as .txt
                </button>
                <button
                  onClick={() => handleExport('md')}
                  className="w-full text-left px-4 py-2.5 text-sm text-text-primary hover:bg-dark-hover transition-colors"
                >
                  Export as .md
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Compose box */}
        <div className="bg-dark-card border border-dark-border rounded-lg p-4 mb-6">
          <textarea
            value={content}
            onChange={e => setContent(e.target.value)}
            placeholder="Write a note..."
            rows={4}
            onKeyDown={e => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) handleAdd();
            }}
            className="w-full bg-transparent text-text-primary text-sm outline-none resize-none placeholder:text-text-muted"
          />
          <div className="flex items-center gap-3 mt-3 pt-3 border-t border-dark-border">
            <select
              value={category}
              onChange={e => setCategory(e.target.value as NoteCategory)}
              className="bg-dark-bg border border-dark-border text-text-primary text-sm rounded-md px-3 py-2 outline-none cursor-pointer"
            >
              {CATEGORIES.map(c => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <button
              onClick={handleAdd}
              disabled={adding || !content.trim()}
              className="px-4 py-2 bg-brand-green text-dark-bg rounded-md text-sm font-medium hover:opacity-90 transition-opacity disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {adding ? 'Adding...' : 'Add Note'}
            </button>
            <span className="text-text-muted text-xs ml-auto">⌘ + Enter to add</span>
          </div>
        </div>

        {/* Filter bar */}
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-3">
            <span className="text-text-secondary text-sm">Filter:</span>
            <select
              value={filter}
              onChange={e => setFilter(e.target.value as typeof filter)}
              className="bg-dark-bg border border-dark-border text-text-primary text-sm rounded-md px-3 py-2 outline-none cursor-pointer"
            >
              <option value="All">All</option>
              {CATEGORIES.map(c => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          <span className="text-text-muted text-sm">{totalAll} {totalAll === 1 ? 'note' : 'notes'}</span>
        </div>

        {/* Notes list */}
        {visibleNotes.length === 0 ? (
          <div className="text-center py-16 text-text-muted text-sm">
            No notes yet. Write one above.
          </div>
        ) : (
          <div className="space-y-3">
            {visibleNotes.map(note => {
              const colors = CATEGORY_COLORS[note.category];
              return (
                <div
                  key={note.id}
                  className="bg-dark-card border border-dark-border rounded-lg p-4 group"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex-1 min-w-0">
                      {/* Category badge */}
                      <div className="flex items-center gap-2 mb-2">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium ${colors.bg} ${colors.text}`}
                        >
                          <span
                            className="w-1.5 h-1.5 rounded-full flex-shrink-0"
                            style={{ background: colors.dot }}
                          />
                          {note.category}
                        </span>
                        <span className="text-text-muted text-xs">{fmtDate(note.created_at)}</span>
                      </div>
                      {/* Content */}
                      <p className="text-text-primary text-sm leading-relaxed whitespace-pre-wrap">{note.content}</p>
                    </div>
                    {/* Delete */}
                    <button
                      onClick={() => handleDelete(note.id)}
                      disabled={deletingId === note.id}
                      className="opacity-0 group-hover:opacity-100 transition-opacity text-text-muted hover:text-brand-red disabled:opacity-40 flex-shrink-0 mt-0.5"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
