import React, { useState, useEffect, useRef } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Send,
  Square,
  Sliders,
  Loader2,
  Languages,
  Activity,
  MessageSquare,
  Sparkles
} from 'lucide-react';
import { api } from '../services/api';
import { ChatMode, ModelInfo, VoiceSettingsInfo } from '../types';

interface VoiceAssistantViewProps {
  activeProjectId: string;
  models: ModelInfo[];
  activeModelId: string;
  onSwitchToTextChat: () => void;
}

interface VoiceTurn {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
}

export const VoiceAssistantView: React.FC<VoiceAssistantViewProps> = ({
  activeProjectId,
  models,
  activeModelId,
  onSwitchToTextChat
}) => {
  const [config, setConfig] = useState<VoiceSettingsInfo | null>(null);
  const [language, setLanguage] = useState('en-US');
  const [voiceName, setVoiceName] = useState('');
  const [speechRate, setSpeechRate] = useState(1.0);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [vadEnabled, setVadEnabled] = useState(true);
  const [selectedModel, setSelectedModel] = useState(activeModelId || 'Qwen/Qwen2.5-0.5B-Instruct');

  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [audioLevel, setAudioLevel] = useState(0);
  const [liveTranscript, setLiveTranscript] = useState('');
  const [textInput, setTextInput] = useState('');
  const [turns, setTurns] = useState<VoiceTurn[]>([]);
  const [conversationId, setConversationId] = useState<string | undefined>(undefined);
  const [voiceStatus, setVoiceStatus] = useState('Ready for hands-free Hindi, English, or multilingual voice chat.');

  // Refs for strict single-speech-queue & hardware cleanup
  const recognitionRef = useRef<any>(null);
  const activeStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const abortChatRef = useRef<AbortController | null>(null);
  const speechTokenRef = useRef<number>(0);

  // Load persisted voice preferences + system voices
  useEffect(() => {
    api.getVoiceConfig()
      .then(cfg => {
        setConfig(cfg);
        setLanguage(cfg.language || 'en-US');
        setVoiceName(cfg.voice_name || '');
        setSpeechRate(cfg.speech_rate || 1.0);
        setAutoSpeak(cfg.auto_speak ?? true);
        setVadEnabled(cfg.vad_enabled ?? true);
      })
      .catch(console.error);

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      const refreshVoices = () => {
        const list = window.speechSynthesis.getVoices();
        if (list.length > 0) setVoices(list);
      };
      refreshVoices();
      window.speechSynthesis.onvoiceschanged = refreshVoices;
    }

    return () => {
      interruptSpeech();
      stopListening();
      if (abortChatRef.current) abortChatRef.current.abort();
    };
  }, []);

  const persistConfig = (updates: Partial<VoiceSettingsInfo>) => {
    api.updateVoiceConfig({
      language: updates.language ?? language,
      voice_name: updates.voice_name ?? voiceName,
      speech_rate: updates.speech_rate ?? speechRate,
      auto_speak: updates.auto_speak ?? autoSpeak,
      vad_enabled: updates.vad_enabled ?? vadEnabled
    }).catch(console.error);
  };

  /**
   * Single Speech Queue Enforcement:
   * Immediately cancels any currently speaking utterance before queuing a new one,
   * guaranteeing NeuraChat never speaks two responses simultaneously.
   */
  const interruptSpeech = () => {
    speechTokenRef.current += 1;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {}
    }
    setIsSpeaking(false);
  };

  const speakResponse = (rawText: string) => {
    if (!autoSpeak || typeof window === 'undefined' || !('speechSynthesis' in window)) return;

    // Cancel any active speech first (single queue policy)
    interruptSpeech();
    const myToken = speechTokenRef.current;

    const clean = rawText
      .replace(/```[\s\S]*?```/g, ' Code block omitted. ')
      .replace(/[*_`#>~]/g, '')
      .replace(/\[([^\]]+)\]\([^\)]+\)/g, '$1')
      .trim();

    if (!clean) return;

    const utterance = new SpeechSynthesisUtterance(clean.slice(0, 1200));
    utterance.lang = language;
    utterance.rate = speechRate;

    // Pick matching voice by selected voiceName or target language prefix
    const langPrefix = language.split('-')[0].toLowerCase();
    const chosenVoice =
      voices.find(v => v.name === voiceName) ||
      voices.find(v => v.lang.toLowerCase() === language.toLowerCase()) ||
      voices.find(v => v.lang.toLowerCase().startsWith(langPrefix));
    if (chosenVoice) {
      utterance.voice = chosenVoice;
    }

    utterance.onstart = () => {
      if (speechTokenRef.current === myToken) setIsSpeaking(true);
    };
    utterance.onend = () => {
      if (speechTokenRef.current === myToken) setIsSpeaking(false);
    };
    utterance.onerror = () => {
      if (speechTokenRef.current === myToken) setIsSpeaking(false);
    };

    window.speechSynthesis.speak(utterance);
  };

  const stopListening = () => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onend = null;
        recognitionRef.current.stop();
      } catch {}
      recognitionRef.current = null;
    }
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (activeStreamRef.current) {
      activeStreamRef.current.getTracks().forEach(t => t.stop());
      activeStreamRef.current = null;
    }
    setAudioLevel(0);
    setIsListening(false);
  };

  const startListening = async () => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setVoiceStatus('Web Speech Recognition requires Chrome, Edge, or Safari. You can still type below.');
      return;
    }

    // Interrupt AI speech when user starts speaking
    interruptSpeech();

    try {
      if (vadEnabled && navigator.mediaDevices?.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        activeStreamRef.current = stream;

        const AudioCtx = (window as any).AudioContext || (window as any).webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          audioCtxRef.current = ctx;
          const src = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          src.connect(analyser);
          const dataArray = new Uint8Array(analyser.frequencyBinCount);

          const updateLevel = () => {
            analyser.getByteFrequencyData(dataArray);
            const avg = dataArray.reduce((a, b) => a + b, 0) / dataArray.length;
            setAudioLevel(Math.min(100, Math.round((avg / 128) * 100)));
            rafRef.current = requestAnimationFrame(updateLevel);
          };
          updateLevel();
        }
      }

      const rec = new SpeechRecognition();
      rec.continuous = false;
      rec.interimResults = true;
      rec.lang = language;

      let finalCaptured = '';

      rec.onstart = () => {
        setIsListening(true);
        setLiveTranscript('');
        setVoiceStatus(`Listening (${language})... Speak naturally.`);
      };

      rec.onresult = (evt: any) => {
        let interim = '';
        for (let i = evt.resultIndex; i < evt.results.length; i++) {
          const item = evt.results[i];
          if (item.isFinal) {
            finalCaptured += item[0].transcript + ' ';
          } else {
            interim += item[0].transcript;
          }
        }
        setLiveTranscript((finalCaptured + interim).trim());
      };

      rec.onerror = (evt: any) => {
        setVoiceStatus(`Mic note: ${evt.error}`);
        stopListening();
      };

      rec.onend = () => {
        const spoken = finalCaptured.trim();
        stopListening();
        if (spoken) {
          sendVoicePrompt(spoken);
        } else {
          setVoiceStatus('No speech detected. Click microphone to speak again.');
        }
      };

      recognitionRef.current = rec;
      rec.start();
    } catch (err: any) {
      setVoiceStatus(`Microphone error: ${err.message || 'Permission denied'}`);
      stopListening();
    }
  };

  const sendVoicePrompt = (promptText: string) => {
    const clean = promptText.trim();
    if (!clean || isGenerating) return;

    interruptSpeech();
    setLiveTranscript('');
    setTextInput('');
    setIsGenerating(true);
    setVoiceStatus('Thinking...');

    const userTurn: VoiceTurn = {
      id: `v_u_${Date.now()}`,
      role: 'user',
      content: clean,
      timestamp: new Date().toLocaleTimeString()
    };
    const asstId = `v_a_${Date.now()}`;
    setTurns(prev => [...prev, userTurn, { id: asstId, role: 'assistant', content: '', timestamp: '' }]);

    const controller = new AbortController();
    abortChatRef.current = controller;
    let accumulated = '';

    const langInstruction =
      language.startsWith('hi')
        ? 'Respond naturally in Hindi (Devanagari script) unless the user explicitly asks for English. Keep answers concise and conversational for voice output.'
        : 'Respond concisely and conversationally for natural voice playback.';

    api.streamChat(
      {
        conversation_id: conversationId,
        project_id: activeProjectId,
        message: clean,
        model_name: selectedModel,
        response_mode: 'fast' as ChatMode,
        custom_instructions: langInstruction,
        max_new_tokens: 320
      },
      {
        onStart: (meta) => {
          if (!conversationId) setConversationId(meta.conversation_id);
        },
        onToken: (tok) => {
          accumulated += tok;
          setTurns(prev => prev.map(t => (t.id === asstId ? { ...t, content: accumulated } : t)));
        },
        onEnd: () => {
          setIsGenerating(false);
          setVoiceStatus('Response ready.');
          setTurns(prev =>
            prev.map(t => (t.id === asstId ? { ...t, timestamp: new Date().toLocaleTimeString() } : t))
          );
          if (autoSpeak && accumulated.trim()) {
            speakResponse(accumulated);
          }
          abortChatRef.current = null;
        },
        onError: (err) => {
          setIsGenerating(false);
          setVoiceStatus(`Error: ${err.message || 'Generation failed'}`);
          setTurns(prev =>
            prev.map(t => (t.id === asstId ? { ...t, content: `Error: ${err.message}` } : t))
          );
          abortChatRef.current = null;
        }
      },
      controller.signal
    );
  };

  const filteredVoices = voices.filter(v =>
    v.lang.toLowerCase().startsWith(language.split('-')[0].toLowerCase())
  );

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden bg-[#090A0D] text-zinc-100">
      {/* Header */}
      <header className="px-6 py-4 border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-4 bg-[#0B0C10]">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center">
            <Volume2 className="w-5 h-5 text-cyan-400" />
          </div>
          <div>
            <h1 className="text-base font-semibold text-white tracking-tight">
              Voice AI Conversation Studio
            </h1>
            <p className="text-xs text-zinc-400">
              Multilingual speech-to-text & single-queue text-to-speech supporting Hindi, English, and live interruption
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <select
            value={selectedModel}
            onChange={(e) => setSelectedModel(e.target.value)}
            className="px-3 py-1.5 rounded-xl bg-white/[0.04] border border-white/[0.08] text-xs text-zinc-200"
          >
            {models.map(m => (
              <option key={m.id} value={m.id} className="bg-[#0F1117]">
                {m.short_name || m.name}
              </option>
            ))}
          </select>

          <button
            onClick={onSwitchToTextChat}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs text-zinc-300"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>Switch to Text Chat</span>
          </button>
        </div>
      </header>

      <div className="flex-1 overflow-hidden grid grid-cols-1 lg:grid-cols-12">
        {/* Left: Voice Controls & Orb */}
        <div className="lg:col-span-4 border-r border-white/[0.06] bg-[#0B0C10] p-6 flex flex-col justify-between space-y-6 overflow-y-auto">
          {/* Interactive Mic Orb & Interrupt */}
          <div className="flex flex-col items-center text-center space-y-4 pt-4">
            <button
              onClick={isListening ? stopListening : startListening}
              className={`w-28 h-28 rounded-full flex items-center justify-center border-2 transition-all shadow-2xl ${
                isListening
                  ? 'bg-rose-500/20 border-rose-400 text-rose-300 scale-105 shadow-rose-500/30'
                  : isSpeaking
                  ? 'bg-cyan-500/20 border-cyan-400 text-cyan-300 animate-pulse shadow-cyan-500/30'
                  : 'bg-[#4F55FF]/15 hover:bg-[#4F55FF]/25 border-[#4F55FF]/50 text-[#8D99FF]'
              }`}
              title={isListening ? 'Stop Listening' : 'Start Speaking'}
            >
              {isListening ? <MicOff className="w-10 h-10" /> : <Mic className="w-10 h-10" />}
            </button>

            <div className="space-y-1">
              <div className="text-sm font-semibold text-white">
                {isListening
                  ? 'Listening...'
                  : isSpeaking
                  ? 'AI Speaking...'
                  : isGenerating
                  ? 'Generating Answer...'
                  : 'Tap Microphone to Speak'}
              </div>
              <p className="text-xs text-zinc-400 max-w-xs">{voiceStatus}</p>
            </div>

            {/* Live VAD Audio Meter */}
            {vadEnabled && (
              <div className="w-full max-w-xs space-y-1">
                <div className="flex items-center justify-between text-[10px] text-zinc-500">
                  <span className="flex items-center gap-1">
                    <Activity className="w-3 h-3 text-cyan-400" /> Voice Activity Level
                  </span>
                  <span>{audioLevel}%</span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-white/[0.06] overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-[#4F55FF] to-cyan-400 transition-all duration-75"
                    style={{ width: `${audioLevel}%` }}
                  />
                </div>
              </div>
            )}

            {/* Interrupt Speech Button */}
            {isSpeaking && (
              <button
                onClick={interruptSpeech}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-xs font-semibold"
              >
                <VolumeX className="w-3.5 h-3.5" />
                <span>Interrupt AI Speech</span>
              </button>
            )}
          </div>

          {/* Voice Settings Card */}
          <div className="p-4 rounded-2xl bg-[#0F1117] border border-white/[0.06] space-y-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-zinc-200">
              <Sliders className="w-3.5 h-3.5 text-[#7A88FF]" />
              <span>Voice & Language Settings</span>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] text-zinc-400 flex items-center gap-1">
                <Languages className="w-3 h-3" /> Speech Language
              </label>
              <select
                value={language}
                onChange={(e) => {
                  const next = e.target.value;
                  setLanguage(next);
                  persistConfig({ language: next });
                }}
                className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/[0.08] text-xs text-white"
              >
                {(config?.supported_languages || [
                  { code: 'en-US', label: 'English (US)', native: 'English' },
                  { code: 'en-IN', label: 'English (India)', native: 'English (IN)' },
                  { code: 'hi-IN', label: 'Hindi (India)', native: 'हिन्दी' },
                ]).map(l => (
                  <option key={l.code} value={l.code} className="bg-[#0F1117]">
                    {l.label} — {l.native}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] text-zinc-400">TTS Voice</label>
              <select
                value={voiceName}
                onChange={(e) => {
                  setVoiceName(e.target.value);
                  persistConfig({ voice_name: e.target.value });
                }}
                className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/[0.08] text-xs text-white"
              >
                <option value="" className="bg-[#0F1117]">Auto-match Language Voice</option>
                {(filteredVoices.length > 0 ? filteredVoices : voices).map(v => (
                  <option key={v.name} value={v.name} className="bg-[#0F1117]">
                    {v.name} ({v.lang})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] text-zinc-400">
                <span>Speech Speed</span>
                <span className="font-mono text-zinc-200">{speechRate.toFixed(1)}x</span>
              </div>
              <input
                type="range"
                min="0.6"
                max="1.8"
                step="0.1"
                value={speechRate}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  setSpeechRate(val);
                  persistConfig({ speech_rate: val });
                }}
                className="w-full accent-[#4F55FF]"
              />
            </div>

            <div className="space-y-2 pt-1">
              <label className="flex items-center justify-between text-xs text-zinc-300 cursor-pointer">
                <span>Auto-speak AI responses</span>
                <input
                  type="checkbox"
                  checked={autoSpeak}
                  onChange={(e) => {
                    setAutoSpeak(e.target.checked);
                    if (!e.target.checked) interruptSpeech();
                    persistConfig({ auto_speak: e.target.checked });
                  }}
                />
              </label>

              <label className="flex items-center justify-between text-xs text-zinc-300 cursor-pointer">
                <span>Voice Activity Detection meter</span>
                <input
                  type="checkbox"
                  checked={vadEnabled}
                  onChange={(e) => {
                    setVadEnabled(e.target.checked);
                    persistConfig({ vad_enabled: e.target.checked });
                  }}
                />
              </label>
            </div>
          </div>
        </div>

        {/* Right: Live Conversation Transcript + Text Fallback */}
        <div className="lg:col-span-8 flex flex-col overflow-hidden">
          <div className="flex-1 overflow-y-auto p-6 space-y-4">
            {turns.length === 0 && !liveTranscript ? (
              <div className="h-full flex flex-col items-center justify-center text-center space-y-3 text-zinc-500">
                <Sparkles className="w-8 h-8 text-zinc-600" />
                <div className="text-sm text-zinc-300 font-medium">
                  Start a voice conversation in English, Hindi, or any supported language
                </div>
                <p className="text-xs max-w-md text-zinc-500">
                  Your speech is transcribed in real time, streamed to the active LLM, and spoken back through a single synchronized speech queue so answers never overlap.
                </p>
              </div>
            ) : (
              <>
                {turns.map(turn => (
                  <div
                    key={turn.id}
                    className={`flex ${turn.role === 'user' ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-xl rounded-2xl px-4 py-3 text-xs leading-relaxed ${
                        turn.role === 'user'
                          ? 'bg-[#4F55FF] text-white'
                          : 'bg-[#0F1117] border border-white/[0.07] text-zinc-200'
                      }`}
                    >
                      {turn.role === 'assistant' ? (
                        <div className="prose prose-invert prose-sm max-w-none">
                          <ReactMarkdown remarkPlugins={[remarkGfm]}>
                            {turn.content || '...'}
                          </ReactMarkdown>
                        </div>
                      ) : (
                        <span>{turn.content}</span>
                      )}
                      {turn.timestamp && (
                        <div className="mt-1.5 flex items-center justify-between text-[10px] opacity-60">
                          <span>{turn.timestamp}</span>
                          {turn.role === 'assistant' && turn.content && (
                            <button
                              onClick={() => speakResponse(turn.content)}
                              className="hover:opacity-100 flex items-center gap-1"
                              title="Replay audio"
                            >
                              <Volume2 className="w-3 h-3" /> Replay
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                ))}

                {liveTranscript && (
                  <div className="flex justify-end">
                    <div className="max-w-xl rounded-2xl px-4 py-2.5 text-xs bg-[#4F55FF]/40 border border-[#4F55FF]/60 text-zinc-100 italic">
                      {liveTranscript}...
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Text Fallback Input */}
          <div className="p-4 border-t border-white/[0.06] bg-[#0B0C10]">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendVoicePrompt(textInput);
              }}
              className="flex items-center gap-2.5"
            >
              <input
                type="text"
                value={textInput}
                onChange={(e) => setTextInput(e.target.value)}
                placeholder="Type a message or tap the microphone to speak..."
                className="flex-1 px-4 py-2.5 rounded-xl bg-black/40 border border-white/[0.08] text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-[#7A88FF]"
              />
              {isGenerating ? (
                <button
                  type="button"
                  onClick={() => {
                    abortChatRef.current?.abort();
                    setIsGenerating(false);
                  }}
                  className="p-2.5 rounded-xl bg-rose-500 text-white"
                  title="Stop generation"
                >
                  <Square className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!textInput.trim()}
                  className="p-2.5 rounded-xl bg-[#4F55FF] hover:bg-[#5F65FF] disabled:opacity-40 text-white"
                  title="Send & speak reply"
                >
                  <Send className="w-4 h-4" />
                </button>
              )}
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};
