import json
import time
import math
import logging
from pathlib import Path
from datetime import datetime
from typing import List, Dict, Any, Optional

from app.config import (
    EVALUATION_DIR,
    EVALUATIONS_DIR,
    BASE_MODELS_DIR,
    FINE_TUNED_MODELS_DIR
)
from app.schemas.evaluation import EvaluationRequest, EvaluationResult, PromptComparisonResult
from app.database.connection import get_db_connection

logger = logging.getLogger(__name__)

class EvaluationService:
    def __init__(self):
        self.eval_prompts_file = EVALUATION_DIR / "eval_prompts.jsonl"

    def load_test_prompts(self, dataset_name: Optional[str] = None) -> List[Dict[str, str]]:
        target_file = (EVALUATION_DIR / dataset_name) if dataset_name else self.eval_prompts_file
        prompts = []
        if target_file.exists():
            with open(target_file, "r", encoding="utf-8") as f:
                for line in f:
                    line = line.strip()
                    if line:
                        try:
                            item = json.loads(line)
                            if "prompt" in item:
                                prompts.append({
                                    "prompt": item["prompt"],
                                    "category": item.get("category", "General")
                                })
                        except Exception:
                            continue
        if not prompts:
            prompts = [
                {"prompt": "What is Object-Oriented Programming and what are its four pillars?", "category": "Programming"},
                {"prompt": "Explain the difference between a stack and a queue.", "category": "Data Structures"},
                {"prompt": "Write a Python function to check for a palindrome string.", "category": "Coding"},
                {"prompt": "What is Parameter-Efficient Fine-Tuning (PEFT) and how does LoRA work?", "category": "Machine Learning"}
            ]
        return prompts

    def run_side_by_side_evaluation(self, req: EvaluationRequest) -> EvaluationResult:
        import torch
        from transformers import AutoModelForCausalLM, AutoTokenizer
        from peft import PeftModel

        eval_id = f"eval_{int(time.time())}_{req.eval_name.replace(' ', '_')}"
        logger.info("Starting side-by-side model evaluation (ID: %s)...", eval_id)

        # 1. Gather prompts
        if req.custom_prompts and len(req.custom_prompts) > 0:
            test_items = [{"prompt": p, "category": "Custom"} for p in req.custom_prompts]
        else:
            test_items = self.load_test_prompts(req.dataset_name)

        device = "cuda" if torch.cuda.is_available() else "cpu"
        torch_dtype = torch.float16 if device == "cuda" else torch.float32

        # 2. Load Base Model and Tokenizer
        sanitized_base = req.base_model.replace("/", "--")
        local_base_path = BASE_MODELS_DIR / sanitized_base
        base_src = str(local_base_path) if local_base_path.exists() else req.base_model

        tokenizer = AutoTokenizer.from_pretrained(base_src, trust_remote_code=True, padding_side="right")
        if tokenizer.pad_token is None:
            tokenizer.pad_token = tokenizer.eos_token

        base_model = AutoModelForCausalLM.from_pretrained(
            base_src,
            torch_dtype=torch_dtype,
            device_map=device,
            trust_remote_code=True,
            low_cpu_mem_usage=True
        )
        base_model.eval()

        def _generate(model_instance, prompt_text: str) -> tuple[str, float, int]:
            t0 = time.time()
            if hasattr(tokenizer, "apply_chat_template"):
                try:
                    formatted = tokenizer.apply_chat_template([
                        {"role": "system", "content": "You are a helpful AI assistant."},
                        {"role": "user", "content": prompt_text}
                    ], tokenize=False, add_generation_prompt=True)
                except Exception:
                    formatted = f"User: {prompt_text}\nAssistant:"
            else:
                formatted = f"User: {prompt_text}\nAssistant:"

            inputs = tokenizer(formatted, return_tensors="pt").to(device)
            with torch.no_grad():
                output_tokens = model_instance.generate(
                    **inputs,
                    max_new_tokens=req.max_tokens,
                    do_sample=req.temperature > 0,
                    temperature=max(req.temperature, 0.01),
                    pad_token_id=tokenizer.pad_token_id or tokenizer.eos_token_id
                )
            generated_ids = output_tokens[0][inputs["input_ids"].shape[1]:]
            decoded = tokenizer.decode(generated_ids, skip_special_tokens=True).strip()
            latency = round(time.time() - t0, 3)
            return decoded, latency, len(generated_ids)

        # Generate Base responses
        base_outputs = []
        for item in test_items:
            try:
                resp, lat, toks = _generate(base_model, item["prompt"])
            except Exception as e:
                resp, lat, toks = f"Generation error: {e}", 0.0, 0
            base_outputs.append((resp, lat, toks))

        # 3. Load Fine-Tuned Model by applying LoRA adapter
        adapter_dir = FINE_TUNED_MODELS_DIR / req.fine_tuned_model
        if not adapter_dir.exists():
            raise FileNotFoundError(f"Fine-tuned adapter '{req.fine_tuned_model}' not found in {FINE_TUNED_MODELS_DIR}")

        fine_tuned_model = PeftModel.from_pretrained(base_model, str(adapter_dir))
        fine_tuned_model.eval()

        # Generate Fine-Tuned responses
        fine_tuned_outputs = []
        for item in test_items:
            try:
                resp, lat, toks = _generate(fine_tuned_model, item["prompt"])
            except Exception as e:
                resp, lat, toks = f"Generation error: {e}", 0.0, 0
            fine_tuned_outputs.append((resp, lat, toks))

        # Free models from memory
        del fine_tuned_model
        del base_model
        if torch.cuda.is_available():
            torch.cuda.empty_cache()

        # Build comparison samples
        samples = []
        for i, item in enumerate(test_items):
            b_resp, b_lat, b_toks = base_outputs[i]
            f_resp, f_lat, f_toks = fine_tuned_outputs[i]
            samples.append(PromptComparisonResult(
                prompt=item["prompt"],
                category=item.get("category", "General"),
                base_response=b_resp,
                base_latency_sec=b_lat,
                base_tokens=b_toks,
                fine_tuned_response=f_resp,
                fine_tuned_latency_sec=f_lat,
                fine_tuned_tokens=f_toks
            ))

        avg_base_lat = round(sum(s.base_latency_sec for s in samples) / max(1, len(samples)), 3)
        avg_ft_lat = round(sum(s.fine_tuned_latency_sec for s in samples) / max(1, len(samples)), 3)

        result = EvaluationResult(
            id=eval_id,
            eval_name=req.eval_name,
            base_model=req.base_model,
            fine_tuned_model=req.fine_tuned_model,
            dataset_name=req.dataset_name or "eval_prompts.jsonl",
            total_prompts=len(samples),
            avg_base_latency=avg_base_lat,
            avg_fine_tuned_latency=avg_ft_lat,
            perplexity_base=None,
            perplexity_fine_tuned=None,
            samples=samples,
            created_at=datetime.now().isoformat(),
            known_limitations=[
                "Fine-tuning on small datasets specializes conversational tone and domain answers, but may exhibit slight catastrophic forgetting on broader out-of-domain knowledge.",
                "Lower validation loss does not guarantee higher factual accuracy or reasoning capability without broad benchmark verification.",
                "Inference latency on CPU is higher than on CUDA GPU; smaller prompt lengths yield faster turnarounds."
            ]
        )

        # Persist to JSON
        eval_file = EVALUATIONS_DIR / f"{eval_id}.json"
        with open(eval_file, "w", encoding="utf-8") as f:
            json.dump(result.model_dump(), f, indent=2)

        # Persist to database
        conn = get_db_connection()
        conn.execute("""
            INSERT INTO evaluations (
                id, eval_name, base_model, fine_tuned_model, dataset_name,
                metrics_summary, sample_results, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            eval_id,
            req.eval_name,
            req.base_model,
            req.fine_tuned_model,
            req.dataset_name or "eval_prompts.jsonl",
            json.dumps({"avg_base_latency": avg_base_lat, "avg_ft_latency": avg_ft_lat}),
            json.dumps([s.model_dump() for s in samples]),
            datetime.now().isoformat()
        ))
        conn.commit()
        conn.close()

        logger.info("Evaluation %s completed successfully.", eval_id)
        return result

    def get_evaluations_history(self) -> List[Dict[str, Any]]:
        conn = get_db_connection()
        rows = conn.execute("SELECT * FROM evaluations ORDER BY created_at DESC").fetchall()
        conn.close()
        return [dict(r) for r in rows]

evaluation_service = EvaluationService()

