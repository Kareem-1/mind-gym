@echo off
cd /d "%~dp0"
start "" http://localhost:8642/index.html
python -m http.server 8642
