import React, { useState, useEffect, useRef, useMemo } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  ChevronDown,
  Share2,
  MoreHorizontal,
  Copy,
  Check,
  RotateCcw,
  ThumbsUp,
  ArrowRight,
  Sparkles,
  Cpu,
  Layers,
  ShieldCheck,
  Zap,
  Globe,
  Lightbulb,
  Radio,
  BookOpen,
  Scale,
  Palette,
  Volume2,
  VolumeX,
  Download,
  FileText,
  Printer,
  Code2,
  GraduationCap,
  Search,
  Wrench
} from 'lucide-react';
import { Message, ChatMode, ModelTier, ToolActivityItem } from '../types';

interface ChatAreaProps {
  messages: Message[];
  streamingContent: string;
  streamingToolActivities?: ToolActivityItem[];
  isStreaming: boolean;
  onSendPrompt: (prompt: string, mode?: ChatMode) => void;
  onRegenerate: () => void;
  activeModelName: string;
  isFineTuned: boolean;
  activeMode: ChatMode;
  activeTier: ModelTier;
  onOpenModelModal?: () => void;
  onOpenTierModal?: () => void;
}

export const ChatArea: React.FC<ChatAreaProps> = ({
  messages,
  streamingContent,
  streamingToolActivities = [],
  isStreaming,
  onSendPrompt,
  onRegenerate,
  activeModelName,
  isFineTuned,
  activeMode,
  activeTier,
  onOpenModelModal,
  onOpenTierModal
}) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedCodeIdx, setCopiedCodeIdx] = useState<string | null>(null);
  const [feedbackGiven, setFeedbackGiven] = useState<Record<string, 'up' | 'down'>>({});
  const [shareCopied, setShareCopied] = useState(false);
  const [expandedThinking, setExpandedThinking] = useState<Record<string, boolean>>({});
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const utterancesRef = useRef<SpeechSynthesisUtterance[]>([]);
  const synthHeartbeatRef = useRef<any>(null);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);

  const exportMenuRef = useRef<HTMLDivElement>(null);

  // Load and cache browser voices for text-to-speech
  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const updateVoices = () => {
      try {
        const v = window.speechSynthesis.getVoices();
        if (v && v.length > 0) {
          setVoices(v);
        }
      } catch (err) {
        console.warn("Could not load speech synthesis voices:", err);
      }
    };
    updateVoices();
    window.speechSynthesis.onvoiceschanged = updateVoices;
    return () => {
      if ('speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel();
        } catch (_) {}
      }
      if (synthHeartbeatRef.current) {
        clearInterval(synthHeartbeatRef.current);
        synthHeartbeatRef.current = null;
      }
    };
  }, []);

  // Close export menu on outside click
  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  // Auto-scroll
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, streamingContent]);

  const copyToClipboard = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const copyCode = (codeText: string, idx: string) => {
    navigator.clipboard.writeText(codeText);
    setCopiedCodeIdx(idx);
    setTimeout(() => setCopiedCodeIdx(null), 2000);
  };

  const handleShare = () => {
    navigator.clipboard.writeText(window.location.href);
    setShareCopied(true);
    setTimeout(() => setShareCopied(false), 2000);
  };

  // Clean markdown syntax for smooth speech playback
  const cleanMarkdownForSpeech = (rawText: string): string => {
    if (!rawText) return '';
    return rawText
      .replace(/```[\s\S]*?```/g, ' [Code snippet omitted for audio playback]. ')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/https?:\/\/\S+/g, '')
      .replace(/^#{1,6}\s+/gm, '')
      .replace(/[*_]{1,3}([^*_]+)[*_]{1,3}/g, '$1')
      .replace(/^>\s+/gm, '')
      .replace(/^[-*+]\s+/gm, '')
      .replace(/^\d+\.\s+/gm, '')
      .replace(/<[^>]+>/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  };

  const stopSpeaking = () => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch (_) {}
    }
    if (synthHeartbeatRef.current) {
      clearInterval(synthHeartbeatRef.current);
      synthHeartbeatRef.current = null;
    }
    utterancesRef.current = [];
    setSpeakingId(null);
  };

  // Text-To-Speech (Robust chunked TTS Audio Playback with GC prevention)
  const toggleSpeak = (text: string, id: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      alert("Text-to-speech audio synthesis is not supported in this browser.");
      return;
    }

    if (speakingId === id) {
      stopSpeaking();
      return;
    }

    stopSpeaking();

    const cleanText = cleanMarkdownForSpeech(text);
    if (!cleanText) return;

    // Split text into digestible chunks (< 180 chars) at punctuation to avoid Chromium buffer limits
    const sentenceRegex = /[^.!?\n;]+[.!?\n;]+|[^.!?\n;]+$/g;
    const rawChunks = cleanText.match(sentenceRegex) || [cleanText];
    const chunks: string[] = [];

    for (const chunk of rawChunks) {
      const trimmed = chunk.trim();
      if (!trimmed) continue;
      if (trimmed.length <= 180) {
        chunks.push(trimmed);
      } else {
        const subWords = trimmed.split(' ');
        let cur = '';
        for (const w of subWords) {
          if ((cur + ' ' + w).length > 160) {
            if (cur) chunks.push(cur.trim());
            cur = w;
          } else {
            cur = cur ? `${cur} ${w}` : w;
          }
        }
        if (cur) chunks.push(cur.trim());
      }
    }

    if (chunks.length === 0) return;

    // Find best natural voice
    const availableVoices = voices.length > 0 ? voices : window.speechSynthesis.getVoices();
    const preferredVoice =
      availableVoices.find(v => v.lang.startsWith('en') && (v.name.includes('Natural') || v.name.includes('Google') || v.name.includes('Neural') || v.name.includes('Online'))) ||
      availableVoices.find(v => v.lang.startsWith('en')) ||
      availableVoices[0];

    // Ensure synth is unpaused
    if (window.speechSynthesis.paused) {
      window.speechSynthesis.resume();
    }

    const utterances: SpeechSynthesisUtterance[] = [];
    chunks.forEach((chunkText, idx) => {
      const utter = new SpeechSynthesisUtterance(chunkText);
      utter.rate = 1.0;
      utter.pitch = 1.0;
      if (preferredVoice) utter.voice = preferredVoice;

      if (idx === chunks.length - 1) {
        utter.onend = () => {
          stopSpeaking();
        };
      }
      utter.onerror = (e) => {
        if (e.error !== 'interrupted' && e.error !== 'canceled') {
          console.warn("Speech synthesis playback error:", e);
        }
        if (idx === chunks.length - 1) {
          stopSpeaking();
        }
      };

      utterances.push(utter);
    });

    // Retain references to prevent V8 garbage-collection audio cutoff bug
    utterancesRef.current = utterances;
    setSpeakingId(id);

    // Speak all queued utterances
    utterances.forEach(u => window.speechSynthesis.speak(u));

    // Watchdog heartbeat: auto-resume every 4s to prevent Chromium 15s freeze bug
    synthHeartbeatRef.current = setInterval(() => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        if (!window.speechSynthesis.speaking) {
          stopSpeaking();
        } else if (window.speechSynthesis.paused) {
          window.speechSynthesis.resume();
        }
      }
    }, 4000);
  };

  // Export as Markdown
  const exportMarkdown = () => {
    if (messages.length === 0) return;
    let md = `# NeuraChat Conversation\nExported: ${new Date().toLocaleString()}\nModel: ${activeModelName}\n\n---\n\n`;
    messages.forEach(m => {
      md += `### ${m.role === 'user' ? 'User' : 'NeuraChat'}\n\n${m.content}\n\n---\n\n`;
    });
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `neurachat-session-${Date.now()}.md`;
    a.click();
    URL.revokeObjectURL(url);
    setExportMenuOpen(false);
  };

  // Export as PDF / Print
  const exportPDF = () => {
    setExportMenuOpen(false);
    window.print();
  };

  // Copy full transcript
  const copyTranscript = () => {
    const text = messages.map(m => `[${m.role === 'user' ? 'You' : 'NeuraChat'}]:\n${m.content}`).join('\n\n---\n\n');
    navigator.clipboard.writeText(text);
    alert("Full conversation transcript copied to clipboard!");
    setExportMenuOpen(false);
  };

  const toggleThinking = (id: string) => {
    setExpandedThinking(prev => ({
      ...prev,
      [id]: prev[id] === undefined ? false : !prev[id]
    }));
  };

  const modelDisplayName = useMemo(() => {
    if (!activeModelName) return 'Qwen 2.5 (0.5B)';
    if (activeModelName.includes('Qwen2.5-0.5B')) return 'NeuraChat 2.5 (0.5B)';
    if (activeModelName.includes('TinyLlama')) return 'NeuraChat Llama (1.1B)';
    return activeModelName.split('/').pop() || activeModelName;
  }, [activeModelName]);

  const tierBadge = useMemo(() => {
    switch (activeTier) {
      case 'pro':
        return { label: 'PRO TIER', color: 'text-[#828FF8] bg-[#828FF8]/10 border-[#828FF8]/30' };
      case 'enterprise':
        return { label: 'ENTERPRISE', color: 'text-[#4EE1B8] bg-[#4EE1B8]/10 border-[#4EE1B8]/30' };
      default:
        return { label: 'STANDARD (FREE)', color: 'text-zinc-400 bg-white/[0.04] border-white/10' };
    }
  }, [activeTier]);

  const modeBadgeInfo = useMemo(() => {
    switch (activeMode) {
      case 'fast':
        return { label: 'Fast Mode', icon: <Zap className="w-3 h-3 text-[#4EE1B8]" /> };
      case 'balanced':
        return { label: 'Balanced Mode', icon: <Layers className="w-3 h-3 text-[#828FF8]" /> };
      case 'deep_thinking':
        return { label: 'Advanced Reasoning', icon: <Lightbulb className="w-3 h-3 text-amber-400" /> };
      case 'research':
        return { label: 'Research Mode', icon: <Search className="w-3 h-3 text-cyan-400" /> };
      case 'coding':
        return { label: 'Coding Mode', icon: <Code2 className="w-3 h-3 text-blue-400" /> };
      case 'learning':
        return { label: 'Learning Mode', icon: <GraduationCap className="w-3 h-3 text-purple-400" /> };
      case 'sketch':
        return { label: 'Sketch (Media Studio)', icon: <Palette className="w-3 h-3 text-pink-400" /> };
      case 'detailed':
        return { label: 'Learning Mode', icon: <GraduationCap className="w-3 h-3 text-purple-400" /> };
      case 'everything':
      case 'all_rounder':
        return { label: 'Balanced Mode', icon: <Layers className="w-3 h-3 text-[#828FF8]" /> };
      default:
        return { label: 'Balanced Mode', icon: <Layers className="w-3 h-3 text-[#828FF8]" /> };
    }
  }, [activeMode]);

  // Group messages into QA pairs
  const pairs = useMemo(() => {
    const result: { userMsg?: Message; asstMsg?: Message; isCurrentStream?: boolean }[] = [];
    for (let i = 0; i < messages.length; i++) {
      if (messages[i].role === 'user') {
        const next = messages[i + 1];
        if (next && next.role === 'assistant') {
          result.push({ userMsg: messages[i], asstMsg: next });
          i++;
        } else {
          result.push({ userMsg: messages[i] });
        }
      } else if (messages[i].role === 'assistant') {
        result.push({ asstMsg: messages[i] });
      }
    }
    if (isStreaming) {
      const last = result[result.length - 1];
      if (last && last.userMsg && !last.asstMsg) {
        last.isCurrentStream = true;
      } else {
        result.push({ isCurrentStream: true });
      }
    }
    return result;
  }, [messages, isStreaming]);

  // Parse `<think>` tags
  const parseResponseContent = (rawText: string) => {
    if (!rawText) return { thinking: null, body: '' };
    const thinkMatch = rawText.match(/<think>([\s\S]*?)<\/think>/);
    if (thinkMatch) {
      const thinking = thinkMatch[1].trim();
      const body = rawText.replace(/<think>[\s\S]*?<\/think>/, '').trim();
      return { thinking, body };
    }
    return { thinking: null, body: rawText };
  };

  // Contextual follow-up suggestions
  const dynamicFollowUps = useMemo(() => {
    if (messages.length === 0) return [];
    const lastUser = [...messages].reverse().find(m => m.role === 'user')?.content.toLowerCase() || '';

    if (lastUser.includes('battery') || lastUser.includes('solid')) {
      return [
        'When could solid-state cells reach mainstream cars?',
        'What is a dendrite and why does it matter in batteries?',
        'Which manufacturers and research labs are leading this?'
      ];
    }
    if (lastUser.includes('cyber') || lastUser.includes('security')) {
      return [
        'What are the most common cyber attack vectors in 2026?',
        'How does zero-trust network architecture work?',
        'What is the difference between symmetric and asymmetric encryption?'
      ];
    }
    if (lastUser.includes('python') || lastUser.includes('code') || lastUser.includes('programming')) {
      return [
        'Can you show a complete working example with error handling?',
        'What is the Big O time and space complexity of this approach?',
        'How would you refactor this for high concurrency?'
      ];
    }
    return [
      'Can you explain this with a practical real-world analogy?',
      'What are the primary technical trade-offs to consider?',
      'What are the next recommended steps or follow-ups?'
    ];
  }, [messages]);

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden bg-[#090A0D]">
      {/* Top Header Bar */}
      <header className="h-14 px-6 flex items-center justify-between border-b border-white/[0.04] shrink-0 bg-[#090A0D]/80 backdrop-blur-md z-10 print:hidden">
        {/* Model Switcher & Tier Badge */}
        <div className="flex items-center space-x-2">
          <button
            onClick={onOpenModelModal}
            className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg hover:bg-white/[0.05] text-zinc-200 hover:text-white text-sm font-medium transition-colors group"
          >
            <span>{modelDisplayName}</span>
            <ChevronDown className="w-3.5 h-3.5 text-zinc-400 group-hover:text-white transition-colors" />
          </button>

          {/* Tier Pill */}
          <button
            onClick={onOpenTierModal}
            className={`text-[10px] font-mono px-2 py-0.5 rounded-full border transition-all hover:scale-105 ${tierBadge.color}`}
            title="Click to view pricing & model tiers"
          >
            {tierBadge.label}
          </button>
        </div>

        {/* Right Action Icons (Export, Share, Plans) */}
        <div className="flex items-center space-x-2">
          {/* Export Dropdown Menu */}
          <div className="relative" ref={exportMenuRef}>
            <button
              onClick={() => setExportMenuOpen(!exportMenuOpen)}
              disabled={messages.length === 0}
              className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg border border-white/[0.08] hover:bg-white/[0.05] text-xs font-medium text-zinc-300 hover:text-white disabled:opacity-30 transition-colors"
              title="Export Conversation as PDF, Markdown, or Copy"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export</span>
              <ChevronDown className={`w-3 h-3 text-zinc-400 transition-transform ${exportMenuOpen ? 'rotate-180' : ''}`} />
            </button>

            {exportMenuOpen && (
              <div className="absolute right-0 top-full mt-1.5 w-56 bg-[#121318] border border-white/[0.1] rounded-xl shadow-2xl p-1 z-50 space-y-0.5 animate-fade-in backdrop-blur-xl">
                <button
                  onClick={exportMarkdown}
                  className="w-full flex items-center space-x-2 px-3 py-2 text-xs text-zinc-300 hover:text-white hover:bg-white/[0.05] rounded-lg text-left transition-colors"
                >
                  <FileText className="w-3.5 h-3.5 text-[#7A88FF]" />
                  <span>Export as Markdown (.md)</span>
                </button>
                <button
                  onClick={exportPDF}
                  className="w-full flex items-center space-x-2 px-3 py-2 text-xs text-zinc-300 hover:text-white hover:bg-white/[0.05] rounded-lg text-left transition-colors"
                >
                  <Printer className="w-3.5 h-3.5 text-[#4EE1B8]" />
                  <span>Print / Save as PDF</span>
                </button>
                <button
                  onClick={copyTranscript}
                  className="w-full flex items-center space-x-2 px-3 py-2 text-xs text-zinc-300 hover:text-white hover:bg-white/[0.05] rounded-lg text-left transition-colors"
                >
                  <Copy className="w-3.5 h-3.5 text-zinc-400" />
                  <span>Copy Full Transcript</span>
                </button>
              </div>
            )}
          </div>

          {/* Share Button */}
          <button
            onClick={handleShare}
            className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg border border-white/[0.08] hover:bg-white/[0.05] text-xs font-medium text-zinc-300 hover:text-white transition-colors"
          >
            {shareCopied ? (
              <>
                <Check className="w-3.5 h-3.5 text-[#4EE1B8]" />
                <span className="text-[#4EE1B8]">Link copied</span>
              </>
            ) : (
              <span>Share</span>
            )}
          </button>

          <button
            onClick={onOpenTierModal}
            className="px-2.5 py-1.5 rounded-lg border border-white/[0.08] hover:bg-white/[0.05] text-xs font-medium text-zinc-400 hover:text-white transition-colors"
            title="Pricing, Rates & Model Tiers"
          >
            Rates & Plans
          </button>
        </div>
      </header>

      {/* Main Scrollable Canvas */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 md:px-8 py-6">
        <div className="max-w-3xl mx-auto space-y-12 pb-8">
          {/* Welcome Screen */}
          {messages.length === 0 && !isStreaming && (
            <div className="pt-12 pb-6 space-y-8 animate-fade-in">
              <div className="space-y-3">
                <h1 className="font-serif text-3xl md:text-5xl text-zinc-100 tracking-tight font-normal">
                  What actually changes with solid-state batteries?
                </h1>
                
                {/* Meta status badge */}
                <div className="flex items-center space-x-2 text-xs text-zinc-400">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/[0.04] border border-white/[0.06]">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#4F55FF] animate-pulse" />
                    <span className="text-zinc-300 font-medium">{modelDisplayName}</span>
                  </span>
                  <span>·</span>
                  <span className="flex items-center gap-1">
                    {modeBadgeInfo.icon}
                    <span>{modeBadgeInfo.label}</span>
                  </span>
                  <span>·</span>
                  <span>100% Private & Offline</span>
                </div>
              </div>

              {/* 3 Knowledge / Context Cards */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div 
                  onClick={() => onSendPrompt("What actually changes with solid-state batteries?")}
                  className="p-3.5 rounded-xl bg-white/[0.02] hover:bg-white/[0.05] border border-white/[0.06] hover:border-white/[0.12] transition-all cursor-pointer group"
                >
                  <div className="text-[11px] font-mono text-zinc-500 mb-1">domain.battery</div>
                  <div className="text-xs font-medium text-zinc-200 group-hover:text-white leading-snug">
                    Explainer: how solid electrolytes replace liquid cells
                  </div>
                </div>

                <div 
                  onClick={() => onSendPrompt("Explain how Qwen 2.5 performs local neural inference.")}
                  className="p-3.5 rounded-xl bg-white/[0.02] hover:bg-white/[0.05] border border-white/[0.06] hover:border-white/[0.12] transition-all cursor-pointer group"
                >
                  <div className="text-[11px] font-mono text-zinc-500 mb-1">weights.safetensors</div>
                  <div className="text-xs font-medium text-zinc-200 group-hover:text-white leading-snug">
                    Industry report on next-generation lightweight models
                  </div>
                </div>

                <div 
                  onClick={() => onSendPrompt("Sketch a cinematic neon cyberpunk Tokyo street in midnight rain with camera tracking motion", "sketch")}
                  className="p-3.5 rounded-xl bg-white/[0.02] hover:bg-white/[0.05] border border-white/[0.06] hover:border-pink-500/30 transition-all cursor-pointer group"
                >
                  <div className="text-[11px] font-mono text-pink-400 mb-1 flex items-center gap-1">
                    <Palette className="w-3 h-3" />
                    <span>sketch.studio</span>
                  </div>
                  <div className="text-xs font-medium text-zinc-200 group-hover:text-white leading-snug">
                    Generate cinematic visual concepts & video camera directions
                  </div>
                </div>
              </div>

              {/* Keep Exploring Starter Prompts */}
              <div className="pt-4 space-y-3">
                <h3 className="font-serif text-xl text-zinc-200 font-normal">
                  Keep exploring
                </h3>
                <div className="space-y-1">
                  {[
                    "When could solid-state cells reach mainstream cars?",
                    "What is a dendrite and why does it matter?",
                    "Which companies are working on this?"
                  ].map((prompt, idx) => (
                    <button
                      key={idx}
                      onClick={() => onSendPrompt(prompt)}
                      className="w-full flex items-center justify-between py-2.5 px-3 rounded-lg hover:bg-white/[0.04] text-left text-sm text-zinc-300 hover:text-white group transition-colors"
                    >
                      <span>{prompt}</span>
                      <ArrowRight className="w-3.5 h-3.5 text-zinc-600 group-hover:text-zinc-300 group-hover:translate-x-0.5 transition-all" />
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Render QA Pairs in Editorial Style */}
          {pairs.map((pair, index) => {
            const userText = pair.userMsg?.content || '';
            const rawAsstText = pair.asstMsg?.content || (pair.isCurrentStream ? streamingContent : '');
            const tokensCount = pair.asstMsg?.tokens_count || (pair.isCurrentStream ? Math.floor(streamingContent.length / 4) : 0);
            const pairId = pair.asstMsg?.id || `pair_${index}`;
            const { thinking, body } = parseResponseContent(rawAsstText);
            const isThinkingOpen = expandedThinking[pairId] !== false;
            const isSpeaking = speakingId === pairId;

            return (
              <article key={pairId} className="space-y-6 pt-2">
                {/* 1. Big Serif Headline for User Question */}
                {userText && (
                  <div className="space-y-3">
                    {/* Render User Uploaded Image Card if present */}
                    {pair.userMsg?.image_url && (
                      <div className="pt-2">
                        <div className="inline-block max-w-sm rounded-2xl overflow-hidden border border-white/10 shadow-2xl bg-[#14151C] p-1.5 animate-fade-in">
                          <img
                            src={pair.userMsg.image_url}
                            alt="User uploaded reference"
                            className="w-full h-auto max-h-72 object-contain rounded-xl"
                          />
                        </div>
                      </div>
                    )}

                    <h2 className="font-serif text-2xl md:text-4xl text-zinc-100 tracking-tight font-normal leading-snug">
                      {userText}
                    </h2>

                    {/* Metadata Badge Pill */}
                    <div className="flex items-center space-x-2 text-xs text-zinc-400">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/[0.04] border border-white/[0.06] text-zinc-300">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#4F55FF]" />
                        <span>Answered locally</span>
                      </span>
                      <span>·</span>
                      <span className="flex items-center gap-1 text-zinc-400">
                        {modeBadgeInfo.icon}
                        <span>{modeBadgeInfo.label}</span>
                      </span>
                      <span>·</span>
                      <span className="text-zinc-500 font-mono">
                        {tokensCount > 0 ? `${tokensCount} tokens` : 'Streaming'}
                      </span>
                    </div>

                    {/* 3 Source / Context Cards */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 pt-1">
                      <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.05]">
                        <div className="text-[10px] font-mono text-zinc-500 mb-0.5">domain.model</div>
                        <div className="text-xs font-medium text-zinc-300 truncate">
                          {modelDisplayName}
                        </div>
                      </div>
                      <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.05]">
                        <div className="text-[10px] font-mono text-zinc-500 mb-0.5">tier.rate</div>
                        <div className="text-xs font-medium text-zinc-300 truncate">
                          {activeTier.toUpperCase()} · $0.00 / 1K
                        </div>
                      </div>
                      <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.05]">
                        <div className="text-[10px] font-mono text-zinc-500 mb-0.5">mode.execution</div>
                        <div className="text-xs font-medium text-zinc-300 truncate">
                          {modeBadgeInfo.label}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Tool Activity Indicators */}
                {((pair.asstMsg?.tool_activities && pair.asstMsg.tool_activities.length > 0) ||
                  (pair.isCurrentStream && streamingToolActivities.length > 0)) && (
                  <div className="flex flex-wrap gap-2 my-2">
                    {(pair.isCurrentStream ? streamingToolActivities : pair.asstMsg?.tool_activities || []).map((t, tIdx) => (
                      <div
                        key={tIdx}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-mono ${
                          t.status === 'success'
                            ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
                            : t.status === 'approval_required'
                            ? 'bg-amber-500/10 border-amber-500/25 text-amber-300'
                            : 'bg-rose-500/10 border-rose-500/25 text-rose-300'
                        }`}
                      >
                        <Wrench className="w-3 h-3" />
                        <span>{t.tool_name}</span>
                        {t.execution_time_ms !== undefined && (
                          <span className="opacity-70">({t.execution_time_ms}ms)</span>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {/* Optional Collapsible Thinking Block */}
                {thinking && (
                  <div className="rounded-xl border border-white/[0.08] bg-[#0E0F14] overflow-hidden my-3">
                    <button
                      onClick={() => toggleThinking(pairId)}
                      className="w-full flex items-center justify-between p-3 text-xs text-zinc-400 hover:text-zinc-200 transition-colors bg-white/[0.02]"
                    >
                      <div className="flex items-center space-x-2">
                        <Lightbulb className="w-3.5 h-3.5 text-amber-400" />
                        <span className="font-medium text-zinc-300">Thought Process</span>
                        <span className="text-[10px] px-1.5 py-0.2 rounded bg-white/[0.05] text-zinc-500 font-mono">
                          Chain-of-thought
                        </span>
                      </div>
                      <ChevronDown className={`w-3.5 h-3.5 text-zinc-500 transition-transform ${isThinkingOpen ? 'rotate-180' : ''}`} />
                    </button>
                    {isThinkingOpen && (
                      <div className="p-3.5 text-xs text-zinc-400 font-mono bg-black/30 border-t border-white/[0.05] leading-relaxed whitespace-pre-wrap">
                        {thinking}
                      </div>
                    )}
                  </div>
                )}

                {/* 2. Assistant Response Content */}
                {body && (
                  <div className="pt-2 text-[15px] text-zinc-200 leading-relaxed font-normal space-y-4">
                    <ReactMarkdown
                      remarkPlugins={[remarkGfm]}
                      components={{
                        p({ children }) {
                          return <p className="mb-4 text-zinc-200 leading-relaxed">{children}</p>;
                        },
                        h1({ children }) {
                          return <h1 className="font-serif text-2xl text-zinc-100 font-normal mt-6 mb-3">{children}</h1>;
                        },
                        h2({ children }) {
                          return <h2 className="font-serif text-xl text-zinc-100 font-normal mt-5 mb-2.5">{children}</h2>;
                        },
                        h3({ children }) {
                          return <h3 className="text-base font-semibold text-zinc-200 mt-4 mb-2">{children}</h3>;
                        },
                        ul({ children }) {
                          return <ul className="list-disc pl-5 space-y-1.5 mb-4 text-zinc-300">{children}</ul>;
                        },
                        ol({ children }) {
                          return <ol className="list-decimal pl-5 space-y-1.5 mb-4 text-zinc-300">{children}</ol>;
                        },
                        code({ className, children }: any) {
                          const match = /language-(\w+)/.exec(className || '');
                          const codeString = String(children || '').replace(/\n$/, '');
                          const codeBlockId = `code_${index}_${Math.random().toString(36).substring(2, 6)}`;

                          if (match) {
                            return (
                              <div className="my-4 rounded-xl overflow-hidden border border-white/[0.08] bg-[#0C0D12]">
                                <div className="flex items-center justify-between px-3.5 py-1.5 bg-white/[0.02] border-b border-white/[0.06] text-xs text-zinc-400">
                                  <span className="font-mono text-[11px] uppercase tracking-wider text-[#7A88FF]">
                                    {match[1]}
                                  </span>
                                  <button
                                    onClick={() => copyCode(codeString, codeBlockId)}
                                    className="flex items-center space-x-1 text-[11px] hover:text-white transition-colors"
                                  >
                                    {copiedCodeIdx === codeBlockId ? (
                                      <>
                                        <Check className="w-3.5 h-3.5 text-[#4EE1B8]" />
                                        <span className="text-[#4EE1B8]">Copied</span>
                                      </>
                                    ) : (
                                      <>
                                        <Copy className="w-3.5 h-3.5" />
                                        <span>Copy</span>
                                      </>
                                    )}
                                  </button>
                                </div>
                                <pre className="p-3.5 overflow-x-auto font-mono text-xs text-zinc-200 leading-relaxed">
                                  <code>{children}</code>
                                </pre>
                              </div>
                            );
                          }
                          return (
                            <code className="bg-white/[0.07] px-1.5 py-0.5 rounded text-[#7A88FF] font-mono text-xs">
                              {children}
                            </code>
                          );
                        }
                      }}
                    >
                      {body}
                    </ReactMarkdown>

                    {pair.isCurrentStream && (
                      <span className="inline-block w-1.5 h-4 bg-[#7A88FF] animate-pulse ml-0.5 align-middle" />
                    )}

                    {/* Actions Toolbar (Copy, TTS Audio Speak, Thumbs Up, Regenerate) */}
                    {!pair.isCurrentStream && pair.asstMsg && (
                      <div className="flex items-center space-x-1 pt-3 text-zinc-500">
                        {/* Copy button */}
                        <button
                          onClick={() => copyToClipboard(body, pairId)}
                          className="p-1.5 hover:text-zinc-200 hover:bg-white/[0.04] rounded-lg transition-colors"
                          title="Copy answer"
                        >
                          {copiedId === pairId ? (
                            <Check className="w-4 h-4 text-[#4EE1B8]" />
                          ) : (
                            <Copy className="w-4 h-4" />
                          )}
                        </button>

                        {/* TTS Audio Speak/Listen button */}
                        <button
                          onClick={() => toggleSpeak(body, pairId)}
                          className={`flex items-center space-x-1.5 px-2 py-1 rounded-lg transition-colors ${
                            isSpeaking
                              ? 'text-[#7A88FF] bg-[#7A88FF]/15 border border-[#7A88FF]/30'
                              : 'hover:text-zinc-200 hover:bg-white/[0.04]'
                          }`}
                          title={isSpeaking ? "Click to stop playback" : "Listen aloud (Text-to-speech)"}
                        >
                          {isSpeaking ? (
                            <>
                              <VolumeX className="w-4 h-4 text-[#7A88FF]" />
                              <div className="flex space-x-0.5 items-center">
                                <span className="w-1 h-2 bg-[#7A88FF] rounded-full animate-pulse" />
                                <span className="w-1 h-3.5 bg-[#7A88FF] rounded-full animate-pulse" style={{ animationDelay: '100ms' }} />
                                <span className="w-1 h-1.5 bg-[#7A88FF] rounded-full animate-pulse" style={{ animationDelay: '200ms' }} />
                              </div>
                            </>
                          ) : (
                            <Volume2 className="w-4 h-4" />
                          )}
                        </button>

                        {/* Thumbs Up button */}
                        <button
                          onClick={() => setFeedbackGiven(prev => ({ ...prev, [pairId]: 'up' }))}
                          className={`p-1.5 hover:text-zinc-200 hover:bg-white/[0.04] rounded-lg transition-colors ${
                            feedbackGiven[pairId] === 'up' ? 'text-[#4EE1B8]' : ''
                          }`}
                          title="Helpful"
                        >
                          <ThumbsUp className="w-4 h-4" />
                        </button>

                        {/* Regenerate button */}
                        <button
                          onClick={onRegenerate}
                          className="p-1.5 hover:text-zinc-200 hover:bg-white/[0.04] rounded-lg transition-colors"
                          title="Regenerate response"
                        >
                          <RotateCcw className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* 3. Keep Exploring */}
                {index === pairs.length - 1 && !isStreaming && body && (
                  <div className="pt-6 space-y-2 border-t border-white/[0.06]">
                    <h3 className="font-serif text-lg text-zinc-200 font-normal">
                      Keep exploring
                    </h3>
                    <div className="space-y-0.5">
                      {dynamicFollowUps.map((question, qIdx) => (
                        <button
                          key={qIdx}
                          onClick={() => onSendPrompt(question, activeMode)}
                          className="w-full flex items-center justify-between py-2 px-2.5 rounded-lg hover:bg-white/[0.04] text-left text-sm text-zinc-300 hover:text-white group transition-colors"
                        >
                          <span>{question}</span>
                          <ArrowRight className="w-3.5 h-3.5 text-zinc-600 group-hover:text-zinc-300 group-hover:translate-x-0.5 transition-all" />
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      </div>
    </div>
  );
};
