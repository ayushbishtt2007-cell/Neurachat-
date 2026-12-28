import React, { useState, useEffect } from 'react';
import {
  BarChart3,
  Play,
  RotateCcw,
  Sparkles,
  Layers,
  Clock,
  CheckCircle2,
  AlertCircle,
  HelpCircle,
  Loader2,
  FileText
} from 'lucide-react';
import { ModelInfo, EvaluationResult, PromptComparisonResult } from '../types';
import { api } from '../services/api';

interface EvaluationViewProps {
  models: ModelInfo[];
}

export const EvaluationView: React.FC<EvaluationViewProps> = ({ models }) => {
  const baseModels = models.filter(m => m.model_type === 'base');
  const fineTunedModels = models.filter(m => m.model_type === 'fine_tuned');

  const [selectedBase, setSelectedBase] = useState(baseModels[0]?.id || 'Qwen/Qwen2.5-0.5B-Instruct');
  const [selectedFineTuned, setSelectedFineTuned] = useState(fineTunedModels[0]?.id || '');
  const [customPrompt, setCustomPrompt] = useState('');
  const [isRunning, setIsRunning] = useState(false);
  const [evalResult, setEvalResult] = useState<EvaluationResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Update selected fine-tuned if available
  useEffect(() => {
    if (!selectedFineTuned && fineTunedModels.length > 0) {
      setSelectedFineTuned(fineTunedModels[0].id);
    }
  }, [fineTunedModels]);

  const handleRunEvaluation = async () => {
    if (!selectedFineTuned) {
      setErrorMsg('Please select a fine-tuned model to compare. Train one in the Training Studio first if none exists.');
      return;
    }

    try {
      setErrorMsg(null);
      setIsRunning(true);
      const res = await api.runEvaluation({
        eval_name: `eval_${selectedFineTuned}`,
        base_model: selectedBase,
        fine_tuned_model: selectedFineTuned,
        custom_prompts: customPrompt.trim() ? [customPrompt.trim()] : undefined
      });
      setEvalResult(res);
    } catch (e: any) {
      setErrorMsg(e.message || 'Evaluation run failed.');
    } finally {
      setIsRunning(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-6">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-text-main flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-accent-secondary" />
              <span>Model Evaluation & Benchmark</span>
            </h2>
            <p className="text-xs text-text-muted">
              Side-by-side prompt testing and quantitative latency/response comparisons between Base and Fine-Tuned models.
            </p>
          </div>

          <button
            onClick={handleRunEvaluation}
            disabled={isRunning || !selectedFineTuned}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-accent-secondary hover:bg-accent-secondary-hover text-background font-semibold text-xs transition-all shadow-md shadow-accent-secondary/20 disabled:opacity-40"
          >
            {isRunning ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Evaluating Both Models...</span>
              </>
            ) : (
              <>
                <Play className="w-4 h-4 fill-current" />
                <span>Run Side-by-Side Test</span>
              </>
            )}
          </button>
        </div>

        {/* Error notification */}
        {errorMsg && (
          <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-xs flex items-center gap-3">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Configuration Row */}
        <div className="glass-panel p-5 rounded-2xl border border-border-card grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div>
            <label className="block text-text-muted font-medium mb-1.5 flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-accent-primary" />
              <span>Base Model (Control)</span>
            </label>
            <select
              value={selectedBase}
              onChange={(e) => setSelectedBase(e.target.value)}
              disabled={isRunning}
              className="w-full bg-surface-secondary border border-border-card rounded-lg px-2.5 py-2 text-text-main focus:outline-none focus:border-accent-primary"
            >
              {baseModels.map(m => (
                <option key={m.id} value={m.id}>{m.short_name}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-text-muted font-medium mb-1.5 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-accent-secondary" />
              <span>Fine-Tuned Model (LoRA Adapter)</span>
            </label>
            <select
              value={selectedFineTuned}
              onChange={(e) => setSelectedFineTuned(e.target.value)}
              disabled={isRunning || fineTunedModels.length === 0}
              className="w-full bg-surface-secondary border border-border-card rounded-lg px-2.5 py-2 text-text-main focus:outline-none focus:border-accent-secondary"
            >
              {fineTunedModels.length === 0 ? (
                <option value="">No fine-tuned model created yet</option>
              ) : (
                fineTunedModels.map(m => (
                  <option key={m.id} value={m.id}>{m.name}</option>
                ))
              )}
            </select>
          </div>

          <div>
            <label className="block text-text-muted font-medium mb-1.5">
              Optional Custom Test Prompt
            </label>
            <input
              type="text"
              placeholder="Leave empty to run full standard benchmark suite..."
              value={customPrompt}
              onChange={(e) => setCustomPrompt(e.target.value)}
              disabled={isRunning}
              className="w-full bg-surface-secondary border border-border-card rounded-lg px-2.5 py-2 text-text-main focus:outline-none focus:border-accent-primary"
            />
          </div>
        </div>

        {/* Results Section */}
        {evalResult ? (
          <div className="space-y-6">
            {/* KPI Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="glass-card p-4 rounded-xl border border-border-card space-y-1">
                <span className="text-[11px] text-text-dim uppercase font-semibold">Total Prompts</span>
                <span className="text-xl font-bold text-text-main font-mono block">{evalResult.total_prompts}</span>
              </div>
              <div className="glass-card p-4 rounded-xl border border-border-card space-y-1">
                <span className="text-[11px] text-text-dim uppercase font-semibold">Avg Base Model Latency</span>
                <span className="text-xl font-bold text-accent-primary font-mono block">{evalResult.avg_base_latency}s</span>
              </div>
              <div className="glass-card p-4 rounded-xl border border-border-card space-y-1">
                <span className="text-[11px] text-text-dim uppercase font-semibold">Avg Fine-Tuned Latency</span>
                <span className="text-xl font-bold text-accent-secondary font-mono block">{evalResult.avg_fine_tuned_latency}s</span>
              </div>
            </div>

            {/* Side-by-Side Prompt Comparison Cards */}
            <div className="space-y-4">
              <h3 className="font-semibold text-sm text-text-main">Prompt-by-Prompt Comparison</h3>
              {evalResult.samples.map((s, idx) => (
                <div key={idx} className="glass-panel p-5 rounded-2xl border border-border-card space-y-3">
                  <div className="flex items-center justify-between text-xs border-b border-border-card pb-2.5">
                    <span className="font-semibold text-text-main">
                      Prompt #{idx + 1}: <span className="text-text-muted font-normal italic">"{s.prompt}"</span>
                    </span>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-surface-secondary text-text-dim border border-border-card">
                      {s.category}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                    {/* Base Model column */}
                    <div className="bg-[#090C12] p-4 rounded-xl border border-border-card space-y-2">
                      <div className="flex items-center justify-between text-text-dim border-b border-border-card/60 pb-1.5 font-mono text-[11px]">
                        <span className="text-accent-primary font-semibold">Pretrained Base</span>
                        <span>{s.base_latency_sec}s | {s.base_tokens} tokens</span>
                      </div>
                      <p className="text-text-muted whitespace-pre-wrap leading-relaxed">{s.base_response}</p>
                    </div>

                    {/* Fine-Tuned Model column */}
                    <div className="bg-[#090C12] p-4 rounded-xl border border-accent-secondary/30 bg-accent-secondary/5 space-y-2">
                      <div className="flex items-center justify-between text-text-dim border-b border-accent-secondary/20 pb-1.5 font-mono text-[11px]">
                        <span className="text-accent-secondary font-semibold">Fine-Tuned LoRA</span>
                        <span>{s.fine_tuned_latency_sec}s | {s.fine_tuned_tokens} tokens</span>
                      </div>
                      <p className="text-text-main whitespace-pre-wrap leading-relaxed">{s.fine_tuned_response}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Important Notes & Limitations (BCA Educational Requirement) */}
            <div className="glass-card p-4 rounded-2xl border border-border-card text-xs text-text-muted space-y-2">
              <div className="flex items-center gap-1.5 font-semibold text-text-main">
                <HelpCircle className="w-4 h-4 text-accent-primary" />
                <span>Academic & Engineering Notice on Model Evaluation</span>
              </div>
              <ul className="list-disc list-inside space-y-1 text-text-dim text-[11px]">
                {evalResult.known_limitations.map((note, i) => (
                  <li key={i}>{note}</li>
                ))}
              </ul>
            </div>
          </div>
        ) : (
          <div className="text-center py-16 space-y-3 glass-panel rounded-2xl border border-border-card">
            <div className="w-12 h-12 rounded-2xl bg-surface-secondary flex items-center justify-center mx-auto text-accent-secondary border border-border-card">
              <BarChart3 className="w-6 h-6" />
            </div>
            <h4 className="font-semibold text-sm text-text-main">No Evaluation Results Yet</h4>
            <p className="text-xs text-text-muted max-w-md mx-auto">
              Select your base model and fine-tuned adapter above, then click <strong>Run Side-by-Side Test</strong> to generate an instant comparative report.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};

