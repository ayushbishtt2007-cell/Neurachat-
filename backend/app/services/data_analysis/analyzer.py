import io
import json
import math
import shutil
import uuid
import logging
from pathlib import Path
from typing import Any, Dict, List, Optional

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd

from app.config import OUTPUTS_DIR
from app.database.connection import get_db_connection

logger = logging.getLogger(__name__)

ANALYSIS_DATASETS_DIR = OUTPUTS_DIR / "analysis_datasets"
ANALYSIS_CHARTS_DIR = OUTPUTS_DIR / "analysis_charts"
ANALYSIS_DATASETS_DIR.mkdir(parents=True, exist_ok=True)
ANALYSIS_CHARTS_DIR.mkdir(parents=True, exist_ok=True)


def _safe_float(val: Any) -> Optional[float]:
    if val is None or (isinstance(val, float) and (math.isnan(val) or math.isinf(val))):
        return None
    try:
        f = float(val)
        return None if (math.isnan(f) or math.isinf(f)) else round(f, 4)
    except Exception:
        return None


class DataAnalysisService:
    """
    Production-grade Data Analysis & Visualization Engine built on Pandas, NumPy, and Matplotlib.
    Handles dataset ingestion, cleaning, missing-value analysis, statistical summaries,
    correlations, transformations, trend analysis, chart PNG rendering, and CSV/XLSX export.
    """

    @staticmethod
    def _load_dataframe(file_path: Path, file_type: str) -> pd.DataFrame:
        ext = file_type.lower()
        if ext in ("csv", "txt"):
            return pd.read_csv(file_path)
        if ext == "tsv":
            return pd.read_csv(file_path, sep="\t")
        if ext in ("xlsx", "xls"):
            return pd.read_excel(file_path)
        if ext == "json":
            try:
                return pd.read_json(file_path)
            except Exception:
                with open(file_path, "r", encoding="utf-8") as f:
                    data = json.load(f)
                return pd.json_normalize(data)
        raise ValueError(f"Unsupported dataset format: '{file_type}'. Supported: CSV, TSV, XLSX, JSON.")

    @staticmethod
    def _save_dataframe(df: pd.DataFrame, target_path: Path) -> None:
        df.to_csv(target_path, index=False)

    def _compute_profile(self, df: pd.DataFrame) -> Dict[str, Any]:
        row_count, col_count = df.shape
        dup_count = int(df.duplicated().sum())
        total_missing = int(df.isna().sum().sum())
        mem_kb = round(float(df.memory_usage(deep=True).sum()) / 1024, 2)

        numeric_cols = df.select_dtypes(include=[np.number]).columns.tolist()
        categorical_cols = [c for c in df.columns if c not in numeric_cols]

        # Column-level profile & missing-value breakdown
        columns_info: List[Dict[str, Any]] = []
        for col in df.columns:
            nulls = int(df[col].isna().sum())
            col_entry: Dict[str, Any] = {
                "name": str(col),
                "dtype": str(df[col].dtype),
                "is_numeric": col in numeric_cols,
                "non_null_count": int(row_count - nulls),
                "missing_count": nulls,
                "missing_pct": round((nulls / max(1, row_count)) * 100, 2),
                "unique_count": int(df[col].nunique(dropna=True))
            }
            if col in numeric_cols:
                s = df[col].dropna()
                col_entry.update({
                    "mean": _safe_float(s.mean()) if len(s) else None,
                    "std": _safe_float(s.std()) if len(s) > 1 else 0.0,
                    "min": _safe_float(s.min()) if len(s) else None,
                    "median": _safe_float(s.median()) if len(s) else None,
                    "max": _safe_float(s.max()) if len(s) else None,
                    "skew": _safe_float(s.skew()) if len(s) > 2 else None,
                })
            else:
                s = df[col].dropna().astype(str)
                top_val = s.mode().iloc[0] if len(s) and len(s.mode()) else None
                top_freq = int((s == top_val).sum()) if top_val is not None else 0
                col_entry.update({"top_value": top_val, "top_freq": top_freq})
            columns_info.append(col_entry)

        # Correlation Matrix (top 12 numeric columns)
        corr_cols = numeric_cols[:12]
        correlation_matrix: Dict[str, Dict[str, Optional[float]]] = {}
        top_correlations: List[Dict[str, Any]] = []
        if len(corr_cols) >= 2:
            corr_df = df[corr_cols].corr(numeric_only=True)
            for c1 in corr_cols:
                correlation_matrix[str(c1)] = {
                    str(c2): _safe_float(corr_df.loc[c1, c2]) for c2 in corr_cols
                }
            for i in range(len(corr_cols)):
                for j in range(i + 1, len(corr_cols)):
                    val = _safe_float(corr_df.iloc[i, j])
                    if val is not None:
                        top_correlations.append({
                            "col_a": str(corr_cols[i]),
                            "col_b": str(corr_cols[j]),
                            "correlation": val
                        })
            top_correlations.sort(key=lambda x: abs(x["correlation"]), reverse=True)

        # Trend Analysis (linear slope over row order for numeric columns)
        trends: List[Dict[str, Any]] = []
        if row_count >= 3:
            x = np.arange(row_count, dtype=float)
            for col in numeric_cols[:8]:
                y_series = df[col]
                valid_mask = y_series.notna().to_numpy()
                if valid_mask.sum() >= 3:
                    xv = x[valid_mask]
                    yv = y_series[valid_mask].to_numpy(dtype=float)
                    if np.std(yv) > 1e-9:
                        slope, _ = np.polyfit(xv, yv, 1)
                        rel_change = ((yv[-1] - yv[0]) / max(1e-9, abs(yv[0]))) * 100
                        direction = "upward" if slope > 0 else ("downward" if slope < 0 else "flat")
                        trends.append({
                            "column": str(col),
                            "slope": round(float(slope), 4),
                            "direction": direction,
                            "start_to_end_pct": round(float(rel_change), 2)
                        })

        # JSON-safe preview rows (first 50)
        preview_df = df.head(50).replace({np.nan: None})
        preview_rows = json.loads(preview_df.to_json(orient="records", date_format="iso"))

        return {
            "row_count": int(row_count),
            "col_count": int(col_count),
            "duplicate_rows": dup_count,
            "total_missing_cells": total_missing,
            "memory_kb": mem_kb,
            "numeric_columns": [str(c) for c in numeric_cols],
            "categorical_columns": [str(c) for c in categorical_cols],
            "columns": columns_info,
            "correlation_matrix": correlation_matrix,
            "top_correlations": top_correlations[:10],
            "trends": trends,
            "preview_rows": preview_rows
        }

    def ingest_dataset(
        self,
        file_bytes: bytes,
        filename: str,
        project_id: str = "proj_default"
    ) -> Dict[str, Any]:
        ext = filename.split(".")[-1].lower() if "." in filename else "csv"
        dataset_id = f"ds_{uuid.uuid4().hex[:12]}"
        ds_dir = ANALYSIS_DATASETS_DIR / dataset_id
        ds_dir.mkdir(parents=True, exist_ok=True)

        raw_path = ds_dir / f"raw.{ext}"
        raw_path.write_bytes(file_bytes)

        df = self._load_dataframe(raw_path, ext)
        processed_path = ds_dir / "processed.csv"
        self._save_dataframe(df, processed_path)

        profile = self._compute_profile(df)

        conn = get_db_connection()
        conn.execute("""
            INSERT INTO data_analysis_datasets (
                id, project_id, filename, file_type, raw_path, processed_path,
                row_count, col_count, columns_json, summary_json, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
        """, (
            dataset_id,
            project_id or "proj_default",
            filename,
            ext,
            str(raw_path),
            str(processed_path),
            profile["row_count"],
            profile["col_count"],
            json.dumps(profile["columns"]),
            json.dumps({
                "duplicate_rows": profile["duplicate_rows"],
                "total_missing_cells": profile["total_missing_cells"],
                "numeric_columns": profile["numeric_columns"],
                "categorical_columns": profile["categorical_columns"]
            })
        ))
        conn.commit()
        conn.close()

        return {
            "id": dataset_id,
            "project_id": project_id or "proj_default",
            "filename": filename,
            "file_type": ext,
            **profile
        }

    def list_datasets(self, project_id: Optional[str] = None) -> List[Dict[str, Any]]:
        conn = get_db_connection()
        if project_id and project_id != "all":
            rows = conn.execute(
                "SELECT * FROM data_analysis_datasets WHERE project_id = ? ORDER BY created_at DESC",
                (project_id,)
            ).fetchall()
        else:
            rows = conn.execute("SELECT * FROM data_analysis_datasets ORDER BY created_at DESC").fetchall()
        conn.close()

        return [
            {
                "id": r["id"],
                "project_id": r["project_id"],
                "filename": r["filename"],
                "file_type": r["file_type"],
                "row_count": r["row_count"],
                "col_count": r["col_count"],
                "summary": json.loads(r["summary_json"] or "{}"),
                "created_at": r["created_at"],
                "updated_at": r["updated_at"]
            }
            for r in rows
        ]

    def get_dataset_profile(self, dataset_id: str) -> Optional[Dict[str, Any]]:
        conn = get_db_connection()
        r = conn.execute("SELECT * FROM data_analysis_datasets WHERE id = ?", (dataset_id,)).fetchone()
        charts = conn.execute(
            "SELECT id, chart_type, title, config_json, created_at FROM analysis_charts WHERE dataset_id = ? ORDER BY created_at DESC",
            (dataset_id,)
        ).fetchall()
        conn.close()

        if not r:
            return None

        df = pd.read_csv(Path(r["processed_path"]))
        profile = self._compute_profile(df)

        return {
            "id": r["id"],
            "project_id": r["project_id"],
            "filename": r["filename"],
            "file_type": r["file_type"],
            "created_at": r["created_at"],
            "updated_at": r["updated_at"],
            "charts": [
                {
                    "id": c["id"],
                    "chart_type": c["chart_type"],
                    "title": c["title"],
                    "config": json.loads(c["config_json"] or "{}"),
                    "image_url": f"/api/analytics/charts/{c['id']}/file",
                    "created_at": c["created_at"]
                }
                for c in charts
            ],
            **profile
        }

    def transform_dataset(
        self,
        dataset_id: str,
        operation: str,
        params: Optional[Dict[str, Any]] = None
    ) -> Dict[str, Any]:
        params = params or {}
        conn = get_db_connection()
        r = conn.execute("SELECT * FROM data_analysis_datasets WHERE id = ?", (dataset_id,)).fetchone()
        if not r:
            conn.close()
            raise ValueError("Dataset not found.")

        proc_path = Path(r["processed_path"])
        df = pd.read_csv(proc_path)

        if operation == "drop_duplicates":
            df = df.drop_duplicates().reset_index(drop=True)
        elif operation == "drop_missing":
            df = df.dropna().reset_index(drop=True)
        elif operation == "fill_missing_mean":
            num_cols = df.select_dtypes(include=[np.number]).columns
            for c in num_cols:
                df[c] = df[c].fillna(df[c].mean())
        elif operation == "fill_missing_median":
            num_cols = df.select_dtypes(include=[np.number]).columns
            for c in num_cols:
                df[c] = df[c].fillna(df[c].median())
        elif operation == "fill_missing_mode":
            for c in df.columns:
                mode_vals = df[c].mode()
                if len(mode_vals):
                    df[c] = df[c].fillna(mode_vals.iloc[0])
        elif operation == "fill_missing_zero":
            df = df.fillna(0)
        elif operation == "normalize_numeric":
            num_cols = df.select_dtypes(include=[np.number]).columns
            for c in num_cols:
                min_v, max_v = df[c].min(), df[c].max()
                if pd.notna(min_v) and pd.notna(max_v) and max_v != min_v:
                    df[c] = (df[c] - min_v) / (max_v - min_v)
        elif operation == "filter_rows":
            col = params.get("column")
            op = params.get("operator", "==")
            val = params.get("value")
            if col not in df.columns:
                raise ValueError(f"Column '{col}' not found.")
            if pd.api.types.is_numeric_dtype(df[col]):
                num_val = float(val)
                if op == ">":
                    df = df[df[col] > num_val]
                elif op == "<":
                    df = df[df[col] < num_val]
                elif op == ">=":
                    df = df[df[col] >= num_val]
                elif op == "<=":
                    df = df[df[col] <= num_val]
                elif op == "!=":
                    df = df[df[col] != num_val]
                else:
                    df = df[df[col] == num_val]
            else:
                sval = str(val)
                if op == "contains":
                    df = df[df[col].astype(str).str.contains(sval, case=False, na=False)]
                elif op == "!=":
                    df = df[df[col].astype(str) != sval]
                else:
                    df = df[df[col].astype(str) == sval]
            df = df.reset_index(drop=True)
        elif operation == "group_aggregate":
            group_col = params.get("group_by")
            agg_col = params.get("agg_column")
            agg_func = params.get("agg_func", "mean")
            if group_col not in df.columns or agg_col not in df.columns:
                raise ValueError("Invalid group_by or agg_column specified.")
            if agg_func not in ("mean", "sum", "count", "min", "max"):
                agg_func = "mean"
            df = df.groupby(group_col, dropna=False)[agg_col].agg(agg_func).reset_index()
            df.columns = [str(group_col), f"{agg_col}_{agg_func}"]
        else:
            conn.close()
            raise ValueError(f"Unsupported transformation operation: '{operation}'")

        self._save_dataframe(df, proc_path)
        profile = self._compute_profile(df)

        conn.execute("""
            UPDATE data_analysis_datasets
            SET row_count = ?, col_count = ?, columns_json = ?, summary_json = ?, updated_at = datetime('now')
            WHERE id = ?
        """, (
            profile["row_count"],
            profile["col_count"],
            json.dumps(profile["columns"]),
            json.dumps({
                "duplicate_rows": profile["duplicate_rows"],
                "total_missing_cells": profile["total_missing_cells"],
                "numeric_columns": profile["numeric_columns"],
                "categorical_columns": profile["categorical_columns"]
            }),
            dataset_id
        ))
        conn.commit()
        conn.close()
        return self.get_dataset_profile(dataset_id)

    def reset_dataset(self, dataset_id: str) -> Dict[str, Any]:
        conn = get_db_connection()
        r = conn.execute("SELECT * FROM data_analysis_datasets WHERE id = ?", (dataset_id,)).fetchone()
        if not r:
            conn.close()
            raise ValueError("Dataset not found.")

        df = self._load_dataframe(Path(r["raw_path"]), r["file_type"])
        self._save_dataframe(df, Path(r["processed_path"]))
        profile = self._compute_profile(df)

        conn.execute("""
            UPDATE data_analysis_datasets
            SET row_count = ?, col_count = ?, columns_json = ?, summary_json = ?, updated_at = datetime('now')
            WHERE id = ?
        """, (
            profile["row_count"],
            profile["col_count"],
            json.dumps(profile["columns"]),
            json.dumps({
                "duplicate_rows": profile["duplicate_rows"],
                "total_missing_cells": profile["total_missing_cells"],
                "numeric_columns": profile["numeric_columns"],
                "categorical_columns": profile["categorical_columns"]
            }),
            dataset_id
        ))
        conn.commit()
        conn.close()
        return self.get_dataset_profile(dataset_id)

    def generate_chart(
        self,
        dataset_id: str,
        chart_type: str,
        x_col: Optional[str] = None,
        y_col: Optional[str] = None,
        title: Optional[str] = None
    ) -> Dict[str, Any]:
        conn = get_db_connection()
        r = conn.execute("SELECT * FROM data_analysis_datasets WHERE id = ?", (dataset_id,)).fetchone()
        if not r:
            conn.close()
            raise ValueError("Dataset not found.")

        df = pd.read_csv(Path(r["processed_path"]))
        num_cols = df.select_dtypes(include=[np.number]).columns.tolist()

        chart_id = f"chr_{uuid.uuid4().hex[:12]}"
        chart_path = ANALYSIS_CHARTS_DIR / f"{chart_id}.png"

        # Clean dark theme styling matching NeuraChat UI
        plt.style.use("dark_background")
        fig, ax = plt.subplots(figsize=(8.5, 4.8), dpi=130)
        fig.patch.set_facecolor("#0F1117")
        ax.set_facecolor("#141720")

        resolved_title = title or f"{chart_type.title()} Chart"

        try:
            if chart_type == "histogram":
                col = x_col or (num_cols[0] if num_cols else None)
                if not col or col not in df.columns:
                    raise ValueError("Select a numeric column for histogram.")
                vals = df[col].dropna()
                ax.hist(vals, bins=min(25, max(5, int(np.sqrt(len(vals))))), color="#4F55FF", alpha=0.85, edgecolor="#9BA4FF")
                ax.axvline(vals.mean(), color="#4EE1B8", linestyle="--", linewidth=1.5, label=f"Mean: {vals.mean():.2f}")
                ax.legend(frameon=False)
                ax.set_xlabel(col)
                ax.set_ylabel("Frequency")
                resolved_title = title or f"Distribution of {col}"

            elif chart_type == "bar":
                cat = x_col or df.columns[0]
                if y_col and y_col in num_cols:
                    grouped = df.groupby(cat)[y_col].mean().sort_values(ascending=False).head(12)
                    ax.bar(grouped.index.astype(str), grouped.values, color="#4F55FF", alpha=0.9)
                    ax.set_ylabel(f"Mean {y_col}")
                    resolved_title = title or f"Mean {y_col} by {cat}"
                else:
                    counts = df[cat].astype(str).value_counts().head(12)
                    ax.bar(counts.index, counts.values, color="#7A88FF", alpha=0.9)
                    ax.set_ylabel("Count")
                    resolved_title = title or f"Top Categories in {cat}"
                plt.xticks(rotation=25, ha="right", fontsize=8)
                ax.set_xlabel(cat)

            elif chart_type == "scatter":
                cx = x_col or (num_cols[0] if len(num_cols) >= 1 else None)
                cy = y_col or (num_cols[1] if len(num_cols) >= 2 else cx)
                if not cx or not cy:
                    raise ValueError("Scatter plot requires two numeric columns.")
                sub = df[[cx, cy]].dropna()
                ax.scatter(sub[cx], sub[cy], color="#4EE1B8", alpha=0.75, s=36)
                if len(sub) >= 2 and np.std(sub[cx]) > 1e-9:
                    m, b = np.polyfit(sub[cx], sub[cy], 1)
                    xs = np.linspace(sub[cx].min(), sub[cx].max(), 50)
                    ax.plot(xs, m * xs + b, color="#FF7A9E", linewidth=1.5, linestyle="--", label="Trend")
                    ax.legend(frameon=False)
                ax.set_xlabel(cx)
                ax.set_ylabel(cy)
                resolved_title = title or f"{cy} vs {cx}"

            elif chart_type == "line":
                cy = y_col or (num_cols[0] if num_cols else None)
                if not cy:
                    raise ValueError("Line chart requires a numeric Y column.")
                if x_col and x_col in df.columns:
                    ax.plot(df[x_col].astype(str), df[cy], color="#4EE1B8", marker="o", markersize=4, linewidth=2)
                    plt.xticks(rotation=25, ha="right", fontsize=8)
                    ax.set_xlabel(x_col)
                else:
                    ax.plot(df.index, df[cy], color="#4EE1B8", linewidth=2)
                    ax.set_xlabel("Row Index")
                ax.set_ylabel(cy)
                resolved_title = title or f"Trend of {cy}"

            elif chart_type == "heatmap":
                if len(num_cols) < 2:
                    raise ValueError("Correlation heatmap requires at least 2 numeric columns.")
                cols = num_cols[:10]
                corr = df[cols].corr(numeric_only=True).fillna(0)
                cax = ax.imshow(corr.values, cmap="coolwarm", vmin=-1, vmax=1)
                fig.colorbar(cax, ax=ax, fraction=0.046, pad=0.04)
                ax.set_xticks(range(len(cols)))
                ax.set_yticks(range(len(cols)))
                ax.set_xticklabels(cols, rotation=30, ha="right", fontsize=8)
                ax.set_yticklabels(cols, fontsize=8)
                for i in range(len(cols)):
                    for j in range(len(cols)):
                        ax.text(j, i, f"{corr.values[i, j]:.2f}", ha="center", va="center", color="white", fontsize=7)
                resolved_title = title or "Numeric Correlation Heatmap"

            elif chart_type == "boxplot":
                cols = [x_col] if (x_col and x_col in num_cols) else num_cols[:6]
                if not cols:
                    raise ValueError("Boxplot requires at least one numeric column.")
                data = [df[c].dropna().values for c in cols]
                ax.boxplot(data, tick_labels=cols, patch_artist=True, boxprops=dict(facecolor="#4F55FF", color="#9BA4FF"))
                plt.xticks(rotation=20, ha="right", fontsize=8)
                resolved_title = title or "Numeric Distribution & Outliers"

            else:
                raise ValueError(f"Unsupported chart type: '{chart_type}'")

            ax.set_title(resolved_title, fontsize=11, fontweight="bold", pad=10, color="#FFFFFF")
            ax.grid(alpha=0.12, linestyle="--")
            plt.tight_layout()
            fig.savefig(chart_path, facecolor=fig.get_facecolor())
        finally:
            plt.close(fig)

        conn.execute("""
            INSERT INTO analysis_charts (id, dataset_id, chart_type, title, config_json, file_path, created_at)
            VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
        """, (
            chart_id,
            dataset_id,
            chart_type,
            resolved_title,
            json.dumps({"x_col": x_col, "y_col": y_col}),
            str(chart_path.name)
        ))
        conn.commit()
        conn.close()

        return {
            "id": chart_id,
            "dataset_id": dataset_id,
            "chart_type": chart_type,
            "title": resolved_title,
            "image_url": f"/api/analytics/charts/{chart_id}/file"
        }

    def get_chart_file_path(self, chart_id: str) -> Optional[Path]:
        conn = get_db_connection()
        r = conn.execute("SELECT file_path FROM analysis_charts WHERE id = ?", (chart_id,)).fetchone()
        conn.close()
        if not r or not r["file_path"]:
            return None
        candidate = (ANALYSIS_CHARTS_DIR / r["file_path"]).resolve()
        if not str(candidate).startswith(str(ANALYSIS_CHARTS_DIR.resolve())):
            return None
        return candidate if candidate.exists() else None

    def export_dataset_bytes(self, dataset_id: str, fmt: str = "csv") -> tuple[bytes, str, str]:
        conn = get_db_connection()
        r = conn.execute("SELECT filename, processed_path FROM data_analysis_datasets WHERE id = ?", (dataset_id,)).fetchone()
        conn.close()
        if not r:
            raise ValueError("Dataset not found.")

        df = pd.read_csv(Path(r["processed_path"]))
        stem = Path(r["filename"]).stem

        if fmt == "xlsx":
            buf = io.BytesIO()
            with pd.ExcelWriter(buf, engine="openpyxl") as writer:
                df.to_excel(writer, index=False, sheet_name="ProcessedData")
            return buf.getvalue(), f"{stem}_processed.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"

        buf_csv = io.StringIO()
        df.to_csv(buf_csv, index=False)
        return buf_csv.getvalue().encode("utf-8"), f"{stem}_processed.csv", "text/csv"

    def generate_markdown_report(self, dataset_id: str) -> str:
        profile = self.get_dataset_profile(dataset_id)
        if not profile:
            raise ValueError("Dataset not found.")

        lines = [
            f"# Data Analysis Report: {profile['filename']}",
            "",
            f"- **Rows:** {profile['row_count']} | **Columns:** {profile['col_count']}",
            f"- **Duplicate Rows:** {profile['duplicate_rows']} | **Missing Cells:** {profile['total_missing_cells']}",
            f"- **Memory Usage:** {profile['memory_kb']} KB",
            "",
            "## Column Summary",
            "| Column | Type | Missing | Unique | Summary |",
            "|---|---|---|---|---|"
        ]
        for c in profile["columns"]:
            if c["is_numeric"]:
                summ = f"mean={c.get('mean')}, min={c.get('min')}, max={c.get('max')}"
            else:
                summ = f"top='{c.get('top_value')}' ({c.get('top_freq')})"
            lines.append(f"| {c['name']} | {c['dtype']} | {c['missing_count']} ({c['missing_pct']}%) | {c['unique_count']} | {summ} |")

        if profile["top_correlations"]:
            lines.extend(["", "## Strongest Feature Correlations"])
            for corr in profile["top_correlations"][:6]:
                lines.append(f"- **{corr['col_a']}** vs **{corr['col_b']}**: `{corr['correlation']}`")

        if profile["trends"]:
            lines.extend(["", "## Detected Numeric Trends"])
            for tr in profile["trends"]:
                lines.append(f"- **{tr['column']}**: {tr['direction']} (slope `{tr['slope']}`, change `{tr['start_to_end_pct']}%`)")

        return "\n".join(lines)

    def delete_dataset(self, dataset_id: str) -> bool:
        conn = get_db_connection()
        charts = conn.execute("SELECT file_path FROM analysis_charts WHERE dataset_id = ?", (dataset_id,)).fetchall()
        conn.execute("DELETE FROM data_analysis_datasets WHERE id = ?", (dataset_id,))
        conn.commit()
        conn.close()

        for c in charts:
            cp = ANALYSIS_CHARTS_DIR / c["file_path"]
            if cp.exists():
                try:
                    cp.unlink()
                except Exception:
                    pass

        ds_dir = ANALYSIS_DATASETS_DIR / dataset_id
        if ds_dir.exists():
            shutil.rmtree(ds_dir, ignore_errors=True)
        return True


data_analysis_service = DataAnalysisService()
