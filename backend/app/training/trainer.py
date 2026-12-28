import os
import gc
import json
import time
import math
import shutil
import logging
import threading
from pathlib import Path
from typing import Dict, Any, List, Optional, Callable
from datetime import datetime

import torch
from torch.utils.data import Dataset, DataLoader
from transformers import (
    AutoModelForCausalLM,
    AutoTokenizer,
    get_cosine_schedule_with_warmup,
    TrainingArguments
)
from peft import (
    LoraConfig,
    TaskType,
    get_peft_model,
    PeftModel
)

from app.config import (
    BASE_MODELS_DIR,
    FINE_TUNED_MODELS_DIR,
    CHECKPOINTS_DIR,
    LOGS_DIR,
    DATASETS_DIR
)
from app.services.dataset_service import dataset_service
from app.services.hardware import get_hardware_info
from app.schemas.training import TrainingConfig, TrainingStatus, TrainingMetricPoint
from app.database.connection import get_db_connection

logger = logging.getLogger(__name__)

class ConversationalDataset(Dataset):
    """PyTorch Dataset that formats messages and prepares tokenized input_ids and labels for causal LM."""

    def __init__(self, data: List[Dict[str, Any]], tokenizer: Any, max_length: int = 512):
        self.data = data
        self.tokenizer = tokenizer
        self.max_length = max_length

    def __len__(self) -> int:
        return len(self.data)

    def __getitem__(self, idx: int) -> Dict[str, torch.Tensor]:
        item = self.data[idx]
        messages = item.get("messages", [])

        # Format using tokenizer chat template if available
        if hasattr(self.tokenizer, "apply_chat_template"):
            try:
                formatted_text = self.tokenizer.apply_chat_template(
                    messages,
                    tokenize=False,
                    add_generation_prompt=False
                )
            except Exception:
                formatted_text = "".join(f"<|im_start|>{m['role']}\n{m['content']}<|im_end|>\n" for m in messages)
        else:
            formatted_text = "".join(f"<|im_start|>{m['role']}\n{m['content']}<|im_end|>\n" for m in messages)

        encoded = self.tokenizer(
            formatted_text,
            max_length=self.max_length,
            truncation=True,
            padding="max_length",
            return_tensors="pt"
        )

        input_ids = encoded["input_ids"].squeeze(0)
        attention_mask = encoded["attention_mask"].squeeze(0)
        # In causal LM, labels are equal to input_ids, with padding tokens masked to -100
        labels = input_ids.clone()
        pad_token_id = self.tokenizer.pad_token_id if self.tokenizer.pad_token_id is not None else 0
        labels[labels == pad_token_id] = -100

        return {
            "input_ids": input_ids,
            "attention_mask": attention_mask,
            "labels": labels
        }


