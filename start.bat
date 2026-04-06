@echo off
REM Lanzador principal del chatbot desde la raiz del proyecto.
cd /d "%~dp0"
call chatbot\start.bat %*
