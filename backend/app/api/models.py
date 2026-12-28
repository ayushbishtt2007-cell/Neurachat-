import os
import shutil
import threading
import logging
from pathlib import Path
from typing import List, Dict, Any
from fastapi import APIRouter, HTTPException, BackgroundTasks
from huggingface_hub import snapshot_download

from app.config import (
    BASE_MODELS_DIR,
    FINE_TUNED_MODELS_DIR,
    SUPPORTED_MODELS
)
from app.schemas.models import (
    ModelInfo,
    ModelDownloadRequest,
    ModelLoadRequest,
    HardwareStatus,
    ProviderConfigRequest,
    ProviderConfigStatus,
    ResponseModeInfo
)
from app.services.hardware import get_hardware_info
from app.inference.engine import inference_engine
from app.database.connection import get_db_connection
from app.services.llm.manager import multi_model_manager
from app.services.llm.reasoning import RESPONSE_MODES

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/models", tags=["Models"])

# Track ongoing downloads
active_downloads: Dict[str, Dict[str, Any]] = {}

@router.get("", response_model=List[ModelInfo])
def list_models():
    """Returns all models across local and cloud providers with capability flags."""
    capabilities = multi_model_manager.list_all_models()
    results: List[ModelInfo] = []

    for cap in capabilities:
        is_active = (inference_engine.current_model_id == cap.id)
        results.append(ModelInfo(
            id=cap.id,
            name=cap.name,
            short_name=cap.short_name,
            provider=cap.provider,
            model_type=cap.model_type,
            params=cap.params,
            size_mb=cap.size_mb,
            is_downloaded=(cap.status == "available" and cap.is_local),
            is_loaded=is_active,
            is_local=cap.is_local,
            is_cloud=cap.is_cloud,
            supports_vision=cap.supports_vision,
            supports_tools=cap.supports_tools,
            supports_streaming=cap.supports_streaming,
            status=cap.status,
            recommended_device=cap.recommended_device,
            min_ram_gb=cap.min_ram_gb,
            context_window=cap.context_window,
            description=cap.description,
            license=cap.license,
            local_path=cap.local_path,
            base_model_ref=cap.base_model_ref
        ))

    return results

@router.get("/modes", response_model=List[ResponseModeInfo])
def list_response_modes():
    """Returns all 6 supported reasoning and response modes."""
    return [
        ResponseModeInfo(
            id=m["id"],
            name=m["name"],
            badge=m["badge"],
            description=m["description"],
            temperature=m["temperature"],
            max_tokens=m["max_tokens"]
        ) for m in RESPONSE_MODES.values()
    ]

@router.get("/providers", response_model=List[ProviderConfigStatus])
def get_providers_status():
    """Returns configured status for cloud and local providers without leaking raw secret keys."""
    providers = ["gemini", "groq", "ollama", "openai"]
    statuses = []
    for p in providers:
        cfg = multi_model_manager.get_provider_config(p)
        statuses.append(ProviderConfigStatus(
            provider=p,
            configured=bool(cfg.get("api_key") or "localhost" in cfg.get("base_url", "")),
            enabled=cfg.get("enabled", True),
            base_url=cfg.get("base_url") if p in ("ollama", "openai") else None
        ))
    return statuses

@router.post("/provider-key")
def update_provider_config(req: ProviderConfigRequest):
    """Saves provider API keys and endpoints securely to the database."""
    multi_model_manager.set_provider_config(
        provider=req.provider,
        api_key=req.api_key or "",
        base_url=req.base_url or "",
        enabled=req.enabled
    )
    return {"success": True, "message": f"Configuration for provider '{req.provider}' updated successfully."}

@router.get("/hardware", response_model=HardwareStatus)
def get_hardware():
    """Returns detected system specs (CUDA, GPU name, RAM, CPU cores)."""
    hw = get_hardware_info()
    return HardwareStatus(
        device=hw["device"],
        is_cuda=hw["is_cuda"],
        gpu_name=hw["gpu_name"],
        total_vram_gb=hw["total_vram_gb"],
        allocated_vram_gb=hw["allocated_vram_gb"],
        ram_total_gb=hw["ram_total_gb"],
        ram_available_gb=hw["ram_available_gb"],
        cpu_cores=hw["cpu_cores"],
        active_model=inference_engine.current_model_id
    )

def _download_task(model_id: str):
    try:
        sanitized = model_id.replace("/", "--")
        target_dir = BASE_MODELS_DIR / sanitized
        target_dir.mkdir(parents=True, exist_ok=True)
        active_downloads[model_id] = {"status": "downloading", "progress": 10, "error": None}

        logger.info("Downloading model %s to %s...", model_id, target_dir)
        snapshot_download(
            repo_id=model_id,
            local_dir=str(target_dir),
            local_dir_use_symlinks=False,
            ignore_patterns=["*.msgpack", "*.h5", "*.ot"]
        )
        active_downloads[model_id] = {"status": "completed", "progress": 100, "error": None}
        logger.info("Model %s downloaded successfully.", model_id)
    except Exception as e:
        logger.error("Download failed for %s: %s", model_id, e)
        active_downloads[model_id] = {"status": "failed", "progress": 0, "error": str(e)}

@router.post("/download")
def download_model(req: ModelDownloadRequest, bg_tasks: BackgroundTasks):
    """Triggers download of a base model from Hugging Face hub."""
    if req.model_id not in SUPPORTED_MODELS:
        raise HTTPException(status_code=400, detail=f"Model '{req.model_id}' is not in the supported models list.")
    
    if req.model_id in active_downloads and active_downloads[req.model_id]["status"] == "downloading":
        return {"status": "already_downloading", "model_id": req.model_id}

    bg_tasks.add_task(_download_task, req.model_id)
    return {"status": "started", "model_id": req.model_id, "message": "Model download initiated."}

@router.get("/download-status/{model_id:path}")
def download_status(model_id: str):
    """Checks the status of an ongoing model download."""
    if model_id in active_downloads:
        return active_downloads[model_id]
    if inference_engine.is_model_downloaded(model_id):
        return {"status": "completed", "progress": 100, "error": None}
    return {"status": "not_started", "progress": 0, "error": None}

@router.post("/load")
def load_model(req: ModelLoadRequest):
    """Loads a base model or fine-tuned model into active memory."""
    if req.model_type == "fine_tuned":
        # Find base model ref
        adapter_dir = FINE_TUNED_MODELS_DIR / req.model_id
        base_ref = "Qwen/Qwen2.5-0.5B-Instruct"
        report_file = adapter_dir / "training_report.json"
        if report_file.exists():
            try:
                import json
                with open(report_file, "r") as rf:
                    base_ref = json.load(rf).get("base_model", base_ref)
            except Exception:
                pass
        success, msg = inference_engine.load_model(base_ref, is_fine_tuned=True, adapter_name=req.model_id)
    else:
        success, msg = inference_engine.load_model(req.model_id, is_fine_tuned=False)

    if not success:
        raise HTTPException(status_code=500, detail=msg)
    return {"success": True, "message": msg, "active_model": inference_engine.current_model_id}

@router.post("/unload")
def unload_model():
    """Unloads the active model from RAM/VRAM."""
    inference_engine.unload_current_model()
    return {"success": True, "message": "Model unloaded successfully from memory."}

