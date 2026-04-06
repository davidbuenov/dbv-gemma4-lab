# Contributing

Gracias por contribuir a Gemma 4 Vision Lab.

## Flujo recomendado

1. Crea una rama por cambio.
2. Haz cambios pequenos y enfocados.
3. Verifica que no rompes UI ni proxy local.
4. Abre PR con contexto claro.

## Convenciones

- Mantener separacion de responsabilidades:
  - UI en [chatbot/index.html](chatbot/index.html)
  - estilos en [chatbot/css/app.css](chatbot/css/app.css)
  - logica JS modular en [chatbot/js](chatbot/js)
  - backend proxy en [chatbot/app.py](chatbot/app.py)
- Evitar hardcodear configuraciones: usar [.env](.env) y [.env.example](.env.example).
- Presets de prompt solo en [chatbot/prompts/presets.json](chatbot/prompts/presets.json).

## Checklist para PR

- [ ] Cambios documentados en README si aplica.
- [ ] Sin secretos ni tokens en commits.
- [ ] Sin binarios/modelos pesados en Git.
- [ ] Validacion basica de errores en archivos editados.

## Reporte de issues

Usa las plantillas en [.github/ISSUE_TEMPLATE](.github/ISSUE_TEMPLATE).
