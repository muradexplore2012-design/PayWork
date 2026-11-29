@echo off
title PayWork Localhost Server
echo ===============================================
echo     Starting PayWork Website Server...
echo ===============================================
cd /d "%~dp0"
node server.js
pause
