import {
  Conversation,
  ModelInfo,
  HardwareStatus,
  DatasetInfo,
  DatasetPreview,
  DatasetValidationResult,
  TrainingConfig,
  TrainingStatus,
  TrainingMetricPoint,
  EvaluationResult,
  Message,
  BillingAccount,
  PaymentOrder,
  TransactionReceipt,
  AuthUser,
  ProviderConfigStatus,
  ResponseModeInfo,
  ChatMode,
  MemoryItem,
  MemoryStats,
  ProjectWorkspace,
  DocumentItem,
  DocumentChunkItem,
  DocumentComparisonResult,
  WebSearchResult,
  ResearchReportSummary,
  ResearchReportDetail,
  ResearchProgressEvent,
  ToolInfo,
  ToolActivityItem,
  ToolExecutionResponse,
  ToolAuditLogItem,
  MCPServerInfo,
  AgentSpecInfo,
  AgentPlanStep,
  AgentRunSummary,
  AgentRunDetail,
  AgentProgressEvent,
  VisionAnalysisResult,
  ImageProviderInfo,
  GeneratedImageItem,
  VoiceSettingsInfo,
  CodeEnvironmentInfo,
  CodeExecutionResult,
  AnalyticsDatasetSummary,
  AnalyticsDatasetProfile,
  GeneratedFileItem,
  ScheduledTaskItem,
  ScheduledTaskLogItem,
  SchedulerStatusInfo,
  UserPreferences,
  UserSessionInfo,
  SecurityAuditLogItem
} from '../types';

const DEFAULT_ORIGIN =
  typeof window !== 'undefined' && window.location.protocol === 'file:'
    ? 'http://127.0.0.1:8080'
    : '';
const BACKEND_ORIGIN = (import.meta.env.VITE_API_BASE_URL || DEFAULT_ORIGIN).replace(/\/+$/, '');
const API_BASE = `${BACKEND_ORIGIN}/api`;

