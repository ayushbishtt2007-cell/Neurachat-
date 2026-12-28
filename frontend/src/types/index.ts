export type Role = 'user' | 'assistant' | 'system';

export type ChatMode =
  | 'fast'
  | 'balanced'
  | 'deep_thinking'
  | 'research'
  | 'coding'
  | 'learning'
  | 'sketch'
  | 'detailed'
  | 'everything'
  | 'all_rounder';

export type ModelProvider = 'local_hf' | 'gemini' | 'groq' | 'ollama' | 'openai';

export type ModelTier = 'standard' | 'pro' | 'enterprise';

export interface TierInfo {
  id: ModelTier;
  name: string;
  badge: string;
  pricePerMonth: string;
  avgTokenPrice: string;
  targetAudience: string;
  models: string[];
  specs: string[];
  features: string[];
}

export interface UploadedDoc {
  doc_id: string;
  filename: string;
  file_size_kb: number;
  char_count: number;
  preview: string;
  content: string;
  is_image?: boolean;
  image_data_url?: string;
}

export interface Message {
  id: string;
  role: Role;
  content: string;
  tokens_count?: number;
  model_used?: string;
  created_at?: string;
  mode?: ChatMode;
  thinking?: string;
  image_url?: string;
  tool_activities?: ToolActivityItem[];
}

export interface Conversation {
  id: string;
  title: string;
  model_name: string;
  is_fine_tuned: boolean;
  project_id?: string;
  created_at: string;
  updated_at: string;
  messages: Message[];
}

export interface ModelInfo {
  id: string;
  name: string;
  short_name: string;
  provider?: ModelProvider;
  model_type: 'base' | 'fine_tuned' | 'cloud';
  params?: string;
  size_mb: number;
  is_downloaded: boolean;
  is_loaded: boolean;
  is_local?: boolean;
  is_cloud?: boolean;
  supports_vision?: boolean;
  supports_tools?: boolean;
  supports_streaming?: boolean;
  status?: 'available' | 'needs_key' | 'offline' | 'downloading';
  base_model_ref?: string;
  recommended_device?: string;
  min_ram_gb?: number;
  context_window: number;
  description?: string;
  license?: string;
  local_path?: string;
}

export interface ProviderConfigStatus {
  provider: string;
  configured: boolean;
  enabled: boolean;
  base_url?: string | null;
}

export interface ResponseModeInfo {
  id: string;
  name: string;
  badge: string;
  description: string;
  temperature: number;
  max_tokens: number;
}

export interface HardwareStatus {
  device: string;
  is_cuda: boolean;
  gpu_name?: string | null;
  total_vram_gb?: number | null;
  allocated_vram_gb?: number | null;
  ram_total_gb: number;
  ram_available_gb: number;
  cpu_cores: number;
  active_model?: string | null;
}

export interface DatasetInfo {
  name: string;
  file_name: string;
  format: string;
  total_examples: number;
  file_size_kb: number;
  created_at: string;
  is_valid: boolean;
  validation_notes: string[];
}

export interface DatasetPreview {
  name: string;
  total_count: number;
  format: string;
  preview_items: Record<string, any>[];
  has_duplicates: boolean;
  duplicate_count: number;
  empty_records_count: number;
}

export interface DatasetValidationResult {
  is_valid: boolean;
  total_records: number;
  valid_records: number;
  invalid_records: number;
  empty_records: number;
  duplicates_removed: number;
  format_detected: string;
  sample_preview: Record<string, any>[];
  errors: string[];
  warnings: string[];
}

export interface TrainingConfig {
  job_name: string;
  base_model: string;
  dataset_name: string;
  epochs: number;
  learning_rate: number;
  batch_size: number;
  grad_accum_steps: number;
  max_seq_length: number;
  lora_r: number;
  lora_alpha: number;
  lora_dropout: number;
  warmup_ratio: number;
  weight_decay: number;
  val_split_ratio: number;
  save_every_n_steps: number;
}

export interface TrainingMetricPoint {
  step: number;
  epoch: number;
  train_loss?: number | null;
  val_loss?: number | null;
  learning_rate?: number | null;
  timestamp: number;
}

export interface TrainingStatus {
  job_id?: string | null;
  job_name?: string | null;
  status: 'idle' | 'preparing' | 'training' | 'validating' | 'saving' | 'completed' | 'stopped' | 'failed';
  current_epoch: number;
  total_epochs: number;
  current_step: number;
  total_steps: number;
  progress_percentage: number;
  current_train_loss?: number | null;
  current_val_loss?: number | null;
  elapsed_time_sec: number;
  estimated_time_remaining_sec?: number | null;
  device: string;
  checkpoints: string[];
  error_message?: string | null;
  logs: string[];
}

