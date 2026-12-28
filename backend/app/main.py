import logging
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.database.connection import init_db
from app.services.hardware import get_hardware_info
from app.inference.engine import inference_engine

from app.api.models import router as models_router
from app.api.chat import router as chat_router
from app.api.datasets import router as datasets_router
from app.api.training import router as training_router
from app.api.evaluation import router as evaluation_router
from app.api.documents import router as documents_router
from app.api.payments import router as payments_router
from app.api.auth import router as auth_router
from app.api.memory import router as memory_router
from app.api.projects import router as projects_router
from app.api.search import router as search_router
from app.api.tools import router as tools_router
from app.api.agents import router as agents_router
from app.api.multimodal import router as multimodal_router
from app.api.code_data import router as code_data_router
from app.api.files_scheduler import router as files_scheduler_router
from app.api.settings import router as settings_router
from app.services.security.guard import SecurityAndRateLimitMiddleware

# Configure Logging
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s"
)
logger = logging.getLogger("neurachat")

@asynccontextmanager
async def lifespan(app: FastAPI):
    """Initializes database and syncs enabled MCP servers on startup."""
    logger.info("Initializing NeuraChat AI Backend...")
    init_db()
    logger.info("NeuraChat AI Database initialized.")
    try:
        from app.services.tools.mcp_client import mcp_manager
        await mcp_manager.sync_enabled_servers()
        logger.info("Enabled MCP servers synchronized.")
    except Exception as e:
        logger.warning("Initial MCP sync skipped: %s", e)
    try:
        from app.services.scheduler.service import scheduler_service
        scheduler_service.start()
    except Exception as e:
        logger.warning("Task scheduler start skipped: %s", e)
    yield
    logger.info("Shutting down NeuraChat AI Backend...")
    try:
        from app.services.scheduler.service import scheduler_service
        await scheduler_service.stop()
    except Exception:
        pass
    inference_engine.unload_current_model()

app = FastAPI(
    title=settings.app_name,
    version=settings.version,
    description="ChatGPT-style conversational AI application powered by custom fine-tuned open-source language models.",
    lifespan=lifespan
)

# Security Headers & Rate Limiting Middleware
app.add_middleware(SecurityAndRateLimitMiddleware, general_rpm=240, auth_rpm=30)

# CORS Configuration (wildcard origins disallow credentials cleanly; explicit origins allow credentials)
_cors_is_wildcard = "*" in settings.cors_origins
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=not _cors_is_wildcard,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Mount API Routers
app.include_router(models_router)
app.include_router(chat_router)
app.include_router(datasets_router)
app.include_router(training_router)
app.include_router(evaluation_router)
app.include_router(documents_router)
app.include_router(payments_router)
app.include_router(auth_router)
app.include_router(memory_router)
app.include_router(projects_router)
app.include_router(search_router)
app.include_router(tools_router)
app.include_router(agents_router)
app.include_router(multimodal_router)
app.include_router(code_data_router)
app.include_router(files_scheduler_router)
app.include_router(settings_router)

@app.get("/api/health", tags=["Health"])
def health_check():
    """Health check endpoint returning system status and device info."""
    hw = get_hardware_info()
    return {
        "status": "healthy",
        "app": settings.app_name,
        "version": settings.version,
        "hardware": hw,
        "active_model": inference_engine.current_model_id,
        "is_fine_tuned": inference_engine.is_fine_tuned
    }

# Mount Static Frontend (MUST be after all /api routes)
from app.config import FRONTEND_DIST
from fastapi.staticfiles import StaticFiles

if FRONTEND_DIST.exists():
    app.mount("/", StaticFiles(directory=str(FRONTEND_DIST), html=True), name="frontend")

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("app.main:app", host=settings.host, port=settings.port, reload=True)

