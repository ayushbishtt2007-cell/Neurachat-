import gc
import os
import time
import torch
import logging
from threading import Thread
from pathlib import Path
from typing import Generator, List, Dict, Any, Optional, Tuple
from transformers import AutoModelForCausalLM, AutoTokenizer, TextIteratorStreamer
from peft import PeftModel

from app.config import (
    BASE_MODELS_DIR,
    FINE_TUNED_MODELS_DIR,
    SUPPORTED_MODELS,
    settings
)
from app.services.hardware import get_hardware_info

logger = logging.getLogger(__name__)

class ModelInferenceEngine:
    """Manages model loading, LoRA adapter attaching, context management, and local streaming inference."""

    def __init__(self):
        self.current_model_id: Optional[str] = None
        self.is_fine_tuned: bool = False
        self.model: Optional[Any] = None
        self.tokenizer: Optional[Any] = None
        self.device: str = "cpu"
        self._detect_device()

    def _detect_device(self) -> None:
        hw = get_hardware_info()
        self.device = "cuda" if hw["is_cuda"] else "cpu"
        logger.info("NeuraChat Inference Engine initialized using device: %s", self.device)

    def is_model_downloaded(self, model_id: str) -> bool:
        """Checks if a model exists in local cache or base models directory."""
        sanitized_name = model_id.replace("/", "--")
        local_path = BASE_MODELS_DIR / sanitized_name
        if local_path.exists() and any(local_path.iterdir()):
            return True
        # Also check huggingface default cache
        hf_cache = Path.home() / ".cache" / "huggingface" / "hub" / f"models--{sanitized_name}"
        return hf_cache.exists() and any(hf_cache.iterdir())

    def unload_current_model(self) -> None:
        """Frees memory from the active model and tokenizer."""
        if self.model is not None:
            logger.info("Unloading current model %s to free memory...", self.current_model_id)
            del self.model
            del self.tokenizer
            self.model = None
            self.tokenizer = None
            self.current_model_id = None
            self.is_fine_tuned = False
            gc.collect()
            if torch.cuda.is_available():
                torch.cuda.empty_cache()
            try:
                import torch
                if torch.cuda.is_available():
                    torch.cuda.empty_cache()
            except Exception:
                pass
            logger.info("Model unloaded successfully.")

    def load_model(self, model_id: str, is_fine_tuned: bool = False, adapter_name: Optional[str] = None) -> Tuple[bool, str]:
        """Loads a base model or fine-tuned LoRA model into memory."""
        try:
            import torch
            from transformers import AutoModelForCausalLM, AutoTokenizer
            from peft import PeftModel
            # If already loaded with the same configuration, return True
            if self.current_model_id == (adapter_name if is_fine_tuned else model_id) and self.is_fine_tuned == is_fine_tuned:
                if self.model is not None:
                    return True, f"Model already active: {self.current_model_id}"

            self.unload_current_model()

            logger.info("Loading model '%s' (is_fine_tuned=%s)...", model_id, is_fine_tuned)
            sanitized_name = model_id.replace("/", "--")
            local_base_path = BASE_MODELS_DIR / sanitized_name

            # Determine path to load base model from (local directory if present, else Hugging Face hub)
            load_source = str(local_base_path) if local_base_path.exists() else model_id

            torch_dtype = torch.float16 if self.device == "cuda" else torch.float32

            # Load Tokenizer
            self.tokenizer = AutoTokenizer.from_pretrained(
                load_source,
                trust_remote_code=True,
                padding_side="right"
            )
            if self.tokenizer.pad_token is None:
                self.tokenizer.pad_token = self.tokenizer.eos_token

            # Load Base Model
            base_model = AutoModelForCausalLM.from_pretrained(
                load_source,
                torch_dtype=torch_dtype,
                device_map=self.device,
                trust_remote_code=True,
                low_cpu_mem_usage=True
            )

            # If requesting a fine-tuned LoRA adapter
            if is_fine_tuned and adapter_name:
                adapter_dir = FINE_TUNED_MODELS_DIR / adapter_name
                if not adapter_dir.exists():
                    raise FileNotFoundError(f"Fine-tuned adapter directory '{adapter_dir}' does not exist.")
                
                logger.info("Attaching LoRA adapter from %s...", adapter_dir)
                self.model = PeftModel.from_pretrained(base_model, str(adapter_dir))
                self.current_model_id = adapter_name
                self.is_fine_tuned = True
            else:
                self.model = base_model
                self.current_model_id = model_id
                self.is_fine_tuned = False

            self.model.eval()
            logger.info("Successfully loaded model: %s on %s", self.current_model_id, self.device)
            return True, f"Model {self.current_model_id} loaded successfully on {self.device.upper()}."

        except Exception as e:
            logger.error("Failed to load model %s: %s", model_id, e, exc_info=True)
            self.unload_current_model()
            return False, f"Failed to load model: {str(e)}"

    def format_prompt(self, messages: List[Dict[str, str]], max_context_tokens: int = 2048) -> str:
        """Formats multi-turn messages into the model's chat template, truncating older messages if needed."""
        # Clean messages
        valid_msgs = [m for m in messages if m.get("content", "").strip()]
        if not valid_msgs:
            valid_msgs = [{"role": "user", "content": "Hello!"}]

        # Ensure system prompt is present
        system_msg = next((m for m in valid_msgs if m["role"] == "system"), None)
        chat_msgs = [m for m in valid_msgs if m["role"] != "system"]

        # Truncate conversation history to fit within context window
        # Keep system prompt + the most recent turns
        if len(chat_msgs) > 10:
            chat_msgs = chat_msgs[-10:]

        full_msgs = []
        if system_msg:
            full_msgs.append(system_msg)
        else:
            full_msgs.append({
                "role": "system",
                "content": "You are NeuraChat AI, an intelligent, helpful, accurate, and friendly AI coding and conversation assistant."
            })
        full_msgs.extend(chat_msgs)

        # Use tokenizer chat template if available
        if self.tokenizer is not None and hasattr(self.tokenizer, "apply_chat_template"):
            try:
                return self.tokenizer.apply_chat_template(
                    full_msgs,
                    tokenize=False,
                    add_generation_prompt=True
                )
            except Exception as e:
                logger.warning("apply_chat_template failed: %s. Using fallback prompt format.", e)

        # Standard fallback ChatML format
        formatted = ""
        for m in full_msgs:
            formatted += f"<|im_start|>{m['role']}\n{m['content']}<|im_end|>\n"
        formatted += "<|im_start|>assistant\n"
        return formatted

    def generate_stream(
        self,
        messages: List[Dict[str, str]],
        temperature: float = 0.7,
        top_p: float = 0.9,
        top_k: int = 50,
        max_new_tokens: int = 512,
        repetition_penalty: float = 1.1
    ) -> Generator[str, None, None]:
        """Streams tokens in real-time using TextIteratorStreamer."""
        if self.model is None or self.tokenizer is None:
            # If model is not loaded yet, provide a clear instructional guide response
            prompt_text = messages[-1]["content"] if messages else ""
            fallback_text = (
                f"### [NeuraChat AI Engine Notice]\n\n"
                f"The active model (`{self.current_model_id or 'Qwen2.5-0.5B-Instruct'}`) is not yet loaded into RAM.\n\n"
                f"**How to activate local generation:**\n"
                f"1. Open the **Model Selector** in the sidebar or header.\n"
                f"2. Click **Download / Load** for **Qwen 2.5 (0.5B Instruct)** (fast, lightweight, ~980MB).\n"
                f"3. Once loaded, NeuraChat will run 100% locally on your computer with real token streaming.\n\n"
                f"*Received prompt:* \"{prompt_text}\""
            )
            for word in fallback_text.split(" "):
                time.sleep(0.04)
                yield word + " "
            return

        import torch
        from transformers import TextIteratorStreamer

        prompt = self.format_prompt(messages)
        inputs = self.tokenizer(prompt, return_tensors="pt").to(self.device)

        streamer = TextIteratorStreamer(
            self.tokenizer,
            skip_prompt=True,
            skip_special_tokens=True
        )

        gen_kwargs = dict(
            **inputs,
            streamer=streamer,
            max_new_tokens=max_new_tokens,
            do_sample=temperature > 0.0,
            temperature=max(temperature, 0.01),
            top_p=top_p,
            top_k=top_k,
            repetition_penalty=repetition_penalty,
            pad_token_id=self.tokenizer.pad_token_id or self.tokenizer.eos_token_id
        )

        thread = Thread(target=self.model.generate, kwargs=gen_kwargs)
        thread.start()

        for new_text in streamer:
            yield new_text

        thread.join()

    def generate_complete(
        self,
        messages: List[Dict[str, str]],
        temperature: float = 0.7,
        top_p: float = 0.9,
        top_k: int = 50,
        max_new_tokens: int = 512,
        repetition_penalty: float = 1.1
    ) -> Tuple[str, float, int]:
        """Generates a complete response and returns (text, latency_sec, tokens_generated)."""
        start_time = time.time()
        tokens = []
        for chunk in self.generate_stream(
            messages=messages,
            temperature=temperature,
            top_p=top_p,
            top_k=top_k,
            max_new_tokens=max_new_tokens,
            repetition_penalty=repetition_penalty
        ):
            tokens.append(chunk)

        full_text = "".join(tokens)
        latency = round(time.time() - start_time, 3)
        token_count = len(tokens)
        return full_text, latency, token_count

inference_engine = ModelInferenceEngine()

