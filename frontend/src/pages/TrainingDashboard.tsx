import React, { useState, useEffect, useRef } from 'react';
import {
  Flame,
  Play,
  Square,
  RotateCcw,
  Activity,
  Layers,
  Database,
  Sliders,
  Terminal,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Cpu,
  BookmarkCheck,
  TrendingDown,
  Info
} from 'lucide-react';
import { TrainingConfig, TrainingStatus, TrainingMetricPoint, DatasetInfo, ModelInfo } from '../types';
import { api } from '../services/api';

interface TrainingDashboardProps {
  datasets: DatasetInfo[];
  models: ModelInfo[];
  onRefreshModels: () => void;
}

export const TrainingDashboard: React.FC<TrainingDashboardProps> = ({
  datasets,
  models,
  onRefreshModels
}) => {
  const [config, setConfig] = useState<TrainingConfig>({
    job_name: 'neurachat-lora-v1',
    base_model: 'Qwen/Qwen2.5-0.5B-Instruct',
    dataset_name: datasets[0]?.file_name || 'sample_conversations.jsonl',
    epochs: 3,
    learning_rate: 0.0002,
    batch_size: 1,
    grad_accum_steps: 4,
    max_seq_length: 512,
    lora_r: 8,
    lora_alpha: 16,
    lora_dropout: 0.05,
    warmup_ratio: 0.1,
    weight_decay: 0.01,
    val_split_ratio: 0.1,
    save_every_n_steps: 20
  });

  const [status, setStatus] = useState<TrainingStatus>({
    status: 'idle',
    current_epoch: 0,
    total_epochs: 3,
    current_step: 0,
    total_steps: 0,
    progress_percentage: 0,
    elapsed_time_sec: 0,
    device: 'cpu',
    checkpoints: [],
    logs: []
  });

  const [metrics, setMetrics] = useState<TrainingMetricPoint[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const logTerminalRef = useRef<HTMLDivElement>(null);

  // Poll status & metrics periodically
  useEffect(() => {
    let isMounted = true;

    const fetchStatus = async () => {
      try {
        const s = await api.getTrainingStatus();
        if (isMounted) setStatus(s);

        if (s.status === 'training' || s.status === 'preparing') {
          const m = await api.getTrainingMetrics();
          if (isMounted) setMetrics(m);
        }
      } catch (err) {
        console.error('Failed to poll status', err);
      }
    };

    fetchStatus();
    const interval = setInterval(fetchStatus, 2000);
    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, []);

  // Auto-scroll log terminal
  useEffect(() => {
    if (logTerminalRef.current) {
      logTerminalRef.current.scrollTop = logTerminalRef.current.scrollHeight;
    }
  }, [status.logs]);

  const handleStart = async () => {
    try {
      setErrorMsg(null);
      await api.startTraining(config);
      const s = await api.getTrainingStatus();
      setStatus(s);
    } catch (e: any) {
      setErrorMsg(e.message || 'Failed to start training session.');
    }
  };

  const handleStop = async () => {
    try {
      await api.stopTraining();
    } catch (e: any) {
      console.error(e);
    }
  };

  const isTrainingActive = ['training', 'preparing', 'validating'].includes(status.status);

  // Render SVG Loss Chart
  const renderLossChart = () => {
    if (metrics.length < 2) {
      return (
        <div className="h-44 flex flex-col items-center justify-center text-text-dim text-xs">
          <TrendingDown className="w-8 h-8 opacity-30 mb-2" />
          <span>Loss chart will populate as training progresses</span>
        </div>
      );
    }

    const lossValues = metrics.map(m => m.train_loss || 0).filter(v => v > 0);
    const minLoss = Math.min(...lossValues) * 0.9;
    const maxLoss = Math.max(...lossValues) * 1.1 || 1;
    const width = 500;
    const height = 160;

    const points = metrics.map((m, idx) => {
      const x = (idx / (metrics.length - 1)) * (width - 40) + 20;
      const val = m.train_loss || 0;
      const y = height - 20 - ((val - minLoss) / (maxLoss - minLoss || 1)) * (height - 40);
      return `${x},${y}`;
    }).join(' ');

    return (
      <div className="w-full overflow-hidden">
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-44">
          <defs>
            <linearGradient id="lossGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#8B7CFF" stopOpacity="0.4" />
              <stop offset="100%" stopColor="#8B7CFF" stopOpacity="0.0" />
            </linearGradient>
          </defs>
          <line x1="20" y1={height - 20} x2={width - 20} y2={height - 20} stroke="#283142" strokeWidth="1" />
          <line x1="20" y1="20" x2={width - 20} y2="20" stroke="#283142" strokeDasharray="3 3" strokeWidth="1" />
          <polyline
            fill="none"
            stroke="#8B7CFF"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={points}
          />
        </svg>
        <div className="flex justify-between text-[11px] font-mono text-text-dim px-2">
          <span>Start Loss: {lossValues[0]?.toFixed(4)}</span>
          <span className="text-accent-secondary">Current: {lossValues[lossValues.length - 1]?.toFixed(4)}</span>
        </div>
      </div>
    );
  };

  return (
    <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-6">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Header Bar */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-text-main flex items-center gap-2">
              <Flame className="w-5 h-5 text-amber-400" />
              <span>LoRA Fine-Tuning Studio</span>
            </h2>
            <p className="text-xs text-text-muted">
              Adapt small open-source models using Parameter-Efficient Fine-Tuning (PEFT / LoRA) with live metrics streaming.
            </p>
          </div>

          <div className="flex items-center gap-2">
            {isTrainingActive ? (
              <button
                onClick={handleStop}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-red-500/20 hover:bg-red-500/30 text-red-400 border border-red-500/40 text-xs font-semibold transition-all shadow-sm"
              >
                <Square className="w-4 h-4 fill-current" />
                <span>Stop Training Safely</span>
              </button>
            ) : (
              <button
                onClick={handleStart}
                className="flex items-center gap-2 px-5 py-2 rounded-xl bg-accent-primary hover:bg-accent-primary-hover text-white text-xs font-semibold transition-all shadow-md shadow-accent-primary/20"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>Start Training</span>
              </button>
            )}
          </div>
        </div>

        {/* Error Alert */}
        {errorMsg && (
          <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-xs flex items-center gap-3">
            <AlertTriangle className="w-5 h-5 shrink-0" />
            <div className="whitespace-pre-line">{errorMsg}</div>
          </div>
        )}

        {/* Bento Grid Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Bento Card 1: Live Status & Progress */}
          <div className="lg:col-span-2 glass-panel rounded-2xl p-5 border border-border-card space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <Activity className="w-4 h-4 text-accent-primary" />
                <h3 className="font-semibold text-sm text-text-main">Execution Progress</h3>
              </div>
              <span className={`text-[11px] font-mono uppercase px-2.5 py-0.5 rounded-full border ${
                status.status === 'training'
                  ? 'bg-amber-400/20 text-amber-400 border-amber-400/40 animate-pulse'
                  : status.status === 'completed'
                  ? 'bg-accent-secondary/20 text-accent-secondary border-accent-secondary/40'
                  : status.status === 'failed'
                  ? 'bg-red-500/20 text-red-400 border-red-500/40'
                  : 'bg-surface-secondary text-text-dim border-border-card'
              }`}>
                {status.status}
              </span>
            </div>

            {/* Progress Bar */}
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs font-mono">
                <span className="text-text-muted">Progress</span>
                <span className="text-text-main font-semibold">{status.progress_percentage}%</span>
              </div>
              <div className="w-full h-2.5 bg-surface-secondary rounded-full overflow-hidden border border-border-card">
                <div
                  className="h-full bg-gradient-to-r from-accent-primary to-accent-secondary transition-all duration-300"
                  style={{ width: `${status.progress_percentage}%` }}
                />
              </div>
            </div>

            {/* Quick Metrics KPI row */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
              <div className="bg-surface-secondary/70 p-3 rounded-xl border border-border-card">
                <span className="text-[10px] text-text-dim uppercase font-semibold block">Epoch</span>
                <span className="text-base font-bold text-text-main font-mono">
                  {status.current_epoch} / {status.total_epochs}
                </span>
              </div>
              <div className="bg-surface-secondary/70 p-3 rounded-xl border border-border-card">
                <span className="text-[10px] text-text-dim uppercase font-semibold block">Step</span>
                <span className="text-base font-bold text-text-main font-mono">
                  {status.current_step} / {status.total_steps || '-'}
                </span>
              </div>
              <div className="bg-surface-secondary/70 p-3 rounded-xl border border-border-card">
                <span className="text-[10px] text-text-dim uppercase font-semibold block">Train Loss</span>
                <span className="text-base font-bold text-accent-primary font-mono">
                  {status.current_train_loss != null ? status.current_train_loss.toFixed(4) : '-'}
                </span>
              </div>
              <div className="bg-surface-secondary/70 p-3 rounded-xl border border-border-card">
                <span className="text-[10px] text-text-dim uppercase font-semibold block">Elapsed / ETA</span>
                <span className="text-xs font-bold text-text-main font-mono block pt-1">
                  {status.elapsed_time_sec}s / {status.estimated_time_remaining_sec ? `${status.estimated_time_remaining_sec}s` : '--'}
                </span>
              </div>
            </div>

            {/* Loss Chart */}
            <div className="pt-2">
              <div className="flex items-center justify-between text-xs mb-2">
                <span className="font-semibold text-text-muted">Live Loss Trajectory</span>
                <span className="text-text-dim text-[11px] font-mono">Points: {metrics.length}</span>
              </div>
              {renderLossChart()}
            </div>
          </div>

          {/* Bento Card 2: Training Configuration Form */}
          <div className="glass-panel rounded-2xl p-5 border border-border-card space-y-4">
            <div className="flex items-center space-x-2">
              <Sliders className="w-4 h-4 text-accent-primary" />
              <h3 className="font-semibold text-sm text-text-main">Hyperparameters</h3>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-text-muted font-medium mb-1">Job Identifier Name</label>
                <input
                  type="text"
                  value={config.job_name}
                  onChange={(e) => setConfig({ ...config, job_name: e.target.value })}
                  disabled={isTrainingActive}
                  className="w-full bg-surface-secondary border border-border-card rounded-lg px-2.5 py-1.5 text-text-main font-mono focus:outline-none focus:border-accent-primary disabled:opacity-50"
                />
              </div>

              <div>
                <label className="block text-text-muted font-medium mb-1">Base Foundation Model</label>
                <select
                  value={config.base_model}
                  onChange={(e) => setConfig({ ...config, base_model: e.target.value })}
                  disabled={isTrainingActive}
                  className="w-full bg-surface-secondary border border-border-card rounded-lg px-2.5 py-1.5 text-text-main focus:outline-none focus:border-accent-primary disabled:opacity-50"
                >
                  <option value="Qwen/Qwen2.5-0.5B-Instruct">Qwen 2.5 (0.5B Instruct) - Recommended for CPU</option>
                  <option value="TinyLlama/TinyLlama-1.1B-Chat-v1.0">TinyLlama (1.1B Chat)</option>
                  <option value="Qwen/Qwen2.5-1.5B-Instruct">Qwen 2.5 (1.5B Instruct)</option>
                </select>
              </div>

              <div>
                <label className="block text-text-muted font-medium mb-1">Training Dataset</label>
                <select
                  value={config.dataset_name}
                  onChange={(e) => setConfig({ ...config, dataset_name: e.target.value })}
                  disabled={isTrainingActive}
                  className="w-full bg-surface-secondary border border-border-card rounded-lg px-2.5 py-1.5 text-text-main focus:outline-none focus:border-accent-primary disabled:opacity-50"
                >
                  {datasets.map(d => (
                    <option key={d.name} value={d.file_name}>
                      {d.name} ({d.total_examples} examples)
                    </option>
                  ))}
                  {datasets.length === 0 && (
                    <option value="sample_conversations.jsonl">sample_conversations.jsonl (Default)</option>
                  )}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <div>
                  <label className="block text-text-dim text-[11px] mb-1">Epochs ({config.epochs})</label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={config.epochs}
                    onChange={(e) => setConfig({ ...config, epochs: parseInt(e.target.value) || 1 })}
                    disabled={isTrainingActive}
                    className="w-full bg-surface-secondary border border-border-card rounded-lg px-2 py-1 text-text-main font-mono"
                  />
                </div>
                <div>
                  <label className="block text-text-dim text-[11px] mb-1">Learning Rate</label>
                  <input
                    type="number"
                    step="0.00005"
                    value={config.learning_rate}
                    onChange={(e) => setConfig({ ...config, learning_rate: parseFloat(e.target.value) || 0.0002 })}
                    disabled={isTrainingActive}
                    className="w-full bg-surface-secondary border border-border-card rounded-lg px-2 py-1 text-text-main font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-text-dim text-[11px] mb-1">Batch Size</label>
                  <input
                    type="number"
                    min={1}
                    max={8}
                    value={config.batch_size}
                    onChange={(e) => setConfig({ ...config, batch_size: parseInt(e.target.value) || 1 })}
                    disabled={isTrainingActive}
                    className="w-full bg-surface-secondary border border-border-card rounded-lg px-2 py-1 text-text-main font-mono"
                  />
                </div>
                <div>
                  <label className="block text-text-dim text-[11px] mb-1">Grad Accum</label>
                  <input
                    type="number"
                    min={1}
                    max={16}
                    value={config.grad_accum_steps}
                    onChange={(e) => setConfig({ ...config, grad_accum_steps: parseInt(e.target.value) || 4 })}
                    disabled={isTrainingActive}
                    className="w-full bg-surface-secondary border border-border-card rounded-lg px-2 py-1 text-text-main font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-text-dim text-[11px] mb-1">LoRA Rank (r)</label>
                  <input
                    type="number"
                    min={4}
                    max={64}
                    value={config.lora_r}
                    onChange={(e) => setConfig({ ...config, lora_r: parseInt(e.target.value) || 8 })}
                    disabled={isTrainingActive}
                    className="w-full bg-surface-secondary border border-border-card rounded-lg px-2 py-1 text-text-main font-mono"
                  />
                </div>
                <div>
                  <label className="block text-text-dim text-[11px] mb-1">LoRA Alpha</label>
                  <input
                    type="number"
                    min={8}
                    max={128}
                    value={config.lora_alpha}
                    onChange={(e) => setConfig({ ...config, lora_alpha: parseInt(e.target.value) || 16 })}
                    disabled={isTrainingActive}
                    className="w-full bg-surface-secondary border border-border-card rounded-lg px-2 py-1 text-text-main font-mono"
                  />
                </div>
              </div>

              <div className="pt-2 text-[11px] text-text-dim flex items-center gap-1.5">
                <Info className="w-3.5 h-3.5 text-accent-secondary shrink-0" />
                <span>Default settings are pre-tuned for stable CPU execution.</span>
              </div>
            </div>
          </div>
        </div>

        {/* Bento Card 3: Live Training Terminal / Logs */}
        <div className="glass-panel rounded-2xl p-5 border border-border-card space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <Terminal className="w-4 h-4 text-accent-secondary" />
              <h3 className="font-semibold text-sm text-text-main">Live Training Logs & Terminal Output</h3>
            </div>
            <span className="text-[11px] font-mono text-text-dim">Lines: {status.logs.length}</span>
          </div>

          <div
            ref={logTerminalRef}
            className="w-full h-56 bg-[#07090D] border border-border-card rounded-xl p-3.5 font-mono text-xs text-text-muted overflow-y-auto space-y-1 select-text"
          >
            {status.logs.length === 0 ? (
              <div className="text-text-dim italic">Waiting for training session to begin...</div>
            ) : (
              status.logs.map((line, idx) => (
                <div
                  key={idx}
                  className={`${
                    line.includes('ERROR') ? 'text-red-400 font-semibold' :
                    line.includes('complete') || line.includes('saved') ? 'text-accent-secondary font-semibold' :
                    line.includes('Step') ? 'text-text-main' : 'text-text-muted'
                  }`}
                >
                  {line}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
