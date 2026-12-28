import React, { useState, useEffect } from 'react';
import {
  FileOutput,
  CalendarClock,
  Download,
  Trash2,
  Play,
  Pause,
  Plus,
  Loader2,
  CheckCircle2,
  XCircle,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Power,
  History,
  FileText
} from 'lucide-react';
import { api } from '../services/api';
import {
  GeneratedFileItem,
  ScheduledTaskItem,
  ScheduledTaskLogItem,
  SchedulerStatusInfo
} from '../types';

interface ProductivityViewProps {
  initialTab?: 'files' | 'scheduler';
  activeProjectId: string;
  activeModelId: string;
}

const FORMAT_OPTIONS = [
  { id: 'pdf', label: 'PDF Report (.pdf)' },
  { id: 'docx', label: 'Word Document (.docx)' },
  { id: 'pptx', label: 'PowerPoint Slides (.pptx)' },
  { id: 'xlsx', label: 'Excel Workbook (.xlsx)' },
  { id: 'csv', label: 'CSV Table (.csv)' },
  { id: 'md', label: 'Markdown (.md)' },
  { id: 'txt', label: 'Plain Text (.txt)' },
];

export const ProductivityView: React.FC<ProductivityViewProps> = ({
  initialTab = 'files',
  activeProjectId,
  activeModelId
}) => {
  const [activeTab, setActiveTab] = useState<'files' | 'scheduler'>(initialTab);

  // Sync tab when sidebar navigation switches directly between Files and Tasks
  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  // Document Generator State
  const [title, setTitle] = useState('');
  const [fileFormat, setFileFormat] = useState('pdf');
  const [prompt, setPrompt] = useState('');
  const [explicitContent, setExplicitContent] = useState('');
  const [slideCount, setSlideCount] = useState(8);
  const [useAiDraft, setUseAiDraft] = useState(true);
  const [generatingFile, setGeneratingFile] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [generatedFiles, setGeneratedFiles] = useState<GeneratedFileItem[]>([]);

  // Scheduler State
  const [schedulerStatus, setSchedulerStatus] = useState<SchedulerStatusInfo | null>(null);
  const [tasks, setTasks] = useState<ScheduledTaskItem[]>([]);
  const [selectedTaskLogs, setSelectedTaskLogs] = useState<ScheduledTaskLogItem[]>([]);
  const [inspectingTaskId, setInspectingTaskId] = useState<string | null>(null);
  const [showCreateTask, setShowCreateTask] = useState(false);
  const [taskName, setTaskName] = useState('');
  const [taskType, setTaskType] = useState<'reminder' | 'research_summary' | 'website_check' | 'custom_report'>('reminder');
  const [taskTarget, setTaskTarget] = useState('');
  const [intervalMinutes, setIntervalMinutes] = useState(60);
  const [permissionGranted, setPermissionGranted] = useState(false);
  const [creatingTask, setCreatingTask] = useState(false);
  const [runningTaskId, setRunningTaskId] = useState<string | null>(null);

  const loadAll = async () => {
    try {
      const [filesRes, tasksRes, statusRes] = await Promise.all([
        api.getGeneratedFiles(activeProjectId),
        api.getScheduledTasks(activeProjectId),
        api.getSchedulerStatus()
      ]);
      setGeneratedFiles(filesRes.files || []);
      setTasks(tasksRes.tasks || []);
      setSchedulerStatus(statusRes);
    } catch (e) {
      console.error('Failed to load Productivity Suite:', e);
    }
  };

  useEffect(() => {
    loadAll();
  }, [activeProjectId]);

  const handleGenerateFile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    if (useAiDraft && !prompt.trim()) {
      setFileError('Enter a prompt describing what to generate.');
      return;
    }
    if (!useAiDraft && !explicitContent.trim()) {
      setFileError('Enter document content or switch on AI drafting.');
      return;
    }

    setFileError(null);
    setGeneratingFile(true);
    try {
      await api.generateDocumentFile({
        title: title.trim(),
        file_format: fileFormat,
        prompt: useAiDraft ? prompt.trim() : '',
        content: useAiDraft ? undefined : explicitContent.trim(),
        project_id: activeProjectId,
        model_id: activeModelId,
        slide_count: slideCount
      });
      setTitle('');
      setPrompt('');
      setExplicitContent('');
      await loadAll();
    } catch (err: any) {
      setFileError(err.message || 'Document generation failed.');
    } finally {
      setGeneratingFile(false);
    }
  };

  const handleDeleteFile = async (id: string) => {
    try {
      await api.deleteGeneratedFile(id);
      setGeneratedFiles(prev => prev.filter(f => f.id !== id));
    } catch (e) {
      console.error(e);
    }
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskName.trim() || !taskTarget.trim()) return;
    setCreatingTask(true);
    try {
      await api.createScheduledTask({
        name: taskName.trim(),
        task_type: taskType,
        prompt_or_target: taskTarget.trim(),
        interval_minutes: intervalMinutes,
        project_id: activeProjectId,
        model_id: activeModelId,
        permission_granted: permissionGranted,
        start_active: true
      });
      setShowCreateTask(false);
      setTaskName('');
      setTaskTarget('');
      setPermissionGranted(false);
      await loadAll();
    } finally {
      setCreatingTask(false);
    }
  };

  const handleRunTaskNow = async (taskId: string) => {
    setRunningTaskId(taskId);
    try {
      await api.runScheduledTaskNow(taskId);
      await loadAll();
      if (inspectingTaskId === taskId) {
        const logs = await api.getScheduledTaskLogs(taskId);
        setSelectedTaskLogs(logs.logs || []);
      }
    } finally {
      setRunningTaskId(null);
    }
  };

  const handleToggleTaskStatus = async (t: ScheduledTaskItem) => {
    const nextStatus = t.status === 'active' ? 'paused' : 'active';
    await api.updateScheduledTask(t.id, { status: nextStatus });
    await loadAll();
  };

  const handleToggleTaskPermission = async (t: ScheduledTaskItem) => {
    await api.updateScheduledTask(t.id, { permission_granted: !t.permission_granted });
    await loadAll();
  };

  const handleInspectLogs = async (taskId: string) => {
    if (inspectingTaskId === taskId) {
      setInspectingTaskId(null);
      setSelectedTaskLogs([]);
      return;
    }
    setInspectingTaskId(taskId);
    const logs = await api.getScheduledTaskLogs(taskId);
    setSelectedTaskLogs(logs.logs || []);
  };

  const handleToggleEngine = async () => {
    if (!schedulerStatus) return;
    const updated = await api.toggleSchedulerEngine(!schedulerStatus.scheduler_running);
    setSchedulerStatus(updated);
  };

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden bg-[#090A0D] text-zinc-100">
      {/* Header */}
      <header className="px-6 py-4 border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-4 bg-[#0B0C10]">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center">
            {activeTab === 'files' ? (
              <FileOutput className="w-5 h-5 text-amber-400" />
            ) : (
              <CalendarClock className="w-5 h-5 text-indigo-400" />
            )}
          </div>
          <div>
            <h1 className="text-base font-semibold text-white tracking-tight">
              Productivity Studio &amp; Task Scheduler
            </h1>
            <p className="text-xs text-zinc-400">
              Generate real PDF, DOCX, PPTX, XLSX &amp; CSV deliverables and manage permission-gated scheduled tasks
            </p>
          </div>
        </div>

        <div className="flex items-center bg-white/[0.04] p-1 rounded-xl border border-white/[0.06]">
          <button
            onClick={() => setActiveTab('files')}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium transition-all ${
              activeTab === 'files' ? 'bg-[#4F55FF] text-white' : 'text-zinc-400 hover:text-white'
            }`}
          >
            <FileOutput className="w-3.5 h-3.5" />
            <span>Document Generator ({generatedFiles.length})</span>
          </button>
          <button
            onClick={() => setActiveTab('scheduler')}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium transition-all ${
              activeTab === 'scheduler' ? 'bg-[#4F55FF] text-white' : 'text-zinc-400 hover:text-white'
            }`}
          >
            <CalendarClock className="w-3.5 h-3.5" />
            <span>Scheduled Tasks ({tasks.length})</span>
          </button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto p-6">
        {activeTab === 'files' && (
          <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Generator Form */}
            <form
              onSubmit={handleGenerateFile}
              className="lg:col-span-5 p-5 rounded-2xl bg-[#0F1117] border border-white/[0.07] space-y-4 h-fit"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-amber-400" />
                  <span>Create Downloadable File</span>
                </span>
                <label className="flex items-center gap-1.5 text-[11px] text-zinc-400 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={useAiDraft}
                    onChange={(e) => setUseAiDraft(e.target.checked)}
                  />
                  <span>AI Draft Content</span>
                </label>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] text-zinc-400">Document Title *</label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Monthly Expenses or Artificial Intelligence Overview"
                  className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/[0.08] text-xs text-white focus:outline-none focus:border-[#7A88FF]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] text-zinc-400">Output Format</label>
                  <select
                    value={fileFormat}
                    onChange={(e) => setFileFormat(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/[0.08] text-xs text-white"
                  >
                    {FORMAT_OPTIONS.map(opt => (
                      <option key={opt.id} value={opt.id} className="bg-[#0F1117]">
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                {fileFormat === 'pptx' && (
                  <div className="space-y-1">
                    <label className="text-[11px] text-zinc-400">Slide Count</label>
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={slideCount}
                      onChange={(e) => setSlideCount(parseInt(e.target.value || '8', 10))}
                      className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/[0.08] text-xs text-white"
                    />
                  </div>
                )}
              </div>

              {useAiDraft ? (
                <div className="space-y-1">
                  <label className="text-[11px] text-zinc-400">Generation Prompt *</label>
                  <textarea
                    rows={4}
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    placeholder="e.g. Create a 10-slide presentation about artificial intelligence..."
                    className="w-full p-3 rounded-xl bg-black/40 border border-white/[0.08] text-xs text-white focus:outline-none focus:border-[#7A88FF]"
                  />
                </div>
              ) : (
                <div className="space-y-1">
                  <label className="text-[11px] text-zinc-400">
                    Raw Content ({fileFormat === 'xlsx' || fileFormat === 'csv' ? 'CSV rows' : 'Markdown / Text'}) *
                  </label>
                  <textarea
                    rows={6}
                    value={explicitContent}
                    onChange={(e) => setExplicitContent(e.target.value)}
                    placeholder={
                      fileFormat === 'xlsx' || fileFormat === 'csv'
                        ? 'Category,Amount,Month\nRent,1200,January\nFood,350,January'
                        : '## Section 1\n- Key bullet point...'
                    }
                    className="w-full p-3 rounded-xl bg-black/40 border border-white/[0.08] font-mono text-xs text-white focus:outline-none focus:border-[#7A88FF]"
                  />
                </div>
              )}

              {fileError && (
                <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
                  {fileError}
                </div>
              )}

              <button
                type="submit"
                disabled={generatingFile || !title.trim()}
                className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-[#4F55FF] hover:bg-[#5F65FF] disabled:opacity-40 text-white text-xs font-semibold"
              >
                {generatingFile ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileOutput className="w-4 h-4" />}
                <span>{generatingFile ? 'Building File...' : `Generate .${fileFormat.toUpperCase()}`}</span>
              </button>
            </form>

            {/* Generated Files Library */}
            <div className="lg:col-span-7 space-y-3">
              <div className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Generated Files ({generatedFiles.length})
              </div>

              {generatedFiles.length === 0 ? (
                <div className="p-12 rounded-2xl bg-[#0F1117] border border-white/[0.06] text-center space-y-2 text-xs text-zinc-500">
                  <FileText className="w-8 h-8 text-zinc-600 mx-auto" />
                  <p>No files generated yet. Create a PDF report, Excel sheet, or PowerPoint slide deck on the left.</p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {generatedFiles.map(f => (
                    <div
                      key={f.id}
                      className="p-4 rounded-2xl bg-[#0F1117] border border-white/[0.07] flex items-center justify-between gap-4"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded bg-[#4F55FF]/15 border border-[#4F55FF]/30 font-mono text-[10px] font-bold text-[#8D99FF] uppercase">
                            {f.file_format}
                          </span>
                          <span className="text-sm font-semibold text-white truncate">{f.title}</span>
                        </div>
                        <div className="text-[11px] font-mono text-zinc-500 mt-1">
                          {f.filename} · {f.file_size_kb} KB · {f.created_at}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <a
                          href={f.download_url}
                          download={f.filename}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/30 text-emerald-300 text-xs font-medium"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Download</span>
                        </a>
                        <button
                          onClick={() => handleDeleteFile(f.id)}
                          className="p-2 rounded-xl bg-white/[0.04] hover:bg-rose-500/20 text-zinc-400 hover:text-rose-300"
                          title="Delete file"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'scheduler' && (
          <div className="max-w-5xl mx-auto space-y-5">
            {/* Scheduler Engine Banner */}
            <div className="p-4 rounded-2xl bg-[#0F1117] border border-white/[0.07] flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <span
                  className={`w-2.5 h-2.5 rounded-full ${
                    schedulerStatus?.scheduler_running ? 'bg-emerald-400 animate-pulse' : 'bg-zinc-600'
                  }`}
                />
                <div className="text-xs">
                  <div className="font-semibold text-white">
                    In-Process Task Scheduler: {schedulerStatus?.scheduler_running ? 'Running' : 'Stopped'}
                  </div>
                  <div className="text-zinc-400">
                    Active tasks: {schedulerStatus?.active_tasks ?? 0} · Paused: {schedulerStatus?.paused_tasks ?? 0} (Stops cleanly when server shuts down)
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={handleToggleEngine}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium ${
                    schedulerStatus?.scheduler_running
                      ? 'bg-rose-500/15 border-rose-500/30 text-rose-300'
                      : 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                  }`}
                >
                  <Power className="w-3.5 h-3.5" />
                  <span>{schedulerStatus?.scheduler_running ? 'Stop Engine' : 'Start Engine'}</span>
                </button>

                <button
                  onClick={() => setShowCreateTask(!showCreateTask)}
                  className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#4F55FF] hover:bg-[#5F65FF] text-white text-xs font-semibold"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>New Task</span>
                </button>
              </div>
            </div>

            {showCreateTask && (
              <form
                onSubmit={handleCreateTask}
                className="p-5 rounded-2xl bg-[#0F1117] border border-[#4F55FF]/30 space-y-4"
              >
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] text-zinc-400">Task Name *</label>
                    <input
                      type="text"
                      value={taskName}
                      onChange={(e) => setTaskName(e.target.value)}
                      placeholder="Daily AI Summary"
                      className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/[0.08] text-xs text-white"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] text-zinc-400">Task Type</label>
                    <select
                      value={taskType}
                      onChange={(e) => setTaskType(e.target.value as any)}
                      className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/[0.08] text-xs text-white"
                    >
                      <option value="reminder" className="bg-[#0F1117]">Reminder</option>
                      <option value="custom_report" className="bg-[#0F1117]">Periodic LLM Report</option>
                      <option value="research_summary" className="bg-[#0F1117]">Web Search Summary (External)</option>
                      <option value="website_check" className="bg-[#0F1117]">Website Status Check (External)</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] text-zinc-400">Interval (Minutes)</label>
                    <input
                      type="number"
                      min={1}
                      max={10080}
                      value={intervalMinutes}
                      onChange={(e) => setIntervalMinutes(parseInt(e.target.value || '60', 10))}
                      className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/[0.08] text-xs text-white"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] text-zinc-400">
                    {taskType === 'website_check' ? 'Target URL *' : 'Prompt / Reminder Message *'}
                  </label>
                  <input
                    type="text"
                    value={taskTarget}
                    onChange={(e) => setTaskTarget(e.target.value)}
                    placeholder={
                      taskType === 'website_check'
                        ? 'https://example.com'
                        : 'Summarize key engineering reminders...'
                    }
                    className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/[0.08] text-xs text-white"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={permissionGranted}
                      onChange={(e) => setPermissionGranted(e.target.checked)}
                    />
                    <span>Grant explicit permission for external web/search requests</span>
                  </label>

                  <button
                    type="submit"
                    disabled={creatingTask || !taskName.trim() || !taskTarget.trim()}
                    className="px-4 py-2 rounded-xl bg-[#4F55FF] hover:bg-[#5F65FF] disabled:opacity-40 text-white text-xs font-semibold"
                  >
                    {creatingTask ? 'Saving...' : 'Create Scheduled Task'}
                  </button>
                </div>
              </form>
            )}

            {/* Tasks List */}
            <div className="space-y-3">
              {tasks.length === 0 ? (
                <div className="p-12 rounded-2xl bg-[#0F1117] border border-white/[0.06] text-center text-xs text-zinc-500">
                  No scheduled tasks configured. Click &ldquo;New Task&rdquo; to automate reminders, checks, or periodic reports.
                </div>
              ) : (
                tasks.map(t => (
                  <div key={t.id} className="p-4 rounded-2xl bg-[#0F1117] border border-white/[0.07] space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-semibold text-white">{t.name}</span>
                          <span className="px-2 py-0.5 rounded bg-white/[0.06] text-[10px] font-mono text-zinc-300">
                            {t.task_type} · every {t.interval_minutes}m
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${
                              t.status === 'active'
                                ? 'bg-emerald-500/15 text-emerald-300'
                                : 'bg-zinc-500/15 text-zinc-400'
                            }`}
                          >
                            {t.status}
                          </span>
                          {t.permission_granted ? (
                            <span className="text-[10px] text-emerald-400 flex items-center gap-0.5">
                              <ShieldCheck className="w-3 h-3" /> Authorized
                            </span>
                          ) : (
                            <span className="text-[10px] text-amber-400 flex items-center gap-0.5">
                              <ShieldAlert className="w-3 h-3" /> Restricted
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-zinc-400 mt-1 truncate">{t.prompt_or_target}</p>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => handleToggleTaskPermission(t)}
                          className="px-2.5 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] text-[11px] text-zinc-300"
                          title="Toggle external permission"
                        >
                          {t.permission_granted ? 'Revoke Perm' : 'Authorize'}
                        </button>
                        <button
                          onClick={() => handleToggleTaskStatus(t)}
                          className="p-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] text-zinc-300"
                          title={t.status === 'active' ? 'Pause' : 'Resume'}
                        >
                          {t.status === 'active' ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                        </button>
                        <button
                          onClick={() => handleRunTaskNow(t.id)}
                          disabled={runningTaskId === t.id}
                          className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#4F55FF]/20 hover:bg-[#4F55FF]/35 text-[#8D99FF] text-[11px] font-medium"
                        >
                          {runningTaskId === t.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Play className="w-3 h-3" />}
                          <span>Run Now</span>
                        </button>
                        <button
                          onClick={() => handleInspectLogs(t.id)}
                          className="p-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] text-zinc-300"
                          title="Execution history"
                        >
                          <History className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => api.deleteScheduledTask(t.id).then(loadAll)}
                          className="p-1.5 rounded-lg bg-white/[0.04] hover:bg-rose-500/20 text-zinc-400 hover:text-rose-300"
                          title="Delete task"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {t.last_error && (
                      <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/25 text-[11px] text-rose-300">
                        Last Notice: {t.last_error}
                      </div>
                    )}

                    {inspectingTaskId === t.id && (
                      <div className="pt-3 border-t border-white/[0.06] space-y-2">
                        <div className="text-[11px] font-semibold text-zinc-300">
                          Execution Logs ({selectedTaskLogs.length})
                        </div>
                        {selectedTaskLogs.length === 0 ? (
                          <div className="text-[11px] text-zinc-500">No executions yet.</div>
                        ) : (
                          selectedTaskLogs.map(lg => (
                            <div key={lg.id} className="p-2.5 rounded-xl bg-black/40 border border-white/[0.05] text-[11px] space-y-1">
                              <div className="flex items-center justify-between">
                                <span className="flex items-center gap-1 font-mono">
                                  {lg.status === 'success' ? (
                                    <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                                  ) : (
                                    <XCircle className="w-3 h-3 text-rose-400" />
                                  )}
                                  {lg.status.toUpperCase()}
                                </span>
                                <span className="font-mono text-zinc-500">{lg.duration_ms}ms · {lg.created_at}</span>
                              </div>
                              <div className="text-zinc-300 whitespace-pre-wrap">
                                {lg.output_summary || lg.error_message}
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
