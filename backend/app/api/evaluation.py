import logging
from typing import List, Dict, Any
from fastapi import APIRouter, HTTPException

from app.schemas.evaluation import EvaluationRequest, EvaluationResult
from app.services.evaluation_service import evaluation_service

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/evaluation", tags=["Evaluation"])

@router.get("/prompts")
def get_evaluation_prompts():
    """Returns the default evaluation test prompts."""
    return evaluation_service.load_test_prompts()

@router.post("/run", response_model=EvaluationResult)
def run_evaluation(req: EvaluationRequest):
    """Executes side-by-side comparison between Base model and Fine-Tuned LoRA model."""
    try:
        result = evaluation_service.run_side_by_side_evaluation(req)
        return result
    except Exception as e:
        logger.error("Evaluation run failed: %s", e, exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))

@router.get("/results", response_model=List[Dict[str, Any]])
def list_evaluation_results():
    """Returns past evaluation records."""
    return evaluation_service.get_evaluations_history()

