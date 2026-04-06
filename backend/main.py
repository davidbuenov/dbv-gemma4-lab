# =============================================================================
# gemma4-lab — Backend FastAPI de orquestacion local
# Copyright (c) 2026 David Bueno Vallejo · https://davidbuenov.com
# Licensed under the MIT License. See LICENSE for details.
# =============================================================================
"""
Punto de entrada principal para el backend de gemma4-lab.
Gobernado por FastAPI y construido bajo reglas estrictas de código localizadas en STYLEGUIDE.md.
"""

from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from api.endpoints import router as api_router

@asynccontextmanager
async def lifespan(app: FastAPI):
    """Eventos clave en el ciclo de vida del servidor."""
    print("\n[INIT] Pre-calentando Motor IA Gemma 4...")
    try:
        from core.gemma_engine import warmup, get_active_provider
        provider = get_active_provider()
        print(f"[INIT] Proveedor activo: {provider}")
        status = warmup()
        print(f"[INIT] {status}")
        print("[INIT] Motor IA listo. Servidor operativo.\n")
    except Exception as e:
        print(f"[WARN] Motor IA no disponible al arrancar: {e}")
        print("[WARN] El servidor arrancará pero necesitarás configurar un proveedor de IA.\n")
    yield

app = FastAPI(
    title="gemma4-lab API",
    description="Motor OCR y Procesamiento de Documentos Reactivo",
    version="0.1.0",
    lifespan=lifespan
)

# Permitir CORS de forma estricta para el puerto del Frontend (5500)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5500",
        "http://127.0.0.1:5500"
    ],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_router)


@app.get("/health")
def health_check() -> dict[str, str]:
    """
    Ruta básica para comprobar el estado de salud y arranque del servidor.

    Returns:
        dict[str, str]: Estado actual del servidor y API.
    """
    status: dict[str, str] = {"status": "running"}
    return status

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="127.0.0.1", port=8000, reload=False)
