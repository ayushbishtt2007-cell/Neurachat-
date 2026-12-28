import asyncio
import io
import zipfile
from docx import Document as DocxDocument
from openpyxl import load_workbook
from pypdf import PdfReader

from app.database.connection import init_db
from app.services.doc_gen.generator import document_generator_service
from app.services.scheduler.service import scheduler_service

init_db()


async def test_phase10():
    print("--- 1. Testing Real Multi-Format File Generation (7 Formats) ---")
    created_ids = []

    # PDF
    pdf_res = document_generator_service.generate_file(
        title="AI Architecture Brief",
        file_format="pdf",
        content="# Overview\nNeuraChat AI runs hybrid local and cloud inference.\n\n## Highlights\n- Modular FastAPI services\n- Isolated Python sandbox"
    )
    created_ids.append(pdf_res["id"])
    pdf_path, _ = document_generator_service.get_file_path(pdf_res["id"])
    reader = PdfReader(str(pdf_path))
    pdf_text = "\n".join(p.extract_text() or "" for p in reader.pages)
    print("PDF pages:", len(reader.pages), "| Text snippet:", pdf_text.splitlines()[0])
    assert len(reader.pages) >= 1 and "AI Architecture Brief" in pdf_text

    # DOCX
    docx_res = document_generator_service.generate_file(
        title="Project Status Report",
        file_format="docx",
        content="## Summary\nPhase 10 delivers DOCX export.\n- Verified python-docx output"
    )
    created_ids.append(docx_res["id"])
    docx_path, _ = document_generator_service.get_file_path(docx_res["id"])
    doc = DocxDocument(str(docx_path))
    assert any("Project Status Report" in p.text for p in doc.paragraphs)
    print("DOCX paragraphs:", len(doc.paragraphs))

    # XLSX
    xlsx_res = document_generator_service.generate_file(
        title="Monthly Expenses",
        file_format="xlsx",
        content="Category,Amount,Status\nRent,1200,Paid\nGroceries,340,Paid\nUtilities,145,Pending"
    )
    created_ids.append(xlsx_res["id"])
    xlsx_path, _ = document_generator_service.get_file_path(xlsx_res["id"])
    wb = load_workbook(str(xlsx_path))
    ws = wb.active
    assert ws.cell(row=2, column=2).value == 1200
    print("XLSX sheet rows:", ws.max_row, "cols:", ws.max_column)

    # PPTX (15-slide test!)
    slides_md = "\n\n".join(
        f"## Slide {i}: Topic {i}\n- Key point A for slide {i}\n- Key point B for slide {i}"
        for i in range(1, 16)
    )
    pptx_res = document_generator_service.generate_file(
        title="Artificial Intelligence 15 Slides",
        file_format="pptx",
        content=slides_md,
        slide_count=15
    )
    created_ids.append(pptx_res["id"])
    pptx_path, _ = document_generator_service.get_file_path(pptx_res["id"])
    with zipfile.ZipFile(pptx_path, "r") as z:
        names = z.namelist()
        assert "ppt/slides/slide15.xml" in names
    print("PPTX validated with 15 slides!")

    # CSV, MD, TXT
    for fmt, body in [
        ("csv", "ColA,ColB\n1,2"),
        ("md", "# Heading\nBody text"),
        ("txt", "Simple text note")
    ]:
        r = document_generator_service.generate_file(title=f"Test {fmt}", file_format=fmt, content=body)
        created_ids.append(r["id"])
        p, _ = document_generator_service.get_file_path(r["id"])
        assert p.exists() and p.stat().st_size > 0

    print("\n--- 2. Testing Task Scheduler & Permission Gating ---")
    blocked_task = scheduler_service.create_task(
        name="Blocked Site Check",
        task_type="website_check",
        prompt_or_target="https://example.com",
        interval_minutes=60,
        permission_granted=False
    )
    res_blocked = await scheduler_service.run_task_now(blocked_task["id"])
    print("Permission-gated external task:", res_blocked["status"])
    assert res_blocked["status"] == "blocked"

    rem_task = scheduler_service.create_task(
        name="Engineering Standup Reminder",
        task_type="reminder",
        prompt_or_target="Review Phase 10 test results",
        interval_minutes=30,
        permission_granted=False
    )
    res_ok = await scheduler_service.run_task_now(rem_task["id"])
    print("Reminder run:", res_ok["status"], "|", res_ok["output_summary"])
    assert res_ok["status"] == "success"

    paused = scheduler_service.update_task(rem_task["id"], status="paused")
    assert paused["status"] == "paused"
    logs = scheduler_service.get_task_logs(rem_task["id"])
    assert len(logs) == 1

    # Clean up test records
    for fid in created_ids:
        document_generator_service.delete_file(fid)
    scheduler_service.delete_task(blocked_task["id"])
    scheduler_service.delete_task(rem_task["id"])

    print("\n=== ALL PHASE 10 TESTS PASSED SUCCESSFULLY! ===")


if __name__ == "__main__":
    asyncio.run(test_phase10())
