# NeuraChat AI - Production Deployment & Cloud Hosting Guide

This guide explains how to package, configure, and host **NeuraChat AI** securely in production using Docker, Render, Railway, Hugging Face Spaces, Split Hosting (Vercel + Backend), or a VPS.

---

## Architecture Overview

- **Frontend:** React 18 + Vite + Tailwind CSS (`frontend/dist/` served by FastAPI in unified mode, or deployed separately via `VITE_API_BASE_URL`).
- **Backend:** FastAPI + Uvicorn (`backend/app/main.py`) serving `/api/*` routes, PyTorch/Cloud adapters, RAG, MCP client, agents, and static UI.
- **Persistent Data:** SQLite (`backend/app/database/neurachat.db`), RAG documents/data (`./data/`), generated artifacts (`./outputs/`), and model cache (`./models/`).

---

## Required Production Environment Checklist

Before exposing a public live URL, set these environment variables in your host's Secrets / Variables panel:

| Variable | Recommended Production Value | Purpose |
|---|---|---|
| `HOST` | `0.0.0.0` | Listen on all container interfaces |
| `PORT` | `8080` *(or platform-injected `$PORT`)* | HTTP port binding |
| `DEBUG` | `False` | Disables dev defaults |
| `ALLOW_DEMO_LOGIN` | `false` | Disables hardcoded demo password login |
| `CORS_ORIGINS` | `https://your-frontend-domain.com` | Explicit allowed origin(s) |
| `NEURACHAT_PAYMENT_HMAC_SECRET` | `64-char random hex string` | Signs UPI QR checkout orders |
| `DATABASE_PATH` | `/app/backend/app/database/neurachat.db` | Persistent SQLite location |
| `GEMINI_API_KEY` / `GROQ_API_KEY` / `OPENAI_API_KEY` / `HF_API_TOKEN` | *(Optional cloud API keys)* | Cloud LLMs, Vision, Image Generation |

---

## 1. Docker & Docker Compose Deployment

### Quick Start
1. Copy `.env.example` to `.env` and set production values (`DEBUG=False`, `ALLOW_DEMO_LOGIN=false`, `NEURACHAT_PAYMENT_HMAC_SECRET`, and any API keys).
2. Build and start the multi-stage container:
   ```bash
   docker compose up --build -d
   ```
   *(The multi-stage `Dockerfile` builds `frontend/dist` inside Node 20 and packages it into Python 3.11 without copying `.env` or local `.db` files.)*
3. Check health & logs:
   ```bash
   docker compose logs -f
   curl http://127.0.0.1:8080/api/health
   ```
4. Stop cleanly:
   ```bash
   docker compose down
   ```

---

## 2. Deploying to Render (Unified Docker)

1. Push your cleaned repository to GitHub.
2. Sign in to [Render.com](https://render.com/) -> **New** -> **Web Service** -> connect your GitHub repo.
3. Choose **Docker** runtime (uses the root `Dockerfile` automatically).
4. Under **Environment**, add:
   - `DEBUG=False`
   - `ALLOW_DEMO_LOGIN=false`
   - `NEURACHAT_PAYMENT_HMAC_SECRET=<strong-random-hex>`
   - `CORS_ORIGINS=https://<your-service>.onrender.com`
   - Any optional AI provider API keys.
5. Under **Disks**, attach a persistent disk (recommended 5+ GB) mounted at `/app/data` (or `/app/models` / `/app/backend/app/database`) so SQLite data and documents persist across deploys.
6. Deploy — Render automatically injects `$PORT` and monitors `/api/health`.

---

## 3. Deploying to Railway

1. Sign in to [Railway.app](https://railway.app/) -> **New Project** -> **Deploy from GitHub repo**.
2. Railway auto-detects the multi-stage `Dockerfile` (or `Procfile` + `runtime.txt`).
3. Set **Variables**:
   - `DEBUG=False`
   - `ALLOW_DEMO_LOGIN=false`
   - `NEURACHAT_PAYMENT_HMAC_SECRET=<strong-random-hex>`
   - `CORS_ORIGINS=https://<your-app>.up.railway.app`
4. Attach persistent **Volumes** for `/app/models`, `/app/data`, and `/app/backend/app/database`.

---

## 4. Split Deployment (Vercel Frontend + Cloud Backend)

If you want static CDN hosting on **Vercel / Netlify** and API hosting on **Render / Railway / VPS**:
1. Deploy `backend` (or full Docker repo) on Render/Railway at `https://api.yourdomain.com` with:
   - `CORS_ORIGINS=https://your-frontend.vercel.app`
2. On Vercel, import this repo with **Root Directory** = `frontend`:
   - Build command: `npm run build`
   - Output directory: `dist`
   - Environment variable: `VITE_API_BASE_URL=https://api.yourdomain.com`
3. Frontend API requests, SSE streams, file downloads, and UPI QR images will automatically target `https://api.yourdomain.com`.

---

## 5. Free Cloud Hosting on Hugging Face Spaces (Docker SDK)

1. Create a new Space on [Hugging Face](https://huggingface.co/) with **Docker** SDK.
2. Add the Space YAML header cleanly in a Space README branch (or Space settings) pointing `app_port: 8080`, set Space Secrets (`DEBUG=False`, `ALLOW_DEMO_LOGIN=false`, `NEURACHAT_PAYMENT_HMAC_SECRET`, API keys), and push:
   ```bash
   git remote add space https://huggingface.co/spaces/YOUR_USERNAME/YOUR_SPACE_NAME
   git push space main
   ```

---

## 6. Self-Hosted VPS (Ubuntu + Nginx + Certbot SSL)

```bash
git clone <your-repo-url> /opt/neurachat
cd /opt/neurachat
cp .env.example .env
# Edit .env with production secrets
docker compose up --build -d
```

Reverse proxy `/etc/nginx/sites-available/neurachat` with Nginx:
```nginx
server {
    server_name neurachat.yourdomain.com;

    client_max_body_size 50M;

    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_buffering off;
    }
}
```
Enable HTTPS:
```bash
sudo certbot --nginx -d neurachat.yourdomain.com
```
