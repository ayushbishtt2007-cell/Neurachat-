import os
from pathlib import Path
from typing import List
from pydantic import BaseModel

# Base directory paths
APP_DIR = Path(__file__).resolve().parent
BACKEND_DIR = APP_DIR.parent
PROJECT_ROOT = BACKEND_DIR.parent


def _load_env_files() -> None:
    """Loads environment variables from backend/.env or root .env without overwriting OS env vars."""
    candidates = [PROJECT_ROOT / ".env", BACKEND_DIR / ".env"]
    try:
        from dotenv import load_dotenv
        for env_path in candidates:
            if env_path.exists():
                load_dotenv(env_path, override=False)
        return
    except ImportError:
        pass

    for env_path in candidates:
        if not env_path.exists():
            continue
        for raw_line in env_path.read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, val = line.split("=", 1)
            os.environ.setdefault(key.strip(), val.strip().strip('"').strip("'"))


_load_env_files()


def _resolve_dir(env_name: str, default_path: Path) -> Path:
    raw = os.getenv(env_name, "").strip()
    if not raw:
        return default_path
    p = Path(raw)
    return p if p.is_absolute() else (BACKEND_DIR / p).resolve()


DATA_DIR = _resolve_dir("DATA_DIR", PROJECT_ROOT / "data")
DATASETS_DIR = DATA_DIR / "datasets"
EVALUATION_DIR = DATA_DIR / "evaluation"

MODELS_DIR = _resolve_dir("MODELS_DIR", PROJECT_ROOT / "models")
BASE_MODELS_DIR = MODELS_DIR / "base"
FINE_TUNED_MODELS_DIR = MODELS_DIR / "fine_tuned"

OUTPUTS_DIR = _resolve_dir("OUTPUTS_DIR", PROJECT_ROOT / "outputs")
CHECKPOINTS_DIR = OUTPUTS_DIR / "checkpoints"
LOGS_DIR = OUTPUTS_DIR / "logs"
EVALUATIONS_DIR = OUTPUTS_DIR / "evaluations"


def _resolve_database_path() -> Path:
    db_url = os.getenv("DATABASE_URL", "").strip()
    if db_url.startswith("sqlite:///"):
        raw = db_url[len("sqlite:///"):]
        p = Path(raw)
        return p if p.is_absolute() else (BACKEND_DIR / p).resolve()
    raw_path = os.getenv("DATABASE_PATH", "").strip()
    if raw_path:
        p = Path(raw_path)
        return p if p.is_absolute() else (BACKEND_DIR / p).resolve()
    return APP_DIR / "database" / "neurachat.db"


DATABASE_PATH = _resolve_database_path()
FRONTEND_DIST = _resolve_dir("FRONTEND_DIST", PROJECT_ROOT / "frontend" / "dist")

# Ensure all runtime directories exist
for directory in [
    DATA_DIR, DATASETS_DIR, EVALUATION_DIR, DATA_DIR / "payments",
    MODELS_DIR, BASE_MODELS_DIR, FINE_TUNED_MODELS_DIR,
    OUTPUTS_DIR, CHECKPOINTS_DIR, LOGS_DIR, EVALUATIONS_DIR,
    DATABASE_PATH.parent,
]:
    directory.mkdir(parents=True, exist_ok=True)

# Supported small, beginner-friendly instruction models
SUPPORTED_MODELS = {
    "Qwen/Qwen2.5-0.5B-Instruct": {
        "id": "Qwen/Qwen2.5-0.5B-Instruct",
        "short_name": "Qwen 2.5 (0.5B Instruct)",
        "params": "490M",
        "size_mb": 980,
        "recommended_device": "CPU / GPU",
        "min_ram_gb": 4,
        "context_window": 4096,
        "description": "Ultra-lightweight state-of-the-art model. Perfect for fine-tuning on consumer laptops without a dedicated GPU.",
        "license": "Apache-2.0"
    },
    "TinyLlama/TinyLlama-1.1B-Chat-v1.0": {
        "id": "TinyLlama/TinyLlama-1.1B-Chat-v1.0",
        "short_name": "TinyLlama (1.1B Chat)",
        "params": "1.1B",
        "size_mb": 2200,
        "recommended_device": "CPU / GPU",
        "min_ram_gb": 6,
        "context_window": 2048,
        "description": "Compact Llama-architecture chatbot. Great balance of size, speed, and knowledge retention for beginners.",
        "license": "Apache-2.0"
    },
    "Qwen/Qwen2.5-1.5B-Instruct": {
        "id": "Qwen/Qwen2.5-1.5B-Instruct",
        "short_name": "Qwen 2.5 (1.5B Instruct)",
        "params": "1.5B",
        "size_mb": 3100,
        "recommended_device": "8GB+ RAM or GPU",
        "min_ram_gb": 8,
        "context_window": 4096,
        "description": "Powerful small language model with strong reasoning, code understanding, and multilingual capabilities.",
        "license": "Apache-2.0"
    }
}


def _parse_cors_origins() -> List[str]:
    raw = os.getenv("CORS_ORIGINS", "").strip()
    if raw:
        return [o.strip() for o in raw.split(",") if o.strip()]
    return [
        "http://127.0.0.1:8080",
        "http://localhost:8080",
        "http://127.0.0.1:5173",
        "http://localhost:5173",
    ]


class AppSettings(BaseModel):
    app_name: str = os.getenv("APP_NAME", "NeuraChat AI")
    version: str = "1.0.0"
    host: str = os.getenv("HOST", os.getenv("APP_HOST", "127.0.0.1"))
    port: int = int(os.getenv("PORT", os.getenv("APP_PORT", 8080)))
    debug: bool = os.getenv("DEBUG", "True").lower() in ("true", "1", "yes")
    allow_demo_login: bool = os.getenv(
        "ALLOW_DEMO_LOGIN",
        "true" if os.getenv("DEBUG", "True").lower() in ("true", "1", "yes") else "false",
    ).lower() in ("true", "1", "yes")
    cors_origins: List[str] = _parse_cors_origins()
    max_context_length: int = int(os.getenv("MAX_CONTEXT_LENGTH", 2048))
    default_max_new_tokens: int = int(os.getenv("DEFAULT_MAX_NEW_TOKENS", 512))
    default_temperature: float = float(os.getenv("DEFAULT_TEMPERATURE", 0.7))
    default_top_p: float = float(os.getenv("DEFAULT_TOP_P", 0.9))


settings = AppSettings()
