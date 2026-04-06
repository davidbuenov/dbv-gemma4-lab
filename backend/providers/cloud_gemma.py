# =============================================================================
# gemma4-lab — Proveedor cloud via Google AI Studio
# Copyright (c) 2026 David Bueno Vallejo · https://davidbuenov.com
# Licensed under the MIT License. See LICENSE for details.
# =============================================================================
"""
Proveedor CLOUD de Gemma/Gemini via Google AI Studio API.
Fallback para usuarios sin GPU/RAM suficiente para ejecutar Gemma 4 local.
Requiere una API key gratuita de Google AI Studio.
"""
import base64
import io
import json
import re
from dataclasses import dataclass

from PIL import Image

try:
    from google import genai
    from google.genai import types
    GENAI_AVAILABLE = True
except ImportError:
    GENAI_AVAILABLE = False
    genai = None  # type: ignore[assignment]
    types = None  # type: ignore[assignment]


@dataclass(slots=True)
class CloudVisionResult:
    """Resultado estructurado de la inferencia cloud sobre una imagen."""
    elements: list[dict]
    bg_style: str
    bg_color: str
    raw_response: str


def analyze_slide_cloud(image: Image.Image, api_key: str) -> CloudVisionResult:
    """
    Procesa una imagen de diapositiva con Google Gemini/Gemma API (cloud)
    para extraer texto, coordenadas, estilos y metadatos de fondo.

    Args:
        image: Imagen PIL de la página/diapositiva renderizada.
        api_key: API key de Google AI Studio.

    Returns:
        CloudVisionResult con los elementos detectados y metadatos del fondo.
    """
    if not GENAI_AVAILABLE:
        raise RuntimeError(
            "La librería `google-genai` no está instalada.\n"
            "Instálala con: pip install google-genai>=1.0.0"
        )

    client = genai.Client(api_key=api_key)  # type: ignore[union-attr]

    # Codificar imagen a bytes PNG
    buffer = io.BytesIO()
    image.save(buffer, format="PNG")
    image_bytes = buffer.getvalue()

    w, h = image.size

    prompt = (
        "Analiza esta diapositiva o página de documento.\n"
        f"La imagen tiene {w}x{h} píxeles.\n"
        "Extrae TODOS los elementos de texto visibles en formato JSON estricto.\n"
        "Para cada texto devuelve: text (contenido), rect [x, y, width, height] en píxeles,\n"
        "color (hex del texto), font_size (en pt estimado), is_bold (boolean).\n"
        "También analiza el fondo: bg_style (solid o gradient) y bg_color (hex principal).\n\n"
        "Responde SOLO con JSON válido, sin markdown ni explicaciones:\n"
        '{"elements": [{"text": "...", "rect": [x, y, w, h], "color": "#hex", '
        '"font_size": 12, "is_bold": false}], "bg_style": "solid", "bg_color": "#ffffff"}'
    )

    response = client.models.generate_content(
        model="gemma-3-27b-it",
        contents=[
            types.Part.from_bytes(data=image_bytes, mime_type="image/png"),  # type: ignore[union-attr]
            prompt,
        ],
    )

    raw_text = response.text or ""
    parsed = _extract_json(raw_text)

    return CloudVisionResult(
        elements=parsed.get("elements", []),
        bg_style=parsed.get("bg_style", "solid"),
        bg_color=parsed.get("bg_color", "#ffffff"),
        raw_response=raw_text,
    )


def clean_background_cloud(image: Image.Image, api_key: str) -> str:
    """
    Limpieza de fondo usando modelo de generación de imagen cloud (Gemini Flash).
    Mantiene compatibilidad con el flujo legacy de clean_image_with_ai.

    Args:
        image: Imagen PIL original.
        api_key: API key de Google AI Studio.

    Returns:
        Base64 string de la imagen limpiada.
    """
    if not GENAI_AVAILABLE:
        raise RuntimeError("google-genai no instalado.")

    client = genai.Client(api_key=api_key)  # type: ignore[union-attr]

    buffer = io.BytesIO()
    image.save(buffer, format="PNG")
    image_bytes = buffer.getvalue()
    original_size = image.size

    prompt = (
        "Genera una imagen a partir de la anterior pero sin absolutamente ningún texto. "
        "Borra cualquier letra, cifra o palabra dejando solo los fondos y las formas limpias. "
        "Es CRÍTICO que la imagen generada mantenga exactamente el mismo tamaño, "
        "resolución y proporción (aspect ratio) que la imagen original suministrada."
    )

    response = client.models.generate_content(
        model="gemini-3.1-flash-image-preview",
        contents=[
            types.Part.from_bytes(data=image_bytes, mime_type="image/png"),  # type: ignore[union-attr]
            prompt,
        ],
    )

    for candidate in response.candidates:  # type: ignore[union-attr]
        if not candidate.content or not candidate.content.parts:
            continue
        for part in candidate.content.parts:
            if part.inline_data and part.inline_data.data:
                generated_img = Image.open(io.BytesIO(part.inline_data.data))
                if generated_img.size != original_size:
                    generated_img = generated_img.resize(original_size, Image.Resampling.LANCZOS)
                out_buffer = io.BytesIO()
                generated_img.save(out_buffer, format="PNG")
                return base64.b64encode(out_buffer.getvalue()).decode("utf-8")

    raise ValueError(
        f"El modelo cloud no retornó datos de imagen. Respuesta: {response.text}"
    )


def _extract_json(text: str) -> dict:
    """Extrae el primer bloque JSON válido de una respuesta LLM."""
    text = text.strip()
    if text.startswith("{"):
        try:
            return json.loads(text)
        except json.JSONDecodeError:
            pass

    match = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", text, re.DOTALL)
    if match:
        try:
            return json.loads(match.group(1))
        except json.JSONDecodeError:
            pass

    match = re.search(r"\{.*\}", text, re.DOTALL)
    if match:
        try:
            return json.loads(match.group(0))
        except json.JSONDecodeError:
            pass

    return {"elements": [], "bg_style": "solid", "bg_color": "#ffffff"}
