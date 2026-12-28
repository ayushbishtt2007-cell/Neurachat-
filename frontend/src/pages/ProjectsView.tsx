import React, { useState } from 'react';
import {
  Layers,
  Plus,
  Edit2,
  Trash2,
  Check,
  X,
  MessageSquare,
  Brain,
  Sliders,
  Sparkles,
  ArrowRight,
  Shield,
  FileCode2,
  Cpu
} from 'lucide-react';
import { ProjectWorkspace, ModelInfo, ChatMode } from '../types';
import { api } from '../services/api';

interface ProjectsViewProps {
  projects: ProjectWorkspace[];
  activeProjectId: string;
  onSelectProject: (projectId: string) => void;
  onRefreshProjects: () => void;
  onOpenChat: () => void;
  models: ModelInfo[];
}

export const ProjectsView: React.FC<ProjectsViewProps> = ({
  projects,
  activeProjectId,
  onSelectProject,
  onRefreshProjects,
  onOpenChat,
  models
}) => {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<ProjectWorkspace | null>(null);

  const [formData, setFormData] = useState({
    name: '',
    description: '',
    custom_instructions: '',
    default_model: 'Qwen/Qwen2.5-0.5B-Instruct',
    default_mode: 'balanced'
  });

  const handleOpenAddModal = () => {
    setEditingProject(null);
    setFormData({
      name: '',
      description: '',
      custom_instructions: '',
      default_model: 'Qwen/Qwen2.5-0.5B-Instruct',
      default_mode: 'balanced'
    });
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (proj: ProjectWorkspace) => {
    setEditingProject(proj);
    setFormData({
      name: proj.name,
      description: proj.description,
      custom_instructions: proj.custom_instructions,
      default_model: proj.default_model || 'Qwen/Qwen2.5-0.5B-Instruct',
      default_mode: proj.default_mode || 'balanced'
    });
    setIsModalOpen(true);
  };

  const handleSaveProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      alert('Please provide a project workspace name.');
      return;
    }

    try {
      if (editingProject) {
        await api.updateProject(editingProject.id, {
          name: formData.name.trim(),
          description: formData.description.trim(),
          custom_instructions: formData.custom_instructions.trim(),
          default_model: formData.default_model,
          default_mode: formData.default_mode
        });
      } else {
        const newProj = await api.createProject({
          name: formData.name.trim(),
          description: formData.description.trim(),
          custom_instructions: formData.custom_instructions.trim(),
          default_model: formData.default_model,
          default_mode: formData.default_mode
        });
        onSelectProject(newProj.id);
      }
      setIsModalOpen(false);
      onRefreshProjects();
    } catch (err: any) {
      alert(err.message || 'Error saving project workspace');
    }
  };

  const handleDeleteProject = async (proj: ProjectWorkspace) => {
    if (proj.id === 'proj_default') {
      alert('The General Workspace is the default system project and cannot be deleted.');
      return;
    }

    if (!confirm(`Are you sure you want to delete workspace "${proj.name}"? Its conversations will be safely moved to General Workspace.`)) {
      return;
    }

    try {
      await api.deleteProject(proj.id);
      if (activeProjectId === proj.id) {
        onSelectProject('proj_default');
      }
      onRefreshProjects();
    } catch (err: any) {
      alert(err.message || 'Failed to delete project');
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-6">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-text-main flex items-center gap-2">
              <Layers className="w-5 h-5 text-[#7A88FF]" />
              <span>Project Workspaces</span>
            </h2>
            <p className="text-xs text-text-muted mt-0.5">
              Isolate context, custom directives, and persistent memory per project or domain.
            </p>
          </div>

          <button
            onClick={handleOpenAddModal}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#7A88FF] hover:bg-[#6875EE] text-white text-xs font-medium transition-colors shadow-sm self-start md:self-auto"
          >
            <Plus className="w-4 h-4" />
            <span>New Workspace</span>
          </button>
        </div>

        {/* Workspaces Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {projects.map(proj => {
            const isActive = proj.id === activeProjectId;
            return (
              <div
                key={proj.id}
                className={`p-5 rounded-2xl border transition-all flex flex-col justify-between ${
                  isActive
                    ? 'border-[#7A88FF]/50 bg-[#7A88FF]/[0.03] shadow-lg shadow-[#7A88FF]/5 ring-1 ring-[#7A88FF]/20'
                    : 'border-white/[0.06] bg-white/[0.02] hover:border-white/[0.12]'
                }`}
              >
                <div className="space-y-3">
                  {/* Top Bar */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <div className={`p-2 rounded-xl ${isActive ? 'bg-[#7A88FF]/20 text-[#7A88FF]' : 'bg-white/[0.04] text-zinc-400'}`}>
                        <Layers className="w-4 h-4" />
                      </div>
                      <div>
                        <h3 className="text-sm font-bold text-text-main leading-tight">{proj.name}</h3>
                        <span className="text-[10px] text-text-muted font-mono">
                          {proj.id === 'proj_default' ? 'Default Workspace' : proj.id}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => handleOpenEditModal(proj)}
                        title="Edit Workspace Settings"
                        className="p-1 rounded hover:bg-white/10 text-zinc-400 hover:text-white transition-colors"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      {proj.id !== 'proj_default' && (
                        <button
                          onClick={() => handleDeleteProject(proj)}
                          title="Delete Workspace"
                          className="p-1 rounded hover:bg-red-500/10 text-zinc-400 hover:text-red-400 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Description */}
                  <p className="text-xs text-text-muted leading-relaxed line-clamp-2">
                    {proj.description || 'No description provided for this workspace.'}
                  </p>

                  {/* Custom Instructions Preview */}
                  {proj.custom_instructions && (
                    <div className="p-2.5 rounded-lg bg-black/20 border border-white/[0.04] text-[11px] text-zinc-300">
                      <div className="flex items-center gap-1 text-[10px] font-semibold text-[#7A88FF] uppercase tracking-wider mb-1">
                        <FileCode2 className="w-3 h-3" />
                        <span>System Directives:</span>
                      </div>
                      <p className="line-clamp-2 text-zinc-400 italic">"{proj.custom_instructions}"</p>
                    </div>
                  )}

                  {/* Metadata Chips */}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <span className="flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-md bg-white/[0.03] border border-white/[0.06] text-zinc-300">
                      <Cpu className="w-3 h-3 text-indigo-400" />
                      <span>{proj.default_model?.split('/').pop() || 'Default Model'}</span>
                    </span>

                    <span className="flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-md bg-white/[0.03] border border-white/[0.06] text-zinc-300">
                      <Sliders className="w-3 h-3 text-amber-400" />
                      <span>{proj.default_mode}</span>
                    </span>
                  </div>
                </div>

                {/* Footer Bar */}
                <div className="pt-4 mt-4 border-t border-white/[0.04] flex items-center justify-between">
                  <div className="flex items-center gap-3 text-[11px] text-zinc-400">
                    <span className="flex items-center gap-1" title="Active chats in this workspace">
                      <MessageSquare className="w-3.5 h-3.5 text-zinc-500" />
                      <span>{proj.conversations_count || 0}</span>
                    </span>
                    <span className="flex items-center gap-1" title="Persistent memories linked to this workspace">
                      <Brain className="w-3.5 h-3.5 text-indigo-400" />
                      <span>{proj.memories_count || 0}</span>
                    </span>
                  </div>

                  {isActive ? (
                    <button
                      onClick={onOpenChat}
                      className="flex items-center gap-1 px-3 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs font-semibold hover:bg-emerald-500/20 transition-colors"
                    >
                      <span>Active</span>
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  ) : (
                    <button
                      onClick={() => {
                        onSelectProject(proj.id);
                      }}
                      className="px-3 py-1 rounded-lg border border-white/10 hover:border-[#7A88FF]/50 hover:bg-[#7A88FF]/10 text-zinc-300 hover:text-white text-xs font-medium transition-colors"
                    >
                      Select Workspace
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Create / Edit Modal */}
        {isModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <div className="w-full max-w-lg rounded-2xl border border-white/10 bg-zinc-950 p-6 shadow-2xl space-y-4">
              <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <Layers className="w-4 h-4 text-[#7A88FF]" />
                  <span>{editingProject ? 'Edit Workspace Settings' : 'Create New Project Workspace'}</span>
                </h3>
                <button
                  onClick={() => setIsModalOpen(false)}
                  className="p-1 rounded-lg hover:bg-white/10 text-zinc-400 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleSaveProject} className="space-y-4 text-xs">
                {/* Name */}
                <div>
                  <label className="block text-zinc-400 mb-1 font-medium">Workspace Name</label>
                  <input
                    type="text"
                    required
                    value={formData.name}
                    onChange={e => setFormData({ ...formData, name: e.target.value })}
                    placeholder="e.g. Next.js SaaS Project, Machine Learning Research..."
                    className="w-full bg-zinc-900 border border-white/10 rounded-lg px-3 py-1.5 text-white placeholder-zinc-500 focus:outline-none focus:border-[#7A88FF]"
                  />
                </div>

                {/* Description */}
                <div>
                  <label className="block text-zinc-400 mb-1 font-medium">Description</label>
                  <input
                    type="text"
                    value={formData.description}
                    onChange={e => setFormData({ ...formData, description: e.target.value })}
                    placeholder="Briefly describe the domain or purpose of this workspace..."
                    className="w-full bg-zinc-900 border border-white/10 rounded-lg px-3 py-1.5 text-white placeholder-zinc-500 focus:outline-none focus:border-[#7A88FF]"
                  />
                </div>

                {/* Custom Instructions */}
                <div>
                  <label className="block text-zinc-400 mb-1 font-medium flex items-center justify-between">
                    <span>Workspace Custom Instructions / Directives</span>
                    <span className="text-[10px] text-zinc-500">Injected into all chats in this workspace</span>
                  </label>
                  <textarea
                    rows={4}
                    value={formData.custom_instructions}
                    onChange={e => setFormData({ ...formData, custom_instructions: e.target.value })}
                    placeholder="e.g. You are a senior full-stack architect specializing in clean code and scalable microservices. Always provide TypeScript typings."
                    className="w-full bg-zinc-900 border border-white/10 rounded-lg p-2.5 text-white placeholder-zinc-500 focus:outline-none focus:border-[#7A88FF] resize-none"
                  />
                </div>

                {/* Default Model & Mode */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-zinc-400 mb-1 font-medium">Preferred Model</label>
                    <select
                      value={formData.default_model}
                      onChange={e => setFormData({ ...formData, default_model: e.target.value })}
                      className="w-full bg-zinc-900 border border-white/10 rounded-lg px-2.5 py-1.5 text-white focus:outline-none focus:border-[#7A88FF]"
                    >
                      {models.map(m => (
                        <option key={m.id} value={m.id}>
                          {m.name} ({m.provider || 'local'})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-zinc-400 mb-1 font-medium">Default Mode</label>
                    <select
                      value={formData.default_mode}
                      onChange={e => setFormData({ ...formData, default_mode: e.target.value })}
                      className="w-full bg-zinc-900 border border-white/10 rounded-lg px-2.5 py-1.5 text-white focus:outline-none focus:border-[#7A88FF]"
                    >
                      <option value="balanced">Balanced</option>
                      <option value="fast">Fast</option>
                      <option value="deep_thinking">Deep Thinking</option>
                      <option value="research">Research</option>
                      <option value="coding">Coding</option>
                      <option value="learning">Learning</option>
                      <option value="sketch">Sketch</option>
                    </select>
                  </div>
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
                    {editingProject ? 'Update Workspace' : 'Create Workspace'}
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
