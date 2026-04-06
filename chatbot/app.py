#!/usr/bin/env python3
# =============================================================================
# gemma4-lab — Servidor local del chatbot y proxy a llama-server
# Copyright (c) 2026 David Bueno Vallejo · https://davidbuenov.com
# Licensed under the MIT License. See LICENSE for details.
# =============================================================================

"""
Gemma 4 Vision local chatbot proxy.

- Sirve la UI web en localhost.
- Proxy /chat hacia llama-server para evitar CORS.
- Arranca llama-server si no existe uno activo.
- Lee configuracion desde .env (con defaults sensatos).
"""

from __future__ import annotations

import atexit
import http.server
import json
import os
import re
import subprocess
import threading
import time
import urllib.error
import urllib.request
import uuid
import webbrowser
from dataclasses import dataclass
from pathlib import Path

# Paths base del proyecto
CHATBOT_DIR = Path(__file__).parent
ROOT_DIR = CHATBOT_DIR.parent
ENV_FILE = ROOT_DIR / ".env"

# Referencia al proceso de llama-server cuando lo inicia este script.
_server_process: subprocess.Popen | None = None


@dataclass(frozen=True)
class AppConfig:
    """Configuracion central del chatbot y llama-server."""

    chatbot_host: str
    chatbot_port: int
    open_browser: bool
    open_browser_delay_sec: float

    llama_host: str
    llama_port: int
    llama_chat_path: str
    llama_health_path: str
    llama_start_timeout_sec: int
    llama_request_timeout_sec: int
    lint_max_tokens: int
    lint_temperature: float

    llama_exe_path: Path
    model_path: Path
    mmproj_path: Path
    llama_ctx_size: int
    llama_n_gpu_layers: int
    llama_flash_attention: bool

    system_prompt_file: str
    system_prompt_inline: str

    @property
    def llama_chat_url(self) -> str:
        return f"http://{self.llama_host}:{self.llama_port}{self.llama_chat_path}"

    @property
    def llama_health_url(self) -> str:
        return f"http://{self.llama_host}:{self.llama_port}{self.llama_health_path}"

    @property
    def ui_url(self) -> str:
        return f"http://{self.chatbot_host}:{self.chatbot_port}"


def _load_dotenv(env_path: Path) -> dict[str, str]:
    """Carga .env sin dependencias externas."""
    values: dict[str, str] = {}
    if not env_path.exists():
        return values

    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue

        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip()
        if value.startswith('"') and value.endswith('"') and len(value) >= 2:
            value = value[1:-1]
        values[key] = value

    return values


def _env_value(env: dict[str, str], key: str, default: str) -> str:
    """Prioriza .env sobre variables de entorno del sistema."""
    val = env.get(key)
    if val is not None and val != "":
        return val
    os_val = os.getenv(key)
    if os_val is not None and os_val != "":
        return os_val
    return default


def _as_int(raw: str, default: int) -> int:
    try:
        return int(raw)
    except Exception:
        return default


def _as_float(raw: str, default: float) -> float:
    try:
        return float(raw)
    except Exception:
        return default


def _as_bool(raw: str, default: bool) -> bool:
    val = (raw or "").strip().lower()
    if val in {"1", "true", "yes", "on", "si"}:
        return True
    if val in {"0", "false", "no", "off"}:
        return False
    return default


def _resolve_path(raw: str, fallback: Path) -> Path:
    if not raw:
        return fallback
    p = Path(raw)
    if not p.is_absolute():
        p = ROOT_DIR / p
    return p


def _normalize_http_path(path_value: str, fallback: str) -> str:
    if not path_value:
        return fallback
    return path_value if path_value.startswith("/") else f"/{path_value}"


