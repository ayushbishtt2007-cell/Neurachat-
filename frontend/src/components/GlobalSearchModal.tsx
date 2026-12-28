import React, { useState, useEffect } from 'react';
import {
  Search,
  X,
  MessageSquare,
  BookOpen,
  Brain,
  Compass,
  Loader2,
  ArrowRight
} from 'lucide-react';
import { api } from '../services/api';
import { Conversation, DocumentItem, MemoryItem, ResearchReportSummary } from '../types';

interface GlobalSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeProjectId: string;
  conversations: Conversation[];
  onSelectConv: (id: string) => void;
  onNavigate: (view: any) => void;
}

export const GlobalSearchModal: React.FC<GlobalSearchModalProps> = ({
  isOpen,
  onClose,
  activeProjectId,
  conversations,
  onSelectConv,
  onNavigate
}) => {
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [docs, setDocs] = useState<DocumentItem[]>([]);
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [reports, setReports] = useState<ResearchReportSummary[]>([]);

  useEffect(() => {
    if (!isOpen) return;
    setLoading(true);
    Promise.all([
      api.getDocuments(activeProjectId, query || undefined).catch(() => []),
      api.getMemories({ project_id: activeProjectId, search: query || undefined }).catch(() => []),
      api.getResearchReports(activeProjectId).catch(() => [])
    ])
      .then(([d, m, r]) => {
        setDocs(d || []);
        setMemories(m || []);
        setReports(r || []);
      })
      .finally(() => setLoading(false));
  }, [isOpen, query, activeProjectId]);

  if (!isOpen) return null;

  const q = query.trim().toLowerCase();
  const matchedConvs = conversations.filter(c => !q || c.title.toLowerCase().includes(q)).slice(0, 6);
  const matchedDocs = docs.slice(0, 5);
  const matchedMems = memories.slice(0, 5);
  const matchedReports = reports.filter(r => !q || r.topic.toLowerCase().includes(q)).slice(0, 4);

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-start justify-center pt-16 p-4">
      <div className="w-full max-w-2xl rounded-2xl bg-[#0F1117] border border-white/[0.12] shadow-2xl overflow-hidden flex flex-col max-h-[75vh]">
        {/* Search Input Header */}
        <div className="px-4 py-3.5 border-b border-white/[0.08] flex items-center gap-3">
          <Search className="w-4 h-4 text-[#7A88FF] shrink-0" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search across chats, documents, memories, and research reports..."
            className="flex-1 bg-transparent text-sm text-white placeholder-zinc-500 focus:outline-none"
          />
          {loading && <Loader2 className="w-4 h-4 text-zinc-400 animate-spin" />}
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-white/[0.08] text-zinc-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Results */}
        <div className="flex-1 overflow-y-auto p-4 space-y-5">
          {/* Conversations */}
          {matchedConvs.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500 px-2">
                Conversations ({matchedConvs.length})
              </div>
              {matchedConvs.map(c => (
                <button
                  key={c.id}
                  onClick={() => {
                    onSelectConv(c.id);
                    onNavigate('chat');
                    onClose();
                  }}
                  className="w-full flex items-center justify-between p-2.5 rounded-xl hover:bg-white/[0.05] text-left text-xs text-zinc-200 group"
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <MessageSquare className="w-3.5 h-3.5 text-[#7A88FF] shrink-0" />
                    <span className="truncate">{c.title}</span>
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 text-zinc-600 group-hover:text-zinc-300" />
                </button>
              ))}
            </div>
          )}

          {/* Documents */}
          {matchedDocs.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500 px-2">
                Documents ({matchedDocs.length})
              </div>
              {matchedDocs.map(d => (
                <button
                  key={d.id}
                  onClick={() => {
                    onNavigate('documents');
                    onClose();
                  }}
                  className="w-full flex items-center justify-between p-2.5 rounded-xl hover:bg-white/[0.05] text-left text-xs text-zinc-200 group"
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <BookOpen className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                    <span className="truncate">{d.filename}</span>
                  </span>
                  <span className="text-[10px] font-mono text-zinc-500">{d.file_type}</span>
                </button>
              ))}
            </div>
          )}

          {/* Memories */}
          {matchedMems.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500 px-2">
                Persistent Memories ({matchedMems.length})
              </div>
              {matchedMems.map(m => (
                <button
                  key={m.id}
                  onClick={() => {
                    onNavigate('memory');
                    onClose();
                  }}
                  className="w-full flex items-center justify-between p-2.5 rounded-xl hover:bg-white/[0.05] text-left text-xs text-zinc-200"
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <Brain className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                    <span className="truncate">{m.topic}: {m.content}</span>
                  </span>
                </button>
              ))}
            </div>
          )}

          {/* Research Reports */}
          {matchedReports.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500 px-2">
                Deep Research Reports ({matchedReports.length})
              </div>
              {matchedReports.map(r => (
                <button
                  key={r.id}
                  onClick={() => {
                    onNavigate('research');
                    onClose();
                  }}
                  className="w-full flex items-center justify-between p-2.5 rounded-xl hover:bg-white/[0.05] text-left text-xs text-zinc-200"
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <Compass className="w-3.5 h-3.5 text-teal-400 shrink-0" />
                    <span className="truncate">{r.topic}</span>
                  </span>
                </button>
              ))}
            </div>
          )}

          {matchedConvs.length === 0 && matchedDocs.length === 0 && matchedMems.length === 0 && matchedReports.length === 0 && (
            <div className="py-12 text-center text-xs text-zinc-500">
              No matching records found for &ldquo;{query}&rdquo;.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
