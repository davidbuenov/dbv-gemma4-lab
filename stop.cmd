@echo off
setlocal
cd /d "%~dp0"

echo.
echo  Deteniendo servicios locales de Gemma 4 Vision...
powershell -NoProfile -Command "$ports = @(8888, 8080); foreach ($port in $ports) { $procIds = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique; if (-not $procIds) { Write-Host ('  [INFO] No hay proceso escuchando en puerto ' + $port + '.'); continue }; foreach ($procId in $procIds) { Write-Host ('  [INFO] Cerrando proceso en puerto ' + $port + ' (PID ' + $procId + ')...'); Stop-Process -Id $procId -Force -ErrorAction SilentlyContinue } }"
echo  Listo.
echo.
exit /b 0
