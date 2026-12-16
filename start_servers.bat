@echo off
echo Starting LeadFlow CRM Backend and Frontend...

:: Start Backend on port 8000
start "LeadFlow Backend (Port 8000)" cmd /k "cd /d %~dp0backend && python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload"

:: Start Frontend on port 3000
start "LeadFlow Frontend (Port 3000)" cmd /k "cd /d %~dp0frontend && npm run dev"

echo Servers started!
echo Frontend: http://localhost:3000
echo Backend:  http://127.0.0.1:8000
