from typing import Optional, List, Dict, Any
from pydantic import BaseModel, Field

class EvaluationRequest(BaseModel):
    eval_name: str = Field(default="eval_run_1")
    base_model: str = Field(default="Qwen/Qwen2.5-0.5B-Instruct")
    fine_tuned_model: str = Field(default="neurachat-lora-run-1")
    dataset_name: Optional[str] = "eval_prompts.jsonl"
    custom_prompts: Optional[List[str]] = None
    max_tokens: int = 256
    temperature: float = 0.7

class PromptComparisonResult(BaseModel):
    prompt: str
    category: Optional[str] = "General"
    base_response: str
    base_latency_sec: float
    base_tokens: int
    fine_tuned_response: str
    fine_tuned_latency_sec: float
    fine_tuned_tokens: int

class EvaluationResult(BaseModel):
    id: str
    eval_name: str
    base_model: str
    fine_tuned_model: str
    dataset_name: str
    total_prompts: int
    avg_base_latency: float
    avg_fine_tuned_latency: float
    perplexity_base: Optional[float] = None
    perplexity_fine_tuned: Optional[float] = None
    samples: List[PromptComparisonResult] = []
    created_at: str
    known_limitations: List[str] = []

