@echo off
title LiveMap Server
cd /d "%~dp0"
echo Starting LiveMap Server...
echo.
python --version
echo.
echo Installing requirements if needed...
pip install Flask Flask-CORS
echo.
echo Starting server...
python server.py
pause