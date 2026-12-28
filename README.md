# NeuraChat AI — Personal Multimodal & Multi-Agent AI Ecosystem

**NeuraChat AI** is a modular, model-independent AI platform built with **FastAPI**, **React + TypeScript**, **SQLite**, and **PyTorch/Transformers**. It combines local CPU inference (`Qwen2.5-0.5B-Instruct`), cloud LLM providers (Google Gemini, Groq, OpenAI-compatible, Ollama), persistent long-term memory, hybrid vector RAG, Deep Research, an MCP client, 10 specialized AI agents, multimodal vision/image/voice studios, an isolated Python code interpreter, data analysis, real document generation, INR UPI QR checkout, and a permission-gated task scheduler.

---

## 1. Main Features & Workspaces

- **Bento-Grid Home Dashboard & Omni-Search (`Ctrl+Shift+F`)**: System telemetry, active model switcher, recent chats, workspaces, documents, and global semantic search.
- **Multi-Model Conversational Engine**: SSE streaming chat with 7 response modes (`fast`, `balanced`, `deep_thinking`, `research`, `coding`, `learning`, `sketch`), Markdown/LaTeX/code blocks, file/image attachments, and live tool-activity badges.
- **Isolated Project Workspaces & Persistent Memory**: Categorized cross-conversation memory with conflict detection, pinning, editing, and project-scoped instructions/documents/memory.
- **Document Intelligence & Hybrid RAG**: Dense-vector + BM25 search across PDF, DOCX, CSV, XLSX, Markdown, JSON, ZIP, and source code with page-level citations and side-by-side comparison.
- **Deep Research Agent**: Multi-stage query decomposition, real-time web verification, conflict detection, and downloadable **PDF / DOCX / Markdown** research reports.
- **NeuraTools & MCP Client**: Built-in AST calculator, clock, web scraper, RAG reader, Python sandbox, plus JSON-RPC 2.0 `stdio` & HTTP/SSE MCP server discovery with approval gates.
- **10-Agent AI Orchestrator**: Planning, Research, Web, Document, Coding, Mathematics, Data Analyst, Writing, Learning, and System agents with a 4-step loop cap.
- **Multimodal Studios**:
  - **Vision & Image Generation**: Vision Q&A, OCR, chart/screenshot inspection, Pillow image comparison, and configurable cloud image generation (`Gemini`, `OpenAI`, `HF FLUX`).
  - **Voice Assistant**: English, Hindi (`hi-IN`), and multilingual STT + single-queue TTS with speed control, VAD meter, and speech interruption.
- **Isolated Code Interpreter & Data Analysis**: AST-guarded stripped subprocess sandbox (`12s` timeout) + Pandas/NumPy/Matplotlib/SciPy profiling, correlations, transforms, PNG charts, and CSV/XLSX exports.
- **Document Generator & Task Scheduler**: Real PDF, DOCX, PPTX, XLSX, CSV, TXT, and MD generation + permission-gated recurring task scheduler.
- **Model Studio**: Dataset validation/cleaning, LoRA fine-tuning, live loss curves, and side-by-side evaluation.
- **Security, Auth & Verified UPI QR Checkout**: Salted PBKDF2-HMAC-SHA256 authentication, revocable sessions, per-IP rate limiting, audit logging, and SHA-256 + HMAC-SHA256 signed INR UPI QR plan activation.

---

## 2. Architecture & Folder Structure

```text
NeuraChat/
├── backend/
│   ├── app/
│   │   ├── api/                 # FastAPI routers (auth, chat, models, rag, mcp, agents, multimodal, code_data, files, payments, settings)
│   │   ├── database/            # SQLite schema & connection pooling (28+ relational tables)
│   │   ├── inference/           # Local HF PyTorch/CPU lazy model engine
│   │   ├── schemas/             # Pydantic request/response models
│   │   ├── services/            # Modular business services (agents, rag, memory, llm, tools, security, scheduler, etc.)
│   │   ├── training/            # LoRA fine-tuning trainer
│   │   ├── config.py            # Env-aware paths, CORS, and model settings
│   │   └── main.py              # ASGI entry point + static UI mount
│   ├── .env.example             # Backend environment template
│   ├── requirements.txt         # Full Python dependencies
│   ├── test_*.py                # Subsystem unit & integration tests
│   └── verify_*.py              # Live API & full-platform verification suites
├── frontend/
│   ├── src/
│   │   ├── components/          # Modals, Sidebar, ChatArea, MessageComposer, PaymentModal, etc.
│   │   ├── pages/               # 15+ platform workspace views
│   │   ├── services/api.ts      # Typed REST/SSE client (supports unified or split VITE_API_BASE_URL)
│   │   ├── types/index.ts       # Shared TypeScript interfaces
│   │   └── vite-env.d.ts        # Vite env types
│   ├── package.json
│   └── vite.config.js           # Vite dev server + /api proxy
├── data/
│   ├── datasets/                # Sample training JSONL datasets
│   ├── evaluation/              # Sample evaluation prompts
│   └── payments/                # Tamper-verified merchant UPI QR asset
├── models/                      # Base & fine-tuned model directories (git-ignored weights)
├── outputs/                     # Runtime checkpoints, logs, charts, generated docs (git-ignored)
├── scripts/                     # Standalone CLI utilities (download, train, eval, chat)
├── .github/workflows/ci.yml     # GitHub Actions CI checks
├── .env.example                 # Root deployment environment template
├── .gitignore                   # Excludes secrets, DBs, large weights, node_modules, outputs
├── .dockerignore
├── Dockerfile                   # Multi-stage Node + Python production build
├── docker-compose.yml
├── Procfile                     # PaaS web startup command (Render/Railway/Heroku)
├── runtime.txt                  # Python 3.11.9 runtime pin
├── CONTRIBUTING.md
├── DEPLOYMENT_GUIDE.md
└── README.md
```

---

## 3. Prerequisites & Local Installation

- **Python 3.10 – 3.14** (Python `3.11` used in Docker/CI)
- **Node.js 18+ / 20 LTS**

### 1. Environment Configuration
Copy `.env.example` to `.env` (or `backend/.env.example` to `backend/.env`) and customize values:
```powershell
copy .env.example .env
```
Key variables:
- `HOST`, `PORT` — Server bind host and port (default `127.0.0.1:8080` locally; `0.0.0.0:${PORT}` in cloud).
- `DEBUG` — Set `True` locally and **`False` in production**.
- `ALLOW_DEMO_LOGIN` — Set `false` in public deployments to disable default demo password login (`password123`).
- `CORS_ORIGINS` — Comma-separated allowed frontend URLs (e.g. `https://neurachat.vercel.app`).
- `NEURACHAT_PAYMENT_HMAC_SECRET` — Long random secret signing QR payment orders.
- `GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENAI_API_KEY`, `HF_API_TOKEN` — Optional cloud AI provider keys.
- `VITE_API_BASE_URL` — Optional backend origin used only when hosting the frontend on a separate domain.

### 2. Backend Setup
```powershell
cd backend
python -m pip install -r requirements.txt
```

### 3. Frontend Setup & Production Build
```powershell
cd frontend
npm install
npm run build
cd ..
```

---

## 4. Running Locally

### Unified Single-Port Mode (Backend + Compiled Frontend at `http://127.0.0.1:8080`)
```powershell
cd backend
python -u -m uvicorn app.main:app --host 127.0.0.1 --port 8080
```
Or on Windows PowerShell:
```powershell
powershell -ExecutionPolicy Bypass -File .\START_NEURACHAT.ps1
```

### Development Mode (Hot-Reload Frontend + Backend)
Terminal 1 (Backend):
```powershell
cd backend
python -u -m uvicorn app.main:app --host 127.0.0.1 --port 8080 --reload
```
Terminal 2 (Frontend Vite Dev Server at `http://localhost:5173`):
```powershell
cd frontend
npm run dev
```

---

## 5. Automated Testing & Verification

### Static & Build Checks (CI Equivalent)
```powershell
python -m compileall -q backend/app scripts
cd frontend
npx tsc -p tsconfig.node.json --noEmit
npm run build
```

### Live Full-Platform & Security Suites
With the server running at `http://127.0.0.1:8080`:
```powershell
cd backend
python verify_all_phases.py
python verify_qr_payment.py
```
Individual unit/integration scripts are also available in `backend/test_*.py` and `backend/verify_phase*.py`.

---

## 6. Deployment Overview

See **[DEPLOYMENT_GUIDE.md](file:///c:/Users/Acer/OneDrive/Desktop/llm%20model/DEPLOYMENT_GUIDE.md)** for step-by-step guides for:
- **Docker / Docker Compose** (`docker compose up --build -d`) using the multi-stage [Dockerfile](file:///c:/Users/Acer/OneDrive/Desktop/llm%20model/Dockerfile)
- **Render / Railway / Hugging Face Spaces** (Docker or Python + Node build with `Procfile` & `$PORT`)
- **Split Hosting** (Frontend on Vercel/Netlify + `VITE_API_BASE_URL` -> FastAPI Backend on Render/Railway with `CORS_ORIGINS`)

> **Important Production Storage Note:** Cloud containers have ephemeral filesystems by default. Attach persistent storage disks for `/app/backend/app/database`, `/app/data`, and `/app/models` in production so SQLite conversations, uploaded documents, and downloaded models survive restarts.

---

## 7. Security Considerations & Known Limitations

- **Zero Secrets in Git**: `.env`, `.env.*`, `data/payments/.hmac_secret`, `*.db`, user uploads, and model weights are excluded in `.gitignore`. API keys are never exposed in frontend source code.
- **Hardened Production Auth**: Always set `DEBUG=False`, `ALLOW_DEMO_LOGIN=false`, and a custom `NEURACHAT_PAYMENT_HMAC_SECRET` in production before exposing NeuraChat to the public internet.
- **Cold CPU Boot (~25–40s)**: Importing PyTorch and Transformers on CPU takes ~30s on startup.
- **Local vs. Cloud Hardware**: Small models (`Qwen2.5-0.5B-Instruct`) run locally on 16 GB CPU laptops; heavy LLMs, vision Q&A, and image generation require configured cloud API keys or GPU hosting.
- **Local Code Interpreter & Scheduler**: Runs in an isolated AST-checked subprocess sandbox (not Docker-in-Docker) and an in-process async task scheduler.
- **UPI QR Payment Verification**: Validates signed order tokens, QR SHA-256 checksums, expiry, and unique 12-digit UTRs; real-time bank webhook polling requires integrating a payment gateway API (e.g., Razorpay/Cashfree) in production.

---

## 8. Future Improvements

- External PostgreSQL + pgvector / Qdrant backend option for horizontally scaled multi-worker cloud deployments.
- Live payment gateway webhook verification (Razorpay / Cashfree) alongside static UPI QR.
- Containerized multi-tenant code sandbox and S3-compatible object storage for uploaded RAG documents.

---

## 9. License

No `LICENSE` file has been committed yet. Choose and add an open-source license (such as MIT or Apache-2.0) or proprietary copyright notice before publishing publicly.
