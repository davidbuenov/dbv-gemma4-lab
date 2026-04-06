# dbv-gemma4-lab

Laboratorio local para explorar capacidades multimodales de Gemma 4 Vision (imagen, PDF, cámara y texto) con una interfaz web completa y procesamiento en local.

Desarrollado por [David Bueno Vallejo](https://davidbuenov.com) · Licencia MIT.

Referencia oficial del modelo: [Gemma 4 Model Card](https://ai.google.dev/gemma/docs/core/model_card_4?hl=es-419).

---

## Indice

- [Resumen](#resumen)
- [Casos de uso recomendados](#casos-de-uso-recomendados)
- [Limites reales de esta implementacion](#limites-reales-de-esta-implementacion)
- [Requisitos](#requisitos)
- [Instalacion](#instalacion)
- [Arranque](#arranque)
- [Estructura del proyecto](#estructura-del-proyecto)
- [Configuracion](#configuracion)
- [Interfaz avanzada (guia completa)](#interfaz-avanzada-guia-completa)
- [Catalogo de presets](#catalogo-de-presets)
- [Buenas practicas de uso](#buenas-practicas-de-uso)
- [Problemas comunes](#problemas-comunes)
- [Seguridad y privacidad](#seguridad-y-privacidad)
- [Agradecimientos](#agradecimientos)
- [Autores y creditos](#autores-y-creditos)
- [Licencia](#licencia)

---

## Resumen

- Chat multimodal local con Gemma 4 Vision via llama-server (llama.cpp).
- Adjuntos por fichero, drag and drop, portapapeles y camara.
- Analisis de PDFs por pagina.
- Prompt Studio con presets, modo estricto y revision semantica con Gemma.
- Modo de razonamiento activable en UI (inyecta `<|think|>` en `system`).

## Casos de uso recomendados

Segun la model card de Gemma 4, esta familia destaca en comprension multimodal, OCR, analisis documental, razonamiento y contexto largo. En esta implementacion local encajan especialmente:

- OCR y extraccion estructurada desde capturas, contratos, tickets, facturas y tablas.
- Revision de dashboards, interfaces y evidencia visual de QA.
- Analisis de presentaciones y documentos PDF por pagina.
- Inspeccion rapida desde camara para pruebas de campo.
- Flujos con salida en JSON y confidencias por hallazgo.

## Limites reales de esta implementacion

Gemma 4 soporta mas capacidades a nivel de modelo de las que este laboratorio expone hoy:

- Soportado aqui: texto + imagen, PDF por pagina, camara (foto), presets y `system` prompt.
- Soportado por Gemma 4 pero no cableado aun en esta UI: audio nativo E2B/E4B, video por frames, function calling nativo.
- Dependiente de runtime: el detalle exacto del thinking visible y de algunos canales de salida puede variar segun la version/configuracion de llama.cpp.

---

## Requisitos

| Requisito | Version minima | Notas |
| --- | --- | --- |
| Windows | 10 / 11 | Flujo principal con `.cmd` |
| Python | 3.12 | `py -3.12` en PATH |
| GPU (opcional) | - | Recomendada para inferencia rapida |
| VRAM (con GPU) | >= 6 GB | Para Q4_K_M + mmproj |

---

## Instalacion

### 1. Clonar repositorio

```bat
git clone https://github.com/davidbuenov/dbv-gemma4-lab.git
cd dbv-gemma4-lab
```

### 2. Descargar llama-server (no se versiona en git)

```bat
python backend\download_llama_server.py
```

### 3. Configurar entorno

```bat
copy .env.example .env
```

### 4. Setup inicial

```bat
setup.cmd
```

`setup.bat` se mantiene por compatibilidad y delega en `setup.cmd`.

---

## Arranque

```bat
chatbot\start.bat
```

Para ver logs del proxy:

```bat
chatbot\start.bat --foreground
```

---

## Estructura del proyecto

```text
backend/
  bin/              <- llama-server.exe + DLLs (ignorado en git)
  core/             <- motor Gemma y procesamiento
  providers/        <- proveedores local/cloud
  api/endpoints.py  <- rutas FastAPI
  main.py           <- entrada backend FastAPI

chatbot/
  app.py            <- servidor local UI + proxy a llama-server
  index.html        <- interfaz web
  css/app.css       <- estilos
  js/               <- estado, UI, media, chat, prompt setup
  prompts/presets.json

models/             <- modelos GGUF (ignorado en git)
setup_model.py
setup.cmd
setup.bat
```

---

## Configuracion

| Variable | Descripcion |
| --- | --- |
| `CHATBOT_HOST` / `CHATBOT_PORT` | Host y puerto de la UI/proxy local |
| `LLAMA_HOST` / `LLAMA_PORT` | Host y puerto de llama-server |
| `LLAMA_N_GPU_LAYERS` | Capas en GPU (0 = CPU) |
| `LLAMA_CTX_SIZE` | Contexto de inferencia |
| `LLAMA_FLASH_ATTENTION` | Activacion de flash attention |
| `LLAMA_MODEL_PATH` | Ruta al modelo `.gguf` |
| `LLAMA_MMPROJ_PATH` | Ruta al `mmproj-*.gguf` |

Mas detalle en [.env.example](.env.example).

---

## Interfaz avanzada (guia completa)

Esta seccion documenta en detalle la pantalla de configuracion avanzada y como impacta en la conversacion.

### 1. Selector de perfil

- Permite elegir presets mantenidos en [chatbot/prompts/presets.json](chatbot/prompts/presets.json).
- Al aplicar, se actualiza el `system` prompt activo de la sesion.
- Puede aplicarse con chat ya iniciado sin borrar la conversacion.

### 2. Editor de system prompt

- Caja editable con el prompt efectivo de trabajo.
- Permite partir de preset, modificarlo o crear uno desde cero.
- Incluye soporte para prompt personalizado con nombre, id exportable y descripcion.

### 3. Modo de razonamiento (`<|think|>`)

- Boton global en header: `Razonamiento ON/OFF`.
- Cuando esta en ON, el cliente inyecta `<|think|>` al inicio del mensaje `system` al enviar nuevos turnos.
- El prompt guardado en editor/localStorage se mantiene limpio (sin token), y la inyeccion se hace en tiempo de envio.

### 4. Checklist estructural RCTF

Reglas verificadas automaticamente:

- Rol especializado.
- Contexto multimodal.
- Tarea operativa.
- Formato verificable.
- Manejo de incertidumbre.
- Regla de aclaraciones.

Incluye score, estados y mensajes de validacion.

### 5. Modo estricto

- Si esta activo, bloquea iniciar/aplicar cuando faltan criterios criticos del checklist.
- Ideal para mantener consistencia de prompts en produccion local.

### 6. Revision semantica con Gemma

Panel de apoyo para evaluar calidad del prompt con IA local:

- Vista visual.
- Vista JSON.
- Vista texto.
- Boton para aplicar sugerencias.
- Exportacion de preset mejorado.

### 7. Flujo simple vs avanzado

- Inicio rapido: seleccion y arranque rapido.
- Avanzado: control total de prompt, validacion y mejora IA.
- Ambos comparten el mismo estado de sesion/preset activo.

### 8. Adjuntos y medios

- Imagenes: selector, drag and drop, pegado Ctrl+V.
- PDF: conversion a imagen por pagina y analisis secuencial.
- Camara: captura instantanea y envio como imagen.
- Lightbox para inspeccion de adjuntos.

### 9. Comportamiento de historial

- Se mantiene historial de conversacion por sesion hasta limpiar.
- En PDF multipagina se envia pagina por pagina para robustez en contexto.
- Al cambiar perfil en sesion, el nuevo `system` se aplica a los siguientes turnos.

### 10. Estado de servicio y UX operativa

- Indicador en tiempo real de estado de llama-server.
- Mensajes de error y avisos de latencia para casos largos.
- Boton de cancelar durante inferencia en vuelo.

---

## Catalogo de presets

Presets actuales:

- general
- dpo_rgpd
- extractor_json
- presentaciones
- legal_review
- ui_ux_review
- dashboard_review
- invoice_ticket_extract
- qa_visual_review
- analizapersona1

Fuente unica de presets: [chatbot/prompts/presets.json](chatbot/prompts/presets.json).

---

## Buenas practicas de uso

- Adjunta evidencia visual antes de redactar la instruccion.
- Una tarea principal por turno si buscas salida estable.
- Pide `confidence` en tareas con ambiguedad.
- Para OCR, usa capturas nitidas y encuadre cercano.
- En documentos largos, trabaja por bloques de paginas.
- Valida siempre hallazgos criticos (legal, medico, financiero).

---

## Problemas comunes

| Sintoma | Solucion |
| --- | --- |
| `llama-server` no responde | Revisa rutas en `.env` y prueba `--foreground` |
| HTTP 400 por contexto | Aumenta `LLAMA_CTX_SIZE` |
| Presets no cargan | Valida JSON en `chatbot/prompts/presets.json` |
| Camara no disponible | Permite permisos de navegador; en remoto, usa HTTPS |
| Respuesta lenta | Ajusta `LLAMA_N_GPU_LAYERS` y revisa VRAM |
| Alucinaciones puntuales | Endurece prompt y separa observacion de inferencia |

---

## Seguridad y privacidad

- Flujo local por defecto, sin envio obligatorio a terceros.
- `.env`, `models/*.gguf`, `backend/bin` y `backend/venv` quedan fuera de git.
- Para usos sensibles, aplica minimizacion de datos y revisiones humanas.

---

## Agradecimientos

- [Gemma 4](https://ai.google.dev/gemma/docs/core/model_card_4?hl=es-419) - Familia de modelos multimodales abiertos.
- [llama.cpp](https://github.com/ggerganov/llama.cpp) - Runtime nativo para inferencia local (`llama-server`).
- [FastAPI](https://fastapi.tiangolo.com/) - Framework web asincrono del backend.
- [PyMuPDF](https://pymupdf.readthedocs.io/) - Procesamiento de PDF.
- [python-pptx](https://python-pptx.readthedocs.io/) - Generacion de exportaciones a PowerPoint.
- [PDF.js](https://mozilla.github.io/pdf.js/) - Procesado de PDF en frontend.
- [marked](https://marked.js.org/) - Renderizado Markdown en la UI.

---

## Autores y creditos

### Concebido y dirigido por

#### David Bueno Vallejo

Idea original, vision de producto, decisiones de arquitectura, pruebas y refinamiento de UX.

- [LinkedIn](https://www.linkedin.com/in/davidbueno/)
- [Website](https://davidbuenov.com)
- [YouTube](https://www.youtube.com/@davidbuenov)

### Desarrollo asistido por IA (programacion en pareja)

Este proyecto evoluciona mediante flujo de codificacion asistida por IA con direccion humana de producto y arquitectura.

| Herramienta | Rol en el proyecto |
| --- | --- |
| [Gemma 4 local](https://ai.google.dev/gemma/docs/core/model_card_4?hl=es-419) | Motor principal multimodal para analisis en local. |
| [Google GenAI SDK](https://github.com/googleapis/python-genai) | Soporte opcional cloud/fallback en algunas rutas. |
| GitHub Copilot (GPT Codex) | Implementacion, refactor, depuracion, UI y documentacion. |

> La vision fue humana. El codigo fue una conversacion.

---

## Licencia

MIT · Copyright (c) 2026 [David Bueno Vallejo](https://davidbuenov.com)
