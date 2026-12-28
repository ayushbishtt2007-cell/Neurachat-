# Contributing to NeuraChat AI

Thank you for contributing to **NeuraChat AI**!

## Development Setup
1. Copy `.env.example` to `.env` (or `backend/.env.example` to `backend/.env`) and add any optional provider keys.
2. Install backend dependencies:
   ```powershell
   cd backend
   python -m pip install -r requirements.txt
   ```
3. Install frontend dependencies:
   ```powershell
   cd frontend
   npm install
   ```

## Security & Hygiene Rules
- **Never commit** `.env`, `.env.*`, `*.db`, `data/payments/.hmac_secret`, API keys, tokens, or personal uploaded documents.
- **Keep sandbox isolation strict**: AI-generated code in the Code Interpreter must remain isolated and never execute unrestricted commands on the host OS.
- **Preserve capability checks**: Never claim model capabilities (e.g., vision or tool calling) unless supported by the configured provider.

## Pre-PR Verification Checklist
Run before committing:
```powershell
cd frontend
npx tsc -p tsconfig.node.json --noEmit
npm run build
cd ..\backend
python -m compileall -q app
```
And against a running local server (`127.0.0.1:8080`):
```powershell
cd backend
python verify_all_phases.py
python verify_qr_payment.py
```
