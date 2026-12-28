import React, { useState, useEffect, useRef } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Bot,
  Play,
  Square,
  Sparkles,
  CheckCircle2,
  XCircle,
  Loader2,
  Clock,
  Wrench,
  ShieldAlert,
  Copy,
  Check,
  Download,
  History,
  Trash2,
  GitBranch,
  ChevronDown,
  ChevronRight,
  Compass,
  Code2,
  Calculator,
  FileText,
  BarChart3,
  PenTool,
  GraduationCap,
  Globe,
  Terminal,
  ListTodo
} from 'lucide-react';
import { api } from '../services/api';
import {
  AgentSpecInfo,
  AgentPlanStep,
  AgentStepResult,
  AgentRunSummary,
  ModelInfo
} from '../types';

interface AgentsViewProps {
  activeProjectId: string;
  models: ModelInfo[];
  activeModelId: string;
}

const AGENT_ICONS: Record<string, React.ReactNode> = {
  planning: <ListTodo className="w-4 h-4 text-indigo-400" />,
  research: <Compass className="w-4 h-4 text-teal-400" />,
  web: <Globe className="w-4 h-4 text-cyan-400" />,
  document: <FileText className="w-4 h-4 text-purple-400" />,
  coding: <Code2 className="w-4 h-4 text-blue-400" />,
  mathematics: <Calculator className="w-4 h-4 text-amber-400" />,
  data_analyst: <BarChart3 className="w-4 h-4 text-emerald-400" />,
  writing: <PenTool className="w-4 h-4 text-pink-400" />,
  learning: <GraduationCap className="w-4 h-4 text-violet-400" />,
  system: <Terminal className="w-4 h-4 text-zinc-300" />
};

