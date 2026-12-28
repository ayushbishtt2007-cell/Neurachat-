import React, { useState, useEffect, useRef } from 'react';
import { Sidebar } from './components/Sidebar';
import { ChatArea } from './components/ChatArea';
import { MessageComposer } from './components/MessageComposer';
import { ModelSelectorModal } from './components/ModelSelectorModal';
import { ModelTiersModal } from './components/ModelTiersModal';
import { PaymentModal } from './components/PaymentModal';
import { LoginPage } from './pages/LoginPage';
import { TrainingDashboard } from './pages/TrainingDashboard';
import { EvaluationView } from './pages/EvaluationView';
import { DatasetsView } from './pages/DatasetsView';
import { ProjectsView } from './pages/ProjectsView';
import { MemoryManagementView } from './pages/MemoryManagementView';
import { DocumentIntelligenceView } from './pages/DocumentIntelligenceView';
import { DeepResearchView } from './pages/DeepResearchView';
import { ToolStudioView } from './pages/ToolStudioView';
import { AgentsView } from './pages/AgentsView';
import { ImageStudioView } from './pages/ImageStudioView';
import { VoiceAssistantView } from './pages/VoiceAssistantView';
import { CodeInterpreterView } from './pages/CodeInterpreterView';
import { DataAnalysisView } from './pages/DataAnalysisView';
import { ProductivityView } from './pages/ProductivityView';
import { SettingsView } from './pages/SettingsView';
import { HomeDashboardView } from './pages/HomeDashboardView';
import { GlobalSearchModal } from './components/GlobalSearchModal';
import type { NavView } from './components/Sidebar';
import { api } from './services/api';
import {
  Conversation,
  Message,
  ModelInfo,
  HardwareStatus,
  DatasetInfo,
  ChatMode,
  ModelTier,
  UploadedDoc,
  BillingAccount,
  PaymentOrder,
  TransactionReceipt,
  AuthUser,
  ProjectWorkspace,
  ToolActivityItem
} from './types';

