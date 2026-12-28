from typing import Optional, List, Dict, Any
from pydantic import BaseModel

class DatasetInfo(BaseModel):
    name: str
    file_name: str
    format: str  # 'conversational_jsonl', 'instruction_jsonl', 'csv'
    total_examples: int
    file_size_kb: float
    created_at: str
    is_valid: bool
    validation_notes: List[str] = []

class DatasetPreview(BaseModel):
    name: str
    total_count: int
    format: str
    preview_items: List[Dict[str, Any]] = []
    has_duplicates: bool = False
    duplicate_count: int = 0
    empty_records_count: int = 0

class DatasetValidationResult(BaseModel):
    is_valid: bool
    total_records: int
    valid_records: int
    invalid_records: int
    empty_records: int
    duplicates_removed: int
    format_detected: str
    sample_preview: List[Dict[str, Any]] = []
    errors: List[str] = []
    warnings: List[str] = []