export const AgentsView: React.FC<AgentsViewProps> = ({
  activeProjectId,
  models,
  activeModelId
}) => {
  const [agents, setAgents] = useState<AgentSpecInfo[]>([]);
  const [runsHistory, setRunsHistory] = useState<AgentRunSummary[]>([]);
  const [selectedAgentIds, setSelectedAgentIds] = useState<string[]>([]);
  const [goal, setGoal] = useState('');
  const [selectedModel, setSelectedModel] = useState(activeModelId || 'Qwen/Qwen2.5-0.5B-Instruct');
  const [autoApproveTools, setAutoApproveTools] = useState(false);

  // Live Orchestration State
  const [isRunning, setIsRunning] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [plannedSteps, setPlannedSteps] = useState<AgentPlanStep[]>([]);
  const [stepResults, setStepResults] = useState<Record<string, AgentStepResult>>({});
  const [activeAgentId, setActiveAgentId] = useState<string | null>(null);
  const [finalOutput, setFinalOutput] = useState('');
  const [totalLatencyMs, setTotalLatencyMs] = useState<number | null>(null);
  const [expandedSteps, setExpandedSteps] = useState<Record<string, boolean>>({});
  const [copiedOutput, setCopiedOutput] = useState(false);
  const [showHistory, setShowHistory] = useState(false);

  const abortRef = useRef<(() => void) | null>(null);

  const loadData = async () => {
    try {
      const [agentsRes, runsRes] = await Promise.all([
        api.getAgents(),
        api.getAgentRuns(activeProjectId)
      ]);
      setAgents(agentsRes.agents || []);
      setRunsHistory(runsRes.runs || []);
    } catch (e) {
      console.error('Failed to load agents dashboard:', e);
    }
  };

  useEffect(() => {
    loadData();
    return () => {
      if (abortRef.current) abortRef.current();
    };
  }, [activeProjectId]);

  const toggleAgentSelection = (id: string) => {
    if (isRunning) return;
    setSelectedAgentIds(prev =>
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id].slice(0, 4)
    );
  };

  const handlePreviewPlan = async () => {
    if (!goal.trim()) return;
    try {
      const res = await api.previewAgentPlan({
        goal: goal.trim(),
        project_id: activeProjectId,
        selected_agents: selectedAgentIds.length > 0 ? selectedAgentIds : undefined
      });
      setPlannedSteps(res.plan || []);
      setStepResults({});
      setFinalOutput('');
      setTotalLatencyMs(null);
      setStatusMessage(`Planned ${res.steps_count}-agent workflow ready to execute.`);
    } catch (e: any) {
      setStatusMessage(`Planning error: ${e.message}`);
    }
  };

  const handleLaunchAgents = () => {
    if (!goal.trim() || isRunning) return;

    setIsRunning(true);
    setPlannedSteps([]);
    setStepResults({});
    setActiveAgentId(null);
    setFinalOutput('');
    setTotalLatencyMs(null);
    setStatusMessage('Initializing Central AI Agent Orchestrator...');

    const cancel = api.streamAgentRun(
      {
        goal: goal.trim(),
        project_id: activeProjectId,
        model_id: selectedModel,
        selected_agents: selectedAgentIds.length > 0 ? selectedAgentIds : undefined,
        auto_approve_tools: autoApproveTools
      },
      {
        onEvent: (evt) => {
          if (evt.stage === 'plan' && evt.plan) {
            setPlannedSteps(evt.plan);
            setStatusMessage(`Workflow planned: ${evt.plan.map(p => p.agent_name).join(' → ')}`);
          } else if (evt.stage === 'step_start' && evt.step) {
            setActiveAgentId(evt.step.agent_id);
            setStatusMessage(`Running Step ${evt.step.step_index}: ${evt.step.agent_name}...`);
          } else if (evt.stage === 'step_complete' && evt.result) {
            const res = evt.result;
            setStepResults(prev => ({ ...prev, [res.agent_id]: res }));
            setExpandedSteps(prev => ({ ...prev, [res.agent_id]: true }));
            setActiveAgentId(null);
          } else if (evt.stage === 'synthesizing') {
            setStatusMessage(evt.message || 'Synthesizing final multi-agent deliverable...');
          } else if (evt.stage === 'completed') {
            setIsRunning(false);
            setActiveAgentId(null);
            setFinalOutput(evt.final_output || '');
            setTotalLatencyMs(evt.total_latency_ms || null);
            setStatusMessage(`Orchestration ${evt.status || 'completed'} cleanly.`);
            abortRef.current = null;
            api.getAgentRuns(activeProjectId).then(r => setRunsHistory(r.runs || [])).catch(() => {});
          } else if (evt.stage === 'error') {
            setIsRunning(false);
            setActiveAgentId(null);
            setStatusMessage(`Error: ${evt.message || 'Orchestration failed.'}`);
            abortRef.current = null;
          }
        },
        onError: (err) => {
          setIsRunning(false);
          setActiveAgentId(null);
          setStatusMessage(`Connection error: ${err.message || 'Stream aborted.'}`);
          abortRef.current = null;
        }
      }
    );

    abortRef.current = cancel;
  };

  const handleStop = () => {
    if (abortRef.current) {
      abortRef.current();
      abortRef.current = null;
    }
    setIsRunning(false);
    setActiveAgentId(null);
    setStatusMessage('Orchestration stopped by user.');
  };

  const handleLoadRun = async (runId: string) => {
    try {
      const detail = await api.getAgentRun(runId);
      setGoal(detail.goal);
      setPlannedSteps(
        detail.steps.map(s => ({
          step_index: s.step_index,
          agent_id: s.agent_id,
          agent_name: s.agent_name,
          role: '',
          task: s.task
        }))
      );
      const map: Record<string, AgentStepResult> = {};
      const exp: Record<string, boolean> = {};
      detail.steps.forEach(s => {
        map[s.agent_id] = s;
        exp[s.agent_id] = true;
      });
      setStepResults(map);
      setExpandedSteps(exp);
      setFinalOutput(detail.final_output);
      setTotalLatencyMs(detail.total_latency_ms);
      setStatusMessage(`Loaded historical run (${detail.status})`);
      setShowHistory(false);
    } catch (e) {
      console.error('Failed to load agent run:', e);
    }
  };

  const handleDeleteRun = async (e: React.MouseEvent, runId: string) => {
    e.stopPropagation();
    try {
      await api.deleteAgentRun(runId);
      setRunsHistory(prev => prev.filter(r => r.id !== runId));
    } catch (err) {
      console.error('Failed to delete run:', err);
    }
  };

  const copyDeliverable = () => {
    if (!finalOutput) return;
    navigator.clipboard.writeText(finalOutput);
    setCopiedOutput(true);
    setTimeout(() => setCopiedOutput(false), 1800);
  };

  const downloadDeliverable = () => {
    if (!finalOutput) return;
    const blob = new Blob([`# Multi-Agent Deliverable\n\n**Goal:** ${goal}\n\n---\n\n${finalOutput}`], {
      type: 'text/markdown'
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `neurachat-agent-report-${Date.now()}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const getAgentRuntimeState = (agentId: string) => {
    if (activeAgentId === agentId) return 'running';
    if (stepResults[agentId]) return stepResults[agentId].status;
    if (plannedSteps.some(p => p.agent_id === agentId)) return 'queued';
    return 'idle';
  };

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden bg-[#090A0D] text-zinc-100">
      {/* Header */}
      <header className="px-6 py-4 border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-4 bg-[#0B0C10]">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-[#4F55FF]/15 border border-[#4F55FF]/30 flex items-center justify-center">
            <Bot className="w-5 h-5 text-[#7A88FF]" />
          </div>
          <div>
            <h1 className="text-base font-semibold text-white tracking-tight">
              AI Agent Orchestrator
            </h1>
            <p className="text-xs text-zinc-400">
              10 specialized collaborative agents with tool verification, loop limits, and live execution tracking
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <select
            value={selectedModel}
            onChange={(e) => setSelectedModel(e.target.value)}
            disabled={isRunning}
            className="px-3 py-1.5 rounded-xl bg-white/[0.04] border border-white/[0.08] text-xs text-zinc-200 focus:outline-none focus:border-[#7A88FF]"
          >
            {models.length > 0 ? (
              models.map(m => (
                <option key={m.id} value={m.id} className="bg-[#0F1117]">
                  {m.short_name || m.name}
                </option>
              ))
            ) : (
              <option value="Qwen/Qwen2.5-0.5B-Instruct">Qwen 2.5 (0.5B Instruct)</option>
            )}
          </select>

          <button
            onClick={() => setShowHistory(!showHistory)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium transition-colors ${
              showHistory
                ? 'bg-[#4F55FF]/20 border-[#4F55FF]/40 text-[#8D99FF]'
                : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/[0.08] text-zinc-300'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>History ({runsHistory.length})</span>
          </button>
        </div>
      </header>

      {/* Main Scrollable Workspace */}
      <div className="flex-1 overflow-hidden flex">
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Goal Command Bar */}
          <div className="p-5 rounded-2xl bg-[#0F1117] border border-white/[0.07] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-zinc-200 flex items-center gap-2">
                <Sparkles className="w-3.5 h-3.5 text-[#7A88FF]" />
                <span>Multi-Agent Mission Goal</span>
              </div>
              <label className="flex items-center gap-2 text-[11px] text-zinc-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoApproveTools}
                  onChange={(e) => setAutoApproveTools(e.target.checked)}
                  className="rounded border-zinc-700 bg-black/40 text-[#4F55FF]"
                />
                <span>Allow System Agent MCP execution</span>
              </label>
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <input
                type="text"
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleLaunchAgents()}
                placeholder="e.g. Research cloud computing trends and create a 10-slide presentation outline..."
                className="flex-1 px-4 py-2.5 rounded-xl bg-black/40 border border-white/[0.08] text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-[#7A88FF]"
              />

              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={handlePreviewPlan}
                  disabled={!goal.trim() || isRunning}
                  className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] disabled:opacity-40 border border-white/[0.08] text-xs font-medium text-zinc-200"
                >
                  <GitBranch className="w-3.5 h-3.5 text-[#7A88FF]" />
                  <span>Preview Plan</span>
                </button>

                {isRunning ? (
                  <button
                    onClick={handleStop}
                    className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-xs font-semibold"
                  >
                    <Square className="w-3.5 h-3.5" />
                    <span>Stop</span>
                  </button>
                ) : (
                  <button
                    onClick={handleLaunchAgents}
                    disabled={!goal.trim()}
                    className="flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#4F55FF] hover:bg-[#5F65FF] disabled:opacity-40 text-white text-xs font-semibold shadow-lg shadow-[#4F55FF]/20"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>Run Agents</span>
                  </button>
                )}
              </div>
            </div>

            {/* Quick Example Prompts */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] text-zinc-500">Examples:</span>
              {[
                'Research cloud computing architectures and write an executive presentation outline',
                'Calculate sqrt(144) + 2^8 and explain modular arithmetic with practice questions',
                'Inspect active MCP tools and system time, then propose a workflow plan'
              ].map((ex, i) => (
                <button
                  key={i}
                  onClick={() => setGoal(ex)}
                  className="px-2.5 py-1 rounded-lg bg-white/[0.03] hover:bg-white/[0.07] border border-white/[0.05] text-[11px] text-zinc-400 hover:text-zinc-200 transition-colors text-left"
                >
                  {ex}
                </button>
              ))}
            </div>
          </div>

          {/* 10 Specialized Agents Bento Grid */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Specialized Agents ({agents.length}) ·{' '}
                <span className="text-[#7A88FF] normal-case font-normal">
                  {selectedAgentIds.length === 0
                    ? 'Auto-Orchestrate mode (click agents to pin up to 4 manually)'
                    : `${selectedAgentIds.length} pinned manually`}
                </span>
              </h2>
              {selectedAgentIds.length > 0 && (
                <button
                  onClick={() => setSelectedAgentIds([])}
                  className="text-[11px] text-zinc-400 hover:text-white"
                >
                  Reset to Auto
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
              {agents.map(ag => {
                const isPinned = selectedAgentIds.includes(ag.id);
                const runtimeState = getAgentRuntimeState(ag.id);
                return (
                  <button
                    key={ag.id}
                    onClick={() => toggleAgentSelection(ag.id)}
                    className={`text-left p-3 rounded-xl border transition-all relative ${
                      runtimeState === 'running'
                        ? 'bg-[#4F55FF]/15 border-[#4F55FF] shadow-md shadow-[#4F55FF]/20'
                        : isPinned
                        ? 'bg-[#4F55FF]/10 border-[#4F55FF]/50'
                        : 'bg-[#0F1117] hover:bg-white/[0.04] border-white/[0.06]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5 mb-1.5">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {AGENT_ICONS[ag.id] || <Bot className="w-4 h-4 text-[#7A88FF]" />}
                        <span className="text-xs font-semibold text-white truncate">
                          {ag.name.replace(' Agent', '')}
                        </span>
                      </div>
                      {runtimeState === 'running' && (
                        <Loader2 className="w-3.5 h-3.5 text-[#7A88FF] animate-spin shrink-0" />
                      )}
                      {runtimeState === 'completed' && (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      )}
                      {runtimeState === 'failed' && (
                        <XCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                      )}
                      {runtimeState === 'awaiting_approval' && (
                        <ShieldAlert className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      )}
                      {runtimeState === 'idle' && isPinned && (
                        <span className="w-2 h-2 rounded-full bg-[#7A88FF] shrink-0" />
                      )}
                    </div>
                    <div className="text-[10px] text-zinc-400 line-clamp-2 leading-snug">
                      {ag.role}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Live Execution Status Banner */}
          {statusMessage && (
            <div className="px-4 py-2.5 rounded-xl bg-white/[0.03] border border-white/[0.06] flex items-center justify-between text-xs">
              <div className="flex items-center gap-2 text-zinc-200">
                {isRunning ? (
                  <Loader2 className="w-3.5 h-3.5 text-[#7A88FF] animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                )}
                <span>{statusMessage}</span>
              </div>
              {totalLatencyMs !== null && (
                <span className="flex items-center gap-1 font-mono text-[11px] text-zinc-400">
                  <Clock className="w-3 h-3" /> {(totalLatencyMs / 1000).toFixed(2)}s
                </span>
              )}
            </div>
          )}

          {/* Planned & Executed Steps Pipeline */}
          {plannedSteps.length > 0 && (
            <div className="space-y-3">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Execution Pipeline Trace ({plannedSteps.length} steps)
              </h2>

              <div className="space-y-2.5">
                {plannedSteps.map(step => {
                  const res = stepResults[step.agent_id];
                  const isActive = activeAgentId === step.agent_id;
                  const isExpanded = expandedSteps[step.agent_id];

                  return (
                    <div
                      key={step.agent_id}
                      className={`rounded-2xl border overflow-hidden transition-all ${
                        isActive
                          ? 'bg-[#4F55FF]/10 border-[#4F55FF]/40'
                          : 'bg-[#0F1117] border-white/[0.06]'
                      }`}
                    >
                      <div
                        onClick={() =>
                          res &&
                          setExpandedSteps(prev => ({ ...prev, [step.agent_id]: !prev[step.agent_id] }))
                        }
                        className="p-4 flex items-center justify-between gap-3 cursor-pointer hover:bg-white/[0.02]"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-7 h-7 rounded-lg bg-white/[0.05] flex items-center justify-center text-xs font-mono text-zinc-300 shrink-0">
                            {step.step_index}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs font-semibold text-white">
                                {step.agent_name}
                              </span>
                              {res && res.tools_used.length > 0 && (
                                <div className="flex items-center gap-1">
                                  {res.tools_used.map((tu, idx) => (
                                    <span
                                      key={idx}
                                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-teal-500/10 border border-teal-500/25 text-[10px] font-mono text-teal-300"
                                    >
                                      <Wrench className="w-2.5 h-2.5" /> {tu.tool_name}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                            <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                              {step.task}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2.5 shrink-0">
                          {res ? (
                            <>
                              <span className="text-[11px] font-mono text-zinc-500">
                                {(res.latency_ms / 1000).toFixed(2)}s
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-medium capitalize ${
                                  res.status === 'completed'
                                    ? 'bg-emerald-500/15 text-emerald-300'
                                    : res.status === 'awaiting_approval'
                                    ? 'bg-amber-500/15 text-amber-300'
                                    : 'bg-rose-500/15 text-rose-300'
                                }`}
                              >
                                {res.status.replace('_', ' ')}
                              </span>
                              {isExpanded ? (
                                <ChevronDown className="w-4 h-4 text-zinc-400" />
                              ) : (
                                <ChevronRight className="w-4 h-4 text-zinc-400" />
                              )}
                            </>
                          ) : isActive ? (
                            <span className="flex items-center gap-1.5 text-[11px] text-[#7A88FF]">
                              <Loader2 className="w-3.5 h-3.5 animate-spin" /> Running
                            </span>
                          ) : (
                            <span className="text-[11px] text-zinc-500">Queued</span>
                          )}
                        </div>
                      </div>

                      {res && isExpanded && (
                        <div className="px-4 pb-4 pt-2 border-t border-white/[0.05] text-xs text-zinc-300 prose prose-invert prose-sm max-w-none">
                          <ReactMarkdown remarkPlugins={[remarkGfm]}>{res.output}</ReactMarkdown>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Final Deliverable Panel */}
          {finalOutput && (
            <div className="p-6 rounded-2xl bg-[#0F1117] border border-[#4F55FF]/30 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-white/[0.06]">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  <h2 className="text-sm font-semibold text-white">
                    Synthesized Multi-Agent Deliverable
                  </h2>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={copyDeliverable}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-[11px] text-zinc-300"
                  >
                    {copiedOutput ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedOutput ? 'Copied' : 'Copy'}</span>
                  </button>
                  <button
                    onClick={downloadDeliverable}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-[11px] text-zinc-300"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export .md</span>
                  </button>
                </div>
              </div>

              <div className="prose prose-invert prose-sm max-w-none text-zinc-200 leading-relaxed">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{finalOutput}</ReactMarkdown>
              </div>
            </div>
          )}
        </div>

        {/* History Drawer */}
        {showHistory && (
          <aside className="w-80 border-l border-white/[0.06] bg-[#0B0C10] flex flex-col overflow-hidden">
            <div className="px-4 py-3 border-b border-white/[0.06] flex items-center justify-between">
              <span className="text-xs font-semibold text-zinc-200">Past Agent Runs</span>
              <button onClick={() => setShowHistory(false)} className="text-xs text-zinc-500 hover:text-white">
                Close
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-3 space-y-2">
              {runsHistory.length === 0 ? (
                <div className="text-center py-12 text-xs text-zinc-500">No agent runs recorded yet.</div>
              ) : (
                runsHistory.map(run => (
                  <div
                    key={run.id}
                    onClick={() => handleLoadRun(run.id)}
                    className="p-3 rounded-xl bg-white/[0.02] hover:bg-white/[0.05] border border-white/[0.05] cursor-pointer space-y-1.5 group"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-medium text-zinc-200 line-clamp-2">
                        {run.goal}
                      </span>
                      <button
                        onClick={(e) => handleDeleteRun(e, run.id)}
                        className="opacity-0 group-hover:opacity-100 p-1 text-zinc-500 hover:text-rose-400"
                        title="Delete run"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="flex items-center justify-between text-[10px] text-zinc-500 font-mono">
                      <span>{run.selected_agents.join(' → ')}</span>
                      <span>{(run.total_latency_ms / 1000).toFixed(1)}s</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
};
