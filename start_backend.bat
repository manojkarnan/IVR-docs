@echo off
title LeadFlow CRM - Backend Server (Port 8000)
cd /d "%~dp0backend"
echo ========================================================
echo Starting LeadFlow CRM Backend Server on port 8000...
echo ========================================================
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
pause
