# =============================================================================
# gemma4-lab — Proveedor local via llama-server nativo
# Copyright (c) 2026 David Bueno Vallejo · https://davidbuenov.com
# Licensed under the MIT License. See LICENSE for details.
# =============================================================================
"""
Proveedor LOCAL de Gemma 4 via servidor nativo C++ (Ruta A).
Arranca llama-server puro como subproceso bajo demanda con Flash Attention nativo,
esquivando los cuellos de botella de memoria y handlers de Python.
"""
import base64
import io
import json
import re
import threading
import urllib.request
import urllib.error
import subprocess
import time
import atexit
from pathlib import Path
from dataclasses import dataclass
from PIL import Image

SERVER_URL = "http://127.0.0.1:8080/v1/chat/completions"
MODELS_DIR = Path(__file__).resolve().parent.parent.parent / "models"
BIN_DIR = Path(__file__).resolve().parent.parent / "bin"
DEFAULT_MODEL_FILENAME = "gemma-4-E2B-it-Q4_K_M.gguf"
DEFAULT_MMPROJ_FILENAME = "mmproj-F16.gguf"

_server_process = None


@dataclass(slots=True)
class GemmaVisionResult:
    elements: list[dict]
    bg_style: str
    bg_color: str
    raw_response: str


def _cleanup_server():
    global _server_process
    if _server_process is not None:
        _server_process.terminate()
        try:
            _server_process.wait(timeout=2)
        except subprocess.TimeoutExpired:
            _server_process.kill()
        _server_process = None

# Limpiar al cerrar uvicorn
atexit.register(_cleanup_server)


def _get_model_path() -> Path:
    return MODELS_DIR / DEFAULT_MODEL_FILENAME


def _get_mmproj_path() -> Path:
    return MODELS_DIR / DEFAULT_MMPROJ_FILENAME


def get_local_llm():
    """
    Arranca llama-server nativo en segundo plano.
    Implementación requerida por la Ruta A (C++ Direct).
    """
    global _server_process
    if _server_process is not None and _server_process.poll() is None:
        return "running"

    llama_exe = BIN_DIR / "llama-server.exe"
    if not llama_exe.exists():
        raise FileNotFoundError(
            f"El motor nativo no se encuentra en {llama_exe}. "
            "Ejecuta 'python backend/download_llama_server.py' primero o revisa los logs."
        )

    model_path = _get_model_path()
    mmproj_path = _get_mmproj_path()

    if not model_path.exists() or not mmproj_path.exists():
        raise FileNotFoundError("GGUF o MMPROJ no encontrados en models\\.")

    cmd = [
        str(llama_exe),
        "-m", str(model_path),
        "--mmproj", str(mmproj_path),
        "-fa", "on",  # Flash Attention habilitado correctamente
        "--port", "8080",
        "-c", "4096",
        "--n-gpu-layers", "99"
    ]
    
    print("[INIT] Inicializando llama-server nativo C++ (Ruta A) en segundo plano...")
    _server_process = subprocess.Popen(
        cmd,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True
    )

    # Drenar stdout en un hilo daemon para evitar que el buffer del SO (~64 KB)
    # se llene y bloquee el proceso llama-server durante análisis largos.
    def _drain(proc: subprocess.Popen) -> None:
        for _ in proc.stdout:  # type: ignore[union-attr]
            pass
    threading.Thread(target=_drain, args=(_server_process,), daemon=True).start()

    # Esperar hasta 20 s a que llama-server empiece a escuchar en :8080
    for _ in range(20):
        retcode = _server_process.poll()
        if retcode is not None:
            # El proceso terminó antes de estar listo
            raise RuntimeError(
                f"llama-server murió inmediatamente (código {retcode}). "
                "Revisa que los modelos GGUF existan y que haya VRAM suficiente."
            )
        try:
            req = urllib.request.Request("http://127.0.0.1:8080/health")
            with urllib.request.urlopen(req, timeout=1):
                return "running"  # Respuesta 200 → listo
        except urllib.error.HTTPError:
            # Cualquier código HTTP significa que el servidor ya escucha
            return "running"
        except Exception:
            pass
        time.sleep(1)

    # El servidor no respondió en 20 s (normal en CPU con modelo grande)
    print("[AVISO][GEMMA4] llama-server tardó más de 20 s — puede seguir cargando el modelo.")
    return "running"





