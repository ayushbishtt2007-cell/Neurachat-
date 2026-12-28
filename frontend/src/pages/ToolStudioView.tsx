import React, { useState, useEffect, useMemo } from 'react';
import {
  Wrench,
  Plug,
  ShieldCheck,
  ShieldAlert,
  Play,
  RefreshCw,
  Trash2,
  Plus,
  CheckCircle2,
  XCircle,
  Clock,
  Terminal,
  Globe,
  Cpu,
  History,
  Code2,
  ChevronDown,
  ChevronRight,
  Lock,
  Loader2,
  Search
} from 'lucide-react';
import { api } from '../services/api';
import { ToolInfo, MCPServerInfo, ToolAuditLogItem, ToolExecutionResponse } from '../types';

export const ToolStudioView: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'tools' | 'mcp' | 'logs'>('tools');

  // Data State
  const [tools, setTools] = useState<ToolInfo[]>([]);
  const [servers, setServers] = useState<MCPServerInfo[]>([]);
  const [logs, setLogs] = useState<ToolAuditLogItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Tools Runner State
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [selectedTool, setSelectedTool] = useState<ToolInfo | null>(null);
  const [formParams, setFormParams] = useState<Record<string, any>>({});
  const [rawJsonMode, setRawJsonMode] = useState(false);
  const [rawJsonText, setRawJsonText] = useState('{}');
  const [runningTool, setRunningTool] = useState(false);
  const [execResult, setExecResult] = useState<ToolExecutionResponse | null>(null);
  const [pendingApproval, setPendingApproval] = useState<{ name: string; params: Record<string, any> } | null>(null);

  // MCP Add Form State
  const [showAddMCP, setShowAddMCP] = useState(false);
  const [mcpName, setMcpName] = useState('');
  const [mcpTransport, setMcpTransport] = useState<'stdio' | 'sse'>('stdio');
  const [mcpCommand, setMcpCommand] = useState('python');
  const [mcpArgs, setMcpArgs] = useState('');
  const [mcpEnv, setMcpEnv] = useState('{}');
  const [mcpUrl, setMcpUrl] = useState('');
  const [mcpSubmitting, setMcpSubmitting] = useState(false);
  const [syncingServerId, setSyncingServerId] = useState<string | null>(null);
  const [expandedServerId, setExpandedServerId] = useState<string | null>(null);
  const [mcpError, setMcpError] = useState<string | null>(null);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [toolsRes, mcpRes, logsRes] = await Promise.all([
        api.getTools(),
        api.getMCPServers(),
        api.getToolLogs(50)
      ]);
      setTools(toolsRes.tools || []);
      setServers(mcpRes.servers || []);
      setLogs(logsRes.logs || []);

      if (!selectedTool && toolsRes.tools && toolsRes.tools.length > 0) {
        selectToolForRun(toolsRes.tools[0]);
      } else if (selectedTool) {
        const updated = (toolsRes.tools || []).find(t => t.name === selectedTool.name);
        if (updated) setSelectedTool(updated);
      }
    } catch (e) {
      console.error('Failed to load Tool Studio state:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const selectToolForRun = (tool: ToolInfo) => {
    setSelectedTool(tool);
    setExecResult(null);
    setPendingApproval(null);

    const defaults: Record<string, any> = {};
    const props = tool.parameters_schema?.properties || {};
    Object.entries(props).forEach(([key, spec]) => {
      if (spec.default !== undefined) {
        defaults[key] = spec.default;
      } else if (spec.enum && spec.enum.length > 0) {
        defaults[key] = spec.enum[0];
      } else if (tool.name === 'calculator' && key === 'expression') {
        defaults[key] = 'sqrt(144) + 2^5';
      } else if (tool.name === 'python_sandbox' && key === 'code') {
        defaults[key] = 'import math\nprimes = [n for n in range(2, 30) if all(n % d != 0 for d in range(2, int(math.sqrt(n))+1))]\nprint("Primes:", primes)';
      } else if (tool.name === 'web_scraper' && key === 'url') {
        defaults[key] = 'https://example.com';
      } else if (spec.type === 'integer' || spec.type === 'number') {
        defaults[key] = 3;
      } else {
        defaults[key] = '';
      }
    });

    setFormParams(defaults);
    setRawJsonText(JSON.stringify(defaults, null, 2));
  };

  const categories = useMemo(() => {
    const cats = new Set<string>(['all']);
    tools.forEach(t => cats.add(t.category || 'utility'));
    return Array.from(cats);
  }, [tools]);

  const filteredTools = useMemo(() => {
    return tools.filter(t => {
      const matchesCat = categoryFilter === 'all' || t.category === categoryFilter;
      const q = searchQuery.trim().toLowerCase();
      const matchesQuery =
        !q ||
        t.name.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q);
      return matchesCat && matchesQuery;
    });
  }, [tools, categoryFilter, searchQuery]);

  const handleRunTool = async (overrideApproved?: boolean) => {
    if (!selectedTool) return;

    let paramsToSend = formParams;
    if (rawJsonMode) {
      try {
        paramsToSend = JSON.parse(rawJsonText);
      } catch (e: any) {
        setExecResult({
          status: 'error',
          tool_name: selectedTool.name,
          error: `Invalid JSON input: ${e.message}`
        });
        return;
      }
    }

    // Enforce approval prompt for approval-required tools unless confirmed
    const isApproved = overrideApproved === true ? true : !selectedTool.requires_approval;
    if (!isApproved && !overrideApproved) {
      setPendingApproval({ name: selectedTool.name, params: paramsToSend });
      return;
    }

    setPendingApproval(null);
    setRunningTool(true);
    try {
      const res = await api.executeTool(selectedTool.name, paramsToSend, true);
      setExecResult(res);
      const logsRes = await api.getToolLogs(50);
      setLogs(logsRes.logs || []);
    } catch (e: any) {
      setExecResult({
        status: 'error',
        tool_name: selectedTool.name,
        error: e.message || 'Tool execution failed.'
      });
    } finally {
      setRunningTool(false);
    }
  };

  const handleAddMCPServer = async (e: React.FormEvent) => {
    e.preventDefault();
    setMcpError(null);
    if (!mcpName.trim()) {
      setMcpError('Server name is required.');
      return;
    }

    let parsedArgs: string[] = [];
    if (mcpArgs.trim()) {
      if (mcpArgs.trim().startsWith('[')) {
        try {
          parsedArgs = JSON.parse(mcpArgs.trim());
        } catch {
          setMcpError('Invalid JSON array in Arguments.');
          return;
        }
      } else {
        parsedArgs = mcpArgs.trim().split(/\s+/);
      }
    }

    let parsedEnv: Record<string, string> = {};
    if (mcpEnv.trim()) {
      try {
        parsedEnv = JSON.parse(mcpEnv.trim());
      } catch {
        setMcpError('Invalid JSON object in Environment Variables.');
        return;
      }
    }

    setMcpSubmitting(true);
    try {
      await api.createMCPServer({
        name: mcpName.trim(),
        transport_type: mcpTransport,
        command: mcpTransport === 'stdio' ? mcpCommand.trim() : '',
        args: mcpTransport === 'stdio' ? parsedArgs : [],
        env: parsedEnv,
        url: mcpTransport === 'sse' ? mcpUrl.trim() : '',
        enabled: true
      });
      setShowAddMCP(false);
      setMcpName('');
      setMcpArgs('');
      setMcpUrl('');
      await loadAll();
    } catch (err: any) {
      setMcpError(err.message || 'Failed to add MCP server.');
    } finally {
      setMcpSubmitting(false);
    }
  };

  const handleSyncServer = async (serverId: string) => {
    setSyncingServerId(serverId);
    try {
      await api.syncMCPServer(serverId);
      await loadAll();
      setExpandedServerId(serverId);
    } catch (err) {
      console.error('Sync failed:', err);
    } finally {
      setSyncingServerId(null);
    }
  };

  const handleToggleServer = async (server: MCPServerInfo) => {
    try {
      await api.toggleMCPServer(server.id, !server.enabled);
      await loadAll();
    } catch (err) {
      console.error('Toggle failed:', err);
    }
  };

  const handleDeleteServer = async (serverId: string) => {
    if (!confirm('Remove this MCP server and unregister its tools?')) return;
    try {
      await api.deleteMCPServer(serverId);
      await loadAll();
    } catch (err) {
      console.error('Delete failed:', err);
    }
  };

  const handleClearLogs = async () => {
    try {
      await api.clearToolLogs();
      setLogs([]);
    } catch (err) {
      console.error('Failed to clear logs:', err);
    }
  };

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden bg-[#090A0D] text-zinc-100">
      {/* Header */}
      <header className="px-6 py-4 border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-4 bg-[#0B0C10]">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-[#4F55FF]/15 border border-[#4F55FF]/30 flex items-center justify-center">
            <Wrench className="w-5 h-5 text-[#7A88FF]" />
          </div>
          <div>
            <h1 className="text-base font-semibold text-white tracking-tight">
              NeuraTools & MCP Connections
            </h1>
            <p className="text-xs text-zinc-400">
              Sandboxed built-in tools, Model Context Protocol (MCP) servers, and execution audit trails
            </p>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-2">
          <div className="flex items-center bg-white/[0.04] p-1 rounded-xl border border-white/[0.06]">
            <button
              onClick={() => setActiveTab('tools')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                activeTab === 'tools'
                  ? 'bg-[#4F55FF] text-white shadow-sm'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Cpu className="w-3.5 h-3.5" />
              <span>Tools ({tools.length})</span>
            </button>
            <button
              onClick={() => setActiveTab('mcp')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                activeTab === 'mcp'
                  ? 'bg-[#4F55FF] text-white shadow-sm'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Plug className="w-3.5 h-3.5" />
              <span>MCP Servers ({servers.length})</span>
            </button>
            <button
              onClick={() => setActiveTab('logs')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                activeTab === 'logs'
                  ? 'bg-[#4F55FF] text-white shadow-sm'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span>Audit Logs ({logs.length})</span>
            </button>
          </div>

          <button
            onClick={loadAll}
            disabled={loading}
            className="p-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] text-zinc-400 hover:text-white transition-colors"
            title="Refresh tools & servers"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </header>

      {/* Main Content */}
      <div className="flex-1 overflow-hidden p-6">
        {activeTab === 'tools' && (
          <div className="h-full grid grid-cols-1 lg:grid-cols-12 gap-5 overflow-hidden">
            {/* Left Column: Tool Catalog */}
            <div className="lg:col-span-5 flex flex-col bg-[#0F1117] border border-white/[0.06] rounded-2xl overflow-hidden">
              <div className="p-4 border-b border-white/[0.06] space-y-3">
                <div className="relative flex items-center">
                  <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search built-in or MCP tools..."
                    className="w-full pl-9 pr-3 py-2 bg-black/30 border border-white/[0.07] rounded-xl text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-[#7A88FF]/50"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {categories.map(cat => (
                    <button
                      key={cat}
                      onClick={() => setCategoryFilter(cat)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-medium capitalize transition-colors ${
                        categoryFilter === cat
                          ? 'bg-[#7A88FF]/20 text-[#7A88FF] border border-[#7A88FF]/30'
                          : 'bg-white/[0.03] text-zinc-400 hover:text-zinc-200 border border-white/[0.05]'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-3 space-y-2">
                {filteredTools.length === 0 ? (
                  <div className="text-center py-12 text-zinc-500 text-xs">
                    No matching tools found.
                  </div>
                ) : (
                  filteredTools.map(tool => {
                    const isSelected = selectedTool?.name === tool.name;
                    return (
                      <button
                        key={tool.name}
                        onClick={() => selectToolForRun(tool)}
                        className={`w-full text-left p-3.5 rounded-xl border transition-all ${
                          isSelected
                            ? 'bg-[#4F55FF]/12 border-[#4F55FF]/40 shadow-sm'
                            : 'bg-white/[0.02] hover:bg-white/[0.04] border-white/[0.05]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-mono text-xs font-semibold text-white truncate">
                              {tool.name}
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-medium uppercase ${
                                tool.source === 'mcp'
                                  ? 'bg-teal-500/15 text-teal-300 border border-teal-500/30'
                                  : 'bg-indigo-500/15 text-indigo-300 border border-indigo-500/30'
                              }`}
                            >
                              {tool.source}
                            </span>
                          </div>
                          {tool.requires_approval ? (
                            <span
                              className="flex items-center gap-1 text-[10px] text-amber-400 shrink-0"
                              title="Requires explicit human approval"
                            >
                              <Lock className="w-3 h-3" /> Approval
                            </span>
                          ) : (
                            <span
                              className="flex items-center gap-1 text-[10px] text-emerald-400 shrink-0"
                              title="Sandboxed safe execution"
                            >
                              <ShieldCheck className="w-3 h-3" /> Safe
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-zinc-400 line-clamp-2 leading-relaxed">
                          {tool.description}
                        </p>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {/* Right Column: Interactive Execution Sandbox */}
            <div className="lg:col-span-7 flex flex-col bg-[#0F1117] border border-white/[0.06] rounded-2xl overflow-hidden">
              {selectedTool ? (
                <div className="flex-1 flex flex-col overflow-y-auto p-5 space-y-5">
                  {/* Tool Title & Policy */}
                  <div className="flex items-start justify-between gap-4 pb-4 border-b border-white/[0.06]">
                    <div>
                      <div className="flex items-center gap-2.5">
                        <h2 className="font-mono text-base font-bold text-white">
                          {selectedTool.name}
                        </h2>
                        <span className="px-2 py-0.5 rounded-full text-[10px] bg-white/[0.06] text-zinc-300 capitalize">
                          {selectedTool.category}
                        </span>
                      </div>
                      <p className="text-xs text-zinc-400 mt-1.5 leading-relaxed">
                        {selectedTool.description}
                      </p>
                    </div>

                    <button
                      onClick={() => {
                        const nextMode = !rawJsonMode;
                        setRawJsonMode(nextMode);
                        if (nextMode) {
                          setRawJsonText(JSON.stringify(formParams, null, 2));
                        } else {
                          try {
                            setFormParams(JSON.parse(rawJsonText));
                          } catch {}
                        }
                      }}
                      className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-[11px] text-zinc-300 shrink-0"
                    >
                      <Code2 className="w-3.5 h-3.5 text-[#7A88FF]" />
                      <span>{rawJsonMode ? 'Form Mode' : 'JSON Mode'}</span>
                    </button>
                  </div>

                  {/* Parameter Inputs */}
                  <div className="space-y-3">
                    <div className="text-xs font-semibold text-zinc-300 uppercase tracking-wider">
                      Parameters
                    </div>

                    {rawJsonMode ? (
                      <textarea
                        value={rawJsonText}
                        onChange={(e) => setRawJsonText(e.target.value)}
                        rows={7}
                        spellCheck={false}
                        className="w-full p-3 rounded-xl bg-black/40 border border-white/[0.08] font-mono text-xs text-emerald-300 focus:outline-none focus:border-[#7A88FF]/50"
                      />
                    ) : (
                      <div className="space-y-3">
                        {Object.keys(selectedTool.parameters_schema?.properties || {}).length === 0 ? (
                          <div className="text-xs text-zinc-500 italic py-2">
                            This tool requires no input parameters.
                          </div>
                        ) : (
                          Object.entries(selectedTool.parameters_schema?.properties || {}).map(
                            ([key, spec]) => {
                              const isRequired = (selectedTool.parameters_schema?.required || []).includes(key);
                              const isMultiline = key === 'code' || key === 'text' || key === 'raw_json';

                              return (
                                <div key={key} className="space-y-1">
                                  <div className="flex items-center justify-between">
                                    <label className="text-xs font-medium text-zinc-200 font-mono">
                                      {key}
                                      {isRequired && <span className="text-rose-400 ml-1">*</span>}
                                    </label>
                                    <span className="text-[10px] text-zinc-500">
                                      {spec.type || 'string'}
                                    </span>
                                  </div>
                                  {spec.description && (
                                    <p className="text-[11px] text-zinc-500">{spec.description}</p>
                                  )}

                                  {spec.enum ? (
                                    <select
                                      value={formParams[key] ?? ''}
                                      onChange={(e) =>
                                        setFormParams(prev => ({ ...prev, [key]: e.target.value }))
                                      }
                                      className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/[0.08] text-xs text-white focus:outline-none focus:border-[#7A88FF]/50"
                                    >
                                      {spec.enum.map(opt => (
                                        <option key={opt} value={opt} className="bg-[#0F1117]">
                                          {opt}
                                        </option>
                                      ))}
                                    </select>
                                  ) : isMultiline ? (
                                    <textarea
                                      rows={5}
                                      value={formParams[key] ?? ''}
                                      onChange={(e) =>
                                        setFormParams(prev => ({ ...prev, [key]: e.target.value }))
                                      }
                                      spellCheck={false}
                                      className="w-full p-3 rounded-xl bg-black/40 border border-white/[0.08] font-mono text-xs text-zinc-100 focus:outline-none focus:border-[#7A88FF]/50"
                                    />
                                  ) : (
                                    <input
                                      type={spec.type === 'integer' || spec.type === 'number' ? 'number' : 'text'}
                                      value={formParams[key] ?? ''}
                                      onChange={(e) => {
                                        const val =
                                          spec.type === 'integer'
                                            ? parseInt(e.target.value || '0', 10)
                                            : spec.type === 'number'
                                            ? parseFloat(e.target.value || '0')
                                            : e.target.value;
                                        setFormParams(prev => ({ ...prev, [key]: val }));
                                      }}
                                      className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/[0.08] text-xs text-white focus:outline-none focus:border-[#7A88FF]/50"
                                    />
                                  )}
                                </div>
                              );
                            }
                          )
                        )}
                      </div>
                    )}
                  </div>

                  {/* Human-in-the-Loop Approval Gate */}
                  {pendingApproval && (
                    <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-3">
                      <div className="flex items-start gap-2.5">
                        <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                        <div className="text-xs text-amber-200 space-y-1">
                          <div className="font-semibold">Human-in-the-Loop Approval Required</div>
                          <p className="text-amber-300/80">
                            External MCP tool <span className="font-mono font-bold">{pendingApproval.name}</span> requires explicit confirmation before execution on your system.
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 justify-end">
                        <button
                          onClick={() => setPendingApproval(null)}
                          className="px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] text-xs text-zinc-300"
                        >
                          Cancel
                        </button>
                        <button
                          onClick={() => handleRunTool(true)}
                          className="px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-black font-semibold text-xs transition-colors"
                        >
                          Approve & Execute
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Execute Button */}
                  <div className="flex items-center justify-end">
                    <button
                      onClick={() => handleRunTool(false)}
                      disabled={runningTool}
                      className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#4F55FF] hover:bg-[#5F65FF] disabled:opacity-50 text-white text-xs font-semibold shadow-lg shadow-[#4F55FF]/20 transition-all"
                    >
                      {runningTool ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Play className="w-4 h-4" />
                      )}
                      <span>{runningTool ? 'Executing...' : 'Execute Tool'}</span>
                    </button>
                  </div>

                  {/* Output Inspector */}
                  {execResult && (
                    <div className="space-y-2 pt-2 border-t border-white/[0.06]">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          {execResult.status === 'success' ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                          ) : (
                            <XCircle className="w-4 h-4 text-rose-400" />
                          )}
                          <span className="text-xs font-semibold text-white">
                            Execution Output ({execResult.status.toUpperCase()})
                          </span>
                        </div>
                        {execResult.execution_time_ms !== undefined && (
                          <span className="flex items-center gap-1 text-[11px] font-mono text-zinc-400">
                            <Clock className="w-3 h-3" /> {execResult.execution_time_ms} ms
                          </span>
                        )}
                      </div>

                      <pre className="p-4 rounded-xl bg-black/50 border border-white/[0.08] font-mono text-xs text-zinc-200 overflow-x-auto max-h-72 overflow-y-auto whitespace-pre-wrap">
                        {JSON.stringify(execResult.result ?? execResult, null, 2)}
                      </pre>
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex-1 flex items-center justify-center text-zinc-500 text-xs">
                  Select a tool from the catalog to inspect its schema and run it.
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'mcp' && (
          <div className="h-full flex flex-col space-y-4 overflow-y-auto pr-1">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-white">Registered Model Context Protocol Servers</h2>
                <p className="text-xs text-zinc-400">
                  Connect local stdio subprocesses or remote HTTP/SSE MCP endpoints to dynamically expand NeuraChat tools.
                </p>
              </div>
              <button
                onClick={() => setShowAddMCP(!showAddMCP)}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#4F55FF] hover:bg-[#5F65FF] text-white text-xs font-semibold transition-all"
              >
                <Plus className="w-4 h-4" />
                <span>Add MCP Server</span>
              </button>
            </div>

            {showAddMCP && (
              <form
                onSubmit={handleAddMCPServer}
                className="p-5 rounded-2xl bg-[#0F1117] border border-[#4F55FF]/30 space-y-4"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#7A88FF]">
                    Configure New MCP Server
                  </h3>
                  <button
                    type="button"
                    onClick={() => setShowAddMCP(false)}
                    className="text-xs text-zinc-400 hover:text-white"
                  >
                    Cancel
                  </button>
                </div>

                {mcpError && (
                  <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
                    {mcpError}
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="text-xs text-zinc-300">Server Name *</label>
                    <input
                      type="text"
                      value={mcpName}
                      onChange={(e) => setMcpName(e.target.value)}
                      placeholder="e.g. GitHub MCP or SQLite Explorer"
                      className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/[0.08] text-xs text-white focus:outline-none focus:border-[#7A88FF]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs text-zinc-300">Transport Type *</label>
                    <select
                      value={mcpTransport}
                      onChange={(e) => setMcpTransport(e.target.value as 'stdio' | 'sse')}
                      className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/[0.08] text-xs text-white focus:outline-none focus:border-[#7A88FF]"
                    >
                      <option value="stdio" className="bg-[#0F1117]">stdio (Local Subprocess)</option>
                      <option value="sse" className="bg-[#0F1117]">sse / Streamable HTTP</option>
                    </select>
                  </div>
                </div>

                {mcpTransport === 'stdio' ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <label className="text-xs text-zinc-300">Command *</label>
                      <input
                        type="text"
                        value={mcpCommand}
                        onChange={(e) => setMcpCommand(e.target.value)}
                        placeholder="python, npx, node, uvx..."
                        className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/[0.08] font-mono text-xs text-white focus:outline-none focus:border-[#7A88FF]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs text-zinc-300">Arguments (space-separated or JSON array)</label>
                      <input
                        type="text"
                        value={mcpArgs}
                        onChange={(e) => setMcpArgs(e.target.value)}
                        placeholder="-y @modelcontextprotocol/server-memory"
                        className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/[0.08] font-mono text-xs text-white focus:outline-none focus:border-[#7A88FF]"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <label className="text-xs text-zinc-300">Endpoint URL *</label>
                    <input
                      type="url"
                      value={mcpUrl}
                      onChange={(e) => setMcpUrl(e.target.value)}
                      placeholder="http://localhost:3001/mcp"
                      className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/[0.08] font-mono text-xs text-white focus:outline-none focus:border-[#7A88FF]"
                    />
                  </div>
                )}

                <div className="space-y-1">
                  <label className="text-xs text-zinc-300">Environment Variables (JSON)</label>
                  <input
                    type="text"
                    value={mcpEnv}
                    onChange={(e) => setMcpEnv(e.target.value)}
                    placeholder='{"API_KEY": "..."}'
                    className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/[0.08] font-mono text-xs text-zinc-300 focus:outline-none focus:border-[#7A88FF]"
                  />
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={mcpSubmitting}
                    className="flex items-center gap-2 px-4 py-2 rounded-xl bg-[#4F55FF] hover:bg-[#5F65FF] disabled:opacity-50 text-white text-xs font-semibold"
                  >
                    {mcpSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>Register & Sync Server</span>
                  </button>
                </div>
              </form>
            )}

            {/* Servers List */}
            <div className="space-y-3">
              {servers.map(srv => {
                const isExpanded = expandedServerId === srv.id;
                const isSyncing = syncingServerId === srv.id;
                return (
                  <div
                    key={srv.id}
                    className="p-4 rounded-2xl bg-[#0F1117] border border-white/[0.06] space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-white/[0.04] border border-white/[0.06] flex items-center justify-center shrink-0">
                          {srv.transport_type === 'stdio' ? (
                            <Terminal className="w-4 h-4 text-indigo-400" />
                          ) : (
                            <Globe className="w-4 h-4 text-teal-400" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-semibold text-white truncate">
                              {srv.name}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-medium capitalize ${
                                srv.status === 'connected'
                                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                                  : srv.status === 'error'
                                  ? 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
                                  : 'bg-zinc-500/15 text-zinc-400 border border-zinc-500/30'
                              }`}
                            >
                              {srv.status}
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-white/[0.05] font-mono text-[10px] text-zinc-400 uppercase">
                              {srv.transport_type}
                            </span>
                          </div>
                          <div className="text-[11px] font-mono text-zinc-500 truncate mt-0.5">
                            {srv.transport_type === 'stdio'
                              ? `${srv.command} ${(srv.args || []).join(' ')}`
                              : srv.url}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => handleToggleServer(srv)}
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium border transition-colors ${
                            srv.enabled
                              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                              : 'bg-white/[0.03] text-zinc-400 border-white/[0.08]'
                          }`}
                        >
                          {srv.enabled ? 'Enabled' : 'Disabled'}
                        </button>
                        <button
                          onClick={() => handleSyncServer(srv.id)}
                          disabled={isSyncing}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#4F55FF]/15 hover:bg-[#4F55FF]/25 border border-[#4F55FF]/30 text-[#8D99FF] text-[11px] font-medium"
                        >
                          <RefreshCw className={`w-3 h-3 ${isSyncing ? 'animate-spin' : ''}`} />
                          <span>{isSyncing ? 'Syncing...' : 'Sync'}</span>
                        </button>
                        <button
                          onClick={() => setExpandedServerId(isExpanded ? null : srv.id)}
                          className="p-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] text-zinc-400 hover:text-white"
                          title="Inspect capabilities"
                        >
                          {isExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                        </button>
                        <button
                          onClick={() => handleDeleteServer(srv.id)}
                          className="p-1.5 rounded-lg bg-white/[0.04] hover:bg-rose-500/20 text-zinc-400 hover:text-rose-400"
                          title="Remove server"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {srv.last_error && (
                      <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/25 text-[11px] text-rose-300 font-mono">
                        Error: {srv.last_error}
                      </div>
                    )}

                    <div className="flex items-center gap-4 text-[11px] text-zinc-400">
                      <span>Tools: <strong className="text-zinc-200">{srv.discovered_tools?.length || 0}</strong></span>
                      <span>Resources: <strong className="text-zinc-200">{srv.discovered_resources?.length || 0}</strong></span>
                      <span>Prompts: <strong className="text-zinc-200">{srv.discovered_prompts?.length || 0}</strong></span>
                    </div>

                    {isExpanded && (
                      <div className="pt-3 border-t border-white/[0.06] grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                        <div className="p-3 rounded-xl bg-black/30 border border-white/[0.05] space-y-1.5">
                          <div className="font-semibold text-zinc-300 text-[11px] uppercase">Discovered Tools</div>
                          {srv.discovered_tools?.length ? (
                            srv.discovered_tools.map(dt => (
                              <div key={dt.name} className="text-[11px]">
                                <span className="font-mono text-[#7A88FF]">mcp_{dt.name}</span>
                                <p className="text-zinc-500 text-[10px]">{dt.description}</p>
                              </div>
                            ))
                          ) : (
                            <div className="text-[11px] text-zinc-500 italic">None discovered yet. Click Sync.</div>
                          )}
                        </div>

                        <div className="p-3 rounded-xl bg-black/30 border border-white/[0.05] space-y-1.5">
                          <div className="font-semibold text-zinc-300 text-[11px] uppercase">Resources</div>
                          {srv.discovered_resources?.length ? (
                            srv.discovered_resources.map(dr => (
                              <div key={dr.uri} className="text-[11px]">
                                <span className="font-mono text-teal-300">{dr.name || dr.uri}</span>
                                <p className="text-zinc-500 text-[10px] truncate">{dr.uri}</p>
                              </div>
                            ))
                          ) : (
                            <div className="text-[11px] text-zinc-500 italic">No resources exposed.</div>
                          )}
                        </div>

                        <div className="p-3 rounded-xl bg-black/30 border border-white/[0.05] space-y-1.5">
                          <div className="font-semibold text-zinc-300 text-[11px] uppercase">Prompts</div>
                          {srv.discovered_prompts?.length ? (
                            srv.discovered_prompts.map(dp => (
                              <div key={dp.name} className="text-[11px]">
                                <span className="font-mono text-amber-300">{dp.name}</span>
                                <p className="text-zinc-500 text-[10px]">{dp.description}</p>
                              </div>
                            ))
                          ) : (
                            <div className="text-[11px] text-zinc-500 italic">No prompt templates exposed.</div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {activeTab === 'logs' && (
          <div className="h-full flex flex-col bg-[#0F1117] border border-white/[0.06] rounded-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-white/[0.06] flex items-center justify-between">
              <div className="text-xs font-semibold text-zinc-200">
                Tool Execution Audit Trail ({logs.length} records)
              </div>
              {logs.length > 0 && (
                <button
                  onClick={handleClearLogs}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 text-rose-300 text-xs"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear Logs</span>
                </button>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
              {logs.length === 0 ? (
                <div className="text-center py-16 text-zinc-500 text-xs">
                  No tool executions recorded yet. Run a tool from the Tools tab or chat with NeuraChat.
                </div>
              ) : (
                logs.map(log => (
                  <div
                    key={log.id}
                    className="p-3.5 rounded-xl bg-black/30 border border-white/[0.06] space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        {log.status === 'success' ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <XCircle className="w-3.5 h-3.5 text-rose-400" />
                        )}
                        <span className="font-mono text-xs font-semibold text-white">
                          {log.tool_name}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-white/[0.06] text-[10px] text-zinc-300 uppercase">
                          {log.tool_source}
                        </span>
                        {log.approved_by_user && (
                          <span className="text-[10px] text-emerald-400 flex items-center gap-0.5">
                            <ShieldCheck className="w-3 h-3" /> Approved
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-3 text-[11px] font-mono text-zinc-500">
                        <span>{log.execution_time_ms} ms</span>
                        <span>{log.created_at}</span>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-[11px] font-mono">
                      <div className="p-2 rounded-lg bg-white/[0.02] border border-white/[0.04] overflow-x-auto">
                        <span className="text-zinc-500">Params: </span>
                        <span className="text-zinc-300">{JSON.stringify(log.parameters)}</span>
                      </div>
                      <div className="p-2 rounded-lg bg-white/[0.02] border border-white/[0.04] overflow-x-auto max-h-24 overflow-y-auto">
                        <span className="text-zinc-500">Result: </span>
                        <span className="text-zinc-300">{JSON.stringify(log.result)}</span>
                      </div>
                    </div>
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
