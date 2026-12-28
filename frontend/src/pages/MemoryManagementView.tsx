import React, { useState, useEffect, useMemo } from 'react';
import {
  Brain,
  Search,
  Plus,
  Pin,
  Trash2,
  Edit3,
  Check,
  X,
  Sparkles,
  ShieldCheck,
  Tag,
  Sliders,
  Layers,
  RefreshCw,
  AlertCircle
} from 'lucide-react';
import { MemoryItem, MemoryStats, MemoryCategory, ProjectWorkspace } from '../types';
import { api } from '../services/api';

interface MemoryManagementViewProps {
  projects: ProjectWorkspace[];
  activeProjectId?: string;
  onRefreshProjects?: () => void;
}

const CATEGORY_META: Record<MemoryCategory, { label: string; color: string; bg: string }> = {
  user_preference: { label: 'User Preference', color: 'text-blue-400', bg: 'bg-blue-500/10 border-blue-500/30' },
  learning_preference: { label: 'Learning Style', color: 'text-indigo-400', bg: 'bg-indigo-500/10 border-indigo-500/30' },
  instruction: { label: 'Directive', color: 'text-emerald-400', bg: 'bg-emerald-500/10 border-emerald-500/30' },
  coding_style: { label: 'Coding Style', color: 'text-purple-400', bg: 'bg-purple-500/10 border-purple-500/30' },
  project_info: { label: 'Project Info', color: 'text-amber-400', bg: 'bg-amber-500/10 border-amber-500/30' },
  important_fact: { label: 'Key Fact', color: 'text-rose-400', bg: 'bg-rose-500/10 border-rose-500/30' },
  ongoing_task: { label: 'Ongoing Task', color: 'text-teal-400', bg: 'bg-teal-500/10 border-teal-500/30' },
  knowledge: { label: 'Knowledge', color: 'text-cyan-400', bg: 'bg-cyan-500/10 border-cyan-500/30' }
};