def analyze_slide_local(image: Image.Image) -> GemmaVisionResult:
    # Asegurar que el servidor C++ está arriba
    get_local_llm()

    # ESTRATEGIA DEFINITIVA: Squash a 1000x1000
    # Los modelos Gemma 4 suelen esperar la imagen deformada a su resolución de entrenamiento.
    w_orig, h_orig = image.size
    squashed_img = image.resize((1000, 1000), Image.Resampling.LANCZOS)
    
    # Guardar debug para que el usuario pueda validarlo visualmente
    try:
        squashed_img.save("debug_ai_input.png")
    except Exception:
        pass

    buffer = io.BytesIO()
    squashed_img.save(buffer, format="PNG")
    img_b64 = base64.b64encode(buffer.getvalue()).decode("utf-8")
    img_uri = f"data:image/png;base64,{img_b64}"

    # Prompt optimizado para bloques multilínea
    prompt = (
        "Analiza esta diapositiva y extrae TODO el texto visible.\n"
        "REGLAS ESTRÍCTAS:\n"
        "1. Identifica bloques de texto (párrafos). Usa '\\n' para saltos de línea reales.\n"
        "2. Coordenadas: Usa [y_min, x_min, y_max, x_max] en escala 0-1000.\n"
        "3. Estilo: Identifica color hex (#RRGGBB) de texto y fondo en 'bg_color'.\n\n"
        "Responde EXCLUSIVAMENTE con JSON:\n"
        '{"elements": [{"text": "...", "rect": [y_min, x_min, y_max, x_max], '
        '"color": "#hex", "font_size": pt, "is_bold": bool}], "bg_style": "solid", "bg_color": "#hex"}'
    )

    payload = {
        "messages": [
            {"role": "user", "content": [{"type": "image_url", "image_url": {"url": img_uri}}, {"type": "text", "text": prompt}]}
        ],
        "temperature": 0.0,
        "max_tokens": 4096
    }
    
    post_data = json.dumps(payload).encode('utf-8')
    req = urllib.request.Request(SERVER_URL, data=post_data, headers={'Content-Type': 'application/json'})

    raw_text = ""
    try:
        with urllib.request.urlopen(req, timeout=120) as res:
            resp_data = json.loads(res.read().decode())
            raw_text = resp_data["choices"][0]["message"]["content"]
    except Exception as e:
        print(f"[ERROR][GEMMA4] Fallo en API Local: {e}")

    parsed = _extract_json(raw_text)
    elements = []
    
    # Análisis de los resultados de slide1.png: [500, 133, 543, 866]
    # v0 (ymin) = 500, v1 (xmin) = 133
    for el in parsed.get("elements", []):
        text = el.get("text", "").strip()
        if not text: continue
            
        coords = el.get("rect")
        if isinstance(coords, list) and len(coords) == 4:
            v = [float(c) for c in coords]
            
            # Mapeo según descubrimiento en calibrate_slide1.py
            y1_raw, x1_raw, y2_raw, x2_raw = v
            print(f"[RAW][GEMMA4] '{text[:30]}' → rect_raw=[{y1_raw},{x1_raw},{y2_raw},{x2_raw}]")
            
            # CORRECCIÓN DE OFFSET: La IA detecta el top de la imagen empezando en ~500
            # Escalamos el rango [500, 1000] al rango real [0, 1000] de la imagen
            if y1_raw >= 450:
                y1_final = ((y1_raw - 500) / 500.0) * 1000.0
                y2_final = ((y2_raw - 500) / 500.0) * 1000.0
            else:
                y1_final = y1_raw
                y2_final = y2_raw

            # Convertir a píxeles de la imagen original
            real_x = (x1_raw / 1000.0) * w_orig
            real_y = (y1_final / 1000.0) * h_orig
            real_w = ((x2_raw - x1_raw) / 1000.0) * w_orig
            real_h = ((y2_final - y1_final) / 1000.0) * h_orig
            
            el["rect"] = [max(0, real_x), max(0, real_y), real_w, real_h]
            if el.get("font_size", 0) <= 0:
                line_count = max(1, text.count("\n") + 1)
                el["font_size"] = (real_h / line_count) * 0.8
                
            elements.append(el)

    bg_color = parsed.get("bg_color", "#ffffff")
    if not (bg_color.startswith("#") and len(bg_color) == 7):
        px = image.convert("RGB").getpixel((w_orig // 2, h_orig // 2))
        if isinstance(px, tuple):
            bg_color = f"#{int(px[0]):02x}{int(px[1]):02x}{int(px[2]):02x}"

    print(f"[DEBUG][GEMMA4] Procesados {len(elements)} elementos. Fondo final: {bg_color}")

    return GemmaVisionResult(
        elements=elements,
        bg_style=parsed.get("bg_style", "solid"),
        bg_color=bg_color,
        raw_response=raw_text,
    )


def clean_background_local(image: Image.Image, rects: list[dict], bg_color: str) -> Image.Image:
    """
    Limpieza inteligente mediante muestreo de color en la ubicación real del texto.
    """
    from PIL import ImageDraw

    cleaned = image.copy()
    draw = ImageDraw.Draw(cleaned)
    w, h = image.size

    for element in rects:
        rect = element.get("rect", [])
        if len(rect) != 4:
            continue
        rx, ry, rw, rh = rect
        
        try:
            # Muestreo de color 2 píxeles por encima del texto para capturar el fondo real (ej: beige)
            sample_x = int(max(0, min(w - 1, rx + rw / 2)))
            sample_y = int(max(0, min(h - 1, ry - 2)))
            px = image.convert("RGB").getpixel((sample_x, sample_y))
            local_bg = f"#{int(px[0]):02x}{int(px[1]):02x}{int(px[2]):02x}" if isinstance(px, tuple) else bg_color
        except Exception:
            local_bg = bg_color

        # Pintar el rectángulo con el color detectado de la diapositiva
        draw.rectangle([rx, ry, rx + rw, ry + rh], fill=local_bg)

    return cleaned


def _extract_json(text: str) -> dict:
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
