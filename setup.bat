@echo off
REM Compatibilidad: mantener setup.bat para usuarios antiguos.
cd /d "%~dp0"
if exist setup.cmd (
  call setup.cmd %*
  exit /b %ERRORLEVEL%
)

echo [ERROR] No se encontro setup.cmd en la raiz del proyecto.
pause
exit /b 1
