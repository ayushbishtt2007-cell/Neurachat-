from typing import Optional, List, Dict, Any
from pydantic import BaseModel, Field

class TrainingConfig(BaseModel):
    job_name: str = Field(default="neurachat-lora-run-1")
    base_model: str = Field(default="Qwen/Qwen2.5-0.5B-Instruct")
    dataset_name: str = Field(default="sample_conversations.jsonl")
    epochs: int = Field(default=3, ge=1, le=50)
    learning_rate: float = Field(default=2e-4, ge=1e-6, le=1e-2)
    batch_size: int = Field(default=1, ge=1, le=32)
    grad_accum_steps: int = Field(default=4, ge=1, le=32)
    max_seq_length: int = Field(default=512, ge=64, le=4096)
    lora_r: int = Field(default=8, ge=1, le=128)
    lora_alpha: int = Field(default=16, ge=1, le=256)
    lora_dropout: float = Field(default=0.05, ge=0.0, le=0.5)
    warmup_ratio: float = Field(default=0.1, ge=0.0, le=0.5)
    weight_decay: float = Field(default=0.01, ge=0.0, le=0.1)
    val_split_ratio: float = Field(default=0.1, ge=0.05, le=0.4)
    save_every_n_steps: int = Field(default=50, ge=5, le=1000)

class TrainingMetricPoint(BaseModel):
    step: int
    epoch: float
    train_loss: Optional[float] = None
    val_loss: Optional[float] = None
    learning_rate: Optional[float] = None
    timestamp: float

class TrainingStatus(BaseModel):
    job_id: Optional[str] = None
    job_name: Optional[str] = None
    status: str  # 'idle', 'preparing', 'training', 'validating', 'saving', 'completed', 'stopped', 'failed'
    current_epoch: int = 0
    total_epochs: int = 0
    current_step: int = 0
    total_steps: int = 0
    progress_percentage: float = 0.0
    current_train_loss: Optional[float] = None
    current_val_loss: Optional[float] = None
    elapsed_time_sec: float = 0.0
    estimated_time_remaining_sec: Optional[float] = None
    device: str = "cpu"
    checkpoints: List[str] = []
    error_message: Optional[str] = None
    logs: List[str] = []

