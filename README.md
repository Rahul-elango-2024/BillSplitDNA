# BillSplitDNA — Smart Group Expense Management & Settlement Platform

Full-stack fintech application built with **React + Vite + Tailwind CSS**, **FastAPI + SQLAlchemy + Alembic**, **PostgreSQL 17**, **JWT authentication**, and **Tesseract OCR**.

## Prerequisites

- **Python** 3.11+
- **Node.js** 20+ (verified on v24.14.1 with `npm.cmd`)
- **PostgreSQL** 17 running locally on `127.0.0.1:5432`
- **Tesseract OCR** (`5.5.3` at `C:\Program Files\Tesseract-OCR\tesseract.exe` with `eng` language pack)

## Environment Setup

1. **Backend (`d:\billsplit\backend\.env`)** — copy from [backend/.env.example](backend/.env.example) and set your database password and secret key:
   ```env
   APP_NAME=BillSplitDNA
   APP_ENV=development
   DATABASE_URL=postgresql+psycopg://postgres:<YOUR_PASSWORD>@localhost:5432/billsplitdna
   SECRET_KEY=<LONG_RANDOM_SECRET_KEY>
   ACCESS_TOKEN_EXPIRE_MINUTES=1440
   CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173,http://localhost:5174,http://127.0.0.1:5174
   TESSERACT_CMD=C:\Program Files\Tesseract-OCR\tesseract.exe
   UPLOAD_DIR=uploads
   ```
2. **Frontend (`d:\billsplit\frontend\.env`)** — copy from [frontend/.env.example](frontend/.env.example):
   ```env
   VITE_API_BASE_URL=http://127.0.0.1:8000
   ```

## Local Installation & Database Migrations

```powershell
# Backend
cd d:\billsplit\backend
python -m venv .venv
.\.venv\Scripts\pip.exe install -r requirements.txt
.\.venv\Scripts\alembic.exe upgrade head

# Frontend
cd d:\billsplit\frontend
npm.cmd install
```

## Running Locally

Using the helper scripts in `d:\billsplit`:

```powershell
# Terminal 1 (applies pending migrations safely and starts FastAPI on port 8000)
.\start-backend.ps1

# Terminal 2 (starts Vite dev server on port 5173)
.\start-frontend.ps1
```

Or run manually:
- **Backend API**: `http://localhost:8000` (Swagger UI: `http://localhost:8000/docs`, Health: `http://localhost:8000/api/health`)
- **Frontend UI**: `http://localhost:5173`

## Automated Tests & Build

```powershell
# Backend pytest suite (uses isolated billsplitdna_test database)
cd d:\billsplit\backend
.\.venv\Scripts\pytest.exe -v

# Frontend production build
cd d:\billsplit\frontend
npm.cmd run build
```

## Demo Account (Development & College Demonstration Only)

For quick local exploration and college demos, you can seed a predefined demo account and **"BillSplitDNA Demo Group"** (4 members, 4 expenses covering Equal, Exact Amount, Percentage, and Share-based splitting, plus a sample settlement):

- **Email**: `demo@billsplitdna.com`
- **Password**: `BillSplit@123`
- **Login UI**: Click **Login as Demo User** on `/login` (authenticates via `POST /api/auth/login` with a real JWT).

### Seeding & Safely Resetting Demo Data

`start-backend.ps1` runs the idempotent seeder automatically before starting Uvicorn. You can also run it manually:

```powershell
cd d:\billsplit\backend

# Idempotent seed (creates demo user & BillSplitDNA Demo Group only if missing)
.\.venv\Scripts\python.exe -m app.services.demo_seed

# Safe reset (removes ONLY demo users/group and re-seeds fresh demo data; preserves all other users & groups)
.\.venv\Scripts\python.exe -m app.services.demo_seed --reset
```

> **Security Warning (Production)**: This demo account and `"Login as Demo User"` button are strictly for local development and college demonstration purposes. Before any public or production deployment, **disable/remove the demo account** (`demo@billsplitdna.com` and `*.demo@billsplitdna.com`), **change the password**, and remove the demo button from `frontend/src/pages/LoginPage.jsx`.

## Key Architecture & Financial Rules

- **Precision**: All backend amounts, splits, balances, and settlements use Python `Decimal` and PostgreSQL `NUMERIC(12, 2)` (`NUMERIC(7, 4)` for percentages, `NUMERIC(10, 4)` for shares). Frontend previews use exact `BigInt` fixed-point arithmetic (`frontend/src/utils/splitMath.js`).
- **Balance Engine**: `Net Balance = (Total Paid - Total Share) + Completed Repayments Sent - Completed Repayments Received`, enforcing `SUM(net_balance) == 0.00`.
- **Receipt OCR**: Validates file extension, MIME, image magic bytes/dimensions (`<= 10 MB`, `<= 4096x4096`), executes Tesseract with a 15-second timeout, and always requires user confirmation before creating or splitting an expense.
- **Security**: Passwords hashed with `bcrypt`, JWT bearer tokens validated against PostgreSQL `users.is_active`, group-membership & admin authorization enforced server-side on every endpoint, and internal storage keys never exposed in API responses.
