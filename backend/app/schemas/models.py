from typing import Optional, List, Dict, Any
from pydantic import BaseModel

class ModelInfo(BaseModel):
    id: str
    name: str
    short_name: str
    provider: str = "local_hf"  # 'local_hf', 'gemini', 'groq', 'ollama', 'openai'
    model_type: str = "base"    # 'base', 'fine_tuned', 'cloud'
    params: Optional[str] = None
    size_mb: float = 0.0
    is_downloaded: bool = False
    is_loaded: bool = False
    is_local: bool = True
    is_cloud: bool = False
    supports_vision: bool = False
    supports_tools: bool = False
    supports_streaming: bool = True
    status: str = "available"  # 'available', 'needs_key', 'offline', 'downloading'
    base_model_ref: Optional[str] = None
    recommended_device: Optional[str] = None
    min_ram_gb: Optional[int] = 4
    context_window: int = 2048
    description: Optional[str] = None
    license: Optional[str] = None
    local_path: Optional[str] = None

class ProviderConfigRequest(BaseModel):
    provider: str
    api_key: Optional[str] = ""
    base_url: Optional[str] = ""
    enabled: bool = True

class ProviderConfigStatus(BaseModel):
    provider: str
    configured: bool
    enabled: bool
    base_url: Optional[str] = None

class ResponseModeInfo(BaseModel):
    id: str
    name: str
    badge: str
    description: str
    temperature: float
    max_tokens: int

class ModelDownloadRequest(BaseModel):
    model_id: str

class ModelLoadRequest(BaseModel):
    model_id: str
    model_type: str = "base"  # "base" or "fine_tuned"

class HardwareStatus(BaseModel):
    device: str
    is_cuda: bool
    gpu_name: Optional[str] = None
    total_vram_gb: Optional[float] = None
    allocated_vram_gb: Optional[float] = None
    ram_total_gb: float
    ram_available_gb: float
    cpu_cores: int
    active_model: Optional[str] = None

