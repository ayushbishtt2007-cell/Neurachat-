import React, { useState, useEffect, useRef } from 'react';
import {
  Compass,
  Search,
  Globe,
  Sparkles,
  FileText,
  Download,
  Copy,
  Check,
  Trash2,
  ExternalLink,
  RefreshCw,
  Sliders,
  ChevronRight,
  Clock,
  Layers,
  BookOpen,
  ArrowRight,
  AlertCircle
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  ResearchReportSummary,
  ResearchReportDetail,
  ResearchProgressEvent,
  WebSearchResult,
  ModelInfo,
  ProjectWorkspace
} from '../types';
import { api, resolveApiUrl } from '../services/api';

interface DeepResearchViewProps {
  projects: ProjectWorkspace[];
  activeProjectId: string;
  models: ModelInfo[];
  activeModelId: string;
}

export const DeepResearchView: React.FC<DeepResearchViewProps> = ({
  projects,
  activeProjectId,
  models,
  activeModelId
}) => {
  const [topicInput, setTopicInput] = useState('');
  const [selectedModel, setSelectedModel] = useState(activeModelId || 'Qwen/Qwen2.5-0.5B-Instruct');
  const [selectedDepth, setSelectedDepth] = useState<'fast' | 'comprehensive'>('comprehensive');
  const [selectedProject, setSelectedProject] = useState(activeProjectId || 'proj_default');

  // Live Research Execution State
  const [isResearching, setIsResearching] = useState(false);
  const [currentStage, setCurrentStage] = useState<string>('idle');
  const [stageMessage, setStageMessage] = useState('');
  const [subtopics, setSubtopics] = useState<string[]>([]);
  const [discoveredSources, setDiscoveredSources] = useState<WebSearchResult[]>([]);
  const [activeQuery, setActiveQuery] = useState('');
  const [streamingReportText, setStreamingReportText] = useState('');
  const [progressPct, setProgressPct] = useState(0);

  // Completed Report State
  const [activeReport, setActiveReport] = useState<ResearchReportDetail | null>(null);
  const [isCopied, setIsCopied] = useState(false);

  // Past Reports Library
  const [savedReports, setSavedReports] = useState<ResearchReportSummary[]>([]);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);

  const abortRef = useRef<(() => void) | null>(null);

  const fetchSavedReports = async () => {
    try {
      const reps = await api.getResearchReports(selectedProject !== 'all' ? selectedProject : undefined);
      setSavedReports(reps);
    } catch (e) {
      console.error('Failed to load past research reports', e);
    }
  };

  useEffect(() => {
    fetchSavedReports();
  }, [selectedProject]);

  const handleStartResearch = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!topicInput.trim() || isResearching) return;

    setIsResearching(true);
    setCurrentStage('planning');
    setStageMessage('Initiating autonomous research planner...');
    setSubtopics([]);
    setDiscoveredSources([]);
    setActiveQuery('');
    setStreamingReportText('');
    setProgressPct(5);
    setActiveReport(null);

    const stopFn = api.streamDeepResearch(
      {
        topic: topicInput.trim(),
        project_id: selectedProject !== 'all' ? selectedProject : 'proj_default',
        model_id: selectedModel,
        depth: selectedDepth
      },
      {
        onProgress: (event: ResearchProgressEvent) => {
          setCurrentStage(event.stage);
          if (event.message) setStageMessage(event.message);
          if (event.subtopics) setSubtopics(event.subtopics);
          if (event.sources) setDiscoveredSources(event.sources);
          if (event.active_query) setActiveQuery(event.active_query);
          if (event.progress_pct !== undefined) setProgressPct(event.progress_pct);
        },
        onToken: (tok: string) => {
          setStreamingReportText(prev => prev + tok);
        },
        onComplete: (report: ResearchReportDetail) => {
          setIsResearching(false);
          setCurrentStage('completed');
          setActiveReport(report);
          fetchSavedReports();
        },
        onError: (err: any) => {
          setIsResearching(false);
          setCurrentStage('error');
          setStageMessage(err.message || 'Deep research investigation failed.');
        }
      }
    );

    abortRef.current = stopFn;
  };

  const handleStopResearch = () => {
    if (abortRef.current) {
      abortRef.current();
      abortRef.current = null;
    }
    setIsResearching(false);
    setCurrentStage('stopped');
  };

  const handleLoadReport = async (reportId: string) => {
    try {
      const full = await api.getResearchReport(reportId);
      setActiveReport(full);
      setStreamingReportText(full.report_markdown);
      setTopicInput(full.topic);
      setSubtopics(full.subtopics);
      setDiscoveredSources(full.sources);
      setCurrentStage('completed');
      setIsHistoryOpen(false);
    } catch (e: any) {
      alert(e.message || 'Failed to load report');
    }
  };

  const handleDeleteReport = async (reportId: string) => {
    if (!confirm('Are you sure you want to delete this research report?')) return;
    try {
      await api.deleteResearchReport(reportId);
      if (activeReport?.id === reportId) setActiveReport(null);
      await fetchSavedReports();
    } catch (e: any) {
      alert(e.message || 'Failed to delete report');
    }
  };

  const handleCopyMarkdown = () => {
    const textToCopy = activeReport?.report_markdown || streamingReportText;
    if (!textToCopy) return;
    navigator.clipboard.writeText(textToCopy);
    setIsCopied(true);
    setTimeout(() => setIsCopied(false), 2000);
  };

  const handleDownloadMarkdown = () => {
    const textToDownload = activeReport?.report_markdown || streamingReportText;
    if (!textToDownload) return;
    const blob = new Blob([textToDownload], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `research_report_${(activeReport?.topic || 'investigation').replace(/\s+/g, '_').toLowerCase()}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-6">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Header Bar */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-text-main flex items-center gap-2">
              <Compass className="w-5 h-5 text-teal-400" />
              <span>Deep Research Studio</span>
            </h2>
            <p className="text-xs text-text-muted mt-0.5">
              Autonomous multi-step internet investigation, web search decomposition, and structured report synthesis.
            </p>
          </div>

          <button
            onClick={() => setIsHistoryOpen(!isHistoryOpen)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/[0.08] hover:bg-white/[0.04] text-xs text-zinc-300 font-medium transition-colors"
          >
            <Clock className="w-4 h-4 text-teal-400" />
            <span>Research Archive ({savedReports.length})</span>
          </button>
        </div>

        {/* Saved Reports Drawer */}
        {isHistoryOpen && (
          <div className="p-4 rounded-xl border border-white/[0.08] bg-black/40 space-y-3">
            <div className="flex items-center justify-between border-b border-white/[0.06] pb-2">
              <span className="text-xs font-bold text-white flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-teal-400" />
                <span>Previously Generated Investigations</span>
              </span>
              <button
                onClick={() => setIsHistoryOpen(false)}
                className="text-zinc-500 hover:text-white text-xs"
              >
                Close
              </button>
            </div>

            {savedReports.length === 0 ? (
              <div className="text-xs text-zinc-500 py-3 text-center">No research reports saved yet.</div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {savedReports.map(rep => (
                  <div
                    key={rep.id}
                    className="p-3 rounded-lg border border-white/[0.06] bg-white/[0.02] hover:border-teal-500/30 transition-colors flex items-center justify-between gap-2"
                  >
                    <div className="truncate cursor-pointer flex-1" onClick={() => handleLoadReport(rep.id)}>
                      <div className="text-xs font-semibold text-text-main truncate">{rep.topic}</div>
                      <div className="text-[10px] text-text-muted flex items-center gap-2 mt-0.5">
                        <span>{rep.sources_count} sources</span>
                        <span>{new Date(rep.created_at).toLocaleDateString()}</span>
                      </div>
                    </div>

                    <button
                      onClick={() => handleDeleteReport(rep.id)}
                      title="Delete Report"
                      className="p-1 rounded hover:bg-red-500/10 text-zinc-500 hover:text-red-400 transition-colors shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Research Input & Controls Panel */}
        <div className="p-5 rounded-2xl border border-white/[0.08] bg-white/[0.02] space-y-4">
          <form onSubmit={handleStartResearch} className="space-y-4">
            <div className="relative">
              <Compass className="w-4 h-4 text-teal-400 absolute left-3.5 top-3.5" />
              <input
                type="text"
                required
                value={topicInput}
                onChange={e => setTopicInput(e.target.value)}
                placeholder="What complex topic, technology, or question do you want thoroughly investigated?"
                className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-black/30 border border-white/[0.1] text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-teal-400"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1 font-medium">Model Engine</label>
                <select
                  value={selectedModel}
                  onChange={e => setSelectedModel(e.target.value)}
                  className="w-full bg-black/30 border border-white/[0.1] rounded-lg px-2.5 py-1.5 text-white focus:outline-none focus:border-teal-400"
                >
                  {models.map(m => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.provider || 'local'})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] text-zinc-400 mb-1 font-medium">Investigation Depth</label>
                <select
                  value={selectedDepth}
                  onChange={e => setSelectedDepth(e.target.value as any)}
                  className="w-full bg-black/30 border border-white/[0.1] rounded-lg px-2.5 py-1.5 text-white focus:outline-none focus:border-teal-400"
                >
                  <option value="comprehensive">Comprehensive (4 search queries, full thesis)</option>
                  <option value="fast">Fast Overview (2 search queries, rapid brief)</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] text-zinc-400 mb-1 font-medium">Workspace Context</label>
                <select
                  value={selectedProject}
                  onChange={e => setSelectedProject(e.target.value)}
                  className="w-full bg-black/30 border border-white/[0.1] rounded-lg px-2.5 py-1.5 text-white focus:outline-none focus:border-teal-400"
                >
                  <option value="all">Global (All Workspaces)</option>
                  {projects.map(p => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex items-center justify-between pt-1">
              <span className="text-[11px] text-zinc-500">
                Executes live web searches, corroborates cross-source claims, and outputs an executive synthesis.
              </span>

              {isResearching ? (
                <button
                  type="button"
                  onClick={handleStopResearch}
                  className="px-4 py-2 rounded-xl bg-red-500/20 hover:bg-red-500/30 text-red-300 text-xs font-semibold transition-colors flex items-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>Stop Investigation</span>
                </button>
              ) : (
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold shadow-sm transition-colors flex items-center gap-1.5"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Start Deep Research</span>
                </button>
              )}
            </div>
          </form>
        </div>

        {/* Live Research Stage Progress Tracker */}
        {isResearching && (
          <div className="p-5 rounded-2xl border border-teal-500/20 bg-teal-500/[0.02] space-y-4">
            <div className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-2">
                <RefreshCw className="w-4 h-4 text-teal-400 animate-spin" />
                <span className="font-bold text-white capitalize">{currentStage} Phase</span>
                <span className="text-zinc-400">— {stageMessage}</span>
              </div>
              <span className="font-mono text-teal-400 font-bold">{progressPct}%</span>
            </div>

            {/* Progress Bar */}
            <div className="w-full h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
              <div
                className="h-full bg-teal-400 transition-all duration-300 rounded-full"
                style={{ width: `${progressPct}%` }}
              />
            </div>

            {/* Planned Subtopics */}
            {subtopics.length > 0 && (
              <div className="space-y-1.5 pt-1">
                <span className="text-[10px] font-semibold text-zinc-400 uppercase tracking-wider">
                  Investigative Search Angles:
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {subtopics.map((sub, i) => (
                    <span
                      key={i}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors ${
                        activeQuery === sub
                          ? 'border-teal-400/50 bg-teal-500/20 text-teal-200'
                          : 'border-white/[0.06] bg-black/20 text-zinc-400'
                      }`}
                    >
                      {sub}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Discovered Sources */}
            {discoveredSources.length > 0 && (
              <div className="space-y-1.5 pt-1">
                <span className="text-[10px] font-semibold text-zinc-400 uppercase tracking-wider">
                  Discovered Sources ({discoveredSources.length}):
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {discoveredSources.map((s, idx) => (
                    <a
                      key={idx}
                      href={s.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2 py-0.5 rounded-md bg-white/[0.04] hover:bg-white/[0.08] text-teal-300 text-[10px] flex items-center gap-1 border border-white/[0.06]"
                    >
                      <Globe className="w-2.5 h-2.5 text-zinc-400" />
                      <span>{s.domain}</span>
                    </a>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Synthesized Research Report Viewer */}
        {(activeReport || streamingReportText) && (
          <div className="p-6 rounded-2xl border border-white/[0.08] bg-white/[0.02] space-y-4">
            <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-teal-400" />
                <h3 className="text-sm font-bold text-white">Synthesized Research Report</h3>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={handleCopyMarkdown}
                  className="p-1.5 rounded-lg border border-white/[0.08] hover:bg-white/[0.04] text-zinc-300 hover:text-white text-xs flex items-center gap-1 transition-colors"
                >
                  {isCopied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{isCopied ? 'Copied' : 'Copy Report'}</span>
                </button>

                <button
                  onClick={handleDownloadMarkdown}
                  className="p-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] text-zinc-300 hover:text-white text-xs flex items-center gap-1 transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download .md</span>
                </button>

                {activeReport?.id && (
                  <>
                    <a
                      href={resolveApiUrl(`/api/search/reports/${encodeURIComponent(activeReport.id)}/export?format=pdf`)}
                      className="p-1.5 rounded-lg bg-teal-500/15 hover:bg-teal-500/25 border border-teal-500/30 text-teal-300 text-xs flex items-center gap-1 transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>PDF</span>
                    </a>
                    <a
                      href={resolveApiUrl(`/api/search/reports/${encodeURIComponent(activeReport.id)}/export?format=docx`)}
                      className="p-1.5 rounded-lg bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/30 text-indigo-300 text-xs flex items-center gap-1 transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>DOCX</span>
                    </a>
                  </>
                )}
              </div>
            </div>

            {/* Markdown Report Body */}
            <div className="prose prose-invert max-w-none text-xs text-text-muted leading-relaxed space-y-3 font-sans">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>
                {activeReport?.report_markdown || streamingReportText}
              </ReactMarkdown>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
