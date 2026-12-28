from app.database.connection import init_db
from app.services.code_interpreter.sandbox import code_interpreter_service
from app.services.data_analysis.analyzer import data_analysis_service

init_db()


def test_phase9():
    print("--- 1. Testing Code Interpreter Safety Blocks ---")
    bad1 = code_interpreter_service.execute_code("import os\nos.system('dir')")
    print("Blocked OS import:", bad1["status"], "|", bad1["error_message"].splitlines()[0])
    assert bad1["status"] == "error" and "Laptop Safety Violation" in bad1["error_message"]

    bad2 = code_interpreter_service.execute_code("open('C:/Windows/win.ini').read()")
    assert bad2["status"] == "error" and "Laptop Safety Violation" in bad2["error_message"]

    print("\n--- 2. Testing Isolated Python + Matplotlib Artifact Execution ---")
    good_code = """
import numpy as np
import matplotlib.pyplot as plt
x = np.linspace(0, 6.28, 50)
plt.plot(x, np.sin(x))
plt.savefig('sine.png')
print('sin(0)=', round(float(np.sin(0)), 2))
"""
    good_res = code_interpreter_service.execute_code(good_code)
    print("Good Execution:", good_res["status"], "| Time:", good_res["execution_time_ms"], "ms | Artifacts:", [a["filename"] for a in good_res["artifacts"]])
    assert good_res["status"] == "success"
    assert "sin(0)= 0.0" in good_res["stdout"]
    assert len(good_res["artifacts"]) == 1 and good_res["artifacts"][0]["filename"] == "sine.png"

    art_path = code_interpreter_service.get_artifact_path(good_res["id"], "sine.png")
    assert art_path is not None and art_path.read_bytes()[:4] == b"\x89PNG"
    assert code_interpreter_service.get_artifact_path(good_res["id"], "../secret.txt") is None

    print("\n--- 3. Testing Data Analysis Engine (CSV, Cleaning, Stats, Charts, Export) ---")
    csv_data = (
        "department,sales,cost,rating\n"
        "North,100,40,4.5\n"
        "North,100,40,4.5\n"
        "South,150,,4.2\n"
        "East,200,75,4.8\n"
        "West,260,95,4.9\n"
    ).encode("utf-8")

    prof = data_analysis_service.ingest_dataset(csv_data, "sample_sales.csv")
    ds_id = prof["id"]
    print("Ingested:", ds_id, "| Shape:", prof["row_count"], "x", prof["col_count"], "| Dups:", prof["duplicate_rows"], "| Missing:", prof["total_missing_cells"])
    assert prof["row_count"] == 5 and prof["duplicate_rows"] == 1 and prof["total_missing_cells"] == 1

    cleaned = data_analysis_service.transform_dataset(ds_id, "drop_duplicates")
    assert cleaned["row_count"] == 4
    filled = data_analysis_service.transform_dataset(ds_id, "fill_missing_mean")
    assert filled["total_missing_cells"] == 0 and len(filled["top_correlations"]) >= 1

    chart = data_analysis_service.generate_chart(ds_id, chart_type="heatmap", title="Sales Correlations")
    print("Generated Chart:", chart["id"], chart["title"])
    cpath = data_analysis_service.get_chart_file_path(chart["id"])
    assert cpath is not None and cpath.read_bytes()[:4] == b"\x89PNG"

    xlsx_bytes, xlsx_name, _ = data_analysis_service.export_dataset_bytes(ds_id, fmt="xlsx")
    print("Exported XLSX:", xlsx_name, len(xlsx_bytes), "bytes")
    assert len(xlsx_bytes) > 500

    md = data_analysis_service.generate_markdown_report(ds_id)
    assert "Data Analysis Report: sample_sales.csv" in md

    # Cleanup test dataset
    data_analysis_service.delete_dataset(ds_id)

    print("\n=== ALL PHASE 9 TESTS PASSED SUCCESSFULLY! ===")


if __name__ == "__main__":
    test_phase9()
