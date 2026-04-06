@echo off
setlocal EnableExtensions
REM =============================================================================
REM gemma4-lab — Setup inicial (Windows CMD)
REM =============================================================================
REM Prepara entorno local para el chatbot multimodal:
REM   1) Verifica Python 3.12
REM   2) Crea o re-crea venv compatible
REM   3) Descarga llama-server.exe si falta
REM   4) Instala dependencias backend
REM   5) Descarga modelos GGUF si faltan
REM   6) Arranca chatbot local en :8888
REM =============================================================================

title gemma4-lab - Setup inicial
cd /d "%~dp0"

set "PYTHON_CMD="
set "VENV_VERSION="

echo ============================================================
echo   gemma4-lab - Setup inicial
echo ============================================================
echo.

REM --- 1) Verificar Python 3.12 ---
py -3.12 --version >nul 2>&1
if not errorlevel 1 (
    set "PYTHON_CMD=py -3.12"
) else (
    python3.12 --version >nul 2>&1
    if not errorlevel 1 (
        set "PYTHON_CMD=python3.12"
    ) else (
        python --version 2>nul | findstr /r "Python 3\.12\." >nul
        if not errorlevel 1 (
            set "PYTHON_CMD=python"
        )
    )
)

if "%PYTHON_CMD%"=="" (
    echo [ERROR] Python 3.12 no encontrado.
    echo         Instala Python 3.12 y reintenta.
    pause
    exit /b 1
)

echo [1/6] Python 3.12 detectado.

REM --- 2) Crear/recrear venv si version no coincide ---
if exist "backend\venv\Scripts\python.exe" (
    for /f %%i in ('backend\venv\Scripts\python.exe -c "import sys; print(str(sys.version_info[0]) + '.' + str(sys.version_info[1]))"') do set "VENV_VERSION=%%i"
)

if exist "backend\venv\Scripts\python.exe" if not "%VENV_VERSION%"=="3.12" (
    echo [2/6] Venv actual usa Python %VENV_VERSION%. Recreando con 3.12...
    rmdir /s /q backend\venv
)

if not exist "backend\venv\Scripts\python.exe" (
    echo [2/6] Creando entorno virtual...
    %PYTHON_CMD% -m venv backend\venv
) else (
    echo [2/6] Entorno virtual existente.
)

call backend\venv\Scripts\activate.bat
if errorlevel 1 (
    echo [ERROR] No se pudo activar el entorno virtual.
    pause
    exit /b 1
)

REM --- 3) Runtime nativo llama-server ---
echo [3/6] Verificando runtime local (llama-server)...
if not exist "backend\bin\llama-server.exe" (
    echo       No encontrado. Descargando runtime nativo...
    python backend\download_llama_server.py
    if errorlevel 1 (
        echo [ERROR] No se pudo preparar llama-server.exe.
        pause
        exit /b 1
    )
) else (
    echo       Runtime nativo ya presente.
)

REM --- 4) Dependencias ---
echo [4/6] Instalando dependencias Python...
python -m pip install --upgrade pip >nul 2>&1
python -m pip install -r backend\requirements.txt
if errorlevel 1 (
    echo [ERROR] Fallo al instalar dependencias.
    pause
    exit /b 1
)

echo       Dependencias instaladas correctamente.

REM --- 5) Modelos ---
if not exist "models\gemma-4-E2B-it-Q4_K_M.gguf" goto download_model
if not exist "models\mmproj-F16.gguf" goto download_model

echo [5/6] Modelos Gemma 4 ya presentes.
goto after_model_download

:download_model
echo [5/6] Descargando modelos Gemma 4 (primera vez)...
python setup_model.py
if errorlevel 1 (
    echo [AVISO] No se pudieron descargar todos los modelos.
    echo         Puedes continuar y revisar rutas en .env.
)

:after_model_download
echo [6/6] Setup completado.
echo.
echo ============================================================
echo   Arrancando chatbot local en http://127.0.0.1:8888
echo ============================================================
echo.

call start.bat --foreground
set "RC=%ERRORLEVEL%"

if not "%RC%"=="0" (
    echo [WARN] El arranque devolvio codigo %RC%.
)

exit /b %RC%
