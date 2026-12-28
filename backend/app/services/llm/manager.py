import os
import json
import logging
from typing import Dict, Any, List, Optional, Generator
from datetime import datetime

from app.database.connection import get_db_connection
from app.services.llm.base import BaseLLMAdapter, LLMMessage, LLMGenerationConfig
from app.services.llm.registry import STANDARD_MODEL_CATALOG, ModelCapability
from app.services.llm.context import prune_context, estimate_tokens
from app.services.llm.reasoning import get_system_prompt_for_mode, RESPONSE_MODES
from app.config import BASE_MODELS_DIR, FINE_TUNED_MODELS_DIR

from app.services.llm.adapters.local_hf import LocalHFAdapter
from app.services.llm.adapters.gemini import GeminiAdapter
from app.services.llm.adapters.groq import GroqAdapter
from app.services.llm.adapters.ollama import OllamaAdapter
from app.services.llm.adapters.openai_compatible import OpenAICompatibleAdapter

logger = logging.getLogger(__name__)

class MultiModelManager:
    """Coordinates unified model discovery, adapter lifecycle, streaming, and context optimization."""

    DEFAULT_MODEL_ID = "Qwen/Qwen2.5-0.5B-Instruct"

    def __init__(self):
        self._init_db_tables()
        self.active_model_id: str = self.DEFAULT_MODEL_ID
        self.adapters_cache: Dict[str, BaseLLMAdapter] = {}

    def _init_db_tables(self) -> None:
        """Ensures the provider_configs table exists in SQLite."""
        try:
            conn = get_db_connection()
            conn.execute("""
            CREATE TABLE IF NOT EXISTS provider_configs (
                provider TEXT PRIMARY KEY,
                api_key TEXT,
                base_url TEXT,
                enabled INTEGER NOT NULL DEFAULT 1,
                updated_at TEXT NOT NULL
            );
            """)
            conn.commit()
            conn.close()
        except Exception as e:
            logger.error(f"Failed to initialize provider_configs table: {e}")

    def get_provider_config(self, provider: str) -> Dict[str, Any]:
        """Retrieves provider settings from SQLite or environment variables."""
        cfg = {"api_key": "", "base_url": "", "enabled": True}

        # Check DB first
        try:
            conn = get_db_connection()
            row = conn.execute("SELECT * FROM provider_configs WHERE provider = ?", (provider,)).fetchone()
            conn.close()
            if row:
                cfg["api_key"] = row["api_key"] or ""
                cfg["base_url"] = row["base_url"] or ""
                cfg["enabled"] = bool(row["enabled"])
        except Exception as e:
            logger.debug(f"Error querying provider_configs: {e}")

        # Check environment variables if not set in DB
        if not cfg["api_key"]:
            if provider == "gemini":
                cfg["api_key"] = os.getenv("GEMINI_API_KEY", "")
            elif provider == "groq":
                cfg["api_key"] = os.getenv("GROQ_API_KEY", "")
            elif provider == "openai":
                cfg["api_key"] = os.getenv("OPENAI_API_KEY", "")

        return cfg

    def set_provider_config(self, provider: str, api_key: str = "", base_url: str = "", enabled: bool = True) -> None:
        """Saves provider settings securely to the SQLite database."""
        conn = get_db_connection()
        now = datetime.now().isoformat()
        conn.execute("""
            INSERT INTO provider_configs (provider, api_key, base_url, enabled, updated_at)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(provider) DO UPDATE SET
                api_key = excluded.api_key,
                base_url = excluded.base_url,
                enabled = excluded.enabled,
                updated_at = excluded.updated_at
        """, (provider, api_key, base_url, 1 if enabled else 0, now))
        conn.commit()
        conn.close()

        # Invalidate cached adapters for this provider
        keys_to_delete = [k for k in self.adapters_cache if k.startswith(provider)]
        for k in keys_to_delete:
            del self.adapters_cache[k]

    def list_all_models(self) -> List[ModelCapability]:
        """Returns the full dynamic model catalog with active statuses and hardware guidance."""
        models: List[ModelCapability] = []

        # 1. Base catalog models
        for m_id, meta in STANDARD_MODEL_CATALOG.items():
            provider = meta["provider"]
            cfg = self.get_provider_config(provider)
            status = "available"

            if provider in ("gemini", "groq") and not cfg["api_key"]:
                status = "needs_key"
            elif provider == "ollama":
                adapter = self.get_adapter(m_id)
                status = "available" if adapter.is_available() else "offline"
            elif provider == "local_hf":
                from app.inference.engine import inference_engine
                status = "available" if inference_engine.is_model_downloaded(m_id) else "downloading"

            cap = ModelCapability(
                id=m_id,
                name=meta["name"],
                short_name=meta["short_name"],
                provider=provider,
                model_type=meta["model_type"],
                description=meta["description"],
                context_window=meta["context_window"],
                params=meta.get("params", "N/A"),
                size_mb=meta.get("size_mb", 0.0),
                is_local=meta["is_local"],
                is_cloud=meta["is_cloud"],
                supports_vision=meta["supports_vision"],
                supports_tools=meta["supports_tools"],
                supports_streaming=meta["supports_streaming"],
                status=status,
                recommended_device=meta["recommended_device"],
                min_ram_gb=meta["min_ram_gb"],
                license=meta["license"]
            )
            models.append(cap)

        # 2. Local Fine-tuned LoRA Models from disk
        if FINE_TUNED_MODELS_DIR.exists():
            for item in FINE_TUNED_MODELS_DIR.iterdir():
                if item.is_dir() and (item / "adapter_config.json").exists():
                    size_mb = round(sum(f.stat().st_size for f in item.glob("**/*") if f.is_file()) / (1024 * 1024), 2)
                    base_ref = "Qwen/Qwen2.5-0.5B-Instruct"
                    report_file = item / "training_report.json"
                    if report_file.exists():
                        try:
                            with open(report_file, "r") as rf:
                                rep = json.load(rf)
                                base_ref = rep.get("base_model", base_ref)
                        except Exception:
                            pass

                    models.append(ModelCapability(
                        id=item.name,
                        name=f"{item.name} (Fine-Tuned LoRA)",
                        short_name=f"LoRA: {item.name}",
                        provider="local_hf",
                        model_type="fine_tuned",
                        description=f"Custom LoRA adapter fine-tuned on {base_ref}.",
                        context_window=2048,
                        params="LoRA Adapter (~8-16MB)",
                        size_mb=size_mb,
                        is_local=True,
                        is_cloud=False,
                        supports_vision=False,
                        supports_tools=False,
                        supports_streaming=True,
                        status="available",
                        recommended_device="CPU / GPU",
                        min_ram_gb=4,
                        license="Custom Adapter",
                        local_path=str(item),
                        base_model_ref=base_ref
                    ))

        return models

    def get_adapter(self, model_id: str) -> BaseLLMAdapter:
        """Instantiates or retrieves a cached adapter for the requested model."""
        if model_id in self.adapters_cache:
            return self.adapters_cache[model_id]

        meta = STANDARD_MODEL_CATALOG.get(model_id)
        provider = meta["provider"] if meta else ("ollama" if model_id.startswith("ollama/") else "local_hf")
        cfg = self.get_provider_config(provider)

        adapter: BaseLLMAdapter
        if provider == "local_hf":
            adapter = LocalHFAdapter(model_id=model_id, provider_name="local_hf", config=cfg)
        elif provider == "gemini":
            adapter = GeminiAdapter(model_id=model_id, provider_name="gemini", config=cfg)
        elif provider == "groq":
            adapter = GroqAdapter(model_id=model_id, provider_name="groq", config=cfg)
        elif provider == "ollama":
            adapter = OllamaAdapter(model_id=model_id, provider_name="ollama", config=cfg)
        elif provider == "openai":
            adapter = OpenAICompatibleAdapter(model_id=model_id, provider_name="openai", config=cfg)
        else:
            adapter = LocalHFAdapter(model_id=model_id, provider_name="local_hf", config=cfg)

        self.adapters_cache[model_id] = adapter
        return adapter

    def stream_chat(
        self,
        messages: List[LLMMessage],
        model_id: str,
        response_mode: str = "balanced",
        custom_instructions: str = "",
        temperature: Optional[float] = None,
        top_p: Optional[float] = None,
        max_tokens: Optional[float] = None
    ) -> Generator[str, None, None]:
        """Central streaming generator applying mode prompt synthesis and context truncation."""
        adapter = self.get_adapter(model_id)

        # Retrieve mode settings
        mode_meta = RESPONSE_MODES.get(response_mode, RESPONSE_MODES["balanced"])
        gen_temp = temperature if temperature is not None else mode_meta["temperature"]
        gen_top_p = top_p if top_p is not None else 0.9
        gen_max = int(max_tokens) if max_tokens is not None else mode_meta["max_tokens"]

        # Build full system instruction
        system_prompt = get_system_prompt_for_mode(response_mode, custom_instructions)

        # Context window truncation
        model_meta = STANDARD_MODEL_CATALOG.get(model_id, {})
        context_limit = model_meta.get("context_window", 2048)
        pruned_msgs = prune_context(messages, max_context_tokens=context_limit, max_new_tokens=gen_max)

        config = LLMGenerationConfig(
            temperature=gen_temp,
            top_p=gen_top_p,
            max_tokens=gen_max,
            system_prompt=system_prompt,
            response_mode=response_mode
        )

        for token in adapter.generate_stream(pruned_msgs, config):
            yield token

# Singleton instance
multi_model_manager = MultiModelManager()
