$ErrorActionPreference = "Stop"
Set-Location -Path (Join-Path $PSScriptRoot "frontend")

Write-Host "Starting BillSplitDNA Vite frontend on http://127.0.0.1:5173 ..."
& npm.cmd run dev -- --host 127.0.0.1 --port 5173
