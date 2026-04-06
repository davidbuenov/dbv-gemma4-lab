# =============================================================================
# gemma4-lab — Motor unificado de inferencia Gemma local/cloud
# Copyright (c) 2026 David Bueno Vallejo · https://davidbuenov.com
# Licensed under the MIT License. See LICENSE for details.
# =============================================================================
"""
Motor de IA unificado para Gemma 4.
Orquesta entre el proveedor local (GGUF) y el cloud (Google API) según disponibilidad.
Reemplaza al antiguo ocr_engine.py basado en EasyOCR.
"""
import uuid
from dataclasses import dataclass, field
from PIL import Image

from .result import Result, Ok, Err


@dataclass(slots=True)
class OCRBlock:
    """
    Bloque de texto detectado por Gemma 4 (compatible con el contrato anterior).
    """
    id: str
    page: int
    bbox: tuple[float, float, float, float]   # (x, y, x+w, y+h) en px
    text: str
    confidence: float
    is_new: bool = field(default=False)
    font_size: float | None = field(default=None)
    font_family: str | None = field(default=None)
    is_bold: bool = field(default=False)
    is_italic: bool = field(default=False)
    bbox_pt: tuple[float, float, float, float] | None = field(default=None)
    text_color_hex: str = field(default="#000000")
    bg_color_hex: str = field(default="#ffffff")


# Estado del motor: qué proveedor se está usando
_active_provider: str = "auto"  # "auto" | "local" | "cloud"
_cloud_api_key: str | None = None


def configure(provider: str = "auto", api_key: str | None = None) -> None:
    """
    Configura el motor de IA.

    Args:
        provider: "local" (GGUF offline), "cloud" (Google API), "auto" (intenta local, fallback cloud).
        api_key: API key de Google AI Studio (requerida para modo cloud).
    """
    global _active_provider, _cloud_api_key
    _active_provider = provider
    _cloud_api_key = api_key


def is_local_available() -> bool:
    """Verifica si el modelo local GGUF y el binario nativo están listos para usar."""
    try:
        from providers.local_gemma import MODELS_DIR, DEFAULT_MODEL_FILENAME, BIN_DIR
        return (MODELS_DIR / DEFAULT_MODEL_FILENAME).exists() and (BIN_DIR / "llama-server.exe").exists()
    except Exception as e:
        print(f"Error detectando local: {e}")
        return False


def is_cloud_available() -> bool:
    """Verifica si el proveedor cloud está disponible."""
    try:
        from providers.cloud_gemma import GENAI_AVAILABLE
        return GENAI_AVAILABLE and _cloud_api_key is not None
    except Exception:
        return False


def get_active_provider() -> str:
    """Retorna el nombre del proveedor que se usará para la próxima inferencia."""
    if _active_provider == "local":
        return "local"
    if _active_provider == "cloud":
        return "cloud"
    # Auto: prefiere local si está disponible
    if is_local_available():
        return "local"
    if is_cloud_available():
        return "cloud"
    return "none"


def warmup() -> str:
    """
    Pre-calienta el motor de IA cargando el modelo en memoria.
    Llamado durante el lifespan del servidor.

    Returns:
        String descriptivo del estado del motor.
    """
    provider = get_active_provider()

    if provider == "local":
        from providers.local_gemma import get_local_llm
        get_local_llm()
        return "Gemma 4 Local (GGUF) cargado en memoria."

    if provider == "cloud":
        return "Modo Cloud (Google AI Studio) activo. No requiere pre-carga."

    return "ADVERTENCIA: Ningún proveedor de IA disponible. Descarga el modelo con setup_model.py."


def analyze_image(page_num: int, image: Image.Image) -> Result[list[OCRBlock]]:
    """
    Procesa una imagen de página/diapositiva y extrae bloques de texto estructurados.
    Reemplaza la función analyze_image del antiguo ocr_engine.

    Args:
        page_num: Número secuencial de la página.
        image: Imagen PIL renderizada de la página.

    Returns:
        Result[list[OCRBlock]]: Lista de bloques detectados o error descriptivo.
    """
    provider = get_active_provider()

    if provider == "none":
        return Err(
            "No hay proveedor de IA disponible. "
            "Instala el modelo local con 'python setup_model.py' o configura una API key cloud."
        )

    try:
        if provider == "local":
            return _analyze_local(page_num, image)
        else:
            return _analyze_cloud(page_num, image)
    except Exception as e:
        # Si estamos en modo auto y local falla, intentar cloud como fallback
        if _active_provider == "auto" and provider == "local" and is_cloud_available():
            try:
                return _analyze_cloud(page_num, image)
            except Exception as cloud_err:
                return Err(f"Fallo en local ({e}) y en cloud ({cloud_err})")
        return Err(f"Error en proveedor '{provider}': {e}")


def _analyze_local(page_num: int, image: Image.Image) -> Result[list[OCRBlock]]:
    """Inferencia con Gemma 4 local via GGUF."""
    from providers.local_gemma import analyze_slide_local

    result = analyze_slide_local(image)
    blocks = _vision_result_to_blocks(page_num, result.elements, result.bg_color)
    return Ok(blocks)


def _analyze_cloud(page_num: int, image: Image.Image) -> Result[list[OCRBlock]]:
    """Inferencia con Google Gemini/Gemma cloud API."""
    if not _cloud_api_key:
        return Err("API key de Google AI Studio no configurada para modo cloud.")

    from providers.cloud_gemma import analyze_slide_cloud

    result = analyze_slide_cloud(image, _cloud_api_key)
    blocks = _vision_result_to_blocks(page_num, result.elements, result.bg_color)
    return Ok(blocks)


def _vision_result_to_blocks(
    page_num: int,
    elements: list[dict],
    bg_color: str,
) -> list[OCRBlock]:
    """
    Convierte la respuesta JSON de Gemma 4 a una lista de OCRBlock
    compatible con el contrato existente del frontend.
    """
    blocks: list[OCRBlock] = []
    for elem in elements:
        text = elem.get("text", "").strip()
        if not text:
            continue

        rect = elem.get("rect", [0, 0, 100, 20])
        if len(rect) != 4:
            continue

        x, y, w, h = [float(v) for v in rect]
        # Convertir [x, y, w, h] a bbox formato (x0, y0, x1, y1)
        bbox = (x, y, x + w, y + h)

        color = elem.get("color", "#000000")
        font_size = float(elem.get("font_size", 16))
        is_bold = bool(elem.get("is_bold", False))

        blocks.append(OCRBlock(
            id=str(uuid.uuid4()),
            page=page_num,
            bbox=bbox,
            text=text,
            confidence=0.95,  # Gemma 4 no reporta confianza individual
            font_size=max(8.0, min(96.0, font_size)),
            font_family="Arial",
            is_bold=is_bold,
            is_italic=False,
            text_color_hex=color,
            bg_color_hex=bg_color,
        ))

    return blocks
