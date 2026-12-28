import React, { useState, useEffect } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Terminal,
  Play,
  Sparkles,
  ShieldCheck,
  Download,
  Clock,
  CheckCircle2,
  XCircle,
  Loader2,
  Bug,
  Zap,
  BookOpen,
  History,
  FileCode
} from 'lucide-react';
import { api } from '../services/api';
import { CodeEnvironmentInfo, CodeExecutionResult } from '../types';

interface CodeInterpreterViewProps {
  activeProjectId: string;
  activeModelId: string;
}

const SAMPLE_SCRIPTS = [
  {
    label: 'Matplotlib Plot',
    code: `import numpy as np
import matplotlib.pyplot as plt

x = np.linspace(0, 10, 200)
y1 = np.sin(x) * np.exp(-0.1 * x)
y2 = np.cos(x) * np.exp(-0.1 * x)

plt.figure(figsize=(8, 4))
plt.plot(x, y1, label='Damped Sine', color='#4F55FF', linewidth=2)
plt.plot(x, y2, label='Damped Cosine', color='#4EE1B8', linewidth=2)
plt.title('Damped Harmonic Oscillations')
plt.xlabel('Time (s)')
plt.ylabel('Amplitude')
plt.legend()
plt.grid(alpha=0.25)
plt.savefig('oscillation_plot.png', dpi=120, bbox_inches='tight')
print("Generated oscillation_plot.png successfully!")`
  },
  {
    label: 'Pandas Aggregation',
    code: `import pandas as pd

data = [
    {"region": "North", "quarter": "Q1", "revenue": 42000, "units": 140},
    {"region": "South", "quarter": "Q1", "revenue": 38500, "units": 122},
    {"region": "North", "quarter": "Q2", "revenue": 51200, "units": 175},
    {"region": "South", "quarter": "Q2", "revenue": 44900, "units": 149},
]
df = pd.DataFrame(data)
summary = df.groupby("region")[["revenue", "units"]].sum()
print("=== Regional Totals ===")
print(summary)
summary.to_csv("regional_summary.csv")
print("\\nSaved regional_summary.csv")`
  },
  {
    label: 'Prime Sieve',
    code: `def sieve(n):
    is_prime = [True] * (n + 1)
    is_prime[0] = is_prime[1] = False
    for p in range(2, int(n ** 0.5) + 1):
        if is_prime[p]:
            for m in range(p * p, n + 1, p):
                is_prime[m] = False
    return [i for i, flag in enumerate(is_prime) if flag]

primes = sieve(100)
print(f"Found {len(primes)} primes <= 100:")
print(primes)`
  }
];

