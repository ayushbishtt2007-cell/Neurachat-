import json
import csv
import logging
from pathlib import Path
from typing import List, Dict, Any, Tuple, Optional
from app.config import DATASETS_DIR
from app.schemas.datasets import DatasetInfo, DatasetPreview, DatasetValidationResult

logger = logging.getLogger(__name__)

class DatasetService:
    def __init__(self, datasets_dir: Path = DATASETS_DIR):
        self.datasets_dir = datasets_dir
        self.datasets_dir.mkdir(parents=True, exist_ok=True)

    def list_datasets(self) -> List[DatasetInfo]:
        """Scans the datasets directory and returns information about all available datasets."""
        datasets = []
        for file_path in self.datasets_dir.glob("*"):
            if file_path.name == ".gitkeep" or file_path.is_dir():
                continue
            if file_path.suffix.lower() in [".jsonl", ".json", ".csv"]:
                try:
                    stats = file_path.stat()
                    validation = self.validate_dataset(file_path.name)
                    datasets.append(DatasetInfo(
                        name=file_path.name,
                        file_name=file_path.name,
                        format=validation.format_detected,
                        total_examples=validation.valid_records,
                        file_size_kb=round(stats.st_size / 1024, 2),
                        created_at=str(file_path.stat().st_ctime),
                        is_valid=validation.is_valid,
                        validation_notes=validation.warnings + validation.errors
                    ))
                except Exception as e:
                    logger.error("Error reading dataset %s: %s", file_path.name, e)
        return datasets

    def validate_dataset(self, file_name: str) -> DatasetValidationResult:
        """Validates dataset format, counts records, detects malformed/empty data and duplicates."""
        file_path = self.datasets_dir / file_name
        if not file_path.exists():
            return DatasetValidationResult(
                is_valid=False,
                total_records=0,
                valid_records=0,
                invalid_records=0,
                empty_records=0,
                duplicates_removed=0,
                format_detected="unknown",
                errors=[f"File '{file_name}' not found."]
            )

        records: List[Dict[str, Any]] = []
        empty_count = 0
        invalid_count = 0
        errors: List[str] = []
        warnings: List[str] = []
        format_detected = "unknown"

        suffix = file_path.suffix.lower()

        try:
            if suffix == ".jsonl":
                with open(file_path, "r", encoding="utf-8") as f:
                    for line_num, line in enumerate(f, 1):
                        stripped = line.strip()
                        if not stripped:
                            empty_count += 1
                            continue
                        try:
                            item = json.loads(stripped)
                            if not isinstance(item, dict):
                                invalid_count += 1
                                continue
                            records.append(item)
                        except json.JSONDecodeError as jde:
                            invalid_count += 1
                            if len(errors) < 5:
                                errors.append(f"Line {line_num}: Invalid JSON syntax ({jde.msg})")

            elif suffix == ".json":
                with open(file_path, "r", encoding="utf-8") as f:
                    content = json.load(f)
                    if isinstance(content, list):
                        for item in content:
                            if isinstance(item, dict):
                                records.append(item)
                            else:
                                invalid_count += 1
                    else:
                        errors.append("JSON root element must be a list of records.")

            elif suffix == ".csv":
                with open(file_path, "r", encoding="utf-8", newline="") as f:
                    reader = csv.DictReader(f)
                    for row in reader:
                        records.append(dict(row))

            else:
                errors.append(f"Unsupported file format: {suffix}")

        except Exception as e:
            errors.append(f"Error parsing file: {str(e)}")

        # Detect format and standardize
        standardized_records = []
        seen_signatures = set()
        duplicate_count = 0

        for item in records:
            # Check conversational format: {"messages": [{"role": "user", "content": "..."}, ...]}
            if "messages" in item and isinstance(item["messages"], list):
                if format_detected == "unknown":
                    format_detected = "conversational_jsonl"
                msgs = item["messages"]
                if len(msgs) >= 2:
                    user_msgs = [m for m in msgs if m.get("role") == "user" and m.get("content", "").strip()]
                    assistant_msgs = [m for m in msgs if m.get("role") == "assistant" and m.get("content", "").strip()]
                    if user_msgs and assistant_msgs:
                        sig = user_msgs[0]["content"].strip().lower()
                        if sig in seen_signatures:
                            duplicate_count += 1
                        else:
                            seen_signatures.add(sig)
                            standardized_records.append(item)
                    else:
                        empty_count += 1
                else:
                    invalid_count += 1

            # Check instruction format: {"instruction": "...", "input": "...", "output": "..."}
            elif "instruction" in item or "prompt" in item:
                if format_detected == "unknown":
                    format_detected = "instruction_jsonl"
                instr = item.get("instruction") or item.get("prompt") or ""
                inp = item.get("input") or ""
                out = item.get("output") or item.get("response") or ""

                if not instr.strip() and not out.strip():
                    empty_count += 1
                elif not out.strip():
                    invalid_count += 1
                else:
                    sig = (instr + " " + inp).strip().lower()
                    if sig in seen_signatures:
                        duplicate_count += 1
                    else:
                        seen_signatures.add(sig)
                        # Normalize to messages format for universal training
                        full_user_content = f"{instr}\nInput: {inp}".strip() if inp.strip() else instr.strip()
                        standardized_records.append({
                            "messages": [
                                {"role": "user", "content": full_user_content},
                                {"role": "assistant", "content": out.strip()}
                            ]
                        })

            # Check CSV columns like user / assistant or q / a
            elif any(k.lower() in ["user", "question", "q"] for k in item.keys()) and any(k.lower() in ["assistant", "answer", "a"] for k in item.keys()):
                if format_detected == "unknown":
                    format_detected = "csv"
                user_key = next(k for k in item.keys() if k.lower() in ["user", "question", "q"])
                asst_key = next(k for k in item.keys() if k.lower() in ["assistant", "answer", "a"])
                user_text = item.get(user_key, "").strip()
                asst_text = item.get(asst_key, "").strip()
                if user_text and asst_text:
                    sig = user_text.lower()
                    if sig in seen_signatures:
                        duplicate_count += 1
                    else:
                        seen_signatures.add(sig)
                        standardized_records.append({
                            "messages": [
                                {"role": "user", "content": user_text},
                                {"role": "assistant", "content": asst_text}
                            ]
                        })
                else:
                    empty_count += 1
            else:
                invalid_count += 1

        total_input = len(records)
        valid_count = len(standardized_records)
        is_valid = valid_count > 0 and len(errors) == 0

        if duplicate_count > 0:
            warnings.append(f"Removed {duplicate_count} duplicate training example(s).")
        if empty_count > 0:
            warnings.append(f"Ignored {empty_count} empty record(s).")
        if invalid_count > 0:
            warnings.append(f"Ignored {invalid_count} malformed record(s).")

        return DatasetValidationResult(
            is_valid=is_valid,
            total_records=total_input,
            valid_records=valid_count,
            invalid_records=invalid_count,
            empty_records=empty_count,
            duplicates_removed=duplicate_count,
            format_detected=format_detected,
            sample_preview=standardized_records[:5],
            errors=errors,
            warnings=warnings
        )

    def load_clean_dataset(self, file_name: str) -> List[Dict[str, Any]]:
        """Returns the deduplicated, validated list of standardized conversation records."""
        validation = self.validate_dataset(file_name)
        if not validation.is_valid:
            raise ValueError(f"Dataset '{file_name}' failed validation: {validation.errors}")
        
        # Reload and extract cleaned records
        file_path = self.datasets_dir / file_name
        suffix = file_path.suffix.lower()
        cleaned: List[Dict[str, Any]] = []
        seen = set()

        if suffix == ".jsonl":
            with open(file_path, "r", encoding="utf-8") as f:
                for line in f:
                    stripped = line.strip()
                    if not stripped:
                        continue
                    try:
                        item = json.loads(stripped)
                        if "messages" in item and len(item["messages"]) >= 2:
                            user_c = next((m["content"] for m in item["messages"] if m["role"] == "user"), None)
                            if user_c and user_c.strip().lower() not in seen:
                                seen.add(user_c.strip().lower())
                                cleaned.append(item)
                        elif "instruction" in item:
                            instr = item.get("instruction", "").strip()
                            inp = item.get("input", "").strip()
                            out = item.get("output", "").strip()
                            if instr and out:
                                u_text = f"{instr}\nInput: {inp}".strip() if inp else instr
                                if u_text.lower() not in seen:
                                    seen.add(u_text.lower())
                                    cleaned.append({
                                        "messages": [
                                            {"role": "user", "content": u_text},
                                            {"role": "assistant", "content": out}
                                        ]
                                    })
                    except Exception:
                        continue
        return cleaned

dataset_service = DatasetService()

