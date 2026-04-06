# Changelog

> Autor: David Bueno Vallejo
> Copyright (c) 2026 David Bueno Vallejo · [davidbuenov.com](https://davidbuenov.com)
> Licensed under the MIT License. See LICENSE for details.

Todos los cambios notables de este proyecto se documentan en este archivo.

El formato sigue [Keep a Changelog](https://keepachangelog.com/es/1.1.0/),
y el proyecto adhiere a [Versionado Semántico](https://semver.org/lang/es/).

---

## [Sin publicar]

> Los cambios en desarrollo aparecerán aquí antes de ser publicados.

### Añadido en Sin publicar

- (Sin cambios aún)

### Cambiado en Sin publicar

- (Sin cambios aún)

---

## [1.0.0] - 2026-04-06

### Añadido en 1.0.0

- Soporte de cámara en la UI del chatbot para capturar foto en vivo y adjuntarla al flujo multimodal.
- Modal de cámara con preview, captura y cierre limpio del stream en frontend.
- Nuevo catálogo de presets orientados a casos reales de uso visual/documental:
  - `ui_ux_review`
  - `dashboard_review`
  - `invoice_ticket_extract`
  - `qa_visual_review`
  - `analizapersona1`
- Modo de razonamiento ON/OFF en cabecera del chat, con inyección automática de `<|think|>` en `system` al enviar.
- Footer de autoría y enlaces sociales (LinkedIn, web y YouTube) en la app.
- Créditos visibles también en la pantalla inicial de configuración (Inicio rápido y Avanzado).
- Nuevo `setup.cmd` como flujo principal de instalación/arranque en Windows.
- Sección de referencia oficial a la model card de Gemma 4 en documentación.
- Reescritura del README con índice, guía detallada de interfaz avanzada y créditos completos del proyecto.

### Cambiado en 1.0.0

- Identidad del proyecto unificada de DBV PDF2Deck a `gemma4-lab` en backend, frontend y documentación.
- Frontend limpiado de handlers inline; todos los eventos DOM pasan a bindings centralizados con `addEventListener`.
- Chips de ejemplo del chat actualizados para casos de uso más potentes y verificables.
- Manejo de `system prompt` refinado para mantener texto limpio en editor/localStorage y aplicar thinking solo en runtime.
- `setup.bat` convertido en wrapper de compatibilidad que delega en `setup.cmd`.
- README actualizado para declarar `setup.cmd` como ruta principal de setup.

### Corregido en 1.0.0

- Coherencia entre bienvenida inicial y versión renderizada tras limpiar chat.
- Visibilidad de créditos en pestañas de configuración (antes solo se mostraban en Avanzado).
- Riesgo de exponer contenido de razonamiento como respuesta final cuando el runtime devuelve solo `reasoning_content`.

### Documentación y mantenimiento en 1.0.0

- Cabeceras de autoría/licencia homogeneizadas en archivos JS, Python, HTML y CSS.
- Normalización de estilo/acentos en documentación técnica y organizativa del proyecto.