export interface PromptComparisonResult {
  prompt: string;
  category?: string;
  base_response: string;
  base_latency_sec: number;
  base_tokens: number;
  fine_tuned_response: string;
  fine_tuned_latency_sec: number;
  fine_tuned_tokens: number;
}

export interface EvaluationResult {
  id: string;
  eval_name: string;
  base_model: string;
  fine_tuned_model: string;
  dataset_name: string;
  total_prompts: number;
  avg_base_latency: number;
  avg_fine_tuned_latency: number;
  perplexity_base?: number | null;
  perplexity_fine_tuned?: number | null;
  samples: PromptComparisonResult[];
  created_at: string;
  known_limitations: string[];
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  tier: ModelTier;
  avatar_url?: string;
  token: string;
}

export interface BillingAccount {
  user_id: string;
  tier: ModelTier;
  credit_balance_usd: number;
  tokens_used_total: number;
  tokens_remaining: number;
  active_since: string;
  updated_at: string;
}

export interface PaymentOrder {
  order_id: string;
  item_id: string;
  item_name: string;
  item_type: 'subscription' | 'credits_pack';
  amount_usd: number;
  currency: string;
  tax_usd: number;
  total_usd: number;
  client_secret: string;
  qr_image_url?: string;
  payee_name?: string;
  payee_vpa?: string;
  qr_signature?: string;
  qr_sha256_prefix?: string;
  expires_at?: string;
}

export interface TransactionReceipt {
  id: string;
  order_id: string;
  amount_usd: number;
  currency: string;
  item_name: string;
  item_type: string;
  payment_method: string;
  payment_provider: string;
  status: string;
  customer_name: string;
  customer_email: string;
  card_last4: string;
  utr_number?: string;
  receipt_number: string;
  created_at: string;
}

export type MemoryCategory =
  | 'user_preference'
  | 'learning_preference'
  | 'instruction'
  | 'project_info'
  | 'important_fact'
  | 'coding_style'
  | 'ongoing_task'
  | 'knowledge';

export interface MemoryItem {
  id: string;
  user_id: string;
  project_id?: string | null;
  category: MemoryCategory;
  topic: string;
  content: string;
  importance_score: number;
  source_conversation_id?: string | null;
  is_pinned: boolean;
  created_at: string;
  updated_at: string;
}

export interface MemoryStats {
  total_memories: number;
  pinned_memories: number;
  category_counts: Record<string, number>;
}

export interface ProjectWorkspace {
  id: string;
  name: string;
  description: string;
  custom_instructions: string;
  default_model: string;
  default_mode: string;
  created_at: string;
  updated_at: string;
  conversations_count?: number;
  memories_count?: number;
}

export interface DocumentItem {
  id: string;
  project_id: string;
  filename: string;
  file_type: string;
  file_size_kb: number;
  char_count: number;
  total_chunks: number;
  preview: string;
  created_at: string;
  updated_at?: string;
}

export interface DocumentChunkItem {
  id: string;
  chunk_index: number;
  content: string;
  section_header: string;
  page_number: number;
  token_count_est: number;
}

export interface DocumentComparisonResult {
  doc1: {
    id: string;
    filename: string;
    file_type: string;
    char_count: number;
    total_chunks: number;
    unique_terms_sample: string[];
  };
  doc2: {
    id: string;
    filename: string;
    file_type: string;
    char_count: number;
    total_chunks: number;
    unique_terms_sample: string[];
  };
  similarity_score_pct: number;
  common_key_topics: string[];
  summary: string;
}

export interface DocumentCitation {
  citation_index: number;
  document_id: string;
  filename: string;
  page_number: number;
  section_header: string;
  snippet: string;
  score: number;
}

export interface WebSearchResult {
  title: string;
  url: string;
  domain: string;
  snippet: string;
  score?: number;
  is_fallback?: boolean;
}

export interface ResearchReportSummary {
  id: string;
  project_id: string;
  topic: string;
  subtopics_count: number;
  sources_count: number;
  status: string;
  created_at: string;
}

