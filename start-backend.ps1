$ErrorActionPreference = "Stop"
Set-Location -Path (Join-Path $PSScriptRoot "backend")

Write-Host "Applying pending Alembic migrations (non-destructive)..."
& ".\.venv\Scripts\alembic.exe" upgrade head

Write-Host "Ensuring demo user & sample group are seeded idempotently..."
& ".\.venv\Scripts\python.exe" -m app.services.demo_seed

Write-Host "Starting BillSplitDNA FastAPI backend on http://127.0.0.1:8000 ..."
& ".\.venv\Scripts\uvicorn.exe" app.main:app --host 127.0.0.1 --port 8000