def load_config() -> AppConfig:
    """Construye configuracion combinando defaults y .env."""
    env = _load_dotenv(ENV_FILE)

    chatbot_host = _env_value(env, "CHATBOT_HOST", "127.0.0.1")
    chatbot_port = _as_int(_env_value(env, "CHATBOT_PORT", "8888"), 8888)
    open_browser = _as_bool(_env_value(env, "CHATBOT_OPEN_BROWSER", "true"), True)
    open_browser_delay_sec = _as_float(_env_value(env, "CHATBOT_OPEN_BROWSER_DELAY_SEC", "0.8"), 0.8)

    llama_host = _env_value(env, "LLAMA_HOST", "127.0.0.1")
    llama_port = _as_int(_env_value(env, "LLAMA_PORT", "8080"), 8080)
    llama_chat_path = _normalize_http_path(_env_value(env, "LLAMA_CHAT_PATH", "/v1/chat/completions"), "/v1/chat/completions")
    llama_health_path = _normalize_http_path(_env_value(env, "LLAMA_HEALTH_PATH", "/health"), "/health")
    llama_start_timeout_sec = _as_int(_env_value(env, "LLAMA_START_TIMEOUT_SEC", "30"), 30)
    llama_request_timeout_sec = _as_int(_env_value(env, "LLAMA_REQUEST_TIMEOUT_SEC", "360"), 360)
    lint_max_tokens = _as_int(_env_value(env, "LLAMA_LINT_MAX_TOKENS", "1200"), 1200)
    lint_temperature = _as_float(_env_value(env, "LLAMA_LINT_TEMPERATURE", "0.2"), 0.2)

    default_llama_exe = ROOT_DIR / "backend" / "bin" / "llama-server.exe"
    default_model = ROOT_DIR / "models" / "gemma-4-E2B-it-Q4_K_M.gguf"
    default_mmproj = ROOT_DIR / "models" / "mmproj-F16.gguf"

    llama_exe_path = _resolve_path(_env_value(env, "LLAMA_SERVER_EXE", str(default_llama_exe)), default_llama_exe)
    model_path = _resolve_path(_env_value(env, "LLAMA_MODEL_PATH", str(default_model)), default_model)
    mmproj_path = _resolve_path(_env_value(env, "LLAMA_MMPROJ_PATH", str(default_mmproj)), default_mmproj)

    llama_ctx_size = _as_int(_env_value(env, "LLAMA_CTX_SIZE", "32768"), 32768)
    llama_n_gpu_layers = _as_int(_env_value(env, "LLAMA_N_GPU_LAYERS", "99"), 99)
    llama_flash_attention = _as_bool(_env_value(env, "LLAMA_FLASH_ATTENTION", "true"), True)

    system_prompt_file = _env_value(env, "CHATBOT_SYSTEM_PROMPT_FILE", "")
    system_prompt_inline = _env_value(env, "CHATBOT_SYSTEM_PROMPT", "")

    return AppConfig(
        chatbot_host=chatbot_host,
        chatbot_port=chatbot_port,
        open_browser=open_browser,
        open_browser_delay_sec=open_browser_delay_sec,
        llama_host=llama_host,
        llama_port=llama_port,
        llama_chat_path=llama_chat_path,
        llama_health_path=llama_health_path,
        llama_start_timeout_sec=llama_start_timeout_sec,
        llama_request_timeout_sec=llama_request_timeout_sec,
        lint_max_tokens=lint_max_tokens,
        lint_temperature=lint_temperature,
        llama_exe_path=llama_exe_path,
        model_path=model_path,
        mmproj_path=mmproj_path,
        llama_ctx_size=llama_ctx_size,
        llama_n_gpu_layers=llama_n_gpu_layers,
        llama_flash_attention=llama_flash_attention,
        system_prompt_file=system_prompt_file,
        system_prompt_inline=system_prompt_inline,
    )


CONFIG = load_config()


def _get_system_prompt() -> str:
    """
    Obtiene prompt de sistema con prioridad:
    1) CHATBOT_SYSTEM_PROMPT_FILE
    2) CHATBOT_SYSTEM_PROMPT
    """
    if CONFIG.system_prompt_file:
        prompt_path = _resolve_path(CONFIG.system_prompt_file, ROOT_DIR / "chatbot" / "system_prompt.txt")
        if prompt_path.exists():
            text = prompt_path.read_text(encoding="utf-8").strip()
            if text:
                return text

    if CONFIG.system_prompt_inline:
        return CONFIG.system_prompt_inline.replace("\\n", "\n").strip()

    return ""


def _cleanup_server() -> None:
    """Termina llama-server al cerrar el chatbot (si fue lanzado aqui)."""
    global _server_process
    if _server_process is not None:
        _server_process.terminate()
        try:
            _server_process.wait(timeout=3)
        except subprocess.TimeoutExpired:
            _server_process.kill()
        _server_process = None


atexit.register(_cleanup_server)


def _llama_alive() -> bool:
    """Comprueba si llama-server ya responde en el endpoint de health."""
    try:
        with urllib.request.urlopen(CONFIG.llama_health_url, timeout=1):
            return True
    except urllib.error.HTTPError:
        # Si responde con HTTP error, sigue habiendo servidor escuchando.
        return True
    except Exception:
        return False


def _drain_pipe(proc: subprocess.Popen) -> None:
    """Drena stdout para evitar bloquear el proceso por buffer lleno en Windows."""
    if proc.stdout:
        for _ in proc.stdout:
            pass


def ensure_llama_server() -> None:
    """Arranca llama-server en segundo plano si no esta ya activo."""
    global _server_process

    if _llama_alive():
        print(f"[CHATBOT] llama-server ya esta en :{CONFIG.llama_port} (iniciado externamente).")
        return

    if not CONFIG.llama_exe_path.exists():
        print(f"[ERROR] No se encontro {CONFIG.llama_exe_path}")
        print("        Ejecuta 'python backend/download_llama_server.py' primero.")
        return

    if not CONFIG.model_path.exists() or not CONFIG.mmproj_path.exists():
        print("[ERROR] Modelo GGUF o MMPROJ no encontrados.")
        print(f"        model:  {CONFIG.model_path}")
        print(f"        mmproj: {CONFIG.mmproj_path}")
        return

    cmd = [
        str(CONFIG.llama_exe_path),
        "-m", str(CONFIG.model_path),
        "--mmproj", str(CONFIG.mmproj_path),
        "--port", str(CONFIG.llama_port),
        "-c", str(CONFIG.llama_ctx_size),
        "--n-gpu-layers", str(CONFIG.llama_n_gpu_layers),
    ]
    if CONFIG.llama_flash_attention:
        cmd.extend(["-fa", "on"])

    print("[CHATBOT] Arrancando llama-server en segundo plano...")
    _server_process = subprocess.Popen(
        cmd,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
    )
    threading.Thread(target=_drain_pipe, args=(_server_process,), daemon=True).start()

    for i in range(CONFIG.llama_start_timeout_sec):
        if _server_process.poll() is not None:
            print(f"[ERROR] llama-server murio (codigo {_server_process.returncode}).")
            print("        Posibles causas: VRAM insuficiente, modelo corrupto, puerto ocupado.")
            return
        if _llama_alive():
            print(f"[CHATBOT] llama-server listo en {i + 1}s")
            return
        time.sleep(1)

    print(f"[AVISO] llama-server tardo mas de {CONFIG.llama_start_timeout_sec}s en responder.")