export function resolveApiUrl(path: string): string {
  if (!path) return path;
  if (/^https?:\/\//i.test(path)) return path;
  if (!BACKEND_ORIGIN) return path;
  return `${BACKEND_ORIGIN}${path.startsWith('/') ? '' : '/'}${path}`;
}

export const api = {
  // Health & Hardware
  async getHealth() {
    const res = await fetch(`${API_BASE}/health`);
    return res.json();
  },

  async getHardware(): Promise<HardwareStatus> {
    const res = await fetch(`${API_BASE}/models/hardware`);
    if (!res.ok) throw new Error('Failed to fetch hardware specs');
    return res.json();
  },

  // Models & Providers
  async getModels(): Promise<ModelInfo[]> {
    const res = await fetch(`${API_BASE}/models`);
    if (!res.ok) throw new Error('Failed to fetch models');
    return res.json();
  },

  async getResponseModes(): Promise<ResponseModeInfo[]> {
    const res = await fetch(`${API_BASE}/models/modes`);
    if (!res.ok) throw new Error('Failed to fetch response modes');
    return res.json();
  },

  async getProvidersStatus(): Promise<ProviderConfigStatus[]> {
    const res = await fetch(`${API_BASE}/models/providers`);
    if (!res.ok) throw new Error('Failed to fetch providers status');
    return res.json();
  },

  async updateProviderConfig(provider: string, apiKey = '', baseUrl = '', enabled = true) {
    const res = await fetch(`${API_BASE}/models/provider-key`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider, api_key: apiKey, base_url: baseUrl, enabled })
    });
    if (!res.ok) throw new Error('Failed to update provider configuration');
    return res.json();
  },

  async downloadModel(modelId: string) {
    const res = await fetch(`${API_BASE}/models/download`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model_id: modelId })
    });
    if (!res.ok) throw new Error('Failed to initiate model download');
    return res.json();
  },

  async getDownloadStatus(modelId: string) {
    const res = await fetch(`${API_BASE}/models/download-status/${encodeURIComponent(modelId)}`);
    return res.json();
  },

  async loadModel(modelId: string, modelType: 'base' | 'fine_tuned' = 'base') {
    const res = await fetch(`${API_BASE}/models/load`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model_id: modelId, model_type: modelType })
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.detail || 'Failed to load model');
    }
    return res.json();
  },

  async unloadModel() {
    const res = await fetch(`${API_BASE}/models/unload`, { method: 'POST' });
    return res.json();
  },

  // Conversations
  async getConversations(projectId?: string): Promise<Conversation[]> {
    const url = projectId && projectId !== 'all' ? `${API_BASE}/conversations?project_id=${encodeURIComponent(projectId)}` : `${API_BASE}/conversations`;
    const res = await fetch(url);
    if (!res.ok) throw new Error('Failed to fetch conversations');
    return res.json();
  },

  async createConversation(
    title = 'New Conversation',
    modelName = 'Qwen/Qwen2.5-0.5B-Instruct',
    isFineTuned = false,
    projectId = 'proj_default'
  ): Promise<Conversation> {
    const res = await fetch(`${API_BASE}/conversations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title, model_name: modelName, is_fine_tuned: isFineTuned, project_id: projectId })
    });
    if (!res.ok) throw new Error('Failed to create conversation');
    return res.json();
  },

  async getConversation(id: string): Promise<Conversation> {
    const res = await fetch(`${API_BASE}/conversations/${id}`);
    if (!res.ok) throw new Error('Failed to fetch conversation');
    return res.json();
  },

  async updateConversation(id: string, updates: Partial<Conversation>): Promise<Conversation> {
    const res = await fetch(`${API_BASE}/conversations/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updates)
    });
    if (!res.ok) throw new Error('Failed to update conversation');
    return res.json();
  },

  async deleteConversation(id: string) {
    const res = await fetch(`${API_BASE}/conversations/${id}`, { method: 'DELETE' });
    if (!res.ok) throw new Error('Failed to delete conversation');
    return res.json();
  },

  // Streaming Chat
  streamChat(
    payload: {
      conversation_id?: string;
      project_id?: string;
      message: string;
      model_name?: string;
      is_fine_tuned?: boolean;
      response_mode?: ChatMode;
      image_data_url?: string;
      custom_instructions?: string;
      temperature?: number;
      top_p?: number;
      max_new_tokens?: number;
    },
    callbacks: {
      onStart?: (meta: { conversation_id: string; message_id: string; model_used: string }) => void;
      onToolActivity?: (tools: ToolActivityItem[]) => void;
      onToken: (token: string) => void;
      onEnd: (meta: { done: boolean; tokens_generated: number; elapsed_time_sec: number; conversation_id: string }) => void;
      onError: (err: any) => void;
    },
    abortSignal?: AbortSignal
  ) {
    fetch(`${API_BASE}/chat/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: abortSignal
    })
      .then(async (response) => {
        if (!response.ok) {
          const errText = await response.text();
          throw new Error(errText || 'Chat stream request failed');
        }

        const reader = response.body?.getReader();
        if (!reader) throw new Error('ReadableStream not supported');

        const decoder = new TextDecoder('utf-8');
        let buffer = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n\n');
          buffer = lines.pop() || '';

          for (const block of lines) {
            if (!block.trim() || block.startsWith(':')) continue;

            const eventMatch = block.match(/event:\s*([^\n]+)/);
            const dataMatch = block.match(/data:\s*([\s\S]+)/);

            const event = eventMatch ? eventMatch[1].trim() : 'message';
            const dataStr = dataMatch ? dataMatch[1].trim() : '{}';

            try {
              const parsed = JSON.parse(dataStr);
              if (event === 'start' && callbacks.onStart) {
                callbacks.onStart(parsed);
              } else if (event === 'tool_activity' && callbacks.onToolActivity) {
                callbacks.onToolActivity(parsed.tools || []);
              } else if (event === 'token') {
                callbacks.onToken(parsed.token);
              } else if (event === 'end') {
                callbacks.onEnd(parsed);
              }
            } catch (e) {
              console.error('Error parsing SSE event chunk:', e, dataStr);
            }
          }
        }
      })
      .catch((err) => {
        if (err.name !== 'AbortError') {
          callbacks.onError(err);
        }
      });
  },

  // Datasets
  async getDatasets(): Promise<DatasetInfo[]> {
    const res = await fetch(`${API_BASE}/datasets`);
    if (!res.ok) throw new Error('Failed to fetch datasets');
    return res.json();
  },

  async previewDataset(fileName: string): Promise<DatasetPreview> {
    const res = await fetch(`${API_BASE}/datasets/${encodeURIComponent(fileName)}/preview`);
    if (!res.ok) throw new Error('Failed to preview dataset');
    return res.json();
  },

  async uploadDataset(file: File): Promise<DatasetValidationResult> {
    const formData = new FormData();
    formData.append('file', file);
    const res = await fetch(`${API_BASE}/datasets/upload`, {
      method: 'POST',
      body: formData
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.detail || 'Dataset upload failed');
    }
    return res.json();
  },

  async deleteDataset(fileName: string) {
    const res = await fetch(`${API_BASE}/datasets/${encodeURIComponent(fileName)}`, { method: 'DELETE' });
    if (!res.ok) throw new Error('Failed to delete dataset');
    return res.json();
  },

  // Training
  async getTrainingStatus(): Promise<TrainingStatus> {
    const res = await fetch(`${API_BASE}/training/status`);
    if (!res.ok) throw new Error('Failed to fetch training status');
    return res.json();
  },

  async getTrainingMetrics(): Promise<TrainingMetricPoint[]> {
    const res = await fetch(`${API_BASE}/training/metrics`);
    if (!res.ok) throw new Error('Failed to fetch training metrics');
    return res.json();
  },

  async startTraining(config: TrainingConfig) {
    const res = await fetch(`${API_BASE}/training/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(config)
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.detail || 'Failed to start training');
    }
    return res.json();
  },

  async stopTraining() {
    const res = await fetch(`${API_BASE}/training/stop`, { method: 'POST' });
    return res.json();
  },

  async getTrainingHistory() {
    const res = await fetch(`${API_BASE}/training/history`);
    return res.json();
  },

  // Evaluation
  async getEvaluationPrompts() {
    const res = await fetch(`${API_BASE}/evaluation/prompts`);
    return res.json();
  },

  async runEvaluation(payload: {
    eval_name: string;
    base_model: string;
    fine_tuned_model: string;
    dataset_name?: string;
    custom_prompts?: string[];
  }): Promise<EvaluationResult> {
    const res = await fetch(`${API_BASE}/evaluation/run`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.detail || 'Evaluation failed');
    }
    return res.json();
  },

  async getEvaluationResults() {
    const res = await fetch(`${API_BASE}/evaluation/results`);
    return res.json();
  },

  // Document Library & RAG
  async getDocuments(projectId?: string, search?: string): Promise<DocumentItem[]> {
    const query = new URLSearchParams();
    if (projectId && projectId !== 'all') query.append('project_id', projectId);
    if (search) query.append('search', search);
    const qs = query.toString();
    const res = await fetch(`${API_BASE}/documents${qs ? `?${qs}` : ''}`);
    if (!res.ok) throw new Error('Failed to fetch document library');
    return res.json();
  },

  async getDocument(docId: string): Promise<DocumentItem & { content: string; chunks: DocumentChunkItem[] }> {
    const res = await fetch(`${API_BASE}/documents/${encodeURIComponent(docId)}`);
    if (!res.ok) throw new Error('Failed to fetch document details');
    return res.json();
  },

  async uploadDocument(file: File, projectId = 'proj_default'): Promise<{
    doc_id: string;
    filename: string;
    file_type: string;
    file_size_kb: number;
    char_count: number;
    total_chunks: number;
    preview: string;
    content: string;
    project_id: string;
    is_image: boolean;
    image_data_url?: string;
  }> {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('project_id', projectId);
    const res = await fetch(`${API_BASE}/documents/upload`, {
      method: 'POST',
      body: formData
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.detail || 'Document upload and indexing failed');
    }
    return res.json();
  },

  async deleteDocument(docId: string): Promise<{ success: boolean }> {
    const res = await fetch(`${API_BASE}/documents/${encodeURIComponent(docId)}`, { method: 'DELETE' });
    if (!res.ok) throw new Error('Failed to delete document');
    return res.json();
  },

  async searchDocuments(
    query: string,
    projectId?: string,
    documentId?: string,
    topK = 5
  ): Promise<{ query: string; results: any[]; count: number }> {
    const res = await fetch(`${API_BASE}/documents/search`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, project_id: projectId, document_id: documentId, top_k: topK })
    });
    if (!res.ok) throw new Error('Failed to search document index');
    return res.json();
  },

  async compareDocuments(docId1: string, docId2: string): Promise<DocumentComparisonResult> {
    const res = await fetch(`${API_BASE}/documents/compare`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ doc_id_1: docId1, doc_id_2: docId2 })
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.detail || 'Failed to compare documents');
    }
    return res.json();
  },

  // Payments & Billing
  async getBillingAccount(): Promise<BillingAccount> {
    const res = await fetch(`${API_BASE}/payments/account`);
    if (!res.ok) throw new Error('Failed to fetch billing account');
    return res.json();
  },

  async createPaymentOrder(itemId: string, itemType: 'subscription' | 'credits_pack'): Promise<PaymentOrder> {
    const res = await fetch(`${API_BASE}/payments/create-order`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ item_id: itemId, item_type: itemType, currency: 'INR' })
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.detail || 'Failed to create checkout order');
    }
    return res.json();
  },

  async confirmPayment(payload: {
    order_id: string;
    item_id: string;
    payment_method: string;
    customer_name?: string;
    customer_email?: string;
    card_last4?: string;
    upi_vpa?: string;
    utr_number?: string;
    qr_signature?: string;
    confirmed_amount_inr?: number;
  }): Promise<TransactionReceipt> {
    const res = await fetch(`${API_BASE}/payments/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.detail || 'Payment confirmation failed');
    }
    return res.json();
  },

  async getTransactions(): Promise<TransactionReceipt[]> {
    const res = await fetch(`${API_BASE}/payments/transactions`);
    if (!res.ok) throw new Error('Failed to fetch billing history');
    return res.json();
  },

  // Authentication
  async login(email: string, password: string): Promise<AuthUser> {
    const res = await fetch(`${API_BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.detail || 'Login failed. Please verify credentials.');
    }
    return res.json();
  },

  async register(name: string, email: string, password: string): Promise<AuthUser> {
    const res = await fetch(`${API_BASE}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email, password })
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.detail || 'Registration failed.');
    }
    return res.json();
  },

  async getMe(token?: string): Promise<AuthUser> {
    const res = await fetch(`${API_BASE}/auth/me${token ? `?token=${encodeURIComponent(token)}` : ''}`);
    if (!res.ok) throw new Error('Failed to fetch user session');
    return res.json();
  },

  // Memory
  async getMemories(params?: { category?: string; project_id?: string; search?: string }): Promise<MemoryItem[]> {
    const query = new URLSearchParams();
    if (params?.category) query.append('category', params.category);
    if (params?.project_id) query.append('project_id', params.project_id);
    if (params?.search) query.append('search', params.search);
    const qs = query.toString();
    const res = await fetch(`${API_BASE}/memory${qs ? `?${qs}` : ''}`);
    if (!res.ok) throw new Error('Failed to fetch memories');
    return res.json();
  },

  async getMemoryStats(projectId?: string): Promise<MemoryStats> {
    const url = projectId ? `${API_BASE}/memory/stats?project_id=${encodeURIComponent(projectId)}` : `${API_BASE}/memory/stats`;
    const res = await fetch(url);
    if (!res.ok) throw new Error('Failed to fetch memory stats');
    return res.json();
  },

  async createMemory(data: {
    category: string;
    topic: string;
    content: string;
    importance_score?: number;
    project_id?: string | null;
    source_conversation_id?: string | null;
    is_pinned?: boolean;
  }): Promise<{ id: string; action: string; topic: string }> {
    const res = await fetch(`${API_BASE}/memory`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.detail || 'Failed to save memory');
    }
    return res.json();
  },

  async updateMemory(
    memoryId: string,
    data: {
      topic?: string;
      content?: string;
      importance_score?: number;
      is_pinned?: boolean;
    }
  ): Promise<{ success: boolean; id: string }> {
    const res = await fetch(`${API_BASE}/memory/${encodeURIComponent(memoryId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    if (!res.ok) throw new Error('Failed to update memory');
    return res.json();
  },

  async deleteMemory(memoryId: string): Promise<{ success: boolean }> {
    const res = await fetch(`${API_BASE}/memory/${encodeURIComponent(memoryId)}`, {
      method: 'DELETE'
    });
    if (!res.ok) throw new Error('Failed to delete memory');
    return res.json();
  },

  async clearMemories(category?: string, projectId?: string): Promise<{ success: boolean; deleted_count: number }> {
    const query = new URLSearchParams();
    if (category) query.append('category', category);
    if (projectId) query.append('project_id', projectId);
    const qs = query.toString();
    const res = await fetch(`${API_BASE}/memory${qs ? `?${qs}` : ''}`, { method: 'DELETE' });
    if (!res.ok) throw new Error('Failed to clear memories');
    return res.json();
  },

  // Projects
  async getProjects(): Promise<ProjectWorkspace[]> {
    const res = await fetch(`${API_BASE}/projects`);
    if (!res.ok) throw new Error('Failed to fetch projects');
    return res.json();
  },

  async getProject(projectId: string): Promise<ProjectWorkspace & { conversations: any[] }> {
    const res = await fetch(`${API_BASE}/projects/${encodeURIComponent(projectId)}`);
    if (!res.ok) throw new Error('Failed to fetch project');
    return res.json();
  },

  async createProject(data: {
    name: string;
    description?: string;
    custom_instructions?: string;
    default_model?: string;
    default_mode?: string;
  }): Promise<ProjectWorkspace> {
    const res = await fetch(`${API_BASE}/projects`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.detail || 'Failed to create project');
    }
    return res.json();
  },

  async updateProject(
    projectId: string,
    data: {
      name?: string;
      description?: string;
      custom_instructions?: string;
      default_model?: string;
      default_mode?: string;
    }
  ): Promise<ProjectWorkspace> {
    const res = await fetch(`${API_BASE}/projects/${encodeURIComponent(projectId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    if (!res.ok) throw new Error('Failed to update project');
    return res.json();
  },

  async deleteProject(projectId: string): Promise<{ success: boolean }> {
    const res = await fetch(`${API_BASE}/projects/${encodeURIComponent(projectId)}`, {
      method: 'DELETE'
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.detail || 'Failed to delete project');
    }
    return res.json();
  },

  // Web Search & Deep Research
  async searchWeb(q: string, count = 5): Promise<WebSearchResult[]> {
    const res = await fetch(`${API_BASE}/search?q=${encodeURIComponent(q)}&count=${count}`);
    if (!res.ok) throw new Error('Web search failed');
    return res.json();
  },

  streamDeepResearch(
    payload: {
      topic: string;
      project_id?: string;
      model_id?: string;
      depth?: 'fast' | 'comprehensive';
    },
    callbacks: {
      onProgress: (event: ResearchProgressEvent) => void;
      onToken?: (token: string) => void;
      onComplete: (report: ResearchReportDetail) => void;
      onError: (err: any) => void;
    }
  ) {
    const controller = new AbortController();
    fetch(`${API_BASE}/search/research/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal
    })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(`HTTP error! status: ${response.status}`);
        }
        if (!response.body) {
          throw new Error('ReadableStream not supported on this browser.');
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n\n');
          buffer = lines.pop() || '';

          for (const block of lines) {
            if (!block.trim()) continue;
            const dataMatch = block.match(/data:\s*(.*)/s);
            if (!dataMatch) continue;

            const dataStr = dataMatch[1].trim();
            try {
              const parsed: ResearchProgressEvent = JSON.parse(dataStr);
              callbacks.onProgress(parsed);

              if (parsed.stage === 'streaming_report' && parsed.token && callbacks.onToken) {
                callbacks.onToken(parsed.token);
              } else if (parsed.stage === 'completed') {
                callbacks.onComplete({
                  id: parsed.report_id || '',
                  project_id: payload.project_id || 'proj_default',
                  topic: parsed.topic || payload.topic,
                  subtopics: parsed.subtopics || [],
                  sources: parsed.sources || [],
                  report_markdown: parsed.report_markdown || '',
                  status: 'completed',
                  created_at: new Date().toISOString(),
                  updated_at: new Date().toISOString()
                });
              } else if (parsed.stage === 'error') {
                callbacks.onError(new Error(parsed.message || 'Research failed'));
              }
            } catch (e) {
              console.error('Error parsing SSE event chunk:', e, dataStr);
            }
          }
        }
      })
      .catch((err) => {
        if (err.name !== 'AbortError') {
          callbacks.onError(err);
        }
      });

    return () => controller.abort();
  },

  async getResearchReports(projectId?: string): Promise<ResearchReportSummary[]> {
    const url = projectId && projectId !== 'all' ? `${API_BASE}/search/reports?project_id=${encodeURIComponent(projectId)}` : `${API_BASE}/search/reports`;
    const res = await fetch(url);
    if (!res.ok) throw new Error('Failed to fetch research reports');
    return res.json();
  },

  async getResearchReport(reportId: string): Promise<ResearchReportDetail> {
    const res = await fetch(`${API_BASE}/search/reports/${encodeURIComponent(reportId)}`);
    if (!res.ok) throw new Error('Failed to fetch research report');
    return res.json();
  },

  async deleteResearchReport(reportId: string): Promise<{ success: boolean }> {
    const res = await fetch(`${API_BASE}/search/reports/${encodeURIComponent(reportId)}`, { method: 'DELETE' });
    if (!res.ok) throw new Error('Failed to delete research report');
    return res.json();
  },

  // Phase 6: NeuraTools & MCP Client
  async getTools(): Promise<{ count: number; tools: ToolInfo[] }> {
    const res = await fetch(`${API_BASE}/tools`);
    if (!res.ok) throw new Error('Failed to fetch tools');
    return res.json();
  },

  async executeTool(
    name: string,
    parameters: Record<string, any>,
    approved = true
  ): Promise<ToolExecutionResponse> {
    const res = await fetch(`${API_BASE}/tools/execute`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, parameters, approved })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Tool execution request failed');
    }
    return res.json();
  },

  async getToolLogs(limit = 50): Promise<{ count: number; logs: ToolAuditLogItem[] }> {
    const res = await fetch(`${API_BASE}/tools/logs?limit=${limit}`);
    if (!res.ok) throw new Error('Failed to fetch tool audit logs');
    return res.json();
  },

  async clearToolLogs(): Promise<{ message: string }> {
    const res = await fetch(`${API_BASE}/tools/logs`, { method: 'DELETE' });
    if (!res.ok) throw new Error('Failed to clear audit logs');
    return res.json();
  },

  async getMCPServers(): Promise<{ count: number; servers: MCPServerInfo[] }> {
    const res = await fetch(`${API_BASE}/mcp/servers`);
    if (!res.ok) throw new Error('Failed to fetch MCP servers');
    return res.json();
  },

  async createMCPServer(payload: {
    name: string;
    transport_type: 'stdio' | 'sse';
    command?: string;
    args?: string[];
    env?: Record<string, string>;
    url?: string;
    enabled?: boolean;
  }): Promise<MCPServerInfo> {
    const res = await fetch(`${API_BASE}/mcp/servers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Failed to register MCP server');
    }
    return res.json();
  },

  async deleteMCPServer(serverId: string): Promise<{ message: string }> {
    const res = await fetch(`${API_BASE}/mcp/servers/${encodeURIComponent(serverId)}`, {
      method: 'DELETE'
    });
    if (!res.ok) throw new Error('Failed to remove MCP server');
    return res.json();
  },

  async toggleMCPServer(serverId: string, enabled: boolean): Promise<MCPServerInfo> {
    const res = await fetch(`${API_BASE}/mcp/servers/${encodeURIComponent(serverId)}/toggle`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled })
    });
    if (!res.ok) throw new Error('Failed to toggle MCP server');
    return res.json();
  },

  async syncMCPServer(serverId: string): Promise<any> {
    const res = await fetch(`${API_BASE}/mcp/servers/${encodeURIComponent(serverId)}/sync`, {
      method: 'POST'
    });
    if (!res.ok) throw new Error('Failed to sync MCP server');
    return res.json();
  },

  async testMCPServer(serverId: string): Promise<any> {
    const res = await fetch(`${API_BASE}/mcp/servers/${encodeURIComponent(serverId)}/test`, {
      method: 'POST'
    });
    if (!res.ok) throw new Error('Failed to test MCP server');
    return res.json();
  },

  // Phase 7: Multi-Agent Orchestrator
  async getAgents(): Promise<{ count: number; agents: AgentSpecInfo[] }> {
    const res = await fetch(`${API_BASE}/agents`);
    if (!res.ok) throw new Error('Failed to fetch agents');
    return res.json();
  },

  async previewAgentPlan(payload: {
    goal: string;
    project_id?: string;
    selected_agents?: string[];
  }): Promise<{ goal: string; steps_count: number; plan: AgentPlanStep[] }> {
    const res = await fetch(`${API_BASE}/agents/plan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error('Failed to generate agent workflow plan');
    return res.json();
  },

  streamAgentRun(
    payload: {
      goal: string;
      project_id?: string;
      model_id?: string;
      selected_agents?: string[];
      auto_approve_tools?: boolean;
    },
    callbacks: {
      onEvent: (evt: AgentProgressEvent) => void;
      onError: (err: any) => void;
    }
  ) {
    const controller = new AbortController();

    fetch(`${API_BASE}/agents/run/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal
    })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(`HTTP error ${response.status}`);
        }
        if (!response.body) throw new Error('ReadableStream not supported');

        const reader = response.body.getReader();
        const decoder = new TextDecoder('utf-8');
        let buffer = '';

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const blocks = buffer.split('\n\n');
          buffer = blocks.pop() || '';

          for (const block of blocks) {
            if (!block.trim()) continue;
            const match = block.match(/data:\s*(.*)/s);
            if (!match) continue;
            try {
              const parsed: AgentProgressEvent = JSON.parse(match[1].trim());
              callbacks.onEvent(parsed);
            } catch (e) {
              console.error('Error parsing agent SSE event:', e);
            }
          }
        }
      })
      .catch((err) => {
        if (err.name !== 'AbortError') {
          callbacks.onError(err);
        }
      });

    return () => controller.abort();
  },

  async getAgentRuns(projectId?: string): Promise<{ count: number; runs: AgentRunSummary[] }> {
    const qs = projectId && projectId !== 'all' ? `?project_id=${encodeURIComponent(projectId)}` : '';
    const res = await fetch(`${API_BASE}/agents/runs${qs}`);
    if (!res.ok) throw new Error('Failed to fetch agent runs');
    return res.json();
  },

  async getAgentRun(runId: string): Promise<AgentRunDetail> {
    const res = await fetch(`${API_BASE}/agents/runs/${encodeURIComponent(runId)}`);
    if (!res.ok) throw new Error('Failed to fetch agent run detail');
    return res.json();
  },

  async deleteAgentRun(runId: string): Promise<{ success: boolean }> {
    const res = await fetch(`${API_BASE}/agents/runs/${encodeURIComponent(runId)}`, {
      method: 'DELETE'
    });
    if (!res.ok) throw new Error('Failed to delete agent run');
    return res.json();
  },

  // Phase 8: Multimodal Vision, Image Studio & Voice
  async analyzeVision(payload: {
    image_data_url: string;
    second_image_data_url?: string;
    prompt: string;
    task_type: string;
    model_id: string;
  }): Promise<VisionAnalysisResult> {
    const res = await fetch(`${API_BASE}/multimodal/vision/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Vision analysis failed');
    }
    return res.json();
  },

  async getImageProviders(): Promise<{ providers: ImageProviderInfo[] }> {
    const res = await fetch(`${API_BASE}/multimodal/images/providers`);
    if (!res.ok) throw new Error('Failed to load image providers');
    return res.json();
  },

  async enhanceImagePrompt(prompt: string, style: string, modelId: string): Promise<{ original_prompt: string; enhanced_prompt: string }> {
    const res = await fetch(`${API_BASE}/multimodal/images/enhance-prompt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt, style, model_id: modelId })
    });
    if (!res.ok) throw new Error('Prompt enhancement failed');
    return res.json();
  },

  async generateImage(payload: {
    prompt: string;
    provider?: string;
    aspect_ratio?: string;
    resolution?: string;
    project_id?: string;
    enhance?: boolean;
    style?: string;
    reference_image_data_url?: string;
  }): Promise<any> {
    const res = await fetch(`${API_BASE}/multimodal/images/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error('Image generation request failed');
    return res.json();
  },

  async getGeneratedImages(projectId?: string): Promise<{ count: number; images: GeneratedImageItem[] }> {
    const qs = projectId && projectId !== 'all' ? `?project_id=${encodeURIComponent(projectId)}` : '';
    const res = await fetch(`${API_BASE}/multimodal/images${qs}`);
    if (!res.ok) throw new Error('Failed to load generated images');
    return res.json();
  },

  async deleteGeneratedImage(imageId: string): Promise<{ success: boolean }> {
    const res = await fetch(`${API_BASE}/multimodal/images/${encodeURIComponent(imageId)}`, {
      method: 'DELETE'
    });
    if (!res.ok) throw new Error('Failed to delete image');
    return res.json();
  },

  async getVoiceConfig(userId = 'usr_default_aarav'): Promise<VoiceSettingsInfo> {
    const res = await fetch(`${API_BASE}/multimodal/voice/config?user_id=${encodeURIComponent(userId)}`);
    if (!res.ok) throw new Error('Failed to load voice config');
    return res.json();
  },

  async updateVoiceConfig(payload: {
    user_id?: string;
    language?: string;
    voice_name?: string;
    speech_rate?: number;
    auto_speak?: boolean;
    vad_enabled?: boolean;
  }): Promise<VoiceSettingsInfo> {
    const res = await fetch(`${API_BASE}/multimodal/voice/config`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error('Failed to update voice config');
    return res.json();
  },

  // Phase 9: Isolated Code Interpreter & Data Analysis
  async getCodeEnvironment(): Promise<CodeEnvironmentInfo> {
    const res = await fetch(`${API_BASE}/code/environment`);
    if (!res.ok) throw new Error('Failed to fetch code sandbox environment');
    return res.json();
  },

  async executeCode(code: string, projectId = 'proj_default'): Promise<CodeExecutionResult> {
    const res = await fetch(`${API_BASE}/code/execute`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, project_id: projectId })
    });
    if (!res.ok) throw new Error('Code execution request failed');
    return res.json();
  },

  async assistCode(payload: {
    action: 'generate' | 'debug' | 'optimize' | 'explain';
    prompt_or_code: string;
    error_context?: string;
    model_id?: string;
  }): Promise<{ action: string; response: string; model_used: string }> {
    const res = await fetch(`${API_BASE}/code/assist`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error('Code AI assist failed');
    return res.json();
  },

  async getCodeHistory(projectId?: string): Promise<{ count: number; executions: CodeExecutionResult[] }> {
    const qs = projectId && projectId !== 'all' ? `?project_id=${encodeURIComponent(projectId)}` : '';
    const res = await fetch(`${API_BASE}/code/history${qs}`);
    if (!res.ok) throw new Error('Failed to fetch code history');
    return res.json();
  },

  async uploadAnalyticsDataset(file: File, projectId = 'proj_default'): Promise<AnalyticsDatasetProfile> {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('project_id', projectId);
    const res = await fetch(`${API_BASE}/analytics/upload`, {
      method: 'POST',
      body: formData
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Dataset upload failed');
    }
    return res.json();
  },

  async getAnalyticsDatasets(projectId?: string): Promise<{ count: number; datasets: AnalyticsDatasetSummary[] }> {
    const qs = projectId && projectId !== 'all' ? `?project_id=${encodeURIComponent(projectId)}` : '';
    const res = await fetch(`${API_BASE}/analytics/datasets${qs}`);
    if (!res.ok) throw new Error('Failed to fetch datasets');
    return res.json();
  },

  async getAnalyticsProfile(datasetId: string): Promise<AnalyticsDatasetProfile> {
    const res = await fetch(`${API_BASE}/analytics/datasets/${encodeURIComponent(datasetId)}`);
    if (!res.ok) throw new Error('Failed to load dataset profile');
    return res.json();
  },

  async transformAnalyticsDataset(
    datasetId: string,
    operation: string,
    params: Record<string, any> = {}
  ): Promise<AnalyticsDatasetProfile> {
    const res = await fetch(`${API_BASE}/analytics/datasets/${encodeURIComponent(datasetId)}/transform`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ operation, params })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Transformation failed');
    }
    return res.json();
  },

  async resetAnalyticsDataset(datasetId: string): Promise<AnalyticsDatasetProfile> {
    const res = await fetch(`${API_BASE}/analytics/datasets/${encodeURIComponent(datasetId)}/reset`, {
      method: 'POST'
    });
    if (!res.ok) throw new Error('Failed to reset dataset');
    return res.json();
  },

  async generateAnalyticsChart(
    datasetId: string,
    payload: { chart_type: string; x_col?: string; y_col?: string; title?: string }
  ): Promise<any> {
    const res = await fetch(`${API_BASE}/analytics/datasets/${encodeURIComponent(datasetId)}/chart`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Chart generation failed');
    }
    return res.json();
  },

  async getAnalyticsReport(datasetId: string): Promise<{ dataset_id: string; report_markdown: string }> {
    const res = await fetch(`${API_BASE}/analytics/datasets/${encodeURIComponent(datasetId)}/report`);
    if (!res.ok) throw new Error('Failed to generate report');
    return res.json();
  },

  async deleteAnalyticsDataset(datasetId: string): Promise<{ success: boolean }> {
    const res = await fetch(`${API_BASE}/analytics/datasets/${encodeURIComponent(datasetId)}`, {
      method: 'DELETE'
    });
    if (!res.ok) throw new Error('Failed to delete dataset');
    return res.json();
  },

  // Phase 10: Real Document Generator & Scheduled Tasks
  async generateDocumentFile(payload: {
    title: string;
    file_format: string;
    prompt?: string;
    content?: string;
    project_id?: string;
    model_id?: string;
    slide_count?: number;
  }): Promise<GeneratedFileItem> {
    const res = await fetch(`${API_BASE}/files/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'File generation failed');
    }
    return res.json();
  },

  async getGeneratedFiles(projectId?: string): Promise<{ count: number; files: GeneratedFileItem[] }> {
    const qs = projectId && projectId !== 'all' ? `?project_id=${encodeURIComponent(projectId)}` : '';
    const res = await fetch(`${API_BASE}/files/generated${qs}`);
    if (!res.ok) throw new Error('Failed to list generated files');
    return res.json();
  },

  async deleteGeneratedFile(fileId: string): Promise<{ success: boolean }> {
    const res = await fetch(`${API_BASE}/files/generated/${encodeURIComponent(fileId)}`, {
      method: 'DELETE'
    });
    if (!res.ok) throw new Error('Failed to delete file');
    return res.json();
  },

  async getSchedulerStatus(): Promise<SchedulerStatusInfo> {
    const res = await fetch(`${API_BASE}/scheduler/status`);
    if (!res.ok) throw new Error('Failed to fetch scheduler status');
    return res.json();
  },

  async toggleSchedulerEngine(running: boolean): Promise<SchedulerStatusInfo> {
    const res = await fetch(`${API_BASE}/scheduler/toggle-engine?running=${running}`, {
      method: 'POST'
    });
    if (!res.ok) throw new Error('Failed to toggle scheduler');
    return res.json();
  },

  async getScheduledTasks(projectId?: string): Promise<{ count: number; tasks: ScheduledTaskItem[] }> {
    const qs = projectId && projectId !== 'all' ? `?project_id=${encodeURIComponent(projectId)}` : '';
    const res = await fetch(`${API_BASE}/scheduler/tasks${qs}`);
    if (!res.ok) throw new Error('Failed to fetch scheduled tasks');
    return res.json();
  },

  async createScheduledTask(payload: {
    name: string;
    task_type: string;
    prompt_or_target: string;
    interval_minutes: number;
    project_id?: string;
    model_id?: string;
    permission_granted: boolean;
    start_active?: boolean;
  }): Promise<ScheduledTaskItem> {
    const res = await fetch(`${API_BASE}/scheduler/tasks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error('Failed to create task');
    return res.json();
  },

  async updateScheduledTask(
    taskId: string,
    payload: {
      name?: string;
      prompt_or_target?: string;
      interval_minutes?: number;
      status?: string;
      permission_granted?: boolean;
    }
  ): Promise<ScheduledTaskItem> {
    const res = await fetch(`${API_BASE}/scheduler/tasks/${encodeURIComponent(taskId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error('Failed to update task');
    return res.json();
  },

  async runScheduledTaskNow(taskId: string): Promise<any> {
    const res = await fetch(`${API_BASE}/scheduler/tasks/${encodeURIComponent(taskId)}/run`, {
      method: 'POST'
    });
    if (!res.ok) throw new Error('Failed to run task');
    return res.json();
  },

  async getScheduledTaskLogs(taskId: string): Promise<{ count: number; logs: ScheduledTaskLogItem[] }> {
    const res = await fetch(`${API_BASE}/scheduler/tasks/${encodeURIComponent(taskId)}/logs`);
    if (!res.ok) throw new Error('Failed to load task logs');
    return res.json();
  },

  async deleteScheduledTask(taskId: string): Promise<{ success: boolean }> {
    const res = await fetch(`${API_BASE}/scheduler/tasks/${encodeURIComponent(taskId)}`, {
      method: 'DELETE'
    });
    if (!res.ok) throw new Error('Failed to delete task');
    return res.json();
  },

  // Phase 11: Security, Sessions & Personalization Settings
  async logoutSession(token?: string): Promise<{ success: boolean }> {
    const headers: Record<string, string> = {};
    if (token) headers['Authorization'] = `Bearer ${token}`;
    const res = await fetch(`${API_BASE}/auth/logout`, { method: 'POST', headers });
    return res.json();
  },

  async getUserSessions(userId: string): Promise<{ count: number; sessions: UserSessionInfo[] }> {
    const res = await fetch(`${API_BASE}/auth/sessions?user_id=${encodeURIComponent(userId)}`);
    if (!res.ok) throw new Error('Failed to load sessions');
    return res.json();
  },

  async revokeUserSession(sessionId: string): Promise<{ success: boolean }> {
    const res = await fetch(`${API_BASE}/auth/sessions/${encodeURIComponent(sessionId)}`, { method: 'DELETE' });
    if (!res.ok) throw new Error('Failed to revoke session');
    return res.json();
  },

  async updateUserProfile(userId: string, name: string): Promise<any> {
    const res = await fetch(`${API_BASE}/auth/profile`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ user_id: userId, name })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Profile update failed');
    }
    return res.json();
  },

  async changePassword(userId: string, currentPassword: string, newPassword: string): Promise<{ success: boolean; message: string }> {
    const res = await fetch(`${API_BASE}/auth/change-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ user_id: userId, current_password: currentPassword, new_password: newPassword })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Password change failed');
    }
    return res.json();
  },

  async resetPassword(email: string, newPassword: string): Promise<{ success: boolean; message: string }> {
    const res = await fetch(`${API_BASE}/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, new_password: newPassword })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Password reset failed');
    }
    return res.json();
  },

  async getPreferences(userId = 'usr_default_aarav'): Promise<UserPreferences> {
    const res = await fetch(`${API_BASE}/settings/preferences?user_id=${encodeURIComponent(userId)}`);
    if (!res.ok) throw new Error('Failed to load preferences');
    return res.json();
  },

  async updatePreferences(payload: Partial<UserPreferences> & { user_id?: string }): Promise<UserPreferences> {
    const res = await fetch(`${API_BASE}/settings/preferences`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error('Failed to save preferences');
    return res.json();
  },

  async getSecurityAuditLogs(limit = 50): Promise<{ count: number; logs: SecurityAuditLogItem[] }> {
    const res = await fetch(`${API_BASE}/settings/security-logs?limit=${limit}`);
    if (!res.ok) throw new Error('Failed to fetch security logs');
    return res.json();
  }
};

