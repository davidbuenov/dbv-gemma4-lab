# =============================================================================
# gemma4-lab — Limpieza inteligente de fondo y borrado de texto
# Copyright (c) 2026 David Bueno Vallejo · https://davidbuenov.com
# Licensed under the MIT License. See LICENSE for details.
# =============================================================================
"""
Limpieza de fondo inteligente para imágenes de diapositivas.
Soporta dos modos:
  - Local: usa las coordenadas de Gemma 4 para inpainting por color predicho.
  - Cloud: usa Google Gemini Flash para generación de imagen sin texto.
"""
import base64
import io

from PIL import Image


def clean_image_with_ai(b64_image: str, api_key: str) -> str:
    """
    Limpia el texto de una imagen usando el proveedor cloud (Google Gemini).
    Mantiene el contrato original para compatibilidad con el endpoint existente.

    Args:
        b64_image: Imagen en base64 (puede incluir prefijo data:image/...).
        api_key: API key de Google AI Studio.

    Returns:
        Base64 string de la imagen limpiada (sin prefijo).
    """
    from providers.cloud_gemma import clean_background_cloud

    if "," in b64_image:
        b64_image = b64_image.split(",")[1]
    image_bytes = base64.b64decode(b64_image)
    image = Image.open(io.BytesIO(image_bytes))

    return clean_background_cloud(image, api_key)


def clean_image_with_rects(b64_image: str, elements: list[dict], bg_color: str) -> str:
    """
    Limpia el texto de una imagen usando los rectángulos detectados por Gemma 4
    y el color de fondo predicho. Modo 100% offline sin API keys.

    Args:
        b64_image: Imagen en base64 (puede incluir prefijo data:image/...).
        elements: Lista de elementos con 'rect': [x, y, w, h] de Gemma 4.
        bg_color: Color de fondo hexadecimal predicho por Gemma 4.

    Returns:
        Base64 string de la imagen limpiada (sin prefijo).
    """
    from providers.local_gemma import clean_background_local

    if "," in b64_image:
        b64_image = b64_image.split(",")[1]
    image_bytes = base64.b64decode(b64_image)
    image = Image.open(io.BytesIO(image_bytes))

    cleaned = clean_background_local(image, elements, bg_color)

    buffer = io.BytesIO()
    cleaned.save(buffer, format="PNG")
    return base64.b64encode(buffer.getvalue()).decode("utf-8")

