import React, { useState, useEffect } from 'react';
import {
  X,
  Layers,
  Download,
  CheckCircle2,
  Cpu,
  Sparkles,
  AlertCircle,
  Loader2,
  ShieldCheck,
  Globe,
  Key,
  Wrench,
  Eye,
  Zap,
  Check,
  Server
} from 'lucide-react';
import { ModelInfo, HardwareStatus, ProviderConfigStatus } from '../types';
import { api } from '../services/api';

interface ModelSelectorModalProps {
  isOpen: boolean;
  onClose: () => void;
  models: ModelInfo[];
  activeModelId: string;
  onSelectModel: (modelId: string, modelType: 'base' | 'fine_tuned') => void;
  hardware: HardwareStatus | null;
  onRefreshModels: () => void;
}

export const ModelSelectorModal: React.FC<ModelSelectorModalProps> = ({
  isOpen,
  onClose,
  models,
  activeModelId,
  onSelectModel,
  hardware,
  onRefreshModels
}) => {
  const [tab, setTab] = useState<'all' | 'local' | 'cloud' | 'fine_tuned' | 'setup'>('all');
  const [downloadingMap, setDownloadingMap] = useState<Record<string, boolean>>({});
  const [loadingModelId, setLoadingModelId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Provider keys configuration state
  const [providers, setProviders] = useState<ProviderConfigStatus[]>([]);
  const [geminiKey, setGeminiKey] = useState('');
  const [groqKey, setGroqKey] = useState('');
  const [ollamaUrl, setOllamaUrl] = useState('http://127.0.0.1:11434');
  const [openaiKey, setOpenaiKey] = useState('');
  const [openaiUrl, setOpenaiUrl] = useState('');
  const [isSavingKey, setIsSavingKey] = useState(false);

  useEffect(() => {
    if (isOpen) {
      loadProviders();
    }
  }, [isOpen]);

  const loadProviders = async () => {
    try {
      const data = await api.getProvidersStatus();
      setProviders(data);
    } catch (_) {}
  };

  if (!isOpen) return null;

  const localModels = models.filter(m => m.is_local && m.model_type !== 'fine_tuned');
  const cloudModels = models.filter(m => m.is_cloud);
  const fineTunedModels = models.filter(m => m.model_type === 'fine_tuned');

  const filteredModels = () => {
    switch (tab) {
      case 'local':
        return localModels;
      case 'cloud':
        return cloudModels;
      case 'fine_tuned':
        return fineTunedModels;
      case 'all':
      default:
        return models;
    }
  };

  const handleDownload = async (modelId: string) => {
    try {
      setErrorMsg(null);
      setDownloadingMap(prev => ({ ...prev, [modelId]: true }));
      await api.downloadModel(modelId);
      const interval = setInterval(async () => {
        const status = await api.getDownloadStatus(modelId);
        if (status.status === 'completed' || status.status === 'failed') {
          clearInterval(interval);
          setDownloadingMap(prev => ({ ...prev, [modelId]: false }));
          onRefreshModels();
          if (status.error) setErrorMsg(status.error);
        }
      }, 3000);
    } catch (e: any) {
      setErrorMsg(e.message || 'Download failed');
      setDownloadingMap(prev => ({ ...prev, [modelId]: false }));
    }
  };

  const handleSelect = async (model: ModelInfo) => {
    try {
      setErrorMsg(null);
      setLoadingModelId(model.id);

      if (model.is_local && !model.is_downloaded) {
        await handleDownload(model.id);
        return;
      }

      if (model.is_local) {
        await api.loadModel(model.id, model.model_type === 'fine_tuned' ? 'fine_tuned' : 'base');
      }

      onSelectModel(model.id, model.model_type === 'fine_tuned' ? 'fine_tuned' : 'base');
      onRefreshModels();
      onClose();
    } catch (e: any) {
      setErrorMsg(e.message || 'Failed to select model');
    } finally {
      setLoadingModelId(null);
    }
  };

  const handleSaveProviderKey = async (provider: string, apiKey: string, baseUrl?: string) => {
    try {
      setIsSavingKey(true);
      setErrorMsg(null);
      await api.updateProviderConfig(provider, apiKey, baseUrl);
      setSuccessMsg(`Saved credentials for ${provider.toUpperCase()}`);
      setTimeout(() => setSuccessMsg(null), 3000);
      await loadProviders();
      onRefreshModels();
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to save provider config');
    } finally {
      setIsSavingKey(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md animate-fade-in">
      <div className="relative w-full max-w-4xl bg-[#121318] border border-white/[0.1] rounded-2xl shadow-2xl flex flex-col max-h-[88vh] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-white/[0.08]">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-[#828FF8]/15 text-[#828FF8] flex items-center justify-center border border-[#828FF8]/30">
              <Layers className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-base text-zinc-100">Unified Model Registry</h3>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                  Multi-Provider
                </span>
              </div>
              <p className="text-xs text-zinc-400">
                Switch between local CPU models, custom LoRA adapters, and frontier cloud LLMs
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.06] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Alerts */}
        {errorMsg && (
          <div className="mx-5 mt-3 p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
        {successMsg && (
          <div className="mx-5 mt-3 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* Navigation Tabs */}
        <div className="flex px-5 pt-3 border-b border-white/[0.06] gap-2 overflow-x-auto">
          {[
            { id: 'all', label: `All Models (${models.length})` },
            { id: 'local', label: `Local Laptop CPU (${localModels.length})` },
            { id: 'cloud', label: `Cloud Frontier (${cloudModels.length})` },
            { id: 'fine_tuned', label: `LoRA Adapters (${fineTunedModels.length})` },
            { id: 'setup', label: 'API Keys & Endpoints' }
          ].map(t => (
            <button
              key={t.id}
              onClick={() => setTab(t.id as any)}
              className={`pb-2.5 px-3 text-xs font-semibold tracking-wide border-b-2 transition-all whitespace-nowrap ${
                tab === t.id
                  ? 'border-[#828FF8] text-[#828FF8]'
                  : 'border-transparent text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-3.5">
          {/* TAB: Setup / API Keys */}
          {tab === 'setup' ? (
            <div className="space-y-4 max-w-2xl mx-auto">
              <div className="p-4 rounded-xl bg-white/[0.02] border border-white/[0.06] space-y-1">
                <h4 className="text-sm font-semibold text-zinc-200 flex items-center gap-2">
                  <Key className="w-4 h-4 text-[#828FF8]" />
                  <span>Configure Cloud LLM Providers</span>
                </h4>
                <p className="text-xs text-zinc-400">
                  Keys are stored safely on your local machine in SQLite. They are never sent to external servers or exposed to public code.
                </p>
              </div>

              {/* Google Gemini Card */}
              <div className="p-4 rounded-xl bg-[#171821] border border-white/[0.08] space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Globe className="w-4 h-4 text-blue-400" />
                    <span className="font-semibold text-xs text-zinc-200">Google Gemini API</span>
                  </div>
                  <span className={`text-[10px] px-2 py-0.5 rounded font-mono ${
                    providers.find(p => p.provider === 'gemini')?.configured
                      ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30'
                      : 'bg-zinc-800 text-zinc-400'
                  }`}>
                    {providers.find(p => p.provider === 'gemini')?.configured ? 'Connected' : 'Not Set'}
                  </span>
                </div>
                <div className="flex gap-2">
                  <input
                    type="password"
                    placeholder="Enter Gemini API Key (AIzaSy...)"
                    value={geminiKey}
                    onChange={(e) => setGeminiKey(e.target.value)}
                    className="flex-1 px-3 py-1.5 rounded-lg bg-black/40 border border-white/10 text-xs text-zinc-200 focus:outline-none focus:border-[#828FF8]"
                  />
                  <button
                    onClick={() => handleSaveProviderKey('gemini', geminiKey)}
                    disabled={isSavingKey || !geminiKey}
                    className="px-3 py-1.5 rounded-lg bg-[#828FF8] hover:bg-[#929EFF] disabled:opacity-30 text-xs font-semibold text-[#090A0D] transition-colors"
                  >
                    Save
                  </button>
                </div>
              </div>

              {/* Groq Card */}
              <div className="p-4 rounded-xl bg-[#171821] border border-white/[0.08] space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Zap className="w-4 h-4 text-orange-400" />
                    <span className="font-semibold text-xs text-zinc-200">Groq LPU Cloud (300+ tok/s)</span>
                  </div>
                  <span className={`text-[10px] px-2 py-0.5 rounded font-mono ${
                    providers.find(p => p.provider === 'groq')?.configured
                      ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30'
                      : 'bg-zinc-800 text-zinc-400'
                  }`}>
                    {providers.find(p => p.provider === 'groq')?.configured ? 'Connected' : 'Not Set'}
                  </span>
                </div>
                <div className="flex gap-2">
                  <input
                    type="password"
                    placeholder="Enter Groq API Key (gsk_...)"
                    value={groqKey}
                    onChange={(e) => setGroqKey(e.target.value)}
                    className="flex-1 px-3 py-1.5 rounded-lg bg-black/40 border border-white/10 text-xs text-zinc-200 focus:outline-none focus:border-[#828FF8]"
                  />
                  <button
                    onClick={() => handleSaveProviderKey('groq', groqKey)}
                    disabled={isSavingKey || !groqKey}
                    className="px-3 py-1.5 rounded-lg bg-[#828FF8] hover:bg-[#929EFF] disabled:opacity-30 text-xs font-semibold text-[#090A0D] transition-colors"
                  >
                    Save
                  </button>
                </div>
              </div>

              {/* Ollama Local Daemon Card */}
              <div className="p-4 rounded-xl bg-[#171821] border border-white/[0.08] space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Server className="w-4 h-4 text-purple-400" />
                    <span className="font-semibold text-xs text-zinc-200">Ollama Local Daemon</span>
                  </div>
                  <span className="text-[10px] px-2 py-0.5 rounded font-mono bg-zinc-800 text-zinc-400">
                    http://127.0.0.1:11434
                  </span>
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Ollama Daemon Base URL"
                    value={ollamaUrl}
                    onChange={(e) => setOllamaUrl(e.target.value)}
                    className="flex-1 px-3 py-1.5 rounded-lg bg-black/40 border border-white/10 text-xs text-zinc-200 focus:outline-none focus:border-[#828FF8]"
                  />
                  <button
                    onClick={() => handleSaveProviderKey('ollama', '', ollamaUrl)}
                    disabled={isSavingKey}
                    className="px-3 py-1.5 rounded-lg bg-[#828FF8] hover:bg-[#929EFF] text-xs font-semibold text-[#090A0D] transition-colors"
                  >
                    Update
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <>
              {/* Hardware Safe Notice for Local execution */}
              {tab === 'local' && (
                <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-300 flex items-start gap-2.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <span>
                    <strong>Laptop Safe Mode:</strong> These models run locally on your Acer Aspire 15 AMD Ryzen 7 CPU with capped memory footprint (&lt;1.5GB RAM). Zero cloud cost, offline capable.
                  </span>
                </div>
              )}

              {/* Model Cards */}
              {filteredModels().length === 0 ? (
                <div className="text-center py-12 space-y-3">
                  <div className="w-12 h-12 rounded-2xl bg-white/[0.03] flex items-center justify-center mx-auto text-zinc-500 border border-white/[0.06]">
                    <Layers className="w-6 h-6" />
                  </div>
                  <h4 className="font-semibold text-sm text-zinc-300">No Models Available in this Category</h4>
                </div>
              ) : (
                filteredModels().map((m) => {
                  const isActive = activeModelId === m.id;
                  const isDownloading = downloadingMap[m.id];
                  const isLoading = loadingModelId === m.id;
                  const needsKey = m.status === 'needs_key';

                  return (
                    <div
                      key={m.id}
                      className={`p-4 rounded-xl border transition-all ${
                        isActive
                          ? 'bg-[#828FF8]/10 border-[#828FF8] shadow-sm'
                          : 'bg-[#171821] border-white/[0.07] hover:border-white/20'
                      }`}
                    >
                      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <h4 className="font-semibold text-sm text-zinc-100">{m.short_name || m.name}</h4>
                            
                            {/* Provider Badge */}
                            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-white/[0.06] border border-white/[0.08] text-zinc-300 uppercase">
                              {m.provider || 'local'}
                            </span>

                            {/* Cloud vs Local Badge */}
                            {m.is_cloud ? (
                              <span className="text-[10px] px-2 py-0.5 rounded bg-blue-500/15 text-blue-300 border border-blue-500/30">
                                ☁️ Cloud API
                              </span>
                            ) : (
                              <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                                💻 Local CPU
                              </span>
                            )}

                            {/* Vision & Tools Badges */}
                            {m.supports_vision && (
                              <span className="flex items-center gap-1 text-[10px] px-2 py-0.5 rounded bg-purple-500/15 text-purple-300 border border-purple-500/30">
                                <Eye className="w-3 h-3" /> Vision
                              </span>
                            )}
                            {m.supports_tools && (
                              <span className="flex items-center gap-1 text-[10px] px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                                <Wrench className="w-3 h-3" /> Tools
                              </span>
                            )}
                          </div>

                          <p className="text-xs text-zinc-400 max-w-xl">{m.description}</p>

                          <div className="flex flex-wrap items-center gap-3 text-[11px] text-zinc-500 pt-1 font-mono">
                            <span>Context: {(m.context_window / 1000).toFixed(0)}K tokens</span>
                            {m.size_mb > 0 && <span>Size: ~{m.size_mb} MB</span>}
                            <span>Target: {m.recommended_device}</span>
                          </div>
                        </div>

                        {/* Action Buttons */}
                        <div className="flex items-center gap-2 shrink-0">
                          {needsKey ? (
                            <button
                              onClick={() => setTab('setup')}
                              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 text-xs font-medium transition-all"
                            >
                              <Key className="w-3.5 h-3.5" />
                              <span>Configure Key</span>
                            </button>
                          ) : (
                            <button
                              onClick={() => handleSelect(m)}
                              disabled={isActive || isLoading || isDownloading}
                              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                                isActive
                                  ? 'bg-[#828FF8] text-[#090A0D] cursor-default'
                                  : 'bg-white/[0.08] hover:bg-white/[0.14] text-zinc-200 border border-white/[0.1]'
                              }`}
                            >
                              {isLoading ? (
                                <>
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  <span>Activating...</span>
                                </>
                              ) : isDownloading ? (
                                <>
                                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#828FF8]" />
                                  <span>Downloading...</span>
                                </>
                              ) : isActive ? (
                                <>
                                  <Check className="w-3.5 h-3.5 stroke-[3]" />
                                  <span>Active</span>
                                </>
                              ) : (
                                <span>Select Model</span>
                              )}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
