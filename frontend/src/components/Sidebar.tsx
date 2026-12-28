import React, { useState, useMemo } from 'react';
import {
  Plus,
  Search,
  Sun,
  Moon,
  Flame,
  BarChart3,
  Database,
  Trash2,
  Edit2,
  Check,
  X,
  Sparkles,
  Layers,
  CreditCard,
  LogOut,
  MessageSquare,
  Brain,
  BookOpen,
  Compass,
  Wrench,
  Bot,
  Image as ImageIcon,
  Volume2,
  Terminal,
  TrendingUp,
  FileOutput,
  CalendarClock,
  Settings as SettingsIcon,
  Home,
  PanelLeftClose,
  PanelLeftOpen
} from 'lucide-react';
import { Conversation, HardwareStatus, ModelTier, AuthUser, ProjectWorkspace } from '../types';

export type NavView =
  | 'home'
  | 'chat'
  | 'training'
  | 'evaluation'
  | 'datasets'
  | 'projects'
  | 'memory'
  | 'documents'
  | 'research'
  | 'tools'
  | 'agents'
  | 'images'
  | 'voice'
  | 'code'
  | 'analytics'
  | 'files'
  | 'scheduler'
  | 'settings';

interface SidebarProps {
  conversations: Conversation[];
  activeConvId: string | null;
  onSelectConv: (id: string) => void;
  onNewChat: () => void;
  onDeleteConv: (id: string) => void;
  onRenameConv: (id: string, newTitle: string) => void;
  currentView: NavView;
  onChangeView: (view: NavView) => void;
  onOpenSearch?: () => void;
  hardware: HardwareStatus | null;
  activeModelName: string;
  activeTier: ModelTier;
  onOpenModelModal: () => void;
  onOpenTierModal: () => void;
  currentUser?: AuthUser | null;
  onLogout?: () => void;
  theme?: 'dark' | 'light';
  onToggleTheme?: () => void;
  projects?: ProjectWorkspace[];
  activeProjectId?: string;
  onSelectProject?: (id: string) => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  conversations,
  activeConvId,
  onSelectConv,
  onNewChat,
  onDeleteConv,
  onRenameConv,
  currentView,
  onChangeView,
  hardware,
  activeModelName,
  activeTier,
  onOpenModelModal,
  onOpenTierModal,
  currentUser,
  onLogout,
  theme = 'dark',
  onToggleTheme,
  projects = [],
  activeProjectId = 'proj_default',
  onSelectProject,
  onOpenSearch
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [isCollapsed, setIsCollapsed] = useState(false);

  const currentProject = useMemo(() => {
    return projects.find(p => p.id === activeProjectId) || { name: 'General Workspace', id: 'proj_default' };
  }, [projects, activeProjectId]);

  const filtered = useMemo(() => {
    return conversations.filter(c =>
      c.title.toLowerCase().includes(searchTerm.toLowerCase())
    );
  }, [conversations, searchTerm]);

  // Group conversations by date (TODAY, LAST 7 DAYS, PREVIOUS 30 DAYS)
  const groupedConversations = useMemo(() => {
    const today: Conversation[] = [];
    const last7Days: Conversation[] = [];
    const older: Conversation[] = [];

    const now = new Date();
    const oneDay = 24 * 60 * 60 * 1000;

    filtered.forEach(c => {
      const convDate = new Date(c.updated_at || c.created_at);
      const diffDays = Math.floor((now.getTime() - convDate.getTime()) / oneDay);

      if (diffDays === 0) {
        today.push(c);
      } else if (diffDays <= 7) {
        last7Days.push(c);
      } else {
        older.push(c);
      }
    });

    return { today, last7Days, older };
  }, [filtered]);

  const startRename = (conv: Conversation) => {
    setEditingId(conv.id);
    setEditTitle(conv.title);
  };

  const saveRename = (id: string) => {
    if (editTitle.trim()) {
      onRenameConv(id, editTitle.trim());
    }
    setEditingId(null);
  };

