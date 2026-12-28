import os
import json
import logging
from pathlib import Path
from typing import Dict, Any, List, Optional
from pydantic import BaseModel, Field

from app.config import (
    BASE_MODELS_DIR,
    FINE_TUNED_MODELS_DIR,
    SUPPORTED_MODELS
)

logger = logging.getLogger(__name__)

class ModelCapability(BaseModel):
    id: str
    name: str
    short_name: str
    provider: str  # local_hf, gemini, groq, ollama, openai
    model_type: str  # base, fine_tuned, cloud
    description: str
    context_window: int
    params: str = "N/A"
    size_mb: float = 0.0
    is_local: bool
    is_cloud: bool
    supports_vision: bool = False
    supports_tools: bool = False
    supports_streaming: bool = True
    status: str = "available"  # available, needs_key, offline, downloading
    recommended_device: str = "CPU / Cloud"
    min_ram_gb: int = 4
    license: str = "Commercial / Open"
    local_path: Optional[str] = None
    base_model_ref: Optional[str] = None

# Pre-registered high quality models across providers
STANDARD_MODEL_CATALOG: Dict[str, Dict[str, Any]] = {
    # 1. Local HuggingFace Models (Validated on laptop CPU)
    "Qwen/Qwen2.5-0.5B-Instruct": {
        "id": "Qwen/Qwen2.5-0.5B-Instruct",
        "name": "Qwen 2.5 (0.5B Instruct) — Local CPU",
        "short_name": "NeuraChat 2.5 (0.5B Local)",
        "provider": "local_hf",
        "model_type": "base",
        "description": "Ultra-lightweight state-of-the-art local model running directly on your laptop CPU. Zero cloud cost, offline capable.",
        "context_window": 4096,
        "params": "490M",
        "size_mb": 980,
        "is_local": True,
        "is_cloud": False,
        "supports_vision": False,
        "supports_tools": True,
        "supports_streaming": True,
        "recommended_device": "CPU (Acer Aspire 15)",
        "min_ram_gb": 4,
        "license": "Apache-2.0"
    },
    "TinyLlama/TinyLlama-1.1B-Chat-v1.0": {
        "id": "TinyLlama/TinyLlama-1.1B-Chat-v1.0",
        "name": "TinyLlama (1.1B Chat) — Local CPU",
        "short_name": "TinyLlama (1.1B Local)",
        "provider": "local_hf",
        "model_type": "base",
        "description": "Fast, compact Llama-architecture chatbot running on CPU. Great balance of size and response speed.",
        "context_window": 2048,
        "params": "1.1B",
        "size_mb": 2200,
        "is_local": True,
        "is_cloud": False,
        "supports_vision": False,
        "supports_tools": False,
        "supports_streaming": True,
        "recommended_device": "CPU / GPU",
        "min_ram_gb": 6,
        "license": "Apache-2.0"
    },

    # 2. Google Gemini API Models (Cloud, Multimodal, Huge Context)
    "gemini-1.5-flash": {
        "id": "gemini-1.5-flash",
        "name": "Google Gemini 1.5 Flash (Cloud)",
        "short_name": "Gemini 1.5 Flash",
        "provider": "gemini",
        "model_type": "cloud",
        "description": "Fast and versatile multimodal model with 1,000,000-token context window. Native vision, audio, and tool support.",
        "context_window": 1000000,
        "params": "Cloud Frontier",
        "size_mb": 0,
        "is_local": False,
        "is_cloud": True,
        "supports_vision": True,
        "supports_tools": True,
        "supports_streaming": True,
        "recommended_device": "Cloud API (Zero Laptop Load)",
        "min_ram_gb": 2,
        "license": "Google Gemini Terms"
    },
    "gemini-2.0-flash": {
        "id": "gemini-2.0-flash",
        "name": "Google Gemini 2.0 Flash (Next-Gen)",
        "short_name": "Gemini 2.0 Flash",
        "provider": "gemini",
        "model_type": "cloud",
        "description": "Next-generation model from Google featuring high speed, real-time multimodal streaming, and superior tool execution.",
        "context_window": 1000000,
        "params": "Cloud Frontier",
        "size_mb": 0,
        "is_local": False,
        "is_cloud": True,
        "supports_vision": True,
        "supports_tools": True,
        "supports_streaming": True,
        "recommended_device": "Cloud API (Zero Laptop Load)",
        "min_ram_gb": 2,
        "license": "Google Gemini Terms"
    },
    "gemini-1.5-pro": {
        "id": "gemini-1.5-pro",
        "name": "Google Gemini 1.5 Pro (Deep Reasoning)",
        "short_name": "Gemini 1.5 Pro",
        "provider": "gemini",
        "model_type": "cloud",
        "description": "Flagship multimodal reasoning model from Google. Complex coding, deep document analysis, 2M context window.",
        "context_window": 2000000,
        "params": "Cloud Frontier",
        "size_mb": 0,
        "is_local": False,
        "is_cloud": True,
        "supports_vision": True,
        "supports_tools": True,
        "supports_streaming": True,
        "recommended_device": "Cloud API (Zero Laptop Load)",
        "min_ram_gb": 2,
        "license": "Google Gemini Terms"
    },

    # 3. Groq Ultra-Fast Cloud Inference
    "llama-3.3-70b-versatile": {
        "id": "llama-3.3-70b-versatile",
        "name": "Meta Llama 3.3 (70B) — Groq LPUs",
        "short_name": "Llama 3.3 70B (Groq)",
        "provider": "groq",
        "model_type": "cloud",
        "description": "State-of-the-art open weights model running on Groq LPUs at 300+ tokens/sec. Exceptional reasoning and coding.",
        "context_window": 128000,
        "params": "70B",
        "size_mb": 0,
        "is_local": False,
        "is_cloud": True,
        "supports_vision": False,
        "supports_tools": True,
        "supports_streaming": True,
        "recommended_device": "Groq LPU Cloud (Zero Laptop Load)",
        "min_ram_gb": 2,
        "license": "Llama 3.3 Community License"
    },
    "llama-3.1-8b-instant": {
        "id": "llama-3.1-8b-instant",
        "name": "Meta Llama 3.1 (8B Instant) — Groq LPUs",
        "short_name": "Llama 3.1 8B (Groq)",
        "provider": "groq",
        "model_type": "cloud",
        "description": "Lightning-fast 8B model with sub-second response times on Groq hardware. Perfect for rapid conversational flow.",
        "context_window": 128000,
        "params": "8B",
        "size_mb": 0,
        "is_local": False,
        "is_cloud": True,
        "supports_vision": False,
        "supports_tools": True,
        "supports_streaming": True,
        "recommended_device": "Groq LPU Cloud",
        "min_ram_gb": 2,
        "license": "Llama 3.1 Community License"
    },

    # 4. Local Ollama Integration
    "ollama/llama3.2": {
        "id": "ollama/llama3.2",
        "name": "Ollama Llama 3.2 (Local GGUF)",
        "short_name": "Ollama Llama 3.2",
        "provider": "ollama",
        "model_type": "base",
        "description": "Quantized GGUF model executed via your local Ollama daemon (http://localhost:11434).",
        "context_window": 8192,
        "params": "3B",
        "size_mb": 2000,
        "is_local": True,
        "is_cloud": False,
        "supports_vision": True,
        "supports_tools": True,
        "supports_streaming": True,
        "recommended_device": "Local Ollama",
        "min_ram_gb": 6,
        "license": "Llama Community License"
    }
}
