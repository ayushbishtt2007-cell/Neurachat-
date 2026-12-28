import logging
from typing import Optional
from fastapi import APIRouter, File, Form, HTTPException, Query, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

from app.services.multimodal.vision import vision_service
from app.services.multimodal.image_gen import image_generation_service
from app.services.multimodal.voice import voice_service

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/multimodal", tags=["Multimodal Vision, Images & Voice"])


# --- Request Schemas ---

class VisionAnalyzeRequest(BaseModel):
    image_data_url: str = Field(..., description="Base64 data URL of primary image.")
    second_image_data_url: Optional[str] = Field(default=None, description="Optional second image for comparison.")
    prompt: str = Field(default="", description="Visual question or instruction.")
    task_type: str = Field(default="describe", description="describe | ocr | diagram | chart | screenshot | compare | vqa")
    model_id: str = Field(default="Qwen/Qwen2.5-0.5B-Instruct")


class EnhancePromptRequest(BaseModel):
    prompt: str = Field(..., min_length=2)
    style: str = Field(default="cinematic")
    model_id: str = Field(default="Qwen/Qwen2.5-0.5B-Instruct")


class ImageGenerateRequest(BaseModel):
    prompt: str = Field(..., min_length=2)
    provider: str = Field(default="auto", description="auto | gemini | openai | huggingface")
    aspect_ratio: str = Field(default="1:1")
    resolution: Optional[str] = Field(default=None)
    project_id: Optional[str] = Field(default="proj_default")
    enhance: bool = Field(default=False)
    style: str = Field(default="photorealistic")
    reference_image_data_url: Optional[str] = Field(default=None)


class VoiceSettingsUpdateRequest(BaseModel):
    user_id: str = Field(default="usr_default_aarav")
    language: Optional[str] = None
    voice_name: Optional[str] = None
    speech_rate: Optional[float] = None
    auto_speak: Optional[bool] = None
    vad_enabled: Optional[bool] = None


# --- Vision Endpoints ---

@router.post("/vision/analyze")
def analyze_vision(req: VisionAnalyzeRequest):
    """Analyzes uploaded images (OCR, diagrams, charts, screenshots, visual Q&A, image comparison)."""
    try:
        return vision_service.analyze(
            image_data_url=req.image_data_url,
            prompt=req.prompt,
            task_type=req.task_type,
            model_id=req.model_id,
            second_image_data_url=req.second_image_data_url
        )
    except Exception as e:
        logger.error("Vision analysis failed: %s", e)
        raise HTTPException(status_code=400, detail=f"Invalid image or vision error: {str(e)}")


# --- Image Generation Endpoints ---

@router.get("/images/providers")
def list_image_providers():
    """Returns configured image generation providers and requirements."""
    return {"providers": image_generation_service.get_provider_readiness()}


@router.post("/images/enhance-prompt")
def enhance_image_prompt(req: EnhancePromptRequest):
    """Enhances a short prompt into a detailed visual generation prompt."""
    enhanced = image_generation_service.enhance_prompt(
        raw_prompt=req.prompt,
        style=req.style,
        model_id=req.model_id
    )
    return {"original_prompt": req.prompt, "enhanced_prompt": enhanced}


@router.post("/images/generate")
def generate_image(req: ImageGenerateRequest):
    """Generates a real image via configured cloud provider or returns honest provider guidance."""
    return image_generation_service.generate_image(
        prompt=req.prompt,
        provider=req.provider,
        aspect_ratio=req.aspect_ratio,
        resolution=req.resolution,
        project_id=req.project_id or "proj_default",
        enhance=req.enhance,
        style=req.style,
        reference_image_data_url=req.reference_image_data_url
    )


@router.get("/images")
def list_generated_images(
    project_id: Optional[str] = Query(None),
    limit: int = Query(40, ge=1, le=100)
):
    """Lists generated images saved in the NeuraChat library."""
    images = image_generation_service.list_images(project_id=project_id, limit=limit)
    return {"count": len(images), "images": images}


@router.get("/images/{image_id}/file")
def serve_generated_image(image_id: str):
    """Serves a stored generated PNG image safely."""
    file_path = image_generation_service.get_image_file_path(image_id)
    if not file_path:
        raise HTTPException(status_code=404, detail="Generated image file not found.")
    return FileResponse(path=str(file_path), media_type="image/png")


@router.delete("/images/{image_id}")
def delete_generated_image(image_id: str):
    """Deletes a generated image record and file."""
    ok = image_generation_service.delete_image(image_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Image not found.")
    return {"success": True, "deleted_id": image_id}


# --- Voice AI Endpoints ---

@router.get("/voice/config")
def get_voice_config(user_id: str = Query("usr_default_aarav")):
    """Returns persisted voice assistant settings and supported languages (Hindi, English, multilingual)."""
    return voice_service.get_settings(user_id=user_id)


@router.post("/voice/config")
def update_voice_config(req: VoiceSettingsUpdateRequest):
    """Saves voice assistant preferences."""
    return voice_service.update_settings(
        user_id=req.user_id,
        language=req.language,
        voice_name=req.voice_name,
        speech_rate=req.speech_rate,
        auto_speak=req.auto_speak,
        vad_enabled=req.vad_enabled
    )


@router.post("/voice/transcribe")
async def transcribe_voice_audio(
    file: UploadFile = File(...),
    language: str = Form("en-US")
):
    """Transcribes audio via cloud Whisper if configured, or advises browser STT."""
    audio_bytes = await file.read()
    return await voice_service.transcribe_audio(
        audio_bytes=audio_bytes,
        filename=file.filename or "recording.webm",
        language=language
    )