export const MemoryManagementView: React.FC<MemoryManagementViewProps> = ({
  projects,
  activeProjectId = 'proj_default'
}) => {
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [stats, setStats] = useState<MemoryStats | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Filters
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedProject, setSelectedProject] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Add / Edit modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingMemory, setEditingMemory] = useState<MemoryItem | null>(null);
  const [formData, setFormData] = useState({
    category: 'user_preference' as MemoryCategory,
    topic: '',
    content: '',
    importance_score: 0.8,
    project_id: activeProjectId || '',
    is_pinned: false
  });

  const fetchMemories = async () => {
    try {
      setIsLoading(true);
      setErrorMsg(null);
      const [memList, st] = await Promise.all([
        api.getMemories({
          category: selectedCategory !== 'all' ? selectedCategory : undefined,
          project_id: selectedProject !== 'all' ? selectedProject : undefined,
          search: searchQuery.trim() || undefined
        }),
        api.getMemoryStats(selectedProject !== 'all' ? selectedProject : undefined)
      ]);
      setMemories(memList);
      setStats(st);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to load memories');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchMemories();
  }, [selectedCategory, selectedProject, searchQuery]);

  const handleOpenAddModal = () => {
    setEditingMemory(null);
    setFormData({
      category: 'user_preference',
      topic: '',
      content: '',
      importance_score: 0.8,
      project_id: activeProjectId === 'proj_default' ? '' : activeProjectId,
      is_pinned: false
    });
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (mem: MemoryItem) => {
    setEditingMemory(mem);
    setFormData({
      category: mem.category,
      topic: mem.topic,
      content: mem.content,
      importance_score: mem.importance_score,
      project_id: mem.project_id || '',
      is_pinned: mem.is_pinned
    });
    setIsModalOpen(true);
  };

  const handleSaveMemory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.topic.trim() || !formData.content.trim()) {
      alert('Please provide both a topic and memory content.');
      return;
    }

    try {
      if (editingMemory) {
        await api.updateMemory(editingMemory.id, {
          topic: formData.topic.trim(),
          content: formData.content.trim(),
          importance_score: formData.importance_score,
          is_pinned: formData.is_pinned
        });
      } else {
        await api.createMemory({
          category: formData.category,
          topic: formData.topic.trim(),
          content: formData.content.trim(),
          importance_score: formData.importance_score,
          project_id: formData.project_id || null,
          is_pinned: formData.is_pinned
        });
      }
      setIsModalOpen(false);
      fetchMemories();
    } catch (err: any) {
      alert(err.message || 'Error saving memory');
    }
  };

  const handleTogglePin = async (mem: MemoryItem) => {
    try {
      await api.updateMemory(mem.id, { is_pinned: !mem.is_pinned });
      fetchMemories();
    } catch (err: any) {
      alert(err.message || 'Failed to toggle pin');
    }
  };

  const handleDelete = async (id: string, topic: string) => {
    if (!confirm(`Delete persistent memory for "${topic}"?`)) return;
    try {
      await api.deleteMemory(id);
      fetchMemories();
    } catch (err: any) {
      alert(err.message || 'Failed to delete memory');
    }
  };

  const handleClearUnpinned = async () => {
    if (!confirm('Are you sure you want to clear all unpinned memories? Pinned memories will be preserved.')) return;
    try {
      await api.clearMemories(
        selectedCategory !== 'all' ? selectedCategory : undefined,
        selectedProject !== 'all' ? selectedProject : undefined
      );
      fetchMemories();
    } catch (err: any) {
      alert(err.message || 'Failed to clear memories');
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-6">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-text-main flex items-center gap-2">
              <Brain className="w-5 h-5 text-indigo-400" />
              <span>Cross-Conversation Persistent Memory</span>
            </h2>
            <p className="text-xs text-text-muted mt-0.5">
              NeuraChat automatically remembers your preferences, coding conventions, and instructions across sessions.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleClearUnpinned}
              className="px-3 py-1.5 rounded-lg border border-red-500/30 text-red-400 hover:bg-red-500/10 text-xs font-medium transition-colors"
            >
              Clear Unpinned
            </button>
            <button
              onClick={handleOpenAddModal}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#7A88FF] hover:bg-[#6875EE] text-white text-xs font-medium transition-colors shadow-sm"
            >
              <Plus className="w-4 h-4" />
              <span>Add Memory</span>
            </button>
          </div>
        </div>

        {/* Safe Privacy Banner */}
        <div className="p-3.5 rounded-xl border border-blue-500/20 bg-blue-500/5 flex items-start gap-3 text-xs text-blue-300">
          <ShieldCheck className="w-4 h-4 text-blue-400 mt-0.5 shrink-0" />
          <div className="space-y-0.5">
            <span className="font-semibold text-blue-200">Local Privacy & Safety Protected:</span>
            <p className="text-blue-300/80 leading-relaxed">
              Passwords, secret keys, bearer tokens, and payment card details are permanently filtered and never committed to long-term memory.
            </p>
          </div>
        </div>

        {/* Stats Row */}
        {stats && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-xl border border-white/[0.06] bg-white/[0.02]">
              <div className="text-text-muted text-[11px] font-medium">Total Memories</div>
              <div className="text-xl font-bold text-text-main mt-1">{stats.total_memories}</div>
            </div>
            <div className="p-3.5 rounded-xl border border-amber-500/20 bg-amber-500/[0.03]">
              <div className="text-amber-400 text-[11px] font-medium flex items-center gap-1">
                <Pin className="w-3 h-3" />
                <span>Pinned Forever</span>
              </div>
              <div className="text-xl font-bold text-amber-200 mt-1">{stats.pinned_memories}</div>
            </div>
            <div className="p-3.5 rounded-xl border border-white/[0.06] bg-white/[0.02]">
              <div className="text-text-muted text-[11px] font-medium">Coding & Style Directives</div>
              <div className="text-xl font-bold text-purple-300 mt-1">
                {(stats.category_counts['coding_style'] || 0) + (stats.category_counts['instruction'] || 0)}
              </div>
            </div>
            <div className="p-3.5 rounded-xl border border-white/[0.06] bg-white/[0.02]">
              <div className="text-text-muted text-[11px] font-medium">Active Categories</div>
              <div className="text-xl font-bold text-emerald-300 mt-1">
                {Object.keys(stats.category_counts).length}
              </div>
            </div>
          </div>
        )}

        {/* Controls Bar: Search & Category Pills & Project Filter */}
        <div className="p-4 rounded-xl border border-white/[0.06] bg-white/[0.02] space-y-3">
          <div className="flex flex-col sm:flex-row gap-3">
            {/* Search */}
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Search memories by topic or content..."
                className="w-full pl-9 pr-3 py-1.5 rounded-lg bg-black/20 border border-white/[0.08] text-xs text-text-main placeholder-zinc-500 focus:outline-none focus:border-[#7A88FF]"
              />
            </div>

            {/* Project Filter */}
            <div className="flex items-center gap-2">
              <span className="text-[11px] text-text-muted font-medium whitespace-nowrap">Workspace:</span>
              <select
                value={selectedProject}
                onChange={e => setSelectedProject(e.target.value)}
                className="bg-black/20 border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-xs text-text-main focus:outline-none focus:border-[#7A88FF]"
              >
                <option value="all">All Workspaces</option>
                {projects.map(p => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Category Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
            <button
              onClick={() => setSelectedCategory('all')}
              className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors whitespace-nowrap ${
                selectedCategory === 'all'
                  ? 'bg-white/10 text-white border border-white/20'
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.04]'
              }`}
            >
              All Categories
            </button>
            {(Object.keys(CATEGORY_META) as MemoryCategory[]).map(cat => {
              const meta = CATEGORY_META[cat];
              const count = stats?.category_counts[cat] || 0;
              return (
                <button
                  key={cat}
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors whitespace-nowrap flex items-center gap-1.5 ${
                    selectedCategory === cat
                      ? `${meta.bg} ${meta.color} font-semibold`
                      : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.04]'
                  }`}
                >
                  <span>{meta.label}</span>
                  {count > 0 && <span className="text-[9px] opacity-70">({count})</span>}
                </button>
              );
            })}
          </div>
        </div>

        {/* Memory Items List */}
        {isLoading ? (
          <div className="text-center py-12 text-zinc-500 text-xs">
            <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-indigo-400" />
            <span>Loading persistent memory index...</span>
          </div>
        ) : memories.length === 0 ? (
          <div className="text-center py-12 border border-dashed border-white/[0.08] rounded-2xl p-6">
            <Brain className="w-8 h-8 text-zinc-600 mx-auto mb-2" />
            <h3 className="text-sm font-semibold text-text-main">No memories found</h3>
            <p className="text-xs text-text-muted mt-1 max-w-md mx-auto">
              Start chatting or use "Add Memory" to explicitly teach NeuraChat persistent instructions and preferences.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {memories.map(mem => {
              const meta = CATEGORY_META[mem.category] || {
                label: mem.category,
                color: 'text-zinc-300',
                bg: 'bg-zinc-500/10 border-zinc-500/20'
              };
              return (
                <div
                  key={mem.id}
                  className={`p-4 rounded-xl border transition-all flex flex-col justify-between ${
                    mem.is_pinned
                      ? 'border-amber-500/30 bg-amber-500/[0.02]'
                      : 'border-white/[0.06] bg-white/[0.02] hover:border-white/[0.12]'
                  }`}
                >
                  <div className="space-y-2">
                    {/* Header */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className={`text-[10px] px-2 py-0.5 rounded-full border font-medium ${meta.bg} ${meta.color}`}>
                          {meta.label}
                        </span>
                        {mem.is_pinned && (
                          <span className="flex items-center gap-1 text-[10px] text-amber-400 font-semibold">
                            <Pin className="w-2.5 h-2.5 fill-amber-400" />
                            Pinned
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1 text-zinc-400">
                        <button
                          onClick={() => handleTogglePin(mem)}
                          title={mem.is_pinned ? 'Unpin' : 'Pin to always remember'}
                          className={`p-1 rounded hover:bg-white/10 transition-colors ${
                            mem.is_pinned ? 'text-amber-400' : 'text-zinc-500 hover:text-zinc-200'
                          }`}
                        >
                          <Pin className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleOpenEditModal(mem)}
                          title="Edit Memory"
                          className="p-1 rounded hover:bg-white/10 text-zinc-500 hover:text-zinc-200 transition-colors"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleDelete(mem.id, mem.topic)}
                          title="Delete Memory"
                          className="p-1 rounded hover:bg-red-500/10 text-zinc-500 hover:text-red-400 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Topic */}
                    <h4 className="text-sm font-semibold text-text-main">{mem.topic}</h4>

                    {/* Content */}
                    <p className="text-xs text-text-muted leading-relaxed whitespace-pre-wrap">{mem.content}</p>
                  </div>

                  {/* Footer */}
                  <div className="pt-3 mt-3 border-t border-white/[0.04] flex items-center justify-between text-[10px] text-zinc-500">
                    <div className="flex items-center gap-2">
                      <span>Importance:</span>
                      <div className="w-16 h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
                        <div
                          className="h-full bg-[#7A88FF] rounded-full"
                          style={{ width: `${Math.round(mem.importance_score * 100)}%` }}
                        />
                      </div>
                      <span className="font-mono text-zinc-400">{Math.round(mem.importance_score * 100)}%</span>
                    </div>

                    <span>{new Date(mem.updated_at || mem.created_at).toLocaleDateString()}</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Add / Edit Modal */}
        {isModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <div className="w-full max-w-lg rounded-2xl border border-white/10 bg-zinc-950 p-6 shadow-2xl space-y-4">
              <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <Brain className="w-4 h-4 text-indigo-400" />
                  <span>{editingMemory ? 'Edit Memory' : 'Create New Persistent Memory'}</span>
                </h3>
                <button
                  onClick={() => setIsModalOpen(false)}
                  className="p-1 rounded-lg hover:bg-white/10 text-zinc-400 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleSaveMemory} className="space-y-4 text-xs">
                {/* Category & Project */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-zinc-400 mb-1 font-medium">Category</label>
                    <select
                      value={formData.category}
                      onChange={e => setFormData({ ...formData, category: e.target.value as MemoryCategory })}
                      className="w-full bg-zinc-900 border border-white/10 rounded-lg px-2.5 py-1.5 text-white focus:outline-none focus:border-[#7A88FF]"
                    >
                      {(Object.keys(CATEGORY_META) as MemoryCategory[]).map(cat => (
                        <option key={cat} value={cat}>
                          {CATEGORY_META[cat].label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-zinc-400 mb-1 font-medium">Workspace</label>
                    <select
                      value={formData.project_id}
                      onChange={e => setFormData({ ...formData, project_id: e.target.value })}
                      className="w-full bg-zinc-900 border border-white/10 rounded-lg px-2.5 py-1.5 text-white focus:outline-none focus:border-[#7A88FF]"
                    >
                      <option value="">Global (All Workspaces)</option>
                      {projects.map(p => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Topic */}
                <div>
                  <label className="block text-zinc-400 mb-1 font-medium">Topic / Label</label>
                  <input
                    type="text"
                    required
                    value={formData.topic}
                    onChange={e => setFormData({ ...formData, topic: e.target.value })}
                    placeholder="e.g. Primary Coding Framework, Tone Preference..."
                    className="w-full bg-zinc-900 border border-white/10 rounded-lg px-3 py-1.5 text-white placeholder-zinc-500 focus:outline-none focus:border-[#7A88FF]"
                  />
                </div>

                {/* Content */}
                <div>
                  <label className="block text-zinc-400 mb-1 font-medium">Memory Content</label>
                  <textarea
                    required
                    rows={3}
                    value={formData.content}
                    onChange={e => setFormData({ ...formData, content: e.target.value })}
                    placeholder="e.g. Always write backend code in async FastAPI with Pydantic v2 schemas."
                    className="w-full bg-zinc-900 border border-white/10 rounded-lg p-2.5 text-white placeholder-zinc-500 focus:outline-none focus:border-[#7A88FF] resize-none"
                  />
                </div>

                {/* Importance Slider & Pinned Checkbox */}
                <div className="flex items-center justify-between gap-4 pt-1">
                  <div className="flex-1 space-y-1">
                    <div className="flex justify-between text-[11px] text-zinc-400">
                      <span>Importance Score:</span>
                      <span className="font-mono text-white font-semibold">
                        {Math.round(formData.importance_score * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.1}
                      max={1.0}
                      step={0.05}
                      value={formData.importance_score}
                      onChange={e => setFormData({ ...formData, importance_score: parseFloat(e.target.value) })}
                      className="w-full accent-[#7A88FF]"
                    />
                  </div>

                  <label className="flex items-center gap-2 cursor-pointer pt-3">
                    <input
                      type="checkbox"
                      checked={formData.is_pinned}
                      onChange={e => setFormData({ ...formData, is_pinned: e.target.checked })}
                      className="w-4 h-4 rounded border-white/20 accent-amber-500"
                    />
                    <span className="text-zinc-300 font-medium">Pin Forever</span>
                  </label>
                </div>

                {/* Buttons */}
                <div className="flex justify-end gap-2 pt-3 border-t border-white/[0.08]">
                  <button
                    type="button"
                    onClick={() => setIsModalOpen(false)}
                    className="px-3 py-1.5 rounded-lg border border-white/10 text-zinc-400 hover:text-white hover:bg-white/[0.04]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-1.5 rounded-lg bg-[#7A88FF] hover:bg-[#6875EE] text-white font-medium shadow-sm"
                  >
                    {editingMemory ? 'Update Memory' : 'Save Memory'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
