import React, { useState, useEffect, useRef } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Image as ImageIcon,
  Sparkles,
  Eye,
  Upload,
  Wand2,
  Download,
  Trash2,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Layers,
  ScanText,
  BarChart,
  GitCompare,
  TerminalSquare,
  X
} from 'lucide-react';
import { api } from '../services/api';
import {
  GeneratedImageItem,
  ImageProviderInfo,
  ModelInfo,
  VisionAnalysisResult
} from '../types';

interface ImageStudioViewProps {
  activeProjectId: string;
  models: ModelInfo[];
  activeModelId: string;
  onOpenModelModal: () => void;
}

export const ImageStudioView: React.FC<ImageStudioViewProps> = ({
  activeProjectId,
  models,
  activeModelId,
  onOpenModelModal
}) => {
  const [activeTab, setActiveTab] = useState<'generate' | 'vision'>('generate');

  // Image Generation State
  const [prompt, setPrompt] = useState('');
  const [style, setStyle] = useState('photorealistic');
  const [aspectRatio, setAspectRatio] = useState('1:1');
  const [provider, setProvider] = useState('auto');
  const [enhanceEnabled, setEnhanceEnabled] = useState(true);
  const [refImageUrl, setRefImageUrl] = useState<string | null>(null);
  const [providers, setProviders] = useState<ImageProviderInfo[]>([]);
  const [gallery, setGallery] = useState<GeneratedImageItem[]>([]);
  const [isEnhancing, setIsEnhancing] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);

  // Vision State
  const [visionImg1, setVisionImg1] = useState<string | null>(null);
  const [visionImg2, setVisionImg2] = useState<string | null>(null);
  const [visionTask, setVisionTask] = useState<'describe' | 'ocr' | 'diagram' | 'chart' | 'screenshot' | 'compare' | 'vqa'>('describe');
  const [visionPrompt, setVisionPrompt] = useState('');
  const [visionModel, setVisionModel] = useState(activeModelId || 'Qwen/Qwen2.5-0.5B-Instruct');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [visionResult, setVisionResult] = useState<VisionAnalysisResult | null>(null);
  const [visionError, setVisionError] = useState<string | null>(null);

  const refFileRef = useRef<HTMLInputElement>(null);
  const vFile1Ref = useRef<HTMLInputElement>(null);
  const vFile2Ref = useRef<HTMLInputElement>(null);

  const loadStudioData = async () => {
    try {
      const [provRes, galRes] = await Promise.all([
        api.getImageProviders(),
        api.getGeneratedImages(activeProjectId)
      ]);
      setProviders(provRes.providers || []);
      setGallery(galRes.images || []);
    } catch (e) {
      console.error('Failed to load Image Studio state:', e);
    }
  };

  useEffect(() => {
    loadStudioData();
  }, [activeProjectId]);

  const readFileAsDataUrl = (file: File, setter: (url: string) => void) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setter(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleEnhancePrompt = async () => {
    if (!prompt.trim() || isEnhancing) return;
    setIsEnhancing(true);
    try {
      const res = await api.enhanceImagePrompt(prompt.trim(), style, activeModelId);
      if (res.enhanced_prompt) {
        setPrompt(res.enhanced_prompt);
      }
    } catch (e: any) {
      setGenError(e.message || 'Prompt enhancement failed.');
    } finally {
      setIsEnhancing(false);
    }
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim() || isGenerating) return;
    setGenError(null);
    setIsGenerating(true);

    try {
      const res = await api.generateImage({
        prompt: prompt.trim(),
        provider,
        aspect_ratio: aspectRatio,
        project_id: activeProjectId,
        enhance: enhanceEnabled,
        style,
        reference_image_data_url: refImageUrl || undefined
      });

      if (res.status === 'completed') {
        await loadStudioData();
      } else {
        setGenError(res.error || 'Image generation failed.');
      }
    } catch (err: any) {
      setGenError(err.message || 'Image generation failed.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleDeleteImage = async (id: string) => {
    try {
      await api.deleteGeneratedImage(id);
      setGallery(prev => prev.filter(img => img.id !== id));
    } catch (e) {
      console.error('Failed to delete image:', e);
    }
  };

  const handleAnalyzeVision = async () => {
    if (!visionImg1 || isAnalyzing) return;
    setVisionError(null);
    setIsAnalyzing(true);
    try {
      const res = await api.analyzeVision({
        image_data_url: visionImg1,
        second_image_data_url: visionTask === 'compare' && visionImg2 ? visionImg2 : undefined,
        prompt: visionPrompt.trim(),
        task_type: visionTask,
        model_id: visionModel
      });
      setVisionResult(res);
    } catch (err: any) {
      setVisionError(err.message || 'Vision analysis failed.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const selectedModelSupportsVision = models.find(m => m.id === visionModel)?.supports_vision ?? false;

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden bg-[#090A0D] text-zinc-100">
      {/* Header */}
      <header className="px-6 py-4 border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-4 bg-[#0B0C10]">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-pink-500/15 border border-pink-500/30 flex items-center justify-center">
            <ImageIcon className="w-5 h-5 text-pink-400" />
          </div>
          <div>
            <h1 className="text-base font-semibold text-white tracking-tight">
              Multimodal Vision & Image Studio
            </h1>
            <p className="text-xs text-zinc-400">
              AI image generation with real cloud providers, visual Q&A, OCR, diagram & chart inspection
            </p>
          </div>
        </div>

        <div className="flex items-center bg-white/[0.04] p-1 rounded-xl border border-white/[0.06]">
          <button
            onClick={() => setActiveTab('generate')}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium transition-all ${
              activeTab === 'generate' ? 'bg-[#4F55FF] text-white' : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Wand2 className="w-3.5 h-3.5" />
            <span>Image Generation ({gallery.length})</span>
          </button>
          <button
            onClick={() => setActiveTab('vision')}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium transition-all ${
              activeTab === 'vision' ? 'bg-[#4F55FF] text-white' : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Vision & Compare</span>
          </button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto p-6">
        {activeTab === 'generate' && (
          <div className="max-w-6xl mx-auto space-y-6">
            {/* Generation Form */}
            <form
              onSubmit={handleGenerate}
              className="p-5 rounded-2xl bg-[#0F1117] border border-white/[0.07] space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-zinc-200 flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-pink-400" />
                  <span>Text-to-Image & Image Variations Studio</span>
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {providers.map(p => (
                    <span
                      key={p.id}
                      className={`px-2 py-0.5 rounded-full text-[10px] font-medium border ${
                        p.configured
                          ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                          : 'bg-white/[0.03] border-white/[0.06] text-zinc-500'
                      }`}
                    >
                      {p.id}: {p.configured ? 'Ready' : `Needs ${p.required_env}`}
                    </span>
                  ))}
                  <button
                    type="button"
                    onClick={onOpenModelModal}
                    className="text-[11px] text-[#7A88FF] hover:underline ml-1"
                  >
                    Configure Keys
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <textarea
                  rows={3}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder="Describe the image to generate (e.g., Isometric glass data center floating above a sunlit mountain valley)..."
                  className="w-full p-3.5 rounded-xl bg-black/40 border border-white/[0.08] text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-[#7A88FF]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] text-zinc-400">Aspect Ratio</label>
                  <select
                    value={aspectRatio}
                    onChange={(e) => setAspectRatio(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/[0.08] text-xs text-white"
                  >
                    <option value="1:1" className="bg-[#0F1117]">1:1 (1024×1024)</option>
                    <option value="16:9" className="bg-[#0F1117]">16:9 Landscape (1344×768)</option>
                    <option value="9:16" className="bg-[#0F1117]">9:16 Portrait (768×1344)</option>
                    <option value="4:3" className="bg-[#0F1117]">4:3 Standard (1152×896)</option>
                    <option value="3:4" className="bg-[#0F1117]">3:4 Editorial (896×1152)</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] text-zinc-400">Style Preset</label>
                  <select
                    value={style}
                    onChange={(e) => setStyle(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/[0.08] text-xs text-white"
                  >
                    <option value="photorealistic" className="bg-[#0F1117]">Photorealistic</option>
                    <option value="cinematic" className="bg-[#0F1117]">Cinematic Lighting</option>
                    <option value="digital_art" className="bg-[#0F1117]">Digital Illustration</option>
                    <option value="architectural" className="bg-[#0F1117]">Architectural Render</option>
                    <option value="minimalist" className="bg-[#0F1117]">Minimalist Vector</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] text-zinc-400">Provider</label>
                  <select
                    value={provider}
                    onChange={(e) => setProvider(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/[0.08] text-xs text-white"
                  >
                    <option value="auto" className="bg-[#0F1117]">Auto-Select Configured</option>
                    <option value="gemini" className="bg-[#0F1117]">Google Gemini Image</option>
                    <option value="openai" className="bg-[#0F1117]">OpenAI DALL-E 3</option>
                    <option value="huggingface" className="bg-[#0F1117]">Hugging Face FLUX</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] text-zinc-400">Reference Image (Optional Variation)</label>
                  <div className="flex items-center gap-2">
                    <input
                      ref={refFileRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) readFileAsDataUrl(f, setRefImageUrl);
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => refFileRef.current?.click()}
                      className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs text-zinc-300"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>{refImageUrl ? 'Image Attached' : 'Upload Ref'}</span>
                    </button>
                    {refImageUrl && (
                      <button
                        type="button"
                        onClick={() => setRefImageUrl(null)}
                        className="p-2 rounded-xl bg-white/[0.04] hover:bg-rose-500/20 text-zinc-400 hover:text-rose-300"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {genError && (
                <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-start gap-2.5 text-xs text-amber-200">
                  <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <div className="font-semibold">Image Provider Notice</div>
                    <p className="text-amber-300/90 leading-relaxed">{genError}</p>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <label className="flex items-center gap-2 text-xs text-zinc-400 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={enhanceEnabled}
                    onChange={(e) => setEnhanceEnabled(e.target.checked)}
                    className="rounded border-zinc-700 bg-black/40 text-[#4F55FF]"
                  />
                  <span>Enhance prompt automatically before generation</span>
                </label>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleEnhancePrompt}
                    disabled={!prompt.trim() || isEnhancing}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] disabled:opacity-40 border border-white/[0.08] text-xs text-zinc-200"
                  >
                    {isEnhancing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5 text-[#7A88FF]" />}
                    <span>Enhance Prompt</span>
                  </button>

                  <button
                    type="submit"
                    disabled={!prompt.trim() || isGenerating}
                    className="flex items-center gap-2 px-5 py-2 rounded-xl bg-[#4F55FF] hover:bg-[#5F65FF] disabled:opacity-40 text-white text-xs font-semibold shadow-lg shadow-[#4F55FF]/20"
                  >
                    {isGenerating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
                    <span>{isGenerating ? 'Generating...' : 'Generate Image'}</span>
                  </button>
                </div>
              </div>
            </form>

            {/* Generated Image Library */}
            <div className="space-y-3">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Image Library ({gallery.length})
              </h2>

              {gallery.length === 0 ? (
                <div className="p-12 rounded-2xl bg-[#0F1117] border border-white/[0.06] text-center space-y-2">
                  <ImageIcon className="w-8 h-8 text-zinc-600 mx-auto" />
                  <div className="text-xs text-zinc-400">
                    No generated images yet. Configure a Gemini, OpenAI, or Hugging Face key to generate and save artwork here.
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {gallery.map(item => (
                    <div
                      key={item.id}
                      className="rounded-2xl bg-[#0F1117] border border-white/[0.06] overflow-hidden flex flex-col"
                    >
                      <div className="aspect-square bg-black/50 overflow-hidden relative group">
                        <img
                          src={item.image_url}
                          alt={item.prompt}
                          className="w-full h-full object-cover"
                        />
                        <div className="absolute top-2 right-2 flex items-center gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity">
                          <a
                            href={item.image_url}
                            download={`neurachat-${item.id}.png`}
                            className="p-2 rounded-lg bg-black/70 hover:bg-black text-white"
                            title="Download PNG"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </a>
                          <button
                            onClick={() => handleDeleteImage(item.id)}
                            className="p-2 rounded-lg bg-black/70 hover:bg-rose-600 text-white"
                            title="Delete"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      <div className="p-3.5 space-y-1.5">
                        <p className="text-xs text-zinc-200 line-clamp-2">{item.prompt}</p>
                        <div className="flex items-center justify-between text-[10px] font-mono text-zinc-500">
                          <span>{item.provider} · {item.aspect_ratio}</span>
                          <span>{item.resolution}</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'vision' && (
          <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left: Image Upload & Task Config */}
            <div className="lg:col-span-5 space-y-4">
              <div className="p-5 rounded-2xl bg-[#0F1117] border border-white/[0.07] space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-zinc-200">Vision Analysis Mode</span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${
                      selectedModelSupportsVision
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : 'bg-amber-500/15 text-amber-300'
                    }`}
                  >
                    {selectedModelSupportsVision ? 'Native Vision Ready' : 'Text-Only Model Selected'}
                  </span>
                </div>

                {/* Task selector pills */}
                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    { id: 'describe', label: 'Describe', icon: <Eye className="w-3 h-3" /> },
                    { id: 'ocr', label: 'OCR Text', icon: <ScanText className="w-3 h-3" /> },
                    { id: 'diagram', label: 'Diagram', icon: <Layers className="w-3 h-3" /> },
                    { id: 'chart', label: 'Chart', icon: <BarChart className="w-3 h-3" /> },
                    { id: 'screenshot', label: 'Code/UI', icon: <TerminalSquare className="w-3 h-3" /> },
                    { id: 'compare', label: 'Compare', icon: <GitCompare className="w-3 h-3" /> },
                  ].map(t => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setVisionTask(t.id as any)}
                      className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-xl text-[11px] font-medium border transition-colors ${
                        visionTask === t.id
                          ? 'bg-[#4F55FF]/20 border-[#4F55FF] text-white'
                          : 'bg-white/[0.02] border-white/[0.06] text-zinc-400 hover:text-white'
                      }`}
                    >
                      {t.icon}
                      <span>{t.label}</span>
                    </button>
                  ))}
                </div>

                {/* Model selector */}
                <div className="space-y-1">
                  <label className="text-[11px] text-zinc-400">Target Model</label>
                  <select
                    value={visionModel}
                    onChange={(e) => setVisionModel(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/[0.08] text-xs text-white"
                  >
                    {models.map(m => (
                      <option key={m.id} value={m.id} className="bg-[#0F1117]">
                        {m.short_name || m.name} {m.supports_vision ? '(Vision)' : '(Text Only)'}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Primary Image Upload */}
                <div className="space-y-2">
                  <input
                    ref={vFile1Ref}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) readFileAsDataUrl(f, setVisionImg1);
                    }}
                  />
                  {visionImg1 ? (
                    <div className="relative rounded-xl overflow-hidden border border-white/[0.1] bg-black/40">
                      <img src={visionImg1} alt="Primary upload" className="w-full max-h-52 object-contain" />
                      <button
                        type="button"
                        onClick={() => setVisionImg1(null)}
                        className="absolute top-2 right-2 p-1.5 rounded-lg bg-black/70 text-white hover:bg-rose-600"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => vFile1Ref.current?.click()}
                      className="w-full py-8 rounded-xl border border-dashed border-white/[0.15] hover:border-[#7A88FF]/50 bg-black/20 flex flex-col items-center gap-2 text-xs text-zinc-400 hover:text-white transition-colors"
                    >
                      <Upload className="w-5 h-5 text-[#7A88FF]" />
                      <span>Upload Photo, Chart, Diagram or Screenshot</span>
                    </button>
                  )}
                </div>

                {/* Optional Comparison Image */}
                {visionTask === 'compare' && (
                  <div className="space-y-2">
                    <input
                      ref={vFile2Ref}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) readFileAsDataUrl(f, setVisionImg2);
                      }}
                    />
                    {visionImg2 ? (
                      <div className="relative rounded-xl overflow-hidden border border-white/[0.1] bg-black/40">
                        <img src={visionImg2} alt="Second image" className="w-full max-h-40 object-contain" />
                        <button
                          type="button"
                          onClick={() => setVisionImg2(null)}
                          className="absolute top-2 right-2 p-1.5 rounded-lg bg-black/70 text-white hover:bg-rose-600"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => vFile2Ref.current?.click()}
                        className="w-full py-5 rounded-xl border border-dashed border-white/[0.15] hover:border-teal-400/50 bg-black/20 flex flex-col items-center gap-1.5 text-xs text-zinc-400"
                      >
                        <GitCompare className="w-4 h-4 text-teal-400" />
                        <span>Upload Second Image for Comparison</span>
                      </button>
                    )}
                  </div>
                )}

                <textarea
                  rows={2}
                  value={visionPrompt}
                  onChange={(e) => setVisionPrompt(e.target.value)}
                  placeholder="Optional specific question (e.g., What error is shown on line 14?)..."
                  className="w-full p-3 rounded-xl bg-black/40 border border-white/[0.08] text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-[#7A88FF]"
                />

                <button
                  type="button"
                  onClick={handleAnalyzeVision}
                  disabled={!visionImg1 || isAnalyzing}
                  className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-[#4F55FF] hover:bg-[#5F65FF] disabled:opacity-40 text-white text-xs font-semibold"
                >
                  {isAnalyzing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Eye className="w-4 h-4" />}
                  <span>{isAnalyzing ? 'Inspecting Image...' : 'Analyze Image'}</span>
                </button>
              </div>
            </div>

            {/* Right: Analysis Output */}
            <div className="lg:col-span-7 bg-[#0F1117] border border-white/[0.07] rounded-2xl p-6 flex flex-col space-y-4">
              <div className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Vision Inspection & Model Output
              </div>

              {visionError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
                  {visionError}
                </div>
              )}

              {visionResult ? (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                    <span className="px-2 py-1 rounded bg-white/[0.05] text-zinc-300">
                      {visionResult.metadata.dimensions} · {visionResult.metadata.format}
                    </span>
                    <span className="px-2 py-1 rounded bg-white/[0.05] text-zinc-300">
                      {visionResult.metadata.size_kb} KB
                    </span>
                    <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded bg-white/[0.05] text-zinc-300">
                      <span
                        className="w-2.5 h-2.5 rounded-full border border-white/20"
                        style={{ backgroundColor: visionResult.metadata.average_color_hex }}
                      />
                      {visionResult.metadata.average_color_hex}
                    </span>
                    <span
                      className={`px-2 py-1 rounded flex items-center gap-1 ${
                        visionResult.status === 'success'
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : 'bg-amber-500/15 text-amber-300'
                      }`}
                    >
                      {visionResult.status === 'success' ? (
                        <CheckCircle2 className="w-3 h-3" />
                      ) : (
                        <AlertCircle className="w-3 h-3" />
                      )}
                      {visionResult.model_used}
                    </span>
                  </div>

                  <div className="prose prose-invert prose-sm max-w-none text-zinc-200 leading-relaxed">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{visionResult.analysis}</ReactMarkdown>
                  </div>
                </div>
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center py-20 text-center space-y-2 text-zinc-500 text-xs">
                  <Eye className="w-8 h-8 text-zinc-600" />
                  <p>Upload an image and click &ldquo;Analyze Image&rdquo; to inspect metadata, OCR text, or run multimodal vision Q&amp;A.</p>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
