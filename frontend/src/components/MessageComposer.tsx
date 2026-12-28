import React, { useRef, useEffect, useState } from 'react';
import {
  ArrowUp,
  Square,
  Paperclip,
  Globe,
  Lightbulb,
  Zap,
  Radio,
  Layers,
  Scale,
  BookOpen,
  ChevronDown,
  Sparkles,
  Palette,
  Film,
  Check,
  Mic,
  MicOff,
  FileText,
  Image as ImageIcon,
  X,
  Loader2,
  Code2,
  GraduationCap,
  Search
} from 'lucide-react';
import { ChatMode, UploadedDoc } from '../types';
import { api } from '../services/api';

interface MessageComposerProps {
  input: string;
  setInput: (val: string) => void;
  onSend: (mode?: ChatMode) => void;
  onStop: () => void;
  isStreaming: boolean;
  disabled?: boolean;
  activeModelName: string;
  isFineTuned: boolean;
  activeMode: ChatMode;
  onSelectMode: (mode: ChatMode) => void;
  onOpenModelModal: () => void;
  uploadedDoc: UploadedDoc | null;
  onUploadDoc: (doc: UploadedDoc) => void;
  onRemoveDoc: () => void;
}

export const MessageComposer: React.FC<MessageComposerProps> = ({
  input,
  setInput,
  onSend,
  onStop,
  isStreaming,
  disabled,
  activeModelName,
  isFineTuned,
  activeMode,
  onSelectMode,
  onOpenModelModal,
  uploadedDoc,
  onUploadDoc,
  onRemoveDoc
}) => {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const [webActive, setWebActive] = useState(false);
  const [modeMenuOpen, setModeMenuOpen] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [isUploadingDoc, setIsUploadingDoc] = useState(false);
  const [speechError, setSpeechError] = useState<string | null>(null);
  const recognitionRef = useRef<any>(null);
  const isListeningRef = useRef(false);
  const baseInputRef = useRef('');
  const menuRef = useRef<HTMLDivElement>(null);

  // Close mode menu on outside click
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setModeMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Cleanup speech recognition on unmount
  useEffect(() => {
    return () => {
      isListeningRef.current = false;
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch (_) {}
      }
    };
  }, []);

  // Auto-resize textarea
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 160)}px`;
    }
  }, [input]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!isStreaming && (input.trim() || uploadedDoc) && !disabled) {
        onSend(activeMode);
      }
    }
  };

  // Direct clipboard image paste support
  const handlePaste = async (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.startsWith('image/')) {
        const file = items[i].getAsFile();
        if (file) {
          e.preventDefault();
          try {
            setIsUploadingDoc(true);
            const doc = await api.uploadDocument(file);
            onUploadDoc(doc);
          } catch (err: any) {
            alert(err.message || "Failed to upload pasted image.");
          } finally {
            setIsUploadingDoc(false);
          }
          break;
        }
      }
    }
  };

  // Verify and request physical microphone access
  const requestMicAccess = async (): Promise<boolean> => {
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        return true;
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      // Stop tracks immediately as we just needed to verify hardware and permission
      stream.getTracks().forEach(track => track.stop());
      return true;
    } catch (err: any) {
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        alert("Microphone permission was denied. Please click the lock or microphone icon in your browser's address bar and set Microphone to 'Allow'.");
      } else if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
        alert("No microphone found on your computer. Please check that your microphone is plugged in and enabled in Windows Settings.");
      } else {
        alert(`Microphone error: ${err.message || 'Unable to access microphone'}`);
      }
      return false;
    }
  };

  // Voice speech-to-text dictation (Continuous with real-time feedback & graceful error handling)
  const toggleListening = async () => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert("Speech recognition is supported natively in Google Chrome, Microsoft Edge, and Safari.");
      return;
    }

    if (isListening) {
      isListeningRef.current = false;
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch (_) {}
      }
      setIsListening(false);
      return;
    }

    // Verify microphone hardware & prompt browser permission
    const allowed = await requestMicAccess();
    if (!allowed) return;

    try {
      const recognition = new SpeechRecognition();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = navigator.language || 'en-US';
      recognition.maxAlternatives = 1;

      baseInputRef.current = input;
      setSpeechError(null);

      recognition.onstart = () => {
        setIsListening(true);
        isListeningRef.current = true;
      };

      recognition.onresult = (event: any) => {
        let finalChunk = '';
        let interimChunk = '';

        for (let i = event.resultIndex; i < event.results.length; ++i) {
          const item = event.results[i];
          if (item.isFinal) {
            finalChunk += item[0].transcript;
          } else {
            interimChunk += item[0].transcript;
          }
        }

        const transcript = (finalChunk || interimChunk).trim();
        if (transcript) {
          const prefix = baseInputRef.current ? baseInputRef.current.trim() + ' ' : '';
          setInput(prefix + transcript);
          if (finalChunk) {
            baseInputRef.current = prefix + finalChunk.trim();
          }
        }
      };

      recognition.onerror = (event: any) => {
        console.warn("Speech recognition event:", event.error);
        if (event.error === 'no-speech') {
          // Benign event: user paused or hasn't spoken yet. Continue listening!
          return;
        }
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          alert("Microphone permission was denied. Please allow microphone access in your browser settings.");
          isListeningRef.current = false;
          setIsListening(false);
        } else if (event.error === 'network') {
          setSpeechError("Browser speech network service unavailable. Check your internet connection.");
          setTimeout(() => setSpeechError(null), 5000);
          isListeningRef.current = false;
          setIsListening(false);
        } else {
          isListeningRef.current = false;
          setIsListening(false);
        }
      };

      recognition.onend = () => {
        if (isListeningRef.current) {
          try {
            recognition.start();
          } catch (_) {
            isListeningRef.current = false;
            setIsListening(false);
          }
        } else {
          setIsListening(false);
        }
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch (e: any) {
      console.error("Speech recognition error:", e);
      alert(`Could not start speech recognition: ${e.message || e}`);
      isListeningRef.current = false;
      setIsListening(false);
    }
  };

  // Document file selection & upload
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      setIsUploadingDoc(true);
      const doc = await api.uploadDocument(file);
      onUploadDoc(doc);
    } catch (err: any) {
      alert(err.message || "Failed to parse and upload document.");
    } finally {
      setIsUploadingDoc(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const modeOptions: { id: ChatMode; label: string; icon: React.ReactNode; desc: string; badge: string }[] = [
    {
      id: 'fast',
      label: 'Fast',
      icon: <Zap className="w-3.5 h-3.5 text-[#4EE1B8]" />,
      desc: 'Instant, ultra-low latency, direct concise answers',
      badge: 'Rapid'
    },
    {
      id: 'balanced',
      label: 'Balanced',
      icon: <Layers className="w-3.5 h-3.5 text-[#828FF8]" />,
      desc: 'Clear, articulate, natural conversation with thoughtful depth',
      badge: 'Standard'
    },
    {
      id: 'deep_thinking',
      label: 'Advanced Reasoning',
      icon: <Lightbulb className="w-3.5 h-3.5 text-amber-400" />,
      desc: 'Step-by-step problem breakdown, assumption verification & conclusions',
      badge: 'Analytical'
    },
    {
      id: 'research',
      label: 'Research',
      icon: <Search className="w-3.5 h-3.5 text-cyan-400" />,
      desc: 'In-depth investigative literature breakdown, trade-offs & citation pointers',
      badge: 'Deep Study'
    },
    {
      id: 'coding',
      label: 'Coding',
      icon: <Code2 className="w-3.5 h-3.5 text-blue-400" />,
      desc: 'Production architecture, full type hints, Big-O complexity & bug fixes',
      badge: 'Developer'
    },
    {
      id: 'learning',
      label: 'Learning',
      icon: <GraduationCap className="w-3.5 h-3.5 text-purple-400" />,
      desc: 'Socratic educational guide with real-world analogies & self-check quizzes',
      badge: 'Pedagogical'
    },
    {
      id: 'sketch',
      label: 'Sketch (Media)',
      icon: <Palette className="w-3.5 h-3.5 text-pink-400" />,
      desc: 'Image & video generation prompt studio, camera framing & visual directions',
      badge: 'Visual Gen'
    }
  ];

  const currentModeOption = modeOptions.find(m => m.id === activeMode) ||
    (activeMode === 'all_rounder' || activeMode === 'everything' ? modeOptions[1] : modeOptions[0]);

  return (
    <div className="px-4 md:px-8 pb-4 pt-1 bg-gradient-to-t from-[#090A0D] via-[#090A0D] to-transparent">
      {/* Hidden File Input for Documents */}
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileChange}
        accept=".pdf,.txt,.md,.csv,.json,.docx"
        className="hidden"
      />

      {/* Hidden File Input for Images */}
      <input
        type="file"
        ref={imageInputRef}
        onChange={handleFileChange}
        accept="image/*"
        className="hidden"
      />

      <div className="max-w-3xl mx-auto space-y-2">
        {/* Main Floating Input Box */}
        <div className="relative rounded-2xl bg-[#131419] border border-white/[0.09] focus-within:border-white/20 transition-all p-3 shadow-xl shadow-black/40">
          
          {/* Attached Document or Image Pill */}
          {uploadedDoc && (
            <div className="flex items-center justify-between p-2 mb-2 rounded-xl bg-white/[0.04] border border-white/[0.08] text-xs animate-fade-in">
              <div className="flex items-center space-x-2.5 truncate">
                {uploadedDoc.is_image && uploadedDoc.image_data_url ? (
                  <img
                    src={uploadedDoc.image_data_url}
                    alt="Preview"
                    className="w-9 h-9 rounded-lg object-cover border border-white/20 shrink-0"
                  />
                ) : (
                  <FileText className="w-4 h-4 text-[#7A88FF] shrink-0" />
                )}
                <div className="truncate">
                  <span className="font-medium text-white truncate block">{uploadedDoc.filename}</span>
                  <span className="text-[10px] text-zinc-500 font-mono block">
                    {uploadedDoc.is_image ? 'Image Reference' : 'Document'} · {uploadedDoc.file_size_kb} KB
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={onRemoveDoc}
                className="p-1 hover:text-red-400 text-zinc-500 rounded transition-colors"
                title="Remove attached file"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Active Voice Dictation Banner */}
          {isListening && (
            <div className="flex items-center justify-between p-2.5 mb-2 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-200 animate-fade-in">
              <div className="flex items-center space-x-2.5">
                <span className="relative flex h-2.5 w-2.5">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-red-500" />
                </span>
                <span className="font-medium text-white">Listening... Speak clearly into your microphone</span>
              </div>
              <div className="flex items-center space-x-2">
                <div className="flex space-x-0.5 items-center">
                  <span className="w-1 h-2 bg-red-400 rounded-full animate-pulse" />
                  <span className="w-1 h-3.5 bg-red-400 rounded-full animate-pulse" style={{ animationDelay: '150ms' }} />
                  <span className="w-1 h-2 bg-red-400 rounded-full animate-pulse" style={{ animationDelay: '300ms' }} />
                  <span className="w-1 h-4 bg-red-400 rounded-full animate-pulse" style={{ animationDelay: '75ms' }} />
                </div>
                <button
                  type="button"
                  onClick={toggleListening}
                  className="px-2 py-0.5 rounded-lg bg-red-500/20 hover:bg-red-500/30 text-[11px] font-semibold text-red-200 border border-red-500/40 transition-colors"
                >
                  Done
                </button>
              </div>
            </div>
          )}

          {/* Speech Error Banner */}
          {speechError && (
            <div className="flex items-center justify-between p-2 mb-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 animate-fade-in">
              <span>{speechError}</span>
              <button
                type="button"
                onClick={() => setSpeechError(null)}
                className="text-amber-400 hover:text-white text-xs p-0.5"
              >
                ✕
              </button>
            </div>
          )}

          {/* Text Area */}
          <textarea
            ref={textareaRef}
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            onPaste={handlePaste}
            placeholder={
              isListening
                ? "Listening... (speak clearly into your microphone)"
                : isStreaming
                ? "Generating response in " + currentModeOption.label + " mode..."
                : uploadedDoc
                ? (uploadedDoc.is_image ? `Ask anything about this image or request a sketch...` : `Ask any question about "${uploadedDoc.filename}"...`)
                : activeMode === 'sketch'
                ? "Describe an image or video scene to sketch (or upload an image reference)..."
                : `Ask a follow-up in ${currentModeOption.label} mode...`
            }
            disabled={disabled || isStreaming}
            className="w-full bg-transparent border-0 resize-none text-zinc-100 placeholder-zinc-500 text-sm px-1 py-1 focus:outline-none focus:ring-0 max-h-40 leading-relaxed"
          />

          {/* Bottom Controls Row */}
          <div className="flex items-center justify-between pt-2">
            {/* Left Tools / Feature Pills */}
            <div className="flex items-center space-x-1.5 relative" ref={menuRef}>
              {/* Attachment Button (Upload PDF / DOCX / TXT) */}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isUploadingDoc}
                className={`p-1.5 rounded-lg transition-colors ${
                  uploadedDoc && !uploadedDoc.is_image
                    ? 'text-[#7A88FF] bg-[#7A88FF]/10 border border-[#7A88FF]/30'
                    : 'text-zinc-500 hover:text-zinc-300 hover:bg-white/[0.05]'
                }`}
                title="Upload Document (PDF, TXT, DOCX, CSV) to chat with"
              >
                {isUploadingDoc && !uploadedDoc?.is_image ? (
                  <Loader2 className="w-4 h-4 animate-spin text-[#7A88FF]" />
                ) : (
                  <Paperclip className="w-4 h-4" />
                )}
              </button>

              {/* Image Upload Button (Upload PNG / JPG / WEBP / GIF / SVG) */}
              <button
                type="button"
                onClick={() => imageInputRef.current?.click()}
                disabled={isUploadingDoc}
                className={`p-1.5 rounded-lg transition-colors ${
                  uploadedDoc?.is_image
                    ? 'text-pink-400 bg-pink-500/15 border border-pink-500/30'
                    : 'text-zinc-500 hover:text-pink-300 hover:bg-white/[0.05]'
                }`}
                title="Upload Image (PNG, JPG, WEBP, GIF, SVG) to chat or sketch with"
              >
                {isUploadingDoc && uploadedDoc?.is_image ? (
                  <Loader2 className="w-4 h-4 animate-spin text-pink-400" />
                ) : (
                  <ImageIcon className="w-4 h-4" />
                )}
              </button>

              {/* Web Toggle */}
              <button
                type="button"
                onClick={() => setWebActive(!webActive)}
                className={`flex items-center space-x-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition-all ${
                  webActive
                    ? 'bg-[#4F55FF]/20 text-[#7A88FF] border border-[#4F55FF]/40'
                    : 'text-zinc-500 hover:text-zinc-300 hover:bg-white/[0.04]'
                }`}
                title="Toggle Web Search Context"
              >
                <Globe className="w-3.5 h-3.5" />
                <span>Web</span>
              </button>

              {/* Chat Mode Dropdown Pill */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setModeMenuOpen(!modeMenuOpen)}
                  className="flex items-center space-x-1.5 px-2.5 py-1 rounded-lg text-xs font-medium bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.08] text-zinc-200 transition-all"
                  title="Switch Chat Mode"
                >
                  {currentModeOption.icon}
                  <span>{currentModeOption.label}</span>
                  <ChevronDown className={`w-3 h-3 text-zinc-400 transition-transform ${modeMenuOpen ? 'rotate-180' : ''}`} />
                </button>

                {/* Mode Selector Popover Menu */}
                {modeMenuOpen && (
                  <div className="absolute bottom-full left-0 mb-2 w-72 bg-[#121318] border border-white/[0.1] rounded-2xl shadow-2xl p-1.5 z-50 space-y-0.5 animate-fade-in backdrop-blur-xl">
                    <div className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-500 border-b border-white/[0.06]">
                      Select Response Mode
                    </div>

                    {modeOptions.map(option => {
                      const isSelected = activeMode === option.id;
                      return (
                        <div
                          key={option.id}
                          onClick={() => {
                            onSelectMode(option.id);
                            setModeMenuOpen(false);
                          }}
                          className={`flex items-start justify-between p-2 rounded-xl cursor-pointer transition-colors ${
                            isSelected
                              ? 'bg-[#7A88FF]/15 text-white'
                              : 'hover:bg-white/[0.05] text-zinc-300'
                          }`}
                        >
                          <div className="flex items-start space-x-2.5">
                            <div className="mt-0.5">{option.icon}</div>
                            <div>
                              <div className="text-xs font-medium flex items-center gap-1.5">
                                <span>{option.label}</span>
                                <span className="text-[9px] px-1.5 py-0.2 rounded bg-white/[0.06] text-zinc-400 font-mono">
                                  {option.badge}
                                </span>
                              </div>
                              <p className="text-[11px] text-zinc-400 leading-tight mt-0.5">
                                {option.desc}
                              </p>
                            </div>
                          </div>
                          {isSelected && <Check className="w-3.5 h-3.5 text-[#7A88FF] shrink-0 mt-0.5" />}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Right Action Icons: Microphone + Upward Send Button */}
            <div className="flex items-center space-x-1.5">
              {/* Voice Speech-to-Text Button */}
              <button
                type="button"
                onClick={toggleListening}
                className={`p-1.5 rounded-full transition-all ${
                  isListening
                    ? 'bg-red-500/20 text-red-400 border border-red-500/40 animate-pulse'
                    : 'text-zinc-500 hover:text-zinc-300 hover:bg-white/[0.05]'
                }`}
                title={isListening ? "Stop listening" : "Voice dictation (speech-to-text)"}
              >
                {isListening ? (
                  <MicOff className="w-4 h-4 text-red-400" />
                ) : (
                  <Mic className="w-4 h-4" />
                )}
              </button>

              {/* Stop / Send Button */}
              {isStreaming ? (
                <button
                  onClick={onStop}
                  className="w-8 h-8 rounded-full bg-red-500/20 hover:bg-red-500/30 text-red-400 border border-red-500/40 flex items-center justify-center transition-all"
                  title="Stop generation"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                </button>
              ) : (
                <button
                  onClick={() => onSend(activeMode)}
                  disabled={(!input.trim() && !uploadedDoc) || disabled}
                  className="w-8 h-8 rounded-full bg-[#828FF8] hover:bg-[#929EFF] disabled:opacity-20 disabled:hover:bg-[#828FF8] text-[#090A0D] flex items-center justify-center transition-all shadow-md shadow-[#828FF8]/20 shrink-0"
                  title="Send message"
                >
                  <ArrowUp className="w-4 h-4 stroke-[2.5]" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Disclaimer below input */}
        <div className="text-center">
          <p className="text-[11px] text-zinc-500">
            NeuraChat ({currentModeOption.label}) · Runs 100% locally on your machine.
          </p>
        </div>
      </div>
    </div>
  );
};