  if (isCollapsed) {
    const railItems: Array<{ id: NavView; title: string; icon: React.ReactNode }> = [
      { id: 'home', title: 'Home Dashboard', icon: <Home className="w-4 h-4 text-[#7A88FF]" /> },
      { id: 'chat', title: 'Chat Workspace', icon: <MessageSquare className="w-4 h-4 text-white" /> },
      { id: 'projects', title: 'Project Workspaces', icon: <Layers className="w-4 h-4 text-[#7A88FF]" /> },
      { id: 'research', title: 'Deep Research', icon: <Compass className="w-4 h-4 text-teal-400" /> },
      { id: 'agents', title: 'AI Agents', icon: <Bot className="w-4 h-4 text-emerald-400" /> },
      { id: 'documents', title: 'Document Library', icon: <BookOpen className="w-4 h-4 text-purple-400" /> },
      { id: 'analytics', title: 'Data Analysis', icon: <TrendingUp className="w-4 h-4 text-emerald-300" /> },
      { id: 'code', title: 'Code Interpreter', icon: <Terminal className="w-4 h-4 text-blue-400" /> },
      { id: 'images', title: 'Image & Vision Studio', icon: <ImageIcon className="w-4 h-4 text-pink-400" /> },
      { id: 'voice', title: 'Voice Assistant', icon: <Volume2 className="w-4 h-4 text-cyan-400" /> },
      { id: 'tools', title: 'MCP & Tools', icon: <Wrench className="w-4 h-4 text-[#7A88FF]" /> },
      { id: 'memory', title: 'Memory', icon: <Brain className="w-4 h-4 text-indigo-400" /> },
      { id: 'training', title: 'Model Studio', icon: <Flame className="w-4 h-4 text-amber-400" /> },
      { id: 'files', title: 'Doc Generator', icon: <FileOutput className="w-4 h-4 text-amber-300" /> },
      { id: 'scheduler', title: 'Scheduled Tasks', icon: <CalendarClock className="w-4 h-4 text-indigo-300" /> },
      { id: 'settings', title: 'Settings', icon: <SettingsIcon className="w-4 h-4 text-zinc-300" /> },
    ];

    return (
      <aside className="w-16 bg-[#090A0D] border-r border-white/[0.06] flex flex-col items-center py-3 h-full select-none text-zinc-300 shrink-0">
        <button
          onClick={() => setIsCollapsed(false)}
          className="p-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.1] text-zinc-400 hover:text-white mb-2"
          title="Expand Sidebar"
        >
          <PanelLeftOpen className="w-4 h-4" />
        </button>

        <button
          onClick={onNewChat}
          className="p-2.5 rounded-xl bg-[#4F55FF] hover:bg-[#5F65FF] text-white mb-2 shadow-md"
          title="New Chat (Ctrl+K)"
        >
          <Plus className="w-4 h-4" />
        </button>

        {onOpenSearch && (
          <button
            onClick={onOpenSearch}
            className="p-2 rounded-xl hover:bg-white/[0.06] text-zinc-400 hover:text-white mb-2"
            title="Global Search"
          >
            <Search className="w-4 h-4" />
          </button>
        )}

        <div className="flex-1 overflow-y-auto flex flex-col items-center gap-1 py-1 w-full px-2">
          {railItems.map(item => (
            <button
              key={item.id}
              onClick={() => onChangeView(item.id)}
              title={item.title}
              className={`w-10 h-9 rounded-xl flex items-center justify-center transition-colors shrink-0 ${
                currentView === item.id
                  ? 'bg-[#4F55FF]/20 border border-[#4F55FF]/40'
                  : 'hover:bg-white/[0.05]'
              }`}
            >
              {item.icon}
            </button>
          ))}
        </div>
      </aside>
    );
  }