export interface ResearchReportDetail {
  id: string;
  project_id: string;
  topic: string;
  subtopics: string[];
  sources: WebSearchResult[];
  report_markdown: string;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface ResearchProgressEvent {
  stage: 'planning' | 'searching' | 'reading' | 'synthesizing' | 'streaming_report' | 'completed' | 'error';
  topic?: string;
  message?: string;
  subtopics?: string[];
  active_query?: string;
  completed_queries?: number;
  total_queries?: number;
  sources?: WebSearchResult[];
  token?: string;
  report_markdown?: string;
  report_id?: string;
  progress_pct?: number;
}

// Phase 6: NeuraTools & MCP Client Types
export interface ToolParameterProperty {
  type?: string;
  description?: string;
  enum?: string[];
  default?: any;
}

export interface ToolInfo {
  name: string;
  description: string;
  category: string;
  parameters_schema: {
    type?: string;
    properties?: Record<string, ToolParameterProperty>;
    required?: string[];
  };
  requires_approval: boolean;
  source: 'builtin' | 'mcp' | string;
  mcp_server_id?: string | null;
}

export interface ToolActivityItem {
  tool_name: string;
  parameters?: Record<string, any>;
  status: 'success' | 'error' | 'approval_required' | string;
  execution_time_ms?: number;
  result?: any;
}

export interface ToolExecutionResponse {
  status: 'success' | 'error' | 'approval_required';
  tool_name: string;
  execution_time_ms?: number;
  result?: any;
  error?: string;
  message?: string;
  parameters?: Record<string, any>;
}

export interface ToolAuditLogItem {
  id: string;
  tool_name: string;
  tool_source: string;
  mcp_server_id?: string | null;
  parameters: Record<string, any>;
  result: any;
  status: string;
  execution_time_ms: number;
  approved_by_user: boolean;
  created_at: string;
}

export interface MCPServerInfo {
  id: string;
  name: string;
  transport_type: 'stdio' | 'sse';
  command: string;
  args: string[];
  env: Record<string, string>;
  url: string;
  status: 'connected' | 'disconnected' | 'error' | string;
  enabled: boolean;
  discovered_tools: Array<{ name: string; description?: string; inputSchema?: any }>;
  discovered_resources?: Array<{ uri: string; name?: string; description?: string; mimeType?: string }>;
  discovered_prompts?: Array<{ name: string; description?: string; arguments?: any[] }>;
  last_error?: string;
  created_at: string;
  updated_at: string;
}

// Phase 7: Multi-Agent Orchestrator Types
export interface AgentSpecInfo {
  id: string;
  name: string;
  role: string;
  description: string;
  category: string;
  color: string;
  capabilities: string[];
  allowed_tools: string[];
}

export interface AgentPlanStep {
  step_index: number;
  agent_id: string;
  agent_name: string;
  role: string;
  task: string;
}

export interface AgentStepResult {
  step_index: number;
  agent_id: string;
  agent_name: string;
  task: string;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'awaiting_approval' | string;
  tools_used: Array<{ tool_name: string; status?: string; execution_time_ms?: number }>;
  output: string;
  error?: string | null;
  latency_ms: number;
}

export interface AgentRunSummary {
  id: string;
  project_id: string;
  goal: string;
  mode: string;
  selected_agents: string[];
  model_id: string;
  status: string;
  steps_count: number;
  total_latency_ms: number;
  created_at: string;
  completed_at?: string;
}

export interface AgentRunDetail {
  id: string;
  project_id: string;
  goal: string;
  mode: string;
  selected_agents: string[];
  model_id: string;
  status: string;
  steps: AgentStepResult[];
  final_output: string;
  total_latency_ms: number;
  created_at: string;
  completed_at?: string;
}

export interface AgentProgressEvent {
  stage: 'plan' | 'step_start' | 'step_complete' | 'synthesizing' | 'completed' | 'error';
  run_id: string;
  goal?: string;
  plan?: AgentPlanStep[];
  step?: AgentPlanStep;
  result?: AgentStepResult;
  status?: string;
  steps?: AgentStepResult[];
  final_output?: string;
  total_latency_ms?: number;
  message?: string;
}

// Phase 8: Multimodal Vision, Image Studio & Voice Types
export interface ImageInspectionMetadata {
  filename: string;
  format: string;
  dimensions: string;
  width: number;
  height: number;
  aspect_ratio: number;
  color_mode: string;
  size_kb: number;
  average_color_hex: string;
  brightness_score: number;
  local_ocr_text?: string;
}

export interface VisionAnalysisResult {
  status: 'success' | 'vision_model_required' | 'vision_key_missing' | string;
  model_used: string;
  supports_vision: boolean;
  used_fallback_vision?: boolean;
  metadata: ImageInspectionMetadata;
  secondary_metadata?: ImageInspectionMetadata | null;
  analysis: string;
  elapsed_time_sec?: number;
}

export interface ImageProviderInfo {
  id: string;
  name: string;
  configured: boolean;
  required_env: string;
  supports_variations: boolean;
}

export interface GeneratedImageItem {
  id: string;
  project_id: string;
  prompt: string;
  enhanced_prompt?: string;
  provider: string;
  model_used: string;
  aspect_ratio: string;
  resolution: string;
  status: string;
  image_url: string;
  created_at: string;
}

export interface VoiceLanguageOption {
  code: string;
  label: string;
  native: string;
}

export interface VoiceSettingsInfo {
  user_id: string;
  language: string;
  voice_name: string;
  speech_rate: number;
  auto_speak: boolean;
  vad_enabled: boolean;
  supported_languages: VoiceLanguageOption[];
  whisper_cloud_available: boolean;
}

// Phase 9: Code Interpreter & Data Analysis Types
export interface CodeArtifactItem {
  filename: string;
  size_kb: number;
  is_image: boolean;
  url: string;
}

export interface CodeExecutionResult {
  id: string;
  project_id: string;
  code?: string;
  status: 'success' | 'error' | string;
  stdout: string;
  stderr: string;
  error_message: string;
  execution_time_ms: number;
  artifacts: CodeArtifactItem[];
  sandbox_mode: string;
  created_at?: string;
}

export interface CodeEnvironmentInfo {
  python_version: string;
  sandbox_mode: string;
  docker_available: boolean;
  timeout_seconds: number;
  network_disabled: boolean;
  packages: Array<{ name: string; version: string | null; installed: boolean }>;
  security_policies: string[];
}

export interface AnalyticsDatasetSummary {
  id: string;
  project_id: string;
  filename: string;
  file_type: string;
  row_count: number;
  col_count: number;
  summary: {
    duplicate_rows?: number;
    total_missing_cells?: number;
    numeric_columns?: string[];
    categorical_columns?: string[];
  };
  created_at: string;
  updated_at: string;
}

export interface AnalyticsColumnInfo {
  name: string;
  dtype: string;
  is_numeric: boolean;
  non_null_count: number;
  missing_count: number;
  missing_pct: number;
  unique_count: number;
  mean?: number | null;
  std?: number | null;
  min?: number | null;
  median?: number | null;
  max?: number | null;
  skew?: number | null;
  top_value?: string | null;
  top_freq?: number;
}

export interface AnalyticsChartItem {
  id: string;
  chart_type: string;
  title: string;
  image_url: string;
  created_at?: string;
}

export interface AnalyticsDatasetProfile {
  id: string;
  project_id: string;
  filename: string;
  file_type: string;
  row_count: number;
  col_count: number;
  duplicate_rows: number;
  total_missing_cells: number;
  memory_kb: number;
  numeric_columns: string[];
  categorical_columns: string[];
  columns: AnalyticsColumnInfo[];
  correlation_matrix: Record<string, Record<string, number | null>>;
  top_correlations: Array<{ col_a: string; col_b: string; correlation: number }>;
  trends: Array<{ column: string; slope: number; direction: string; start_to_end_pct: number }>;
  preview_rows: Array<Record<string, any>>;
  charts?: AnalyticsChartItem[];
}

// Phase 10: Real Document Generator & Scheduled Tasks Types
export interface GeneratedFileItem {
  id: string;
  project_id: string;
  title: string;
  filename: string;
  file_format: 'pdf' | 'docx' | 'xlsx' | 'pptx' | 'csv' | 'txt' | 'md' | string;
  prompt?: string;
  file_size_kb: number;
  download_url: string;
  preview_excerpt?: string;
  created_at?: string;
}

export interface ScheduledTaskItem {
  id: string;
  project_id: string;
  name: string;
  task_type: 'reminder' | 'research_summary' | 'website_check' | 'custom_report' | string;
  prompt_or_target: string;
  interval_minutes: number;
  status: 'active' | 'paused' | string;
  permission_granted: boolean;
  model_id: string;
  last_run_at: string;
  next_run_at: string;
  last_status: string;
  last_error: string;
  run_count: number;
  created_at: string;
  updated_at: string;
}

export interface ScheduledTaskLogItem {
  id: string;
  task_id: string;
  status: string;
  output_summary: string;
  error_message: string;
  duration_ms: number;
  created_at: string;
}

export interface SchedulerStatusInfo {
  scheduler_running: boolean;
  active_tasks: number;
  paused_tasks: number;
}

// Phase 11: Personalization, Sessions & Security Audit Types
export interface UserPreferences {
  user_id: string;
  response_style: 'balanced' | 'concise' | 'technical' | 'friendly' | 'executive' | string;
  response_length: 'short' | 'medium' | 'detailed' | string;
  preferred_language: string;
  default_model: string;
  default_mode: string;
  auto_extract_memory: boolean;
  memory_retention_days: number;
  theme: 'dark' | 'light' | string;
  updated_at?: string;
}

export interface UserSessionInfo {
  id: string;
  user_agent: string;
  ip_address: string;
  expires_at: string;
  revoked: boolean;
  created_at: string;
}

export interface SecurityAuditLogItem {
  id: string;
  user_id: string;
  event_type: string;
  detail: string;
  ip_address: string;
  severity: 'info' | 'warning' | 'error' | string;
  created_at: string;
}