class ChatbotHandler(http.server.SimpleHTTPRequestHandler):
    """Servidor HTTP de UI y proxy para /chat."""

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(CHATBOT_DIR), **kwargs)

    def do_OPTIONS(self) -> None:
        self.send_response(200)
        self._add_cors()
        self.end_headers()

    def do_GET(self) -> None:
        if self.path == "/status":
            self._handle_status()
        else:
            super().do_GET()

    def do_POST(self) -> None:
        if self.path == "/chat":
            self._handle_chat()
        elif self.path == "/prompt-lint":
            self._handle_prompt_lint()
        else:
            self.send_response(404)
            self.end_headers()

    def _add_cors(self) -> None:
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")

    def end_headers(self) -> None:
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
        self.send_header("Pragma", "no-cache")
        self.send_header("Expires", "0")
        super().end_headers()

    def _handle_status(self) -> None:
        status = {"llama_server": "online" if _llama_alive() else "offline"}

        body = json.dumps(status).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self._add_cors()
        self.end_headers()
        self.wfile.write(body)

    def _handle_chat(self) -> None:
        length = int(self.headers.get("Content-Length", 0))
        body = self.rfile.read(length)
        request_id = str(uuid.uuid4())[:8]
        started = time.perf_counter()

        try:
            payload = json.loads(body.decode("utf-8", errors="replace"))
            messages = payload.get("messages", [])

            ui_system_prompt = ""
            for msg in messages:
                if isinstance(msg, dict) and msg.get("role") == "system":
                    ui_system_prompt = str(msg.get("content", "")).strip()
                    if ui_system_prompt:
                        break

            system_prompt = ui_system_prompt or _get_system_prompt()
            has_system = any(isinstance(msg, dict) and msg.get("role") == "system" for msg in messages)
            if system_prompt and not has_system:
                payload["messages"] = [{"role": "system", "content": system_prompt}] + messages
                messages = payload["messages"]
                body = json.dumps(payload, ensure_ascii=False).encode("utf-8")

            image_count = 0
            for msg in messages:
                content = msg.get("content") if isinstance(msg, dict) else None
                if isinstance(content, list):
                    for part in content:
                        if isinstance(part, dict) and part.get("type") == "image_url":
                            image_count += 1

            print(f"[PROXY][{request_id}] /chat recibido: bytes={length}, messages={len(messages)}, images={image_count}")
        except Exception:
            print(f"[PROXY][{request_id}] /chat recibido: bytes={length} (payload no parseable)")

        try:
            req = urllib.request.Request(
                CONFIG.llama_chat_url,
                data=body,
                headers={"Content-Type": "application/json"},
            )
            with urllib.request.urlopen(req, timeout=CONFIG.llama_request_timeout_sec) as res:
                resp_body = res.read()

            elapsed = time.perf_counter() - started
            print(f"[PROXY][{request_id}] /chat OK en {elapsed:.1f}s")

            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self._add_cors()
            self.end_headers()
            self.wfile.write(resp_body)

        except urllib.error.HTTPError as exc:
            try:
                err_body = exc.read().decode(errors="replace")
            except Exception:
                err_body = "(sin cuerpo)"

            elapsed = time.perf_counter() - started
            print(f"[PROXY][{request_id}][ERROR] llama-server devolvio HTTP {exc.code} en {elapsed:.1f}s: {err_body[:400]}")

            msg = json.dumps(
                {
                    "error": f"llama-server devolvio HTTP {exc.code} {exc.reason}",
                    "detail": err_body[:800],
                }
            ).encode()
            self.send_response(exc.code)
            self.send_header("Content-Type", "application/json")
            self._add_cors()
            self.end_headers()
            self.wfile.write(msg)

        except urllib.error.URLError as exc:
            reason = getattr(exc, "reason", str(exc))
            elapsed = time.perf_counter() - started
            print(f"[PROXY][{request_id}][ERROR] No se pudo conectar con llama-server en {elapsed:.1f}s: {reason}")

            msg = json.dumps(
                {
                    "error": f"No se pudo conectar con llama-server en :{CONFIG.llama_port} - {reason}",
                    "detail": "El servidor puede estar arrancando todavia. Espera unos segundos y reintenta.",
                }
            ).encode()
            self.send_response(502)
            self.send_header("Content-Type", "application/json")
            self._add_cors()
            self.end_headers()
            self.wfile.write(msg)

        except Exception as exc:
            elapsed = time.perf_counter() - started
            print(f"[PROXY][{request_id}][ERROR] Excepcion inesperada en {elapsed:.1f}s: {exc}")
            msg = json.dumps({"error": str(exc)}).encode()
            self.send_response(500)
            self.send_header("Content-Type", "application/json")
            self._add_cors()
            self.end_headers()
            self.wfile.write(msg)

    @staticmethod
    def _repair_json_strings(text: str) -> str:
        """
        Escapa caracteres de control literales dentro de valores de cadena JSON.
        Gemma a veces emite newlines/tabs reales dentro de strings JSON, lo que
        produce JSON invalido. Este metodo lo corrige sin tocar el resto.
        """
        result: list[str] = []
        in_string = False
        i = 0
        while i < len(text):
            c = text[i]
            if in_string:
                if c == "\\" and i + 1 < len(text):
                    # Secuencia de escape ya existente — conservar ambos chars.
                    result.append(c)
                    result.append(text[i + 1])
                    i += 2
                    continue
                elif c == '"':
                    in_string = False
                    result.append(c)
                elif c == "\n":
                    result.append("\\n")
                elif c == "\r":
                    result.append("\\r")
                elif c == "\t":
                    result.append("\\t")
                else:
                    result.append(c)
            else:
                if c == '"':
                    in_string = True
                result.append(c)
            i += 1
        return "".join(result)

    def _extract_json_object(self, raw_text: str) -> dict | None:
        """
        Intenta extraer el primer objeto JSON de un texto libre.
        Soporta respuestas envueltas en markdown con bloques ```json.
        Incluye reparacion de newlines literales en strings (fallo comun de
        modelos como Gemma al generar revised_prompt multilinea).
        """
        if not raw_text:
            return None

        stripped = raw_text.strip()
        if stripped.startswith("```"):
            # Extrae contenido del primer bloque de codigo.
            match = re.search(r"```(?:json)?\s*(.*?)\s*```", stripped, flags=re.DOTALL | re.IGNORECASE)
            if match:
                stripped = match.group(1).strip()

        # Intento directo
        try:
            parsed = json.loads(stripped)
            return parsed if isinstance(parsed, dict) else None
        except Exception:
            pass

        # Intento con reparacion de control chars en strings.
        try:
            parsed = json.loads(self._repair_json_strings(stripped))
            return parsed if isinstance(parsed, dict) else None
        except Exception:
            pass

        # Fallback: buscar primer objeto JSON balanceado.
        start = stripped.find("{")
        end = stripped.rfind("}")
        if start == -1 or end == -1 or end <= start:
            return None

        candidate = stripped[start : end + 1]
        try:
            parsed = json.loads(candidate)
            return parsed if isinstance(parsed, dict) else None
        except Exception:
            pass

        # Fallback con reparacion sobre el candidato recortado.
        try:
            parsed = json.loads(self._repair_json_strings(candidate))
            return parsed if isinstance(parsed, dict) else None
        except Exception:
            return None

    def _handle_prompt_lint(self) -> None:
        """Evalua semanticamente un system prompt usando Gemma local."""
        request_id = str(uuid.uuid4())[:8]
        started = time.perf_counter()

        try:
            length = int(self.headers.get("Content-Length", 0))
            body = self.rfile.read(length)
            payload = json.loads(body.decode("utf-8", errors="replace"))
            prompt = str(payload.get("prompt", "")).strip()
            mode = str(payload.get("mode", "review")).strip().lower() or "review"
            requested_max_tokens = _as_int(str(payload.get("max_tokens", "")), CONFIG.lint_max_tokens)
            lint_max_tokens = max(512, min(8192, requested_max_tokens))

            if not prompt:
                msg = json.dumps({"error": "prompt vacio"}).encode("utf-8")
                self.send_response(400)
                self.send_header("Content-Type", "application/json")
                self._add_cors()
                self.end_headers()
                self.wfile.write(msg)
                return

            if mode == "expand":
                lint_system = (
                    "Eres un arquitecto de system prompts para modelos multimodales. "
                    "Convierte ideas breves o prompts incompletos en prompts robustos tipo RCTF. "
                    "Responde solo JSON valido."
                )
                lint_user = (
                    "Convierte la siguiente idea o borrador en un system prompt profesional y completo. "
                    "Devuelve un JSON con esta estructura exacta:\n"
                    "{\n"
                    "  \"score\": <0-100>,\n"
                    "  \"verdict\": \"pass|warn|fail\",\n"
                    "  \"converged\": <true|false>,\n"
                    "  \"strengths\": [\"...\"],\n"
                    "  \"issues\": [\"...\"],\n"
                    "  \"improvements\": [\"...\"],\n"
                    "  \"revised_prompt\": \"...\"\n"
                    "}\n\n"
                    "Reglas:\n"
                    "- revised_prompt debe ser completo, utilizable y estar en español.\n"
                    "- Estructura revised_prompt con Rol, Contexto, Tarea y Formato cuando tenga sentido.\n"
                    "- Incluye manejo de incertidumbre, aclaraciones y salidas verificables si procede.\n"
                    "- Si la idea es muy breve (ej.: 'experto en marketing'), expándela con supuestos prudentes sin inventar datos del usuario.\n"
                    "- No pongas markdown ni texto fuera del JSON.\n"
                    "- Si el borrador ya es excelente, puedes marcar converged=true y mantener revised_prompt casi igual.\n\n"
                    "Prioriza completar revised_prompt sin truncarlo, aunque simplifiques strengths/issues.\n\n"
                    f"IDEA O PROMPT BASE:\n{prompt}"
                )
            else:
                lint_system = (
                    "Eres un auditor de system prompts para modelos multimodales. "
                    "Analiza calidad, riesgos y claridad operativa. "
                    "Responde solo JSON valido."
                )
                lint_user = (
                    "Evalua el siguiente system prompt y devuelve un JSON con esta estructura exacta:\n"
                    "{\n"
                    "  \"score\": <0-100>,\n"
                    "  \"verdict\": \"pass|warn|fail\",\n"
                    "  \"converged\": <true|false>,\n"
                    "  \"strengths\": [\"...\"],\n"
                    "  \"issues\": [\"...\"],\n"
                    "  \"improvements\": [\"...\"],\n"
                    "  \"revised_prompt\": \"...\"\n"
                    "}\n\n"
                    "Reglas: no inventes, no pongas markdown, no texto fuera del JSON.\n"
                    "Criterio de convergencia: si score >= 92 y no hay issues criticos, devuelve converged=true, improvements=[] y revised_prompt igual al prompt original.\n"
                    "No fuerces cambios cosmeticos cuando el prompt ya es robusto.\n\n"
                    "Prioriza completar revised_prompt sin truncarlo, aunque simplifiques strengths/issues.\n\n"
                    f"PROMPT A EVALUAR:\n{prompt}"
                )

            lint_payload = {
                "messages": [
                    {"role": "system", "content": lint_system},
                    {"role": "user", "content": lint_user},
                ],
                "temperature": CONFIG.lint_temperature,
                "max_tokens": lint_max_tokens,
            }

            req = urllib.request.Request(
                CONFIG.llama_chat_url,
                data=json.dumps(lint_payload, ensure_ascii=False).encode("utf-8"),
                headers={"Content-Type": "application/json"},
            )
            with urllib.request.urlopen(req, timeout=CONFIG.llama_request_timeout_sec) as res:
                resp_body = res.read()

            parsed = json.loads(resp_body.decode("utf-8", errors="replace"))
            choice = (parsed.get("choices") or [{}])[0]
            message = choice.get("message") or {}
            analysis_text = str(message.get("content") or message.get("reasoning_content") or "").strip()
            analysis_json = self._extract_json_object(analysis_text)

            elapsed = time.perf_counter() - started
            print(f"[PROXY][{request_id}] /prompt-lint OK en {elapsed:.1f}s")

            out = {
                "analysis_text": analysis_text,
                "analysis_json": analysis_json,
                "elapsed_sec": elapsed,
            }
            body_out = json.dumps(out, ensure_ascii=False).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self._add_cors()
            self.end_headers()
            self.wfile.write(body_out)

        except urllib.error.HTTPError as exc:
            try:
                err_body = exc.read().decode(errors="replace")
            except Exception:
                err_body = "(sin cuerpo)"
            elapsed = time.perf_counter() - started
            print(f"[PROXY][{request_id}][ERROR] /prompt-lint HTTP {exc.code} en {elapsed:.1f}s: {err_body[:300]}")
            msg = json.dumps({"error": f"llama-server devolvio HTTP {exc.code}", "detail": err_body[:800]}).encode("utf-8")
            self.send_response(exc.code)
            self.send_header("Content-Type", "application/json")
            self._add_cors()
            self.end_headers()
            self.wfile.write(msg)

        except Exception as exc:
            elapsed = time.perf_counter() - started
            print(f"[PROXY][{request_id}][ERROR] /prompt-lint excepcion en {elapsed:.1f}s: {exc}")
            msg = json.dumps({"error": str(exc)}).encode("utf-8")
            self.send_response(500)
            self.send_header("Content-Type", "application/json")
            self._add_cors()
            self.end_headers()
            self.wfile.write(msg)

    def log_message(self, format: str, *args: object) -> None:  # noqa: A002
        code = str(args[1]) if len(args) > 1 else ""
        if code not in ("200", "304"):
            super().log_message(format, *args)


def main() -> None:
    print("-" * 56)
    print("  Gemma 4 Vision - Chatbot local")
    print("-" * 56)

    ensure_llama_server()

    system_prompt = _get_system_prompt()
    if system_prompt:
        print("[CHATBOT] Prompt de sistema activo desde .env (fallback para UI)")
    else:
        print("[CHATBOT] Prompt de sistema no configurado en .env")

    server = http.server.ThreadingHTTPServer((CONFIG.chatbot_host, CONFIG.chatbot_port), ChatbotHandler)

    print(f"  UI:           {CONFIG.ui_url}")
    print(f"  llama-server: {CONFIG.llama_chat_url}")
    print("  Ctrl+C para parar")
    print("-" * 56)

    if CONFIG.open_browser:
        threading.Timer(CONFIG.open_browser_delay_sec, lambda: webbrowser.open(CONFIG.ui_url)).start()

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n[Chatbot] Parado.")


if __name__ == "__main__":
    main()
