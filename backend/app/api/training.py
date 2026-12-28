import json
import time
import queue
import logging
from typing import List, Dict, Any, Optional
from fastapi import APIRouter, HTTPException
from fastapi.responses import StreamingResponse

from app.schemas.training import TrainingConfig, TrainingStatus, TrainingMetricPoint
from app.training.trainer import training_pipeline
from app.database.connection import get_db_connection

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/training", tags=["Training"])

@router.get("/status", response_model=TrainingStatus)
def get_training_status():
    """Returns the current training execution status, progress, loss, and logs."""
    return training_pipeline.get_status()

@router.get("/metrics", response_model=List[TrainingMetricPoint])
def get_training_metrics():
    """Returns the loss and learning rate history for live charting."""
    return training_pipeline.metrics_history

@router.post("/start")
def start_training(config: TrainingConfig):
    """Starts a new LoRA fine-tuning session in the background."""
    try:
        job_id = training_pipeline.start_training(config)
        return {
            "success": True,
            "job_id": job_id,
            "message": f"Training job '{config.job_name}' started successfully."
        }
    except Exception as e:
        logger.error("Failed to start training: %s", e)
        raise HTTPException(status_code=400, detail=str(e))

@router.post("/stop")
def stop_training():
    """Stops the active training run safely."""
    success = training_pipeline.stop_training()
    if not success:
        return {"success": False, "message": "No active training job to stop."}
    return {"success": True, "message": "Stop signal sent. Checkpoint being saved."}

@router.post("/resume")
def resume_training(checkpoint_path: str, config: TrainingConfig):
    """Resumes training from a saved checkpoint."""
    try:
        job_id = training_pipeline.start_training(config, resume_checkpoint=checkpoint_path)
        return {
            "success": True,
            "job_id": job_id,
            "message": f"Resuming training from checkpoint '{checkpoint_path}'."
        }
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

@router.get("/stream")
def stream_training_events():
    """SSE endpoint streaming live training logs, metrics, and progress events."""
    event_q: queue.Queue = queue.Queue(maxsize=100)

    def listener(event_payload: Dict[str, Any]):
        try:
            event_q.put_nowait(event_payload)
        except queue.Full:
            pass

    training_pipeline.add_listener(listener)

    def event_generator():
        try:
            # Yield initial status
            initial_status = training_pipeline.get_status()
            yield f"event: status\ndata: {json.dumps(initial_status.model_dump())}\n\n"

            while True:
                try:
                    event = event_q.get(timeout=1.0)
                    evt_type = event.get("type", "update")
                    data_str = json.dumps(event.get("data", {}))
                    yield f"event: {evt_type}\ndata: {data_str}\n\n"
                except queue.Empty:
                    # Send keep-alive heartbeat
                    yield f": keepalive\n\n"
        except GeneratorExit:
            pass
        finally:
            training_pipeline.remove_listener(listener)

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no"
        }
    )

@router.get("/history")
def get_training_history():
    """Returns the record of all past training runs stored in SQLite."""
    conn = get_db_connection()
    rows = conn.execute("SELECT * FROM training_jobs ORDER BY created_at DESC").fetchall()
    conn.close()
    return [dict(r) for r in rows]

