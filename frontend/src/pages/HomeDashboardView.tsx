import React, { useEffect, useState } from 'react';
import {
  Sparkles,
  Plus,
  Compass,
  Bot,
  Terminal,
  BarChart3,
  FileOutput,
  BookOpen,
  Layers,
  Cpu,
  MessageSquare,
  ArrowRight,
  Brain,
  Wrench,
  CalendarClock,
  HardDrive
} from 'lucide-react';
import { api } from '../services/api';
import {
  AuthUser,
  Conversation,
  DocumentItem,
  HardwareStatus,
  ModelInfo,
  ProjectWorkspace
} from '../types';

interface HomeDashboardViewProps {
  currentUser: AuthUser | null;
  activeModelId: string;
  models: ModelInfo[];
  hardware: HardwareStatus | null;
  conversations: Conversation[];
  projects: ProjectWorkspace[];
  activeProjectId: string;
  onNewChat: () => void;
  onSelectConv: (id: string) => void;
  onSelectProject: (id: string) => void;
  onOpenModelModal: () => void;
  onNavigate: (view: any) => void;
}

export const HomeDashboardView: React.FC<HomeDashboardViewProps> = ({
  currentUser,
  activeModelId,
  models,
  hardware,
  conversations,
  projects,
  activeProjectId,
  onNewChat,
  onSelectConv,
  onSelectProject,
  onOpenModelModal,
  onNavigate
}) => {
  const [recentDocs, setRecentDocs] = useState<DocumentItem[]>([]);
  const [agentsCount, setAgentsCount] = useState(10);
  const [toolsCount, setToolsCount] = useState(0);

  useEffect(() => {
    api.getDocuments(activeProjectId)
      .then(docs => setRecentDocs((docs || []).slice(0, 4)))
      .catch(() => {});
    api.getAgents()
      .then(res => setAgentsCount(res.count || 10))
      .catch(() => {});
    api.getTools()
      .then(res => setToolsCount(res.count || 0))
      .catch(() => {});
  }, [activeProjectId]);

  const activeModel = models.find(m => m.id === activeModelId);
  const activeProject = projects.find(p => p.id === activeProjectId);

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const firstName = (currentUser?.name || 'Aarav').split(' ')[0];

  const ramUsedPct = hardware
    ? Math.round(((hardware.ram_total_gb - hardware.ram_available_gb) / Math.max(1, hardware.ram_total_gb)) * 100)
    : 0;

  return (
    <div className="flex-1 overflow-y-auto p-6 md:p-8 bg-[#090A0D] text-zinc-100">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Top Hero Welcome Banner */}
        <div className="p-6 rounded-2xl bg-[#0F1117] border border-white/[0.07] flex flex-col md:flex-row md:items-center justify-between gap-4 relative overflow-hidden">
          <div className="space-y-1.5 relative z-10">
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-[#4F55FF]/15 border border-[#4F55FF]/30 text-[11px] font-medium text-[#8D99FF]">
              <Sparkles className="w-3 h-3" />
              <span>Workspace: {activeProject?.name || 'General Workspace'}</span>
            </div>
            <h1 className="font-serif text-2xl md:text-3xl text-white tracking-tight font-normal pt-1">
              {greeting}, {firstName}. What would you like to build or research?
            </h1>
            <p className="text-xs text-zinc-400">
              Model-independent AI platform with persistent memory, hybrid RAG, MCP tools, 10 agents, sandboxed Python &amp; multimodal studios.
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0 relative z-10">
            <button
              onClick={onOpenModelModal}
              className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs text-zinc-200 transition-colors"
            >
              <Cpu className="w-4 h-4 text-[#7A88FF]" />
              <span className="max-w-[160px] truncate">{activeModel?.short_name || activeModelId}</span>
            </button>

            <button
              onClick={onNewChat}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#4F55FF] hover:bg-[#5F65FF] text-white text-xs font-semibold shadow-lg shadow-[#4F55FF]/20 transition-all"
            >
              <Plus className="w-4 h-4" />
              <span>New Chat</span>
            </button>
          </div>
        </div>

        {/* Quick AI Actions Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {[
            { view: 'research', label: 'Deep Research', sub: 'Multi-source reports', icon: <Compass className="w-4 h-4 text-teal-400" /> },
            { view: 'agents', label: 'AI Agents', sub: `${agentsCount} specialists`, icon: <Bot className="w-4 h-4 text-emerald-400" /> },
            { view: 'code', label: 'Code Sandbox', sub: 'Isolated Python', icon: <Terminal className="w-4 h-4 text-blue-400" /> },
            { view: 'analytics', label: 'Data Analysis', sub: 'Charts & stats', icon: <BarChart3 className="w-4 h-4 text-emerald-300" /> },
            { view: 'files', label: 'Doc Generator', sub: 'PDF, DOCX, PPTX', icon: <FileOutput className="w-4 h-4 text-amber-400" /> },
            { view: 'tools', label: 'MCP & Tools', sub: `${toolsCount} ready`, icon: <Wrench className="w-4 h-4 text-[#7A88FF]" /> },
          ].map(act => (
            <button
              key={act.view}
              onClick={() => onNavigate(act.view)}
              className="p-3.5 rounded-2xl bg-[#0F1117] hover:bg-white/[0.04] border border-white/[0.06] hover:border-white/[0.14] text-left transition-all group"
            >
              <div className="flex items-center justify-between mb-2">
                <div className="w-8 h-8 rounded-xl bg-white/[0.04] flex items-center justify-center">
                  {act.icon}
                </div>
                <ArrowRight className="w-3.5 h-3.5 text-zinc-600 group-hover:text-zinc-300 group-hover:translate-x-0.5 transition-all" />
              </div>
              <div className="text-xs font-semibold text-white">{act.label}</div>
              <div className="text-[10px] text-zinc-500 mt-0.5">{act.sub}</div>
            </button>
          ))}
        </div>

        {/* Main Bento Grid: Conversations, Projects, System Status, Documents */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Recent Conversations (5 cols) */}
          <div className="lg:col-span-5 p-5 rounded-2xl bg-[#0F1117] border border-white/[0.07] flex flex-col space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold text-white">
                <MessageSquare className="w-4 h-4 text-[#7A88FF]" />
                <span>Recent Conversations</span>
              </div>
              <button onClick={() => onNavigate('chat')} className="text-[11px] text-[#7A88FF] hover:underline">
                Open Chat
              </button>
            </div>

            {conversations.length === 0 ? (
              <div className="py-8 text-center text-xs text-zinc-500">
                No conversations in this workspace yet. Start a new chat above.
              </div>
            ) : (
              <div className="space-y-1.5">
                {conversations.slice(0, 5).map(c => (
                  <button
                    key={c.id}
                    onClick={() => {
                      onSelectConv(c.id);
                      onNavigate('chat');
                    }}
                    className="w-full flex items-center justify-between p-2.5 rounded-xl bg-black/25 hover:bg-white/[0.04] border border-white/[0.04] text-left transition-colors group"
                  >
                    <span className="text-xs text-zinc-200 truncate">{c.title}</span>
                    <span className="text-[10px] font-mono text-zinc-500 shrink-0 ml-2">
                      {c.model_name.split('/').pop()}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Recent Projects + Documents (4 cols) */}
          <div className="lg:col-span-4 flex flex-col gap-4">
            <div className="p-5 rounded-2xl bg-[#0F1117] border border-white/[0.07] space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-semibold text-white">
                  <Layers className="w-4 h-4 text-[#7A88FF]" />
                  <span>Project Workspaces</span>
                </div>
                <button onClick={() => onNavigate('projects')} className="text-[11px] text-[#7A88FF] hover:underline">
                  Manage
                </button>
              </div>
              <div className="space-y-1.5">
                {projects.slice(0, 3).map(p => (
                  <button
                    key={p.id}
                    onClick={() => {
                      onSelectProject(p.id);
                      onNavigate('chat');
                    }}
                    className={`w-full flex items-center justify-between p-2.5 rounded-xl border text-left text-xs transition-colors ${
                      p.id === activeProjectId
                        ? 'bg-[#4F55FF]/15 border-[#4F55FF]/35 text-white'
                        : 'bg-black/25 hover:bg-white/[0.04] border-white/[0.04] text-zinc-300'
                    }`}
                  >
                    <span className="truncate font-medium">{p.name}</span>
                    <span className="text-[10px] text-zinc-500 shrink-0">{p.conversations_count ?? 0} chats</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="p-5 rounded-2xl bg-[#0F1117] border border-white/[0.07] space-y-3 flex-1">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-semibold text-white">
                  <BookOpen className="w-4 h-4 text-purple-400" />
                  <span>Recent Documents</span>
                </div>
                <button onClick={() => onNavigate('documents')} className="text-[11px] text-purple-300 hover:underline">
                  Library
                </button>
              </div>
              {recentDocs.length === 0 ? (
                <div className="text-xs text-zinc-500 py-3">
                  No documents indexed yet. Upload PDFs, DOCX, or code in Docs.
                </div>
              ) : (
                <div className="space-y-1.5">
                  {recentDocs.map(d => (
                    <div key={d.id} className="flex items-center justify-between text-xs p-2 rounded-lg bg-black/25">
                      <span className="truncate text-zinc-200">{d.filename}</span>
                      <span className="text-[10px] font-mono text-zinc-500 shrink-0 ml-2">{d.total_chunks} chunks</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Model & Hardware Telemetry (3 cols) */}
          <div className="lg:col-span-3 p-5 rounded-2xl bg-[#0F1117] border border-white/[0.07] flex flex-col justify-between space-y-4">
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-white">
                <HardDrive className="w-4 h-4 text-teal-400" />
                <span>System &amp; Model Status</span>
              </div>

              <div className="p-3 rounded-xl bg-black/30 border border-white/[0.05] space-y-1">
                <div className="text-[10px] uppercase text-zinc-500">Active Engine</div>
                <div className="text-xs font-semibold text-white truncate">
                  {activeModel?.name || activeModelId}
                </div>
                <div className="flex flex-wrap gap-1.5 pt-1 text-[10px]">
                  <span className="px-1.5 py-0.5 rounded bg-white/[0.06] text-zinc-300">
                    {activeModel?.is_cloud ? 'Cloud API' : 'Local CPU'}
                  </span>
                  {activeModel?.supports_tools && (
                    <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300">Tools</span>
                  )}
                  {activeModel?.supports_vision && (
                    <span className="px-1.5 py-0.5 rounded bg-pink-500/15 text-pink-300">Vision</span>
                  )}
                </div>
              </div>

              {hardware && (
                <div className="p-3 rounded-xl bg-black/30 border border-white/[0.05] space-y-2">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-zinc-400">System RAM</span>
                    <span className="font-mono text-zinc-200">
                      {hardware.ram_available_gb.toFixed(1)} / {hardware.ram_total_gb.toFixed(1)} GB free
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-white/[0.06] overflow-hidden">
                    <div
                      className="h-full bg-[#4EE1B8] transition-all"
                      style={{ width: `${Math.min(100, Math.max(5, ramUsedPct))}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[10px] text-zinc-500">
                    <span>Device: {hardware.device.toUpperCase()}</span>
                    <span>{hardware.cpu_cores} CPU Threads</span>
                  </div>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2 pt-2">
              <button
                onClick={() => onNavigate('memory')}
                className="flex items-center justify-center gap-1.5 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-[11px] text-zinc-300"
              >
                <Brain className="w-3.5 h-3.5 text-indigo-400" /> Memory
              </button>
              <button
                onClick={() => onNavigate('scheduler')}
                className="flex items-center justify-center gap-1.5 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-[11px] text-zinc-300"
              >
                <CalendarClock className="w-3.5 h-3.5 text-amber-400" /> Tasks
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
