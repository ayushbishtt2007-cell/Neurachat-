import io
import re
import csv
import json
import zipfile
import logging
from typing import Dict, Any, List, Optional
from PIL import Image

logger = logging.getLogger(__name__)

CODE_EXTENSIONS = {
    'py': 'python', 'js': 'javascript', 'jsx': 'react_jsx', 'ts': 'typescript',
    'tsx': 'react_tsx', 'html': 'html', 'css': 'css', 'json': 'json',
    'sql': 'sql', 'sh': 'shell', 'bash': 'shell', 'cpp': 'cpp', 'c': 'c',
    'java': 'java', 'go': 'go', 'rs': 'rust', 'yaml': 'yaml', 'yml': 'yaml'
}

class DocumentParser:
    """Parses multiformat documents into structured text, pages, and metadata."""

    @staticmethod
    def parse(file_bytes: bytes, filename: str) -> Dict[str, Any]:
        ext = filename.split('.')[-1].lower() if '.' in filename else ''
        file_size_kb = round(len(file_bytes) / 1024, 2)

        pages: List[Dict[str, Any]] = []
        full_text = ""
        metadata: Dict[str, Any] = {
            "filename": filename,
            "extension": ext,
            "file_size_kb": file_size_kb
        }

        try:
            # 1. PDF
            if ext == 'pdf':
                import pypdf
                pdf_reader = pypdf.PdfReader(io.BytesIO(file_bytes))
                metadata["page_count"] = len(pdf_reader.pages)
                
                for i, page in enumerate(pdf_reader.pages):
                    page_text = page.extract_text() or ""
                    pages.append({
                        "page_number": i + 1,
                        "text": page_text.strip()
                    })
                full_text = "\n\n".join([f"--- Page {p['page_number']} ---\n{p['text']}" for p in pages if p['text']])
                file_type = "pdf"

            # 2. Microsoft Word (DOCX)
            elif ext == 'docx':
                import docx
                doc = docx.Document(io.BytesIO(file_bytes))
                paragraphs = []
                current_heading = "Overview"

                for p in doc.paragraphs:
                    txt = p.text.strip()
                    if not txt:
                        continue
                    if p.style and p.style.name and 'Heading' in p.style.name:
                        current_heading = txt
                    paragraphs.append(f"[{current_heading}] {txt}")

                full_text = "\n\n".join(paragraphs)
                pages.append({"page_number": 1, "text": full_text})
                metadata["paragraph_count"] = len(paragraphs)
                file_type = "docx"

            # 3. CSV / TSV
            elif ext in ['csv', 'tsv']:
                delimiter = '\t' if ext == 'tsv' else ','
                text_stream = io.StringIO(file_bytes.decode('utf-8', errors='replace'))
                reader = csv.reader(text_stream, delimiter=delimiter)
                rows = list(reader)
                metadata["row_count"] = len(rows)
                metadata["col_count"] = len(rows[0]) if rows else 0

                lines = []
                header = rows[0] if rows else []
                lines.append(f"Header: {', '.join(header)}")
                for r in rows[1:100]:  # Cap first 100 sample rows for prompt safety
                    lines.append(" | ".join(r))

                full_text = "\n".join(lines)
                pages.append({"page_number": 1, "text": full_text})
                file_type = "csv"

            # 4. JSON
            elif ext == 'json':
                raw_json = json.loads(file_bytes.decode('utf-8', errors='replace'))
                full_text = json.dumps(raw_json, indent=2)
                pages.append({"page_number": 1, "text": full_text})
                file_type = "json"

            # 5. Source Code
            elif ext in CODE_EXTENSIONS:
                code_lang = CODE_EXTENSIONS[ext]
                code_text = file_bytes.decode('utf-8', errors='replace')
                full_text = code_text
                pages.append({"page_number": 1, "text": code_text})
                metadata["language"] = code_lang
                metadata["line_count"] = len(code_text.splitlines())
                file_type = "code"

            # 6. ZIP Archives
            elif ext == 'zip':
                extracted_files = []
                with zipfile.ZipFile(io.BytesIO(file_bytes)) as z:
                    for zinfo in z.infolist():
                        if zinfo.is_dir() or zinfo.file_size > 2 * 1024 * 1024:  # Skip dirs & large files (>2MB)
                            continue
                        sub_ext = zinfo.filename.split('.')[-1].lower() if '.' in zinfo.filename else ''
                        if sub_ext in ['txt', 'md', 'py', 'js', 'json', 'csv', 'html', 'css', 'sql']:
                            try:
                                sub_bytes = z.read(zinfo.filename)
                                sub_text = sub_bytes.decode('utf-8', errors='replace')[:4000]
                                extracted_files.append(f"=== File: {zinfo.filename} ===\n{sub_text}")
                            except Exception:
                                pass
                full_text = "\n\n".join(extracted_files)
                pages.append({"page_number": 1, "text": full_text})
                metadata["sub_file_count"] = len(extracted_files)
                file_type = "archive"

            # 7. Images
            elif ext in ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp']:
                with Image.open(io.BytesIO(file_bytes)) as img:
                    w, h = img.size
                    fmt = img.format or ext.upper()
                    mode = img.mode
                    full_text = f"[Image Metadata: {filename} ({w}x{h} px, format {fmt}, color mode {mode}, {file_size_kb} KB)]"
                    pages.append({"page_number": 1, "text": full_text})
                    metadata["dimensions"] = f"{w}x{h}"
                    metadata["color_mode"] = mode
                file_type = "image"

            # 8. Plain Text & Markdown
            else:
                full_text = file_bytes.decode('utf-8', errors='replace')
                pages.append({"page_number": 1, "text": full_text})
                file_type = "markdown" if ext == 'md' else "text"

        except Exception as e:
            logger.error("Error parsing document %s: %s", filename, e)
            full_text = file_bytes.decode('utf-8', errors='replace')
            pages.append({"page_number": 1, "text": full_text})
            file_type = ext or "unknown"

        return {
            "full_text": full_text.strip(),
            "pages": pages,
            "file_type": file_type,
            "char_count": len(full_text),
            "preview": full_text[:350].strip() + ("..." if len(full_text) > 350 else ""),
            "metadata": metadata
        }
