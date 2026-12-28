import os
import shutil
import logging
from pathlib import Path
from typing import List
from fastapi import APIRouter, HTTPException, UploadFile, File

from app.config import DATASETS_DIR
from app.schemas.datasets import DatasetInfo, DatasetPreview, DatasetValidationResult
from app.services.dataset_service import dataset_service

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/datasets", tags=["Datasets"])

MAX_UPLOAD_SIZE_BYTES = 50 * 1024 * 1024  # 50MB limit

@router.get("", response_model=List[DatasetInfo])
def list_datasets():
    """Lists all available training datasets."""
    return dataset_service.list_datasets()

@router.get("/{file_name}/preview", response_model=DatasetPreview)
def preview_dataset(file_name: str):
    """Returns sample records, total counts, format, and duplicate info for a dataset."""
    # Prevent path traversal
    safe_name = Path(file_name).name
    validation = dataset_service.validate_dataset(safe_name)
    if not validation.is_valid and len(validation.errors) > 0 and "not found" in validation.errors[0].lower():
        raise HTTPException(status_code=404, detail="Dataset not found")

    return DatasetPreview(
        name=safe_name,
        total_count=validation.valid_records,
        format=validation.format_detected,
        preview_items=validation.sample_preview,
        has_duplicates=validation.duplicates_removed > 0,
        duplicate_count=validation.duplicates_removed,
        empty_records_count=validation.empty_records
    )

@router.post("/upload", response_model=DatasetValidationResult)
async def upload_dataset(file: UploadFile = File(...)):
    """Uploads, validates, and registers a custom training dataset (JSONL, JSON, CSV)."""
    # Safe filename validation
    safe_name = Path(file.filename or "dataset.jsonl").name
    suffix = Path(safe_name).suffix.lower()
    if suffix not in [".jsonl", ".json", ".csv"]:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file extension '{suffix}'. Please upload .jsonl, .json, or .csv"
        )

    dest_path = DATASETS_DIR / safe_name
    
    # Read and check size
    total_bytes = 0
    with open(dest_path, "wb") as f:
        while chunk := await file.read(1024 * 1024):  # 1MB chunks
            total_bytes += len(chunk)
            if total_bytes > MAX_UPLOAD_SIZE_BYTES:
                f.close()
                if dest_path.exists():
                    dest_path.unlink()
                raise HTTPException(status_code=400, detail="File exceeds maximum allowed upload size (50MB).")
            f.write(chunk)

    logger.info("Dataset '%s' uploaded successfully (%d bytes). Running validation...", safe_name, total_bytes)
    validation = dataset_service.validate_dataset(safe_name)
    return validation

@router.delete("/{file_name}")
def delete_dataset(file_name: str):
    """Deletes a dataset file."""
    safe_name = Path(file_name).name
    target_path = DATASETS_DIR / safe_name
    if not target_path.exists():
        raise HTTPException(status_code=404, detail="Dataset file not found")
    
    target_path.unlink()
    return {"success": True, "message": f"Dataset '{safe_name}' deleted."}