  return (
    <aside className="w-64 bg-[#090A0D] border-r border-white/[0.06] flex flex-col h-full select-none text-zinc-300 shrink-0">
      {/* Brand Header */}
      <div className="px-4 pt-4 pb-2 flex items-center justify-between">
        <div
          className="flex items-center space-x-2.5 cursor-pointer group"
          onClick={() => onChangeView('home')}
          title="Go to Home Dashboard"
        >
          <div className="w-7 h-7 rounded-lg bg-[#4F55FF] flex items-center justify-center text-white shadow-md shadow-[#4F55FF]/20 group-hover:scale-105 transition-transform">
            <span className="text-sm font-bold">✦</span>
          </div>
          <span className="font-semibold text-[15px] tracking-tight text-white">
            NeuraChat
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            onClick={() => onChangeView('home')}
            className={`p-1.5 rounded-lg transition-colors ${
              currentView === 'home' ? 'bg-[#4F55FF]/20 text-[#8D99FF]' : 'text-zinc-400 hover:text-white hover:bg-white/[0.05]'
            }`}
            title="Home Dashboard"
          >
            <Home className="w-3.5 h-3.5" />
          </button>
          {onOpenSearch && (
            <button
              onClick={onOpenSearch}
              className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.05]"
              title="Omni-Search (Ctrl+Shift+F)"
            >
              <Search className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            onClick={() => setIsCollapsed(true)}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.05]"
            title="Collapse Sidebar"
          >
            <PanelLeftClose className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Active Workspace Switcher Pill */}
      <div className="px-3 pt-2 pb-0.5">
        <button
          onClick={() => onChangeView('projects')}
          className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.06] text-xs transition-colors group"
          title="Click to view and switch workspaces"
        >
          <div className="flex items-center gap-2 truncate">
            <Layers className="w-3.5 h-3.5 text-[#7A88FF] shrink-0" />
            <span className="font-semibold text-text-main truncate text-[11px]">
              {currentProject.name}
            </span>
          </div>
          <span className="text-[10px] text-zinc-500 group-hover:text-zinc-300 font-mono shrink-0">
            Switch
          </span>
        </button>
      </div>

      {/* New Chat Button (Lumen Style) */}
      <div className="px-3 pt-1 pb-1">
        <button
          onClick={onNewChat}
          className="w-full flex items-center justify-between py-2 px-3 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] text-white text-xs font-medium transition-all group shadow-sm"
        >
          <div className="flex items-center space-x-2">
            <Plus className="w-3.5 h-3.5 text-zinc-400 group-hover:text-white transition-colors" />
            <span>New chat</span>
          </div>
          <span className="text-[10px] text-zinc-500 font-mono tracking-wider px-1.5 py-0.5 rounded bg-white/[0.04] border border-white/[0.06]">
            Ctrl K
          </span>
        </button>
      </div>

      {/* Search Input */}
      <div className="px-3 py-1.5">
        <div className="relative flex items-center">
          <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5" />
          <input
            type="text"
            placeholder="Search chats"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-8 pr-2.5 py-1.5 bg-transparent hover:bg-white/[0.03] focus:bg-white/[0.04] rounded-lg text-xs text-zinc-200 placeholder-zinc-500 focus:outline-none transition-colors"
          />
        </div>
      </div>

      {/* Quick Tool Navigation */}
      <div className="px-2.5 py-1 border-b border-white/[0.04] pb-2 space-y-1">
        {/* Row 1: Workspaces, Memory, Docs & Research */}
        <div className="grid grid-cols-4 gap-1">
          <button
            onClick={() => onChangeView('projects')}
            title="Project Workspaces"
            className={`flex items-center justify-center gap-1 py-1 px-1 rounded text-[10px] font-medium transition-colors ${currentView === 'projects'
              ? 'bg-[#7A88FF]/15 text-[#7A88FF] border border-[#7A88FF]/30'
              : 'text-zinc-500 hover:text-zinc-300 hover:bg-white/[0.04]'
              }`}
          >
            <Layers className="w-3 h-3 text-[#7A88FF]" />
            <span>Spaces</span>
          </button>

          <button
            onClick={() => onChangeView('memory')}
            title="Persistent Long-Term Memory"
            className={`flex items-center justify-center gap-1 py-1 px-1 rounded text-[10px] font-medium transition-colors ${currentView === 'memory'
              ? 'bg-indigo-500/15 text-indigo-400 border border-indigo-500/30'
              : 'text-zinc-500 hover:text-zinc-300 hover:bg-white/[0.04]'
              }`}
          >
            <Brain className="w-3 h-3 text-indigo-400" />
            <span>Memory</span>
          </button>

          <button
            onClick={() => onChangeView('documents')}
            title="Document Library & Vector RAG"
            className={`flex items-center justify-center gap-1 py-1 px-1 rounded text-[10px] font-medium transition-colors ${currentView === 'documents'
              ? 'bg-purple-500/15 text-purple-300 border border-purple-500/30'
              : 'text-zinc-500 hover:text-zinc-300 hover:bg-white/[0.04]'
              }`}
          >
            <BookOpen className="w-3 h-3 text-purple-400" />
            <span>Docs</span>
          </button>

          <button
            onClick={() => onChangeView('research')}
            title="Deep Research Studio"
            className={`flex items-center justify-center gap-1 py-1 px-1 rounded text-[10px] font-medium transition-colors ${currentView === 'research'
              ? 'bg-teal-500/15 text-teal-300 border border-teal-500/30'
              : 'text-zinc-500 hover:text-zinc-300 hover:bg-white/[0.04]'
              }`}
          >
            <Compass className="w-3 h-3 text-teal-400" />
            <span>Research</span>
          </button>
        </div>

        {/* Row 2: AI Agents, MCP Tools, Vision & Images, Voice AI */}
        <div className="grid grid-cols-4 gap-1">
          <button
            onClick={() => onChangeView('agents')}
            title="AI Agent Orchestrator (10 Agents)"
            className={`flex items-center justify-center gap-1 py-1 px-1 rounded text-[10px] font-medium transition-colors ${currentView === 'agents'
              ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
              : 'text-zinc-500 hover:text-zinc-300 hover:bg-white/[0.04]'
              }`}
          >
            <Bot className="w-3 h-3 text-emerald-400" />
            <span>Agents</span>
          </button>

          <button
            onClick={() => onChangeView('tools')}
            title="NeuraTools & MCP Connections"
            className={`flex items-center justify-center gap-1 py-1 px-1 rounded text-[10px] font-medium transition-colors ${currentView === 'tools'
              ? 'bg-[#4F55FF]/15 text-[#7A88FF] border border-[#4F55FF]/30'
              : 'text-zinc-500 hover:text-zinc-300 hover:bg-white/[0.04]'
              }`}
          >
            <Wrench className="w-3 h-3 text-[#7A88FF]" />
            <span>Tools</span>
          </button>

          <button
            onClick={() => onChangeView('images')}
            title="Vision Analyzer & Image Studio"
            className={`flex items-center justify-center gap-1 py-1 px-1 rounded text-[10px] font-medium transition-colors ${currentView === 'images'
              ? 'bg-pink-500/15 text-pink-300 border border-pink-500/30'
              : 'text-zinc-500 hover:text-zinc-300 hover:bg-white/[0.04]'
              }`}
          >
            <ImageIcon className="w-3 h-3 text-pink-400" />
            <span>Images</span>
          </button>

          <button
            onClick={() => onChangeView('voice')}
            title="Multilingual Voice Assistant"
            className={`flex items-center justify-center gap-1 py-1 px-1 rounded text-[10px] font-medium transition-colors ${currentView === 'voice'
              ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30'
              : 'text-zinc-500 hover:text-zinc-300 hover:bg-white/[0.04]'
              }`}
          >
            <Volume2 className="w-3 h-3 text-cyan-400" />
            <span>Voice</span>
          </button>
        </div>

        {/* Row 3: Code Interpreter, Data Analysis, Fine-Tuning & Datasets */}
        <div className="grid grid-cols-4 gap-1">
          <button
            onClick={() => onChangeView('code')}
            title="Isolated Python Code Interpreter"
            className={`flex items-center justify-center gap-1 py-1 px-1 rounded text-[10px] font-medium transition-colors ${currentView === 'code'
              ? 'bg-blue-500/15 text-blue-300 border border-blue-500/30'
              : 'text-zinc-500 hover:text-zinc-300 hover:bg-white/[0.04]'
              }`}
          >
            <Terminal className="w-3 h-3 text-blue-400" />
            <span>Code</span>
          </button>

          <button
            onClick={() => onChangeView('analytics')}
            title="Advanced Data Analysis & Charts"
            className={`flex items-center justify-center gap-1 py-1 px-1 rounded text-[10px] font-medium transition-colors ${currentView === 'analytics'
              ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
              : 'text-zinc-500 hover:text-zinc-300 hover:bg-white/[0.04]'
              }`}
          >
            <TrendingUp className="w-3 h-3 text-emerald-400" />
            <span>Charts</span>
          </button>

          <button
            onClick={() => onChangeView('training')}
            title="LoRA Fine-Tuning Studio"
            className={`flex items-center justify-center gap-1 py-1 px-1 rounded text-[10px] font-medium transition-colors ${currentView === 'training'
              ? 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
              : 'text-zinc-500 hover:text-zinc-300 hover:bg-white/[0.04]'
              }`}
          >
            <Flame className="w-3 h-3 text-amber-400" />
            <span>Train</span>
          </button>

          <button
            onClick={() => onChangeView('datasets')}
            title="Dataset Studio & Validation"
            className={`flex items-center justify-center gap-1 py-1 px-1 rounded text-[10px] font-medium transition-colors ${currentView === 'datasets'
              ? 'bg-purple-500/15 text-purple-400 border border-purple-500/30'
              : 'text-zinc-500 hover:text-zinc-300 hover:bg-white/[0.04]'
              }`}
          >
            <Database className="w-3 h-3 text-purple-400" />
            <span>Data</span>
          </button>
        </div>

        {/* Row 4: Document Generator, Scheduled Tasks, Benchmarks & Settings */}
        <div className="grid grid-cols-4 gap-1">
          <button
            onClick={() => onChangeView('files')}
            title="Generate PDF, DOCX, PPTX, XLSX & CSV Files"
            className={`flex items-center justify-center gap-1 py-1 px-1 rounded text-[10px] font-medium transition-colors ${currentView === 'files'
              ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
              : 'text-zinc-500 hover:text-zinc-300 hover:bg-white/[0.04]'
              }`}
          >
            <FileOutput className="w-3 h-3 text-amber-400" />
            <span>Files</span>
          </button>

          <button
            onClick={() => onChangeView('scheduler')}
            title="Scheduled Background Tasks"
            className={`flex items-center justify-center gap-1 py-1 px-1 rounded text-[10px] font-medium transition-colors ${currentView === 'scheduler'
              ? 'bg-indigo-500/15 text-indigo-300 border border-indigo-500/30'
              : 'text-zinc-500 hover:text-zinc-300 hover:bg-white/[0.04]'
              }`}
          >
            <CalendarClock className="w-3 h-3 text-indigo-400" />
            <span>Tasks</span>
          </button>

          <button
            onClick={() => onChangeView('evaluation')}
            title="Model Benchmarks & Evals"
            className={`flex items-center justify-center gap-1 py-1 px-1 rounded text-[10px] font-medium transition-colors ${currentView === 'evaluation'
              ? 'bg-teal-500/15 text-teal-400 border border-teal-500/30'
              : 'text-zinc-500 hover:text-zinc-300 hover:bg-white/[0.04]'
              }`}
          >
            <BarChart3 className="w-3 h-3 text-teal-400" />
            <span>Eval</span>
          </button>

          <button
            onClick={() => onChangeView('settings')}
            title="Personalization, Security & Settings"
            className={`flex items-center justify-center gap-1 py-1 px-1 rounded text-[10px] font-medium transition-colors ${currentView === 'settings'
              ? 'bg-white/15 text-white border border-white/30'
              : 'text-zinc-500 hover:text-zinc-300 hover:bg-white/[0.04]'
              }`}
          >
            <SettingsIcon className="w-3 h-3 text-zinc-300" />
            <span>Settings</span>
          </button>
        </div>
      </div>

      {/* Grouped Conversation History (TODAY, LAST 7 DAYS, PREVIOUS) */}
      <div className="flex-1 overflow-y-auto px-2 py-2 space-y-4 text-xs">
        {filtered.length === 0 ? (
          <div className="text-center py-8 text-zinc-600 text-xs">
            No chats yet.
          </div>
        ) : (
          <>
            {/* TODAY */}
            {groupedConversations.today.length > 0 && (
              <div className="space-y-0.5">
                <div className="text-[10px] font-medium tracking-wider text-zinc-500 uppercase px-2.5 py-1">
                  Today
                </div>
                {groupedConversations.today.map(conv => (
                  <ConversationItem
                    key={conv.id}
                    conv={conv}
                    isActive={activeConvId === conv.id && currentView === 'chat'}
                    editingId={editingId}
                    editTitle={editTitle}
                    setEditTitle={setEditTitle}
                    setEditingId={setEditingId}
                    onSelect={() => {
                      onSelectConv(conv.id);
                      onChangeView('chat');
                    }}
                    onRename={() => startRename(conv)}
                    onSaveRename={() => saveRename(conv.id)}
                    onDelete={() => onDeleteConv(conv.id)}
                  />
                ))}
              </div>
            )}

            {/* LAST 7 DAYS */}
            {groupedConversations.last7Days.length > 0 && (
              <div className="space-y-0.5">
                <div className="text-[10px] font-medium tracking-wider text-zinc-500 uppercase px-2.5 py-1">
                  Last 7 days
                </div>
                {groupedConversations.last7Days.map(conv => (
                  <ConversationItem
                    key={conv.id}
                    conv={conv}
                    isActive={activeConvId === conv.id && currentView === 'chat'}
                    editingId={editingId}
                    editTitle={editTitle}
                    setEditTitle={setEditTitle}
                    setEditingId={setEditingId}
                    onSelect={() => {
                      onSelectConv(conv.id);
                      onChangeView('chat');
                    }}
                    onRename={() => startRename(conv)}
                    onSaveRename={() => saveRename(conv.id)}
                    onDelete={() => onDeleteConv(conv.id)}
                  />
                ))}
              </div>
            )}

            {/* PREVIOUS / OLDER */}
            {groupedConversations.older.length > 0 && (
              <div className="space-y-0.5">
                <div className="text-[10px] font-medium tracking-wider text-zinc-500 uppercase px-2.5 py-1">
                  Previous
                </div>
                {groupedConversations.older.map(conv => (
                  <ConversationItem
                    key={conv.id}
                    conv={conv}
                    isActive={activeConvId === conv.id && currentView === 'chat'}
                    editingId={editingId}
                    editTitle={editTitle}
                    setEditTitle={setEditTitle}
                    setEditingId={setEditingId}
                    onSelect={() => {
                      onSelectConv(conv.id);
                      onChangeView('chat');
                    }}
                    onRename={() => startRename(conv)}
                    onSaveRename={() => saveRename(conv.id)}
                    onDelete={() => onDeleteConv(conv.id)}
                  />
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {/* Bottom Profile / Account Area (Matches Lumen design) */}
      <div className="p-3 border-t border-white/[0.06] bg-[#08090C]">
        <div className="flex items-center justify-between">
          <div
            onClick={onOpenTierModal}
            className="flex items-center space-x-2.5 cursor-pointer group truncate"
            title="Click to view Model Tiers & Pricing"
          >
            {/* Avatar Circle */}
            <div className="w-8 h-8 rounded-full bg-zinc-800 border border-white/10 flex items-center justify-center text-xs font-semibold text-white shrink-0 group-hover:border-[#7A88FF] transition-colors">
              {(currentUser?.name || 'Aarav').charAt(0).toUpperCase()}
            </div>
            <div className="truncate">
              <div className="text-xs font-medium text-white truncate">
                {currentUser?.name || 'Aarav Sharma'}
              </div>
              <div className="text-[11px] text-zinc-500 truncate flex items-center gap-1.5">
                <span className="text-[#828FF8] font-mono capitalize">{activeTier} Plan</span>
                <span className="text-[9px] text-[#4EE1B8]">●</span>
              </div>
            </div>
          </div>

          <div className="flex items-center space-x-1">
            {onToggleTheme && (
              <button
                type="button"
                onClick={onToggleTheme}
                className="p-1.5 text-zinc-400 hover:text-amber-400 hover:bg-white/[0.08] rounded-lg transition-colors"
                title={theme === 'dark' ? "Switch to Light Mode" : "Switch to Dark Mode"}
              >
                {theme === 'dark' ? (
                  <Sun className="w-4 h-4 text-amber-400" />
                ) : (
                  <Moon className="w-4 h-4 text-zinc-600" />
                )}
              </button>
            )}

            <button
              onClick={onOpenTierModal}
              className="flex items-center space-x-1 px-2 py-1 text-[11px] font-semibold text-[#8D99FF] hover:text-white bg-[#7A88FF]/15 hover:bg-[#7A88FF]/30 border border-[#7A88FF]/35 rounded-lg transition-all shadow-sm"
              title="Pay for model fees, upgrade tier, or buy compute credits"
            >
              <CreditCard className="w-3 h-3 text-[#7A88FF]" />
              <span>Pay</span>
            </button>

            {onLogout && (
              <button
                type="button"
                onClick={onLogout}
                className="p-1.5 text-zinc-500 hover:text-red-400 hover:bg-white/[0.05] rounded-lg transition-colors"
                title="Sign out of NeuraChat"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </aside>
  );
};

interface ConversationItemProps {
  conv: Conversation;
  isActive: boolean;
  editingId: string | null;
  editTitle: string;
  setEditTitle: (val: string) => void;
  setEditingId: (id: string | null) => void;
  onSelect: () => void;
  onRename: () => void;
  onSaveRename: () => void;
  onDelete: () => void;
}

const ConversationItem: React.FC<ConversationItemProps> = ({
  conv,
  isActive,
  editingId,
  editTitle,
  setEditTitle,
  setEditingId,
  onSelect,
  onRename,
  onSaveRename,
  onDelete
}) => {
  return (
    <div
      onClick={onSelect}
      className={`group relative flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer ${isActive
        ? 'bg-white/[0.08] text-white font-medium'
        : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.04]'
        }`}
    >
      {editingId === conv.id ? (
        <div className="flex items-center space-x-1.5 w-full" onClick={(e) => e.stopPropagation()}>
          <input
            type="text"
            value={editTitle}
            onChange={(e) => setEditTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') onSaveRename();
              if (e.key === 'Escape') setEditingId(null);
            }}
            autoFocus
            className="w-full bg-[#111216] border border-[#7A88FF] px-1.5 py-0.5 rounded text-xs text-white focus:outline-none"
          />
          <button onClick={onSaveRename} className="text-[#4EE1B8] hover:text-white p-0.5">
            <Check className="w-3.5 h-3.5" />
          </button>
          <button onClick={() => setEditingId(null)} className="text-zinc-500 hover:text-white p-0.5">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ) : (
        <>
          <div className="truncate pr-1">
            <span className="truncate">{conv.title}</span>
          </div>
          <div className="hidden group-hover:flex items-center space-x-1 shrink-0" onClick={(e) => e.stopPropagation()}>
            <button
              onClick={onRename}
              className="p-0.5 hover:text-[#7A88FF] text-zinc-500 rounded transition-colors"
              title="Rename"
            >
              <Edit2 className="w-3 h-3" />
            </button>
            <button
              onClick={onDelete}
              className="p-0.5 hover:text-red-400 text-zinc-500 rounded transition-colors"
              title="Delete"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        </>
      )}
    </div>
  );
};

