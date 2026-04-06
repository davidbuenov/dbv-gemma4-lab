@echo off
echo.
echo  ========================================
echo    Gemma 4 Vision - Chatbot local
echo  ========================================
echo.
echo  Inicia el chatbot local en http://127.0.0.1:8888
echo  (llama-server se levanta automaticamente si hace falta)
echo.

cd /d "%~dp0.."

if /I "%~1"=="--foreground" goto foreground

echo  [INFO] Lanzando chatbot en una nueva ventana para no bloquear esta consola...
start "Gemma 4 Vision Chatbot" "%~f0" --foreground
echo  [OK] Puedes cerrar esta ventana.
exit /b 0

:foreground
if exist "backend\venv\Scripts\activate.bat" (
    call backend\venv\Scripts\activate.bat
) else (
    echo  [AVISO] No se encontro el venv, usando Python del sistema
)

python chatbot\app.py
pause