export const App: React.FC = () => {
  // Authentication state
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(() => {
    const saved = localStorage.getItem('neurachat_user');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch {
        return null;
      }
    }
    return null;
  });

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [uploadedDoc, setUploadedDoc] = useState<UploadedDoc | null>(null);
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingContent, setStreamingContent] = useState('');
  const [streamingToolActivities, setStreamingToolActivities] = useState<ToolActivityItem[]>([]);
  const [currentView, setCurrentView] = useState<NavView>('home');
  const [isGlobalSearchOpen, setIsGlobalSearchOpen] = useState(false);
  const [projects, setProjects] = useState<ProjectWorkspace[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string>(() => {
    return localStorage.getItem('neurachat_project_id') || 'proj_default';
  });

  const [models, setModels] = useState<ModelInfo[]>([]);
  const [hardware, setHardware] = useState<HardwareStatus | null>(null);
  const [datasets, setDatasets] = useState<DatasetInfo[]>([]);

  // Modals state
  const [isModelModalOpen, setIsModelModalOpen] = useState(false);
  const [isTierModalOpen, setIsTierModalOpen] = useState(false);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [currentPaymentOrder, setCurrentPaymentOrder] = useState<PaymentOrder | null>(null);
  const [billingAccount, setBillingAccount] = useState<BillingAccount | null>(null);

  // Active Model & Tier
  const [activeModelId, setActiveModelId] = useState('Qwen/Qwen2.5-0.5B-Instruct');
  const [isFineTuned, setIsFineTuned] = useState(false);
  const [activeTier, setActiveTier] = useState<ModelTier>(() => {
    return (localStorage.getItem('neurachat_tier') as ModelTier) || 'standard';
  });

  // Active Chat Mode: 'sketch' | 'fast' | 'deep_thinking' | 'detailed' | 'everything'
  const [activeMode, setActiveMode] = useState<ChatMode>(() => {
    const saved = localStorage.getItem('neurachat_mode') as ChatMode;
    if (saved && ['sketch', 'fast', 'deep_thinking', 'detailed', 'everything'].includes(saved)) {
      return saved;
    }
    return 'sketch';
  });

  const abortControllerRef = useRef<AbortController | null>(null);

  // Dark / Light Theme management
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    return (localStorage.getItem('neurachat_theme') as 'dark' | 'light') || 'dark';
  });

  useEffect(() => {
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
      document.documentElement.classList.remove('light');
    } else {
      document.documentElement.classList.add('light');
      document.documentElement.classList.remove('dark');
    }
    localStorage.setItem('neurachat_theme', theme);
  }, [theme]);

  const toggleTheme = () => {
    setTheme(prev => prev === 'dark' ? 'light' : 'dark');
  };

  const handleLoginSuccess = (user: AuthUser) => {
    setCurrentUser(user);
    if (user.tier) {
      setActiveTier(user.tier);
    }
  };

  const handleLogout = () => {
    const tok = localStorage.getItem('neurachat_auth_token') || undefined;
    api.logoutSession(tok).catch(() => {});
    localStorage.removeItem('neurachat_auth_token');
    localStorage.removeItem('neurachat_user');
    setCurrentUser(null);
  };

  // Save tier & mode to local storage
  const handleSelectTier = (tier: ModelTier) => {
    setActiveTier(tier);
    localStorage.setItem('neurachat_tier', tier);
  };

  const handleSelectMode = (mode: ChatMode) => {
    setActiveMode(mode);
    localStorage.setItem('neurachat_mode', mode);
  };

  // Payment triggers & handlers
  const handleRequestPayment = async (itemId: string, itemType: 'subscription' | 'credits_pack') => {
    try {
      const order = await api.createPaymentOrder(itemId, itemType);
      setCurrentPaymentOrder(order);
      setIsTierModalOpen(false);
      setIsPaymentModalOpen(true);
    } catch (e: any) {
      alert(e.message || "Failed to create payment checkout session.");
    }
  };

  const handlePaymentSuccess = (receipt: TransactionReceipt) => {
    if (receipt.item_type === 'subscription') {
      if (receipt.item_name.toLowerCase().includes('enterprise')) {
        handleSelectTier('enterprise');
      } else if (receipt.item_name.toLowerCase().includes('pro')) {
        handleSelectTier('pro');
      }
    }
    api.getBillingAccount().then(setBillingAccount).catch(() => null);
  };

  // Initial load & keyboard shortcuts (Ctrl+K New Chat, Ctrl+Shift+F Search)
  useEffect(() => {
    loadInitialData();
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        handleNewChat();
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setIsGlobalSearchOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const loadInitialData = async () => {
    try {
      const [convs, mdls, hw, dts, billing, projs] = await Promise.all([
        api.getConversations(activeProjectId),
        api.getModels(),
        api.getHardware().catch(() => null),
        api.getDatasets().catch(() => []),
        api.getBillingAccount().catch(() => null),
        api.getProjects().catch(() => [])
      ]);

      setConversations(convs);
      setModels(mdls);
      if (hw) setHardware(hw);
      setDatasets(dts);
      setProjects(projs);
      if (billing) {
        setBillingAccount(billing);
        if (billing.tier && billing.tier !== 'standard') {
          setActiveTier(billing.tier);
        }
      }

      if (convs.length > 0) {
        selectConversation(convs[0].id);
      }
    } catch (e) {
      console.error('Failed to load initial application state', e);
    }
  };

  const handleSelectProject = (projectId: string) => {
    setActiveProjectId(projectId);
    localStorage.setItem('neurachat_project_id', projectId);
    api.getConversations(projectId).then(convs => {
      setConversations(convs);
      if (convs.length > 0) {
        selectConversation(convs[0].id);
      } else {
        setActiveConvId(null);
        setMessages([]);
      }
    }).catch(console.error);
  };

  const selectConversation = async (id: string) => {
    try {
      setActiveConvId(id);
      const detail = await api.getConversation(id);
      setMessages(detail.messages || []);
      setActiveModelId(detail.model_name);
      setIsFineTuned(detail.is_fine_tuned);
    } catch (e) {
      console.error('Failed to load conversation details', e);
    }
  };

  const handleNewChat = async () => {
    try {
      const newConv = await api.createConversation('New Conversation', activeModelId, isFineTuned, activeProjectId);
      setConversations(prev => [newConv, ...prev]);
      setActiveConvId(newConv.id);
      setMessages([]);
      setCurrentView('chat');
    } catch (e) {
      console.error('Failed to create new conversation', e);
    }
  };

  const handleDeleteConv = async (id: string) => {
    try {
      await api.deleteConversation(id);
      setConversations(prev => prev.filter(c => c.id !== id));
      if (activeConvId === id) {
        const remaining = conversations.filter(c => c.id !== id);
        if (remaining.length > 0) {
          selectConversation(remaining[0].id);
        } else {
          setActiveConvId(null);
          setMessages([]);
        }
      }
    } catch (e) {
      console.error('Failed to delete conversation', e);
    }
  };

  const handleRenameConv = async (id: string, newTitle: string) => {
    try {
      const updated = await api.updateConversation(id, { title: newTitle });
      setConversations(prev => prev.map(c => c.id === id ? updated : c));
    } catch (e) {
      console.error('Failed to rename conversation', e);
    }
  };

  const handleSelectModel = (modelId: string, modelType: 'base' | 'fine_tuned') => {
    setActiveModelId(modelId);
    setIsFineTuned(modelType === 'fine_tuned');
    if (activeConvId) {
      api.updateConversation(activeConvId, {
        model_name: modelId,
        is_fine_tuned: modelType === 'fine_tuned'
      });
    }
  };

  const handleSendMessage = (textToSend?: string, modeOverride?: ChatMode) => {
    let text = textToSend || input;
    if (!text.trim() && uploadedDoc) {
      text = uploadedDoc.is_image
        ? `Please analyze this image and suggest creative visual concepts or prompts based on it.`
        : `Please review and summarize the main points in "${uploadedDoc.filename}".`;
    }
    if (!text.trim() || isStreaming) return;

    const mode = modeOverride || activeMode;
    setInput('');

    const userDisplayMessage = uploadedDoc
      ? (uploadedDoc.is_image ? text : `📄 [Attached: ${uploadedDoc.filename}]\n\n${text}`)
      : text;

    const userMessage: Message = {
      id: `temp_${Date.now()}`,
      role: 'user',
      content: userDisplayMessage,
      created_at: new Date().toISOString(),
      mode: mode,
      image_url: uploadedDoc?.is_image ? uploadedDoc.image_data_url : undefined
    };

    const currentDoc = uploadedDoc;
    setUploadedDoc(null);

    setMessages(prev => [...prev, userMessage]);
    setIsStreaming(true);
    setStreamingContent('');
    setStreamingToolActivities([]);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    let accumulatedText = '';
    let accumulatedTools: ToolActivityItem[] = [];

    // Configure mode-specific system prompt & generation parameters
    let systemDirective = '';
    let temperature = 0.7;
    let maxNewTokens = 512;

    switch (mode) {
      case 'sketch':
        temperature = 0.8;
        maxNewTokens = 1200;
        systemDirective = `[Mode: Sketch - Creative Visual & Cinema Director]
You are NeuraChat's Vision & Cinema Director specializing in photorealistic image generation prompts and cinematic video concepts.
For every image, video, scene, or visual request:
1. 🎨 **Visual Concept Breakdown**: Art style, color grading, emotional mood, focal subjects, and lighting (e.g. volumetric, rim light, golden hour).
2. 🖼️ **Image Prompt (for Midjourney v6 / Flux.1 / DALL-E 3)**:
   Provide a production-ready, hyper-detailed prompt inside a markdown code block (\`\`\`text ... \`\`\`) including camera lens (e.g. 35mm f/1.4, anamorphic), texture, render quality (8k, Unreal Engine 5 render), and aspect ratio flags (--ar 16:9 --v 6.1).
3. 🎬 **Cinematic Video Prompt (for Runway Gen-3 / Sora / Kling / Luma)**:
   Provide camera choreography (e.g. slow orbital tracking shot, seamless push-in, 24fps cinema grade), subject physics, duration, and motion prompt inside a markdown code block.
4. 💡 **Storyboard Variations**: 2-3 alternate camera angles or sequential keyframe beats.\n\n`;
        break;
      case 'fast':
        temperature = 0.5;
        maxNewTokens = 256;
        systemDirective = '[Mode: Fast. Provide a rapid, direct, high-speed answer without unnecessary conversational filler.]\n\n';
        break;
      case 'deep_thinking':
        temperature = 0.2;
        maxNewTokens = 1024;
        systemDirective = '[Mode: Deep Thinking. First outline your reasoning and step-by-step logic inside <think>...</think> tags, then provide your rigorous solution.]\n\n';
        break;
      case 'detailed':
        temperature = 0.4;
        maxNewTokens = 1024;
        systemDirective = '[Mode: Detailed Explanations. Provide a thorough pedagogical walkthrough: foundational concepts, mechanics, real-world examples, and trade-offs.]\n\n';
        break;
      case 'everything':
      case 'all_rounder':
        temperature = 0.7;
        maxNewTokens = 1200;
        systemDirective = '[Mode: All Rounder. Provide a comprehensive 360-degree synthesis: summary, structured comparison table, code implementation, and key takeaways.]\n\n';
        break;
      default:
        temperature = 0.7;
        maxNewTokens = 512;
        systemDirective = '';
    }

    // Attach document or image reference context if uploaded
    let finalPayloadText = text;
    if (currentDoc) {
      finalPayloadText = `[Attached ${currentDoc.is_image ? 'Image Reference' : 'Document'} "${currentDoc.filename}":\n${currentDoc.content}]\n\nPrompt:\n${text}`;
    }

    const payloadMessage = systemDirective ? `${systemDirective}${finalPayloadText}` : finalPayloadText;

    api.streamChat(
      {
        conversation_id: activeConvId || undefined,
        project_id: activeProjectId,
        message: finalPayloadText,
        model_name: activeModelId,
        is_fine_tuned: isFineTuned,
        response_mode: mode,
        image_data_url: currentDoc?.is_image ? currentDoc.image_data_url : undefined,
        temperature,
        max_new_tokens: maxNewTokens
      },
      {
        onStart: (meta) => {
          if (!activeConvId) {
            setActiveConvId(meta.conversation_id);
            api.getConversations(activeProjectId).then(setConversations);
          }
        },
        onToolActivity: (tools) => {
          accumulatedTools = tools;
          setStreamingToolActivities(tools);
        },
        onToken: (token) => {
          accumulatedText += token;
          setStreamingContent(accumulatedText);
        },
        onEnd: (meta) => {
          setIsStreaming(false);
          const asstMessage: Message = {
            id: `msg_asst_${Date.now()}`,
            role: 'assistant',
            content: accumulatedText,
            tokens_count: meta.tokens_generated,
            model_used: activeModelId,
            created_at: new Date().toISOString(),
            mode: mode,
            tool_activities: accumulatedTools.length > 0 ? accumulatedTools : undefined
          };
          setMessages(prev => [...prev, asstMessage]);
          setStreamingContent('');
          setStreamingToolActivities([]);
          abortControllerRef.current = null;
        },
        onError: (err) => {
          console.error('Chat streaming error:', err);
          setIsStreaming(false);
          const errorMessage: Message = {
            id: `err_${Date.now()}`,
            role: 'assistant',
            content: `**Error:** Generation halted or failed (${err.message || 'Connection lost'}). Please check if the model is downloaded and loaded into memory.`,
            created_at: new Date().toISOString()
          };
          setMessages(prev => [...prev, errorMessage]);
          setStreamingContent('');
          abortControllerRef.current = null;
        }
      },
      controller.signal
    );
  };

  const handleStopStreaming = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setIsStreaming(false);
    if (streamingContent.trim()) {
      setMessages(prev => [
        ...prev,
        {
          id: `stopped_${Date.now()}`,
          role: 'assistant',
          content: streamingContent + ' *(generation stopped by user)*',
          created_at: new Date().toISOString()
        }
      ]);
      setStreamingContent('');
    }
  };

  const handleRegenerate = () => {
    if (messages.length === 0 || isStreaming) return;
    const lastUserMsg = [...messages].reverse().find(m => m.role === 'user');
    if (lastUserMsg) {
      if (messages[messages.length - 1].role === 'assistant') {
        setMessages(prev => prev.slice(0, -1));
      }
      handleSendMessage(lastUserMsg.content, activeMode);
    }
  };

  if (!currentUser) {
    return (
      <LoginPage
        onLoginSuccess={handleLoginSuccess}
        theme={theme}
        onToggleTheme={toggleTheme}
      />
    );
  }

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#090A0D] text-zinc-100">
      {/* Sidebar Navigation */}
      <Sidebar
        conversations={conversations}
        activeConvId={activeConvId}
        onSelectConv={selectConversation}
        onNewChat={handleNewChat}
        onDeleteConv={handleDeleteConv}
        onRenameConv={handleRenameConv}
        currentView={currentView}
        onChangeView={setCurrentView}
        hardware={hardware}
        activeModelName={activeModelId}
        activeTier={activeTier}
        onOpenModelModal={() => setIsModelModalOpen(true)}
        onOpenTierModal={() => setIsTierModalOpen(true)}
        currentUser={currentUser}
        onLogout={handleLogout}
        theme={theme}
        onToggleTheme={toggleTheme}
        projects={projects}
        activeProjectId={activeProjectId}
        onSelectProject={handleSelectProject}
        onOpenSearch={() => setIsGlobalSearchOpen(true)}
      />

      {/* Main View Area */}
      <main className="flex-1 flex flex-col h-full overflow-hidden bg-[#090A0D]">
        {currentView === 'home' && (
          <HomeDashboardView
            currentUser={currentUser}
            activeModelId={activeModelId}
            models={models}
            hardware={hardware}
            conversations={conversations}
            projects={projects}
            activeProjectId={activeProjectId}
            onNewChat={handleNewChat}
            onSelectConv={selectConversation}
            onSelectProject={handleSelectProject}
            onOpenModelModal={() => setIsModelModalOpen(true)}
            onNavigate={setCurrentView}
          />
        )}

        {currentView === 'chat' && (
          <div className="flex-1 flex flex-col h-full overflow-hidden">
            <ChatArea
              messages={messages}
              streamingContent={streamingContent}
              streamingToolActivities={streamingToolActivities}
              isStreaming={isStreaming}
              onSendPrompt={(p, m) => handleSendMessage(p, m)}
              onRegenerate={handleRegenerate}
              activeModelName={activeModelId}
              isFineTuned={isFineTuned}
              activeMode={activeMode}
              activeTier={activeTier}
              onOpenModelModal={() => setIsModelModalOpen(true)}
              onOpenTierModal={() => setIsTierModalOpen(true)}
            />
            <MessageComposer
              input={input}
              setInput={setInput}
              onSend={(m) => handleSendMessage(undefined, m)}
              onStop={handleStopStreaming}
              isStreaming={isStreaming}
              activeModelName={activeModelId}
              isFineTuned={isFineTuned}
              activeMode={activeMode}
              onSelectMode={handleSelectMode}
              onOpenModelModal={() => setIsModelModalOpen(true)}
              uploadedDoc={uploadedDoc}
              onUploadDoc={setUploadedDoc}
              onRemoveDoc={() => setUploadedDoc(null)}
            />
          </div>
        )}

        {currentView === 'projects' && (
          <ProjectsView
            projects={projects}
            activeProjectId={activeProjectId}
            onSelectProject={handleSelectProject}
            onRefreshProjects={() => api.getProjects().then(setProjects)}
            onOpenChat={() => setCurrentView('chat')}
            models={models}
          />
        )}

        {currentView === 'memory' && (
          <MemoryManagementView
            projects={projects}
            activeProjectId={activeProjectId}
            onRefreshProjects={() => api.getProjects().then(setProjects)}
          />
        )}

        {currentView === 'documents' && (
          <DocumentIntelligenceView
            projects={projects}
            activeProjectId={activeProjectId}
            onOpenChatWithPrompt={(prompt) => {
              setCurrentView('chat');
              handleSendMessage(prompt);
            }}
          />
        )}

        {currentView === 'research' && (
          <DeepResearchView
            projects={projects}
            activeProjectId={activeProjectId}
            models={models}
            activeModelId={activeModelId}
          />
        )}

        {currentView === 'training' && (
          <TrainingDashboard
            datasets={datasets}
            models={models}
            onRefreshModels={() => api.getModels().then(setModels)}
          />
        )}

        {currentView === 'evaluation' && (
          <EvaluationView models={models} />
        )}

        {currentView === 'datasets' && (
          <DatasetsView
            datasets={datasets}
            onRefreshDatasets={() => api.getDatasets().then(setDatasets)}
          />
        )}

        {currentView === 'tools' && (
          <ToolStudioView />
        )}

        {currentView === 'agents' && (
          <AgentsView
            activeProjectId={activeProjectId}
            models={models}
            activeModelId={activeModelId}
          />
        )}

        {currentView === 'images' && (
          <ImageStudioView
            activeProjectId={activeProjectId}
            models={models}
            activeModelId={activeModelId}
            onOpenModelModal={() => setIsModelModalOpen(true)}
          />
        )}

        {currentView === 'voice' && (
          <VoiceAssistantView
            activeProjectId={activeProjectId}
            models={models}
            activeModelId={activeModelId}
            onSwitchToTextChat={() => setCurrentView('chat')}
          />
        )}

        {currentView === 'code' && (
          <CodeInterpreterView
            activeProjectId={activeProjectId}
            activeModelId={activeModelId}
          />
        )}

        {currentView === 'analytics' && (
          <DataAnalysisView activeProjectId={activeProjectId} />
        )}

        {(currentView === 'files' || currentView === 'scheduler') && (
          <ProductivityView
            initialTab={currentView === 'scheduler' ? 'scheduler' : 'files'}
            activeProjectId={activeProjectId}
            activeModelId={activeModelId}
          />
        )}

        {currentView === 'settings' && currentUser && (
          <SettingsView
            currentUser={currentUser}
            onUserUpdated={setCurrentUser}
            onLogout={handleLogout}
            models={models}
            theme={theme}
            onSetTheme={setTheme}
          />
        )}
      </main>

      {/* Model Selection Modal */}
      <ModelSelectorModal
        isOpen={isModelModalOpen}
        onClose={() => setIsModelModalOpen(false)}
        models={models}
        activeModelId={activeModelId}
        onSelectModel={handleSelectModel}
        hardware={hardware}
        onRefreshModels={() => api.getModels().then(setModels)}
      />

      {/* Model Tiers & Pricing Modal */}
      <ModelTiersModal
        isOpen={isTierModalOpen}
        onClose={() => setIsTierModalOpen(false)}
        activeTier={activeTier}
        onSelectTier={handleSelectTier}
        onRequestPayment={handleRequestPayment}
      />

      {/* Online Payment & Checkout Modal */}
      <PaymentModal
        isOpen={isPaymentModalOpen}
        onClose={() => {
          setIsPaymentModalOpen(false);
          setCurrentPaymentOrder(null);
        }}
        order={currentPaymentOrder}
        onPaymentSuccess={handlePaymentSuccess}
      />

      {/* Global Search Modal */}
      <GlobalSearchModal
        isOpen={isGlobalSearchOpen}
        onClose={() => setIsGlobalSearchOpen(false)}
        activeProjectId={activeProjectId}
        conversations={conversations}
        onSelectConv={selectConversation}
        onNavigate={setCurrentView}
      />
    </div>
  );
};