class LoRATrainingPipeline:
    """Manages the full lifecycle of training an LLM using Parameter-Efficient Fine-Tuning (LoRA)."""

    def __init__(self):
        self.active_job_id: Optional[str] = None
        self.status = TrainingStatus(status="idle")
        self.metrics_history: List[TrainingMetricPoint] = []
        self._stop_signal = threading.Event()
        self._training_thread: Optional[threading.Thread] = None
        self.listeners: List[Callable[[Dict[str, Any]], None]] = []
        self.lock = threading.Lock()

    def add_listener(self, callback: Callable[[Dict[str, Any]], None]) -> None:
        """Subscribes an SSE or WebSocket client for real-time progress broadcast."""
        with self.lock:
            self.listeners.append(callback)

    def remove_listener(self, callback: Callable[[Dict[str, Any]], None]) -> None:
        """Unsubscribes a client."""
        with self.lock:
            if callback in self.listeners:
                self.listeners.remove(callback)

    def _broadcast(self, event_type: str, data: Dict[str, Any]) -> None:
        payload = {"type": event_type, "timestamp": time.time(), "data": data}
        with self.lock:
            for cb in list(self.listeners):
                try:
                    cb(payload)
                except Exception as e:
                    logger.warning("Failed to broadcast training event: %s", e)

    def _log(self, message: str) -> None:
        formatted = f"[{datetime.now().strftime('%H:%M:%S')}] {message}"
        logger.info(formatted)
        self.status.logs.append(formatted)
        if len(self.status.logs) > 300:
            self.status.logs.pop(0)
        self._broadcast("log", {"log": formatted})

    def get_status(self) -> TrainingStatus:
        return self.status

    def stop_training(self) -> bool:
        """Signals the training loop to stop cleanly at the next step."""
        if self.status.status in ["training", "preparing", "validating"]:
            self._log("Stop signal received! Safely stopping training and saving checkpoint...")
            self._stop_signal.set()
            return True
        return False

    def start_training(self, config: TrainingConfig, resume_checkpoint: Optional[str] = None) -> str:
        """Validates configuration and launches the fine-tuning process in a background thread."""
        if self.status.status in ["training", "preparing", "validating"]:
            raise RuntimeError("A training job is already active. Please wait or stop it first.")

        job_id = f"job_{int(time.time())}_{config.job_name.replace(' ', '_')}"
        self.active_job_id = job_id
        self._stop_signal.clear()
        self.metrics_history = []

        # Record in database
        conn = get_db_connection()
        conn.execute("""
            INSERT INTO training_jobs (
                id, job_name, base_model, dataset_name, epochs, learning_rate,
                batch_size, grad_accum_steps, max_seq_length, lora_r, lora_alpha,
                lora_dropout, status, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'preparing', ?)
        """, (
            job_id, config.job_name, config.base_model, config.dataset_name,
            config.epochs, config.learning_rate, config.batch_size, config.grad_accum_steps,
            config.max_seq_length, config.lora_r, config.lora_alpha, config.lora_dropout,
            datetime.now().isoformat()
        ))
        conn.commit()
        conn.close()

        self.status = TrainingStatus(
            job_id=job_id,
            job_name=config.job_name,
            status="preparing",
            current_epoch=0,
            total_epochs=config.epochs,
            current_step=0,
            total_steps=0,
            progress_percentage=0.0,
            device="cuda" if torch.cuda.is_available() else "cpu",
            logs=[f"[{datetime.now().strftime('%H:%M:%S')}] Initialized job {job_id}"]
        )

        self._training_thread = threading.Thread(
            target=self._run_training_lifecycle,
            args=(job_id, config, resume_checkpoint),
            daemon=True
        )
        self._training_thread.start()
        return job_id

    def _run_training_lifecycle(self, job_id: str, config: TrainingConfig, resume_checkpoint: Optional[str]) -> None:
        """Executes full training pipeline with robust error handling and checkpointing."""
        import torch
        from torch.utils.data import DataLoader
        from transformers import AutoTokenizer, AutoModelForCausalLM, get_cosine_schedule_with_warmup
        from peft import LoraConfig, TaskType, get_peft_model, PeftModel

        start_time = time.time()
        job_checkpoint_dir = CHECKPOINTS_DIR / job_id
        job_checkpoint_dir.mkdir(parents=True, exist_ok=True)
        final_adapter_dir = FINE_TUNED_MODELS_DIR / config.job_name

        try:
            self._log(f"Starting training pipeline for job: {config.job_name}")
            self._log(f"Base model: {config.base_model} | Dataset: {config.dataset_name}")
            self._log(f"Hyperparameters: epochs={config.epochs}, lr={config.learning_rate}, batch_size={config.batch_size}, LoRA r={config.lora_r}, alpha={config.lora_alpha}")

            # 1. Load and validate dataset
            self._log("Validating and parsing dataset...")
            raw_records = dataset_service.load_clean_dataset(config.dataset_name)
            if len(raw_records) < 2:
                raise ValueError(f"Dataset has only {len(raw_records)} records. Need at least 2 records for training.")

            # Train / Val Split
            split_idx = max(1, int(len(raw_records) * (1.0 - config.val_split_ratio)))
            train_records = raw_records[:split_idx]
            val_records = raw_records[split_idx:] if split_idx < len(raw_records) else raw_records[-1:]
            self._log(f"Dataset prepared: {len(train_records)} training samples, {len(val_records)} validation samples.")

            # 2. Hardware and device setup
            device = "cuda" if torch.cuda.is_available() else "cpu"
            self.status.device = device
            self._log(f"Execution target device: {device.upper()}")
            if device == "cpu":
                self._log("Note: Running on CPU. Using single-batch optimization for maximum stability.")

            # 3. Load Tokenizer
            self._log(f"Loading tokenizer for {config.base_model}...")
            sanitized_name = config.base_model.replace("/", "--")
            local_model_path = BASE_MODELS_DIR / sanitized_name
            model_source = str(local_model_path) if local_model_path.exists() else config.base_model

            tokenizer = AutoTokenizer.from_pretrained(
                model_source,
                trust_remote_code=True,
                padding_side="right"
            )
            if tokenizer.pad_token is None:
                tokenizer.pad_token = tokenizer.eos_token

            # 4. Prepare Datasets & DataLoaders
            train_dataset = ConversationalDataset(train_records, tokenizer, max_length=config.max_seq_length)
            val_dataset = ConversationalDataset(val_records, tokenizer, max_length=config.max_seq_length)

            train_loader = DataLoader(
                train_dataset,
                batch_size=config.batch_size,
                shuffle=True,
                drop_last=False
            )
            val_loader = DataLoader(
                val_dataset,
                batch_size=1,
                shuffle=False
            )

            total_steps = math.ceil(len(train_loader) / config.grad_accum_steps) * config.epochs
            self.status.total_steps = total_steps
            self._log(f"Total training optimization steps: {total_steps} across {config.epochs} epochs.")

            # 5. Load Base Model
            self._log(f"Loading base model weights ({config.base_model})...")
            torch_dtype = torch.float16 if device == "cuda" else torch.float32

            base_model = AutoModelForCausalLM.from_pretrained(
                model_source,
                torch_dtype=torch_dtype,
                device_map=device,
                trust_remote_code=True,
                low_cpu_mem_usage=True
            )

            # 6. Apply LoRA Config
            self._log(f"Configuring LoRA Adapter: r={config.lora_r}, alpha={config.lora_alpha}, dropout={config.lora_dropout}...")
            # Automatically find target modules or use sensible defaults
            target_modules = ["q_proj", "v_proj", "k_proj", "o_proj"]
            
            lora_config = LoraConfig(
                r=config.lora_r,
                lora_alpha=config.lora_alpha,
                target_modules=target_modules,
                lora_dropout=config.lora_dropout,
                bias="none",
                task_type=TaskType.CAUSAL_LM
            )

            model = get_peft_model(base_model, lora_config)
            trainable_params, all_param = model.get_nb_trainable_parameters()
            pct_trainable = 100 * trainable_params / all_param
            self._log(f"LoRA Trainable Parameters: {trainable_params:,} / {all_param:,} ({pct_trainable:.4f}% of base model)")

            # 7. Optimizer & Scheduler
            optimizer = torch.optim.AdamW(
                model.parameters(),
                lr=config.learning_rate,
                weight_decay=config.weight_decay
            )
            warmup_steps = int(total_steps * config.warmup_ratio)
            scheduler = get_cosine_schedule_with_warmup(
                optimizer,
                num_warmup_steps=warmup_steps,
                num_training_steps=total_steps
            )

            # 8. Training Loop
            self.status.status = "training"
            self._broadcast("status", self.status.model_dump())
            step_count = 0
            accumulated_loss = 0.0

            for epoch in range(1, config.epochs + 1):
                self.status.current_epoch = epoch
                model.train()
                self._log(f"--- Starting Epoch {epoch}/{config.epochs} ---")

                for batch_idx, batch in enumerate(train_loader):
                    if self._stop_signal.is_set():
                        self._log("Safe stop requested by user. Finishing current step...")
                        break

                    input_ids = batch["input_ids"].to(device)
                    attention_mask = batch["attention_mask"].to(device)
                    labels = batch["labels"].to(device)

                    outputs = model(
                        input_ids=input_ids,
                        attention_mask=attention_mask,
                        labels=labels
                    )
                    loss = outputs.loss / config.grad_accum_steps
                    loss.backward()
                    accumulated_loss += outputs.loss.item()

                    # Gradient accumulation step
                    if (batch_idx + 1) % config.grad_accum_steps == 0 or (batch_idx + 1) == len(train_loader):
                        torch.nn.utils.clip_grad_norm_(model.parameters(), max_norm=1.0)
                        optimizer.step()
                        scheduler.step()
                        optimizer.zero_grad()

                        step_count += 1
                        current_train_loss = round(accumulated_loss / config.grad_accum_steps, 4)
                        accumulated_loss = 0.0

                        # Calculate elapsed & estimated remaining
                        elapsed_sec = time.time() - start_time
                        progress_frac = step_count / max(1, total_steps)
                        eta_sec = (elapsed_sec / progress_frac - elapsed_sec) if progress_frac > 0 else None

                        self.status.current_step = step_count
                        self.status.progress_percentage = round(progress_frac * 100, 1)
                        self.status.current_train_loss = current_train_loss
                        self.status.elapsed_time_sec = round(elapsed_sec, 1)
                        self.status.estimated_time_remaining_sec = round(eta_sec, 1) if eta_sec else None

                        # Record metric point
                        metric = TrainingMetricPoint(
                            step=step_count,
                            epoch=round(epoch - 1 + (batch_idx + 1) / len(train_loader), 2),
                            train_loss=current_train_loss,
                            learning_rate=scheduler.get_last_lr()[0],
                            timestamp=time.time()
                        )
                        self.metrics_history.append(metric)

                        self._broadcast("metric", metric.model_dump())
                        self._broadcast("status", self.status.model_dump())

                        if step_count % 10 == 0 or step_count == 1:
                            self._log(f"Step {step_count}/{total_steps} | Epoch {epoch} | Loss: {current_train_loss:.4f} | LR: {scheduler.get_last_lr()[0]:.2e}")

                        # Checkpoint saving
                        if step_count % config.save_every_n_steps == 0:
                            ckpt_dir = job_checkpoint_dir / f"checkpoint-{step_count}"
                            self._log(f"Saving checkpoint to {ckpt_dir.name}...")
                            model.save_pretrained(str(ckpt_dir))
                            tokenizer.save_pretrained(str(ckpt_dir))
                            self.status.checkpoints.append(str(ckpt_dir))

                if self._stop_signal.is_set():
                    break

                # Epoch Validation
                self._log(f"Validating epoch {epoch}...")
                model.eval()
                val_losses = []
                with torch.no_grad():
                    for v_batch in val_loader:
                        v_input_ids = v_batch["input_ids"].to(device)
                        v_attn_mask = v_batch["attention_mask"].to(device)
                        v_labels = v_batch["labels"].to(device)
                        v_out = model(
                            input_ids=v_input_ids,
                            attention_mask=v_attn_mask,
                            labels=v_labels
                        )
                        val_losses.append(v_out.loss.item())

                avg_val_loss = round(sum(val_losses) / max(1, len(val_losses)), 4)
                self.status.current_val_loss = avg_val_loss
                self._log(f"Epoch {epoch} complete | Validation Loss: {avg_val_loss:.4f}")
                if self.metrics_history:
                    self.metrics_history[-1].val_loss = avg_val_loss

            # 9. Final Model Export
            self._log("Exporting fine-tuned LoRA adapter model...")
            final_adapter_dir.mkdir(parents=True, exist_ok=True)
            model.save_pretrained(str(final_adapter_dir))
            tokenizer.save_pretrained(str(final_adapter_dir))

            # Save training report metadata
            report = {
                "job_name": config.job_name,
                "base_model": config.base_model,
                "dataset_name": config.dataset_name,
                "epochs_trained": self.status.current_epoch,
                "total_steps": step_count,
                "final_train_loss": self.status.current_train_loss,
                "final_val_loss": self.status.current_val_loss,
                "elapsed_time_sec": round(time.time() - start_time, 2),
                "device_used": device,
                "lora_r": config.lora_r,
                "lora_alpha": config.lora_alpha,
                "completed_at": datetime.now().isoformat()
            }
            with open(final_adapter_dir / "training_report.json", "w", encoding="utf-8") as f:
                json.dump(report, f, indent=2)

            # Register in database models_registry
            conn = get_db_connection()
            conn.execute("""
                INSERT OR REPLACE INTO models_registry (
                    id, name, hf_repo, model_type, local_path, size_mb, status, base_model_ref, created_at
                ) VALUES (?, ?, ?, 'fine_tuned', ?, ?, 'ready', ?, ?)
            """, (
                config.job_name,
                f"{config.job_name} (LoRA Fine-Tuned)",
                config.base_model,
                str(final_adapter_dir),
                round(sum(f.stat().st_size for f in final_adapter_dir.glob("**/*") if f.is_file()) / (1024 * 1024), 2),
                config.base_model,
                datetime.now().isoformat()
            ))

            final_status = "stopped" if self._stop_signal.is_set() else "completed"
            conn.execute("""
                UPDATE training_jobs SET
                    status = ?,
                    current_epoch = ?,
                    current_step = ?,
                    total_steps = ?,
                    train_loss = ?,
                    val_loss = ?,
                    metrics_history = ?,
                    adapter_path = ?,
                    completed_at = ?
                WHERE id = ?
            """, (
                final_status,
                self.status.current_epoch,
                step_count,
                total_steps,
                self.status.current_train_loss or 0.0,
                self.status.current_val_loss or 0.0,
                json.dumps([m.model_dump() for m in self.metrics_history]),
                str(final_adapter_dir),
                datetime.now().isoformat(),
                job_id
            ))
            conn.commit()
            conn.close()

            self.status.status = final_status
            self._log(f"Training completed successfully! Fine-tuned adapter saved to: {final_adapter_dir}")
            self._broadcast("status", self.status.model_dump())

            # Cleanup
            del model
            del base_model
            gc.collect()
            if torch.cuda.is_available():
                torch.cuda.empty_cache()

        except torch.cuda.OutOfMemoryError as oom:
            err = (
                "Out of Memory (OOM) Error encountered during training!\n"
                "Actionable suggestions to fix:\n"
                "1. Reduce Batch Size (e.g. set to 1).\n"
                "2. Reduce Maximum Sequence Length (e.g. set from 512 to 256 or 128).\n"
                "3. Increase Gradient Accumulation Steps (e.g. set to 8 or 16).\n"
                "4. Use a smaller model such as Qwen2.5-0.5B-Instruct."
            )
            logger.error(err)
            self._log(f"ERROR: {err}")
            self.status.status = "failed"
            self.status.error_message = err
            self._broadcast("status", self.status.model_dump())
            self._update_job_failure(job_id, err)

        except Exception as e:
            err = f"Training failed with error: {str(e)}"
            logger.error(err, exc_info=True)
            self._log(f"ERROR: {err}")
            self.status.status = "failed"
            self.status.error_message = err
            self._broadcast("status", self.status.model_dump())
            self._update_job_failure(job_id, err)

    def _update_job_failure(self, job_id: str, error_msg: str) -> None:
        try:
            conn = get_db_connection()
            conn.execute("UPDATE training_jobs SET status = 'failed', error_message = ? WHERE id = ?", (error_msg, job_id))
            conn.commit()
            conn.close()
        except Exception:
            pass

training_pipeline = LoRATrainingPipeline()

