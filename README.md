# ResumeIQ AI — AI Resume Analyzer, Job Matcher & Candidate Screening Platform

Monorepo: `client/` (React + Vite), `server/` (Node.js + Express + MongoDB), `ai-service/` (FastAPI + PyMuPDF + scikit-learn).

## Key Features
- **Deterministic ATS & Fit Scoring Engine (`0–100`):** Shared backend scoring engine (`ai-service/app/services/scoring_engine.py`) with token-boundary skill + alias matching, separation of education dates from work timelines, fair entry-level/fresher evaluation, dynamic criteria weighting (no unearned baseline points), transparent category/component breakdowns, and explicit diagnostic disclaimers (never a guaranteed hiring outcome).
- **Resume ATS Checker:** Upload PDF/DOCX resumes for genuine ATS compatibility findings (`contactability`, `section_parseability`, `formatting_hygiene`, `keyword_balance`), full `0–100` category scoring with reasons, skills extraction, strengths/weaknesses, and actionable recommendations.
- **Find Candidates (Recruiter Multi-PDF Screening):** Drag-and-drop batch PDF uploads, preview/download original PDFs, enter structured hiring requirements (`jobTitle`, `requiredSkills`, `requiredExperience`, `education`, `preferredLocation`, `candidatesRequired`), and dynamically rank/shortlist top candidates with transparent score breakdowns and selection reasons.
- **Job Match & Eligibility Checker:** Compare a saved or newly uploaded resume strictly against a pasted job description — outputs Overall Match %, Eligibility %, component breakdown, Verdict (`Highly Eligible` / `Eligible` / `Partially Eligible` / `Not Eligible`), mandatory/preferred requirements, work-experience/education match, and tailored improvements.
- **Real-Time Circular PDF Upload Indicator:** Compact circular green SVG percentage indicator (`0%–100%`) driven by real upload progress (`onUploadProgress`) across Resume Upload, Job Match, and Find Candidates, automatically triggering PDF text extraction at `100%` and clearing cleanly on deletion.
- **Smart Resume PDF Validation:** Automatically validates extracted text on the backend (Node.js + FastAPI) across all upload/analysis flows to accept genuine resumes (including fresher resumes without experience) and reject books, invoices, certificates, notes, empty, corrupted, or password-protected PDFs.
- **Guest Access (5 Free Analyses per Section):** Independent backend-tracked guest credits (`5` free ATS analyses + `5` free Find Candidate screenings) persisted in MongoDB via signed `X-Guest-Token` / HTTP-only cookie and synchronized globally across all pages; prompts login/signup after the free limit.
- **Complete History & Top-Left Profile:** Saves ATS analyses, Job Matches, and Find Candidate screenings per user in MongoDB with clickable full report views and individual deletion; includes a top-left profile dropdown with avatar upload/change/removal, profile editing, and logout.
- **Responsive UI:** Refined desktop SaaS layout and mobile/tablet responsive views (`320px` to desktop) with light/dark theme support.

## Prerequisites
- Node.js 18+, Python 3.11+, MongoDB (local or Atlas)

## Local Setup

### 1) MongoDB setup
- **Local:** install MongoDB Community, start `mongod`, and use `MONGODB_URI=mongodb://127.0.0.1:27017/ai_resume_analyzer`.
- **Atlas:** create a cluster → Database Access user → Network Access allow IP → copy connection string into `server/.env` as `MONGODB_URI` (see `server/.env.example`). Never commit `.env`.

### 2) AI Service (Port `8001`)
```bash
cd ai-service
pip install -r requirements.txt
copy .env.example .env   # Windows | cp .env.example .env
python -m uvicorn app.main:app --port 8001
# health: http://localhost:8001/health
```
No virtual environment required — runs directly on system Python.

### 3) Backend Server (Port `5000`)
```bash
cd server
npm install
copy .env.example .env   # Windows | cp .env.example .env
npm run dev
# health: http://localhost:5000/api/health
```

### 4) Frontend Client (Port `5173`)
```bash
cd client
npm install
npm run dev
# app: http://localhost:5173
```
For local development, keep `VITE_API_URL` unset or pointed to `http://localhost:5000` in `client/.env`.

## Deployment Tips

### 1) Backend (Node.js) — Vercel
- **Root Directory:** `server`
- **Build Command:** `npm install`
- **Environment Variables:** `MONGODB_URI`, `JWT_SECRET`, `FRONTEND_URL`, `PYTHON_AI_URL`, `NODE_ENV=production`

### 2) AI Service (Python) — Render / Railway
- **Root Directory:** `ai-service`
- **Build Command:** `pip install -r requirements.txt`
- **Start Command:** `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
- **Environment Variables:** `PORT` (and optional `LLM_API_KEY`)

### 3) Client (React) — Vercel / Netlify
- **Root Directory:** `client`
- **Build Command:** `npm run build`
- **Output Directory:** `dist`
- **Environment Variables:** `VITE_API_URL` (deployed backend URL)

## API Overview (Selected)
- **Auth & Usage:** `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`, `PATCH /api/auth/me`, `GET /api/auth/usage`
- **Resumes & ATS:** `POST /api/resumes/upload`, `GET /api/resumes`, `DELETE /api/resumes/:id`, `GET /api/analysis/usage`, `POST /api/analysis/:resumeId`, `GET /api/analysis/:id`, `DELETE /api/analysis/:id`, `GET /api/analysis/history`
- **Find Candidates:** `GET /api/candidates/usage`, `POST /api/candidates/upload`, `GET /api/candidates/resumes`, `GET /api/candidates/resumes/:id/pdf`, `DELETE /api/candidates/resumes/:id`, `POST /api/candidates/screen`, `GET /api/candidates/history`, `DELETE /api/candidates/history/:id`
- **Job Match & Improve:** `POST /api/jobs/match`, `GET /api/jobs/matches`, `GET /api/jobs/matches/:id`, `DELETE /api/jobs/matches/:id`, `POST /api/improve/summary|bullet|resume`
- **Dashboard & Health:** `GET /api/dashboard/stats`, `GET /api/health`, `GET /ready`

## Testing
```bash
# ai-service
cd ai-service && python -m pytest -v

# server (validator & resumeValidator unit tests)
cd server && node --test tests/validators.test.js

# client production build check
cd client && npm run build
```

## Troubleshooting
- **MongoDB connection failure:** Check `MONGODB_URI`, Atlas IP allowlist, or `mongod` status; `/ready` reports exact readiness.
- **AI 503:** Ensure `uvicorn app.main:app --port 8001` is running and `PYTHON_AI_URL` matches.
- **422 validation error:** Rejected non-resume PDFs (books, invoices, certificates, notes) or scanned/empty/encrypted PDFs.
- **CORS:** Ensure `FRONTEND_URL` includes your client origin (Vercel domains are also allowed dynamically).
