import logging
from typing import Any, Dict, Optional
from fastapi import APIRouter, File, Form, HTTPException, Query, UploadFile
from fastapi.responses import FileResponse, Response
from pydantic import BaseModel, Field

from app.services.code_interpreter.sandbox import code_interpreter_service
from app.services.data_analysis.analyzer import data_analysis_service

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api", tags=["Code Interpreter & Data Analysis"])


# --- Code Interpreter Schemas ---

class CodeExecuteRequest(BaseModel):
    code: str = Field(..., min_length=1)
    project_id: Optional[str] = Field(default="proj_default")


class CodeAssistRequest(BaseModel):
    action: str = Field(..., description="generate | debug | optimize | explain")
    prompt_or_code: str = Field(..., min_length=1)
    error_context: Optional[str] = Field(default="")
    model_id: str = Field(default="Qwen/Qwen2.5-0.5B-Instruct")


# --- Data Analysis Schemas ---

class DatasetTransformRequest(BaseModel):
    operation: str = Field(..., description="drop_duplicates | drop_missing | fill_missing_mean | fill_missing_median | fill_missing_mode | fill_missing_zero | normalize_numeric | filter_rows | group_aggregate")
    params: Dict[str, Any] = Field(default_factory=dict)


class ChartGenerateRequest(BaseModel):
    chart_type: str = Field(..., description="histogram | bar | scatter | line | heatmap | boxplot")
    x_col: Optional[str] = None
    y_col: Optional[str] = None
    title: Optional[str] = None


# ==========================================
# CODE INTERPRETER ENDPOINTS (/api/code/...)
# ==========================================

@router.get("/code/environment")
def get_code_environment():
    """Returns isolated sandbox security policy and available Python scientific libraries."""
    return code_interpreter_service.get_environment_info()


@router.post("/code/execute")
def execute_code_sandbox(req: CodeExecuteRequest):
    """Executes Python code in an isolated AST-verified subprocess workspace."""
    return code_interpreter_service.execute_code(
        code=req.code,
        project_id=req.project_id or "proj_default"
    )


@router.post("/code/assist")
def assist_code_ai(req: CodeAssistRequest):
    """AI coding helper: generates, debugs, optimizes, or explains Python sandbox scripts."""
    return code_interpreter_service.assist_code(
        action=req.action,
        prompt_or_code=req.prompt_or_code,
        error_context=req.error_context or "",
        model_id=req.model_id
    )


@router.get("/code/history")
def get_code_history(
    project_id: Optional[str] = Query(None),
    limit: int = Query(30, ge=1, le=100)
):
    """Lists past isolated Python executions and generated artifacts."""
    items = code_interpreter_service.list_history(project_id=project_id, limit=limit)
    return {"count": len(items), "executions": items}


@router.get("/code/artifacts/{run_id}/{filename}")
def get_code_artifact(run_id: str, filename: str):
    """Safely serves a file or chart created inside a sandbox execution."""
    file_path = code_interpreter_service.get_artifact_path(run_id, filename)
    if not file_path:
        raise HTTPException(status_code=404, detail="Artifact not found.")
    return FileResponse(path=str(file_path), filename=filename)


# =============================================
# DATA ANALYSIS ENDPOINTS (/api/analytics/...)
# =============================================

@router.post("/analytics/upload")
async def upload_analytics_dataset(
    file: UploadFile = File(...),
    project_id: Optional[str] = Form("proj_default")
):
    """Uploads CSV, XLSX, JSON, or TSV dataset and computes statistical + correlation profile."""
    file_bytes = await file.read()
    filename = file.filename or "dataset.csv"
    try:
        return data_analysis_service.ingest_dataset(
            file_bytes=file_bytes,
            filename=filename,
            project_id=project_id or "proj_default"
        )
    except Exception as e:
        logger.error("Dataset ingestion failed (%s): %s", filename, e)
        raise HTTPException(status_code=400, detail=f"Could not parse dataset: {str(e)}")


@router.get("/analytics/datasets")
def list_analytics_datasets(project_id: Optional[str] = Query(None)):
    """Lists uploaded analytics datasets."""
    items = data_analysis_service.list_datasets(project_id=project_id)
    return {"count": len(items), "datasets": items}


@router.get("/analytics/datasets/{dataset_id}")
def get_analytics_dataset_profile(dataset_id: str):
    """Returns dataset preview, missing values, statistical summaries, correlations, trends, and charts."""
    profile = data_analysis_service.get_dataset_profile(dataset_id)
    if not profile:
        raise HTTPException(status_code=404, detail="Dataset not found.")
    return profile


@router.post("/analytics/datasets/{dataset_id}/transform")
def transform_analytics_dataset(dataset_id: str, req: DatasetTransformRequest):
    """Applies cleaning, imputation, normalization, filtering, or grouping transformation."""
    try:
        return data_analysis_service.transform_dataset(
            dataset_id=dataset_id,
            operation=req.operation,
            params=req.params
        )
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/analytics/datasets/{dataset_id}/reset")
def reset_analytics_dataset(dataset_id: str):
    """Resets processed dataset back to its original uploaded state."""
    try:
        return data_analysis_service.reset_dataset(dataset_id)
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/analytics/datasets/{dataset_id}/chart")
def generate_analytics_chart(dataset_id: str, req: ChartGenerateRequest):
    """Generates a downloadable Matplotlib PNG chart from the active dataset."""
    try:
        return data_analysis_service.generate_chart(
            dataset_id=dataset_id,
            chart_type=req.chart_type,
            x_col=req.x_col,
            y_col=req.y_col,
            title=req.title
        )
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/analytics/charts/{chart_id}/file")
def serve_analytics_chart(chart_id: str):
    """Serves generated chart PNG safely."""
    path = data_analysis_service.get_chart_file_path(chart_id)
    if not path:
        raise HTTPException(status_code=404, detail="Chart file not found.")
    return FileResponse(path=str(path), media_type="image/png", filename=f"{chart_id}.png")


@router.get("/analytics/datasets/{dataset_id}/export")
def export_analytics_dataset(dataset_id: str, format: str = Query("csv")):
    """Downloads processed dataset as CSV or XLSX."""
    try:
        content, out_name, mime = data_analysis_service.export_dataset_bytes(dataset_id, fmt=format.lower())
        return Response(
            content=content,
            media_type=mime,
            headers={"Content-Disposition": f'attachment; filename="{out_name}"'}
        )
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/analytics/datasets/{dataset_id}/report")
def export_analytics_report(dataset_id: str):
    """Generates an executive Markdown data analysis report."""
    try:
        md = data_analysis_service.generate_markdown_report(dataset_id)
        return {"dataset_id": dataset_id, "report_markdown": md}
    except Exception as e:
        raise HTTPException(status_code=404, detail=str(e))


@router.delete("/analytics/datasets/{dataset_id}")
def delete_analytics_dataset(dataset_id: str):
    """Deletes an analytics dataset and its generated charts."""
    data_analysis_service.delete_dataset(dataset_id)
    return {"success": True, "deleted_id": dataset_id}