export const CodeInterpreterView: React.FC<CodeInterpreterViewProps> = ({
  activeProjectId,
  activeModelId
}) => {
  const [code, setCode] = useState(SAMPLE_SCRIPTS[0].code);
  const [aiPrompt, setAiPrompt] = useState('');
  const [envInfo, setEnvInfo] = useState<CodeEnvironmentInfo | null>(null);
  const [result, setResult] = useState<CodeExecutionResult | null>(null);
  const [history, setHistory] = useState<CodeExecutionResult[]>([]);
  const [isRunning, setIsRunning] = useState(false);
  const [isAssisting, setIsAssisting] = useState(false);
  const [aiReply, setAiReply] = useState('');
  const [showHistory, setShowHistory] = useState(false);

  const loadData = async () => {
    try {
      const [env, hist] = await Promise.all([
        api.getCodeEnvironment(),
        api.getCodeHistory(activeProjectId)
      ]);
      setEnvInfo(env);
      setHistory(hist.executions || []);
    } catch (e) {
      console.error('Failed to load Code Interpreter state:', e);
    }
  };

  useEffect(() => {
    loadData();
  }, [activeProjectId]);

  const handleRun = async () => {
    if (!code.trim() || isRunning) return;
    setIsRunning(true);
    try {
      const res = await api.executeCode(code, activeProjectId);
      setResult(res);
      const hist = await api.getCodeHistory(activeProjectId);
      setHistory(hist.executions || []);
    } catch (e: any) {
      setResult({
        id: 'err',
        project_id: activeProjectId,
        status: 'error',
        stdout: '',
        stderr: e.message || 'Execution failed',
        error_message: e.message || 'Execution failed',
        execution_time_ms: 0,
        artifacts: [],
        sandbox_mode: 'isolated_subprocess_ast'
      });
    } finally {
      setIsRunning(false);
    }
  };

  const handleAssist = async (action: 'generate' | 'debug' | 'optimize' | 'explain') => {
    if (isAssisting) return;
    const inputPayload = action === 'generate' ? aiPrompt.trim() : code;
    if (!inputPayload) return;

    setIsAssisting(true);
    setAiReply('');
    try {
      const res = await api.assistCode({
        action,
        prompt_or_code: inputPayload,
        error_context: result?.error_message || result?.stderr || '',
        model_id: activeModelId
      });
      setAiReply(res.response);

      // Extract first python block automatically if generating/optimizing/debugging
      const match = res.response.match(/```python\s*([\s\S]*?)```/);
      if (match && match[1] && (action === 'generate' || action === 'debug' || action === 'optimize')) {
        setCode(match[1].trim());
      }
    } catch (e: any) {
      setAiReply(`Assistant error: ${e.message}`);
    } finally {
      setIsAssisting(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden bg-[#090A0D] text-zinc-100">
      {/* Header */}
      <header className="px-6 py-4 border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-4 bg-[#0B0C10]">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-blue-500/15 border border-blue-500/30 flex items-center justify-center">
            <Terminal className="w-5 h-5 text-blue-400" />
          </div>
          <div>
            <h1 className="text-base font-semibold text-white tracking-tight">
              Isolated AI Code Interpreter
            </h1>
            <p className="text-xs text-zinc-400">
              AST-validated Python sandbox with temp workspace isolation, {envInfo?.timeout_seconds || 8}s timeout & chart artifact capture
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          {envInfo && (
            <div className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-[11px] text-emerald-300">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Python {envInfo.python_version} · Network Disabled · Isolated Temp Dir</span>
            </div>
          )}

          <button
            onClick={() => setShowHistory(!showHistory)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium ${
              showHistory
                ? 'bg-[#4F55FF]/20 border-[#4F55FF]/40 text-[#8D99FF]'
                : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/[0.08] text-zinc-300'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>History ({history.length})</span>
          </button>
        </div>
      </header>

      <div className="flex-1 overflow-hidden flex">
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* AI Code Generator Bar */}
          <div className="p-4 rounded-2xl bg-[#0F1117] border border-white/[0.07] flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              value={aiPrompt}
              onChange={(e) => setAiPrompt(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleAssist('generate')}
              placeholder="Ask AI to write Python code (e.g., Plot a normal distribution histogram with matplotlib)..."
              className="flex-1 px-3.5 py-2 rounded-xl bg-black/40 border border-white/[0.08] text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-[#7A88FF]"
            />
            <button
              onClick={() => handleAssist('generate')}
              disabled={!aiPrompt.trim() || isAssisting}
              className="flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#4F55FF] hover:bg-[#5F65FF] disabled:opacity-40 text-white text-xs font-semibold shrink-0"
            >
              {isAssisting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              <span>Generate Code</span>
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Code Editor */}
            <div className="lg:col-span-7 flex flex-col bg-[#0F1117] border border-white/[0.07] rounded-2xl overflow-hidden">
              <div className="px-4 py-3 border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-2 bg-black/20">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <FileCode className="w-3.5 h-3.5 text-blue-400 mr-1" />
                  {SAMPLE_SCRIPTS.map(s => (
                    <button
                      key={s.label}
                      onClick={() => setCode(s.code)}
                      className="px-2 py-1 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] text-[10px] text-zinc-300"
                    >
                      {s.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => handleAssist('debug')}
                    disabled={isAssisting}
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] text-[11px] text-amber-300"
                    title="Debug current code/error"
                  >
                    <Bug className="w-3 h-3" /> Debug
                  </button>
                  <button
                    onClick={() => handleAssist('optimize')}
                    disabled={isAssisting}
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] text-[11px] text-emerald-300"
                    title="Optimize performance"
                  >
                    <Zap className="w-3 h-3" /> Optimize
                  </button>
                  <button
                    onClick={() => handleAssist('explain')}
                    disabled={isAssisting}
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] text-[11px] text-zinc-300"
                    title="Explain code"
                  >
                    <BookOpen className="w-3 h-3" /> Explain
                  </button>
                  <button
                    onClick={handleRun}
                    disabled={isRunning || !code.trim()}
                    className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-semibold ml-1"
                  >
                    {isRunning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                    <span>Run</span>
                  </button>
                </div>
              </div>

              <textarea
                value={code}
                onChange={(e) => setCode(e.target.value)}
                rows={18}
                spellCheck={false}
                className="w-full p-4 bg-[#0B0C10] font-mono text-xs text-zinc-100 leading-relaxed focus:outline-none resize-y"
              />

              {/* Installed scientific packages strip */}
              {envInfo && (
                <div className="px-4 py-2.5 border-t border-white/[0.06] flex flex-wrap items-center gap-2 text-[10px] text-zinc-400">
                  <span className="font-semibold text-zinc-500 uppercase">Sandbox Libs:</span>
                  {envInfo.packages.filter(p => p.installed).map(p => (
                    <span key={p.name} className="px-1.5 py-0.5 rounded bg-white/[0.04] font-mono text-zinc-300">
                      {p.name}=={p.version}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Execution Output & Artifacts */}
            <div className="lg:col-span-5 flex flex-col space-y-4">
              <div className="p-4 rounded-2xl bg-[#0F1117] border border-white/[0.07] space-y-3 flex-1">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-semibold">
                    {result ? (
                      result.status === 'success' ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                      ) : (
                        <XCircle className="w-4 h-4 text-rose-400" />
                      )
                    ) : (
                      <Terminal className="w-4 h-4 text-zinc-400" />
                    )}
                    <span>Execution Output</span>
                  </div>
                  {result && (
                    <span className="flex items-center gap-1 text-[11px] font-mono text-zinc-400">
                      <Clock className="w-3 h-3" /> {result.execution_time_ms} ms
                    </span>
                  )}
                </div>

                {!result ? (
                  <div className="py-12 text-center text-xs text-zinc-500">
                    Click &ldquo;Run&rdquo; to execute code inside an isolated temporary workspace.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {result.stdout && (
                      <pre className="p-3 rounded-xl bg-black/50 border border-white/[0.06] font-mono text-xs text-emerald-300 whitespace-pre-wrap max-h-60 overflow-y-auto">
                        {result.stdout}
                      </pre>
                    )}

                    {(result.error_message || result.stderr) && (
                      <pre className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 font-mono text-xs text-rose-300 whitespace-pre-wrap max-h-52 overflow-y-auto">
                        {result.error_message || result.stderr}
                      </pre>
                    )}

                    {result.artifacts && result.artifacts.length > 0 && (
                      <div className="space-y-2.5 pt-2 border-t border-white/[0.06]">
                        <div className="text-[11px] font-semibold text-zinc-300 uppercase">
                          Generated Files ({result.artifacts.length})
                        </div>
                        {result.artifacts.map(art => (
                          <div
                            key={art.filename}
                            className="p-3 rounded-xl bg-black/40 border border-white/[0.08] space-y-2"
                          >
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-mono text-zinc-200">{art.filename} ({art.size_kb} KB)</span>
                              <a
                                href={art.url}
                                download={art.filename}
                                className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#4F55FF]/20 hover:bg-[#4F55FF]/35 text-[#8D99FF] text-[11px]"
                              >
                                <Download className="w-3 h-3" /> Download
                              </a>
                            </div>
                            {art.is_image && (
                              <img
                                src={art.url}
                                alt={art.filename}
                                className="w-full rounded-lg border border-white/[0.08] bg-white"
                              />
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {aiReply && (
                <div className="p-4 rounded-2xl bg-[#0F1117] border border-[#4F55FF]/30 space-y-2 max-h-64 overflow-y-auto">
                  <div className="text-xs font-semibold text-[#7A88FF] flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5" /> AI Code Assistant
                  </div>
                  <div className="prose prose-invert prose-sm max-w-none text-xs text-zinc-200">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{aiReply}</ReactMarkdown>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* History Drawer */}
        {showHistory && (
          <aside className="w-72 border-l border-white/[0.06] bg-[#0B0C10] flex flex-col overflow-hidden">
            <div className="px-4 py-3 border-b border-white/[0.06] flex items-center justify-between">
              <span className="text-xs font-semibold text-zinc-200">Execution History</span>
              <button onClick={() => setShowHistory(false)} className="text-xs text-zinc-500 hover:text-white">
                Close
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-3 space-y-2">
              {history.map(item => (
                <button
                  key={item.id}
                  onClick={() => {
                    if (item.code) setCode(item.code);
                    setResult(item);
                  }}
                  className="w-full text-left p-2.5 rounded-xl bg-white/[0.02] hover:bg-white/[0.05] border border-white/[0.05] space-y-1"
                >
                  <div className="flex items-center justify-between text-[10px]">
                    <span className={item.status === 'success' ? 'text-emerald-400' : 'text-rose-400'}>
                      {item.status.toUpperCase()}
                    </span>
                    <span className="font-mono text-zinc-500">{item.execution_time_ms} ms</span>
                  </div>
                  <div className="font-mono text-[11px] text-zinc-300 truncate">
                    {(item.code || '').split('\n')[0]}
                  </div>
                </button>
              ))}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
};
