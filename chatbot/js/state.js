// =============================================================================
// gemma4-lab — Estado compartido y constantes globales de la UI
// Copyright (c) 2026 David Bueno Vallejo · https://davidbuenov.com
// Licensed under the MIT License. See LICENSE for details.
// =============================================================================

// Shared state and constants for the chatbot UI.
let history = [];   // [{ role, content }]
let attached = [];  // [{ dataUrl, name }]
let busy = false;
let dragDepth = 0;
let inFlightController = null;
let inFlightTimeoutId = null;
let softNoticeId = null;
let activeSystemPrompt = '';
let activeThinkingEnabled = false;
let activePresetKey = 'general';
let PROMPT_PRESETS = [];
const THINK_TOKEN = '<|think|>';

const PROMPT_PRESETS_URL = 'prompts/presets.json';
const FALLBACK_PRESET = {
  id: 'general',
  name: 'General (asistente multimodal)',
  description: 'Preset de respaldo local.',
  prompt: 'Eres un asistente util. Responde en espanol de forma clara y estructurada.',
  is_default: true,
};

const PDF_MAX_PAGES = 6;
const PDF_TARGET_WIDTH = 1400;
const REQUEST_TIMEOUT_MS = 360000;
const SOFT_NOTICE_MS = 18000;
const STATUS_POLL_MS = 12000;

const WELCOME_HTML = `
  <div class="welcome" id="welcome">
    <em>🔮</em>
    <h2>Gemma 4 Vision</h2>
    <p>Habla con el modelo multimodal local. Adjunta imágenes de diapositivas o
      PDFs para analizarlos por página. Puedes pegar imágenes con Ctrl+V.</p>
    <div class="tips">
      <div class="chip" data-tip="Extrae todo el texto visible, detecta tablas y devuélvelo como JSON válido">OCR + JSON</div>
      <div class="chip" data-tip="Analiza esta pantalla o captura de interfaz: objetivo, jerarquía visual, problemas de UX y mejoras prioritarias">Analizar UI</div>
      <div class="chip" data-tip="Revisa esta diapositiva: mensaje principal, legibilidad, densidad de texto y mejoras de storytelling">Revisar diapositiva</div>
      <div class="chip" data-tip="Identifica campos, importes, fechas y riesgos visibles en este documento y marca confidence por hallazgo">Documento y riesgos</div>
      <div class="chip" data-tip="Describe solo lo que sea visualmente verificable y separa observaciones de inferencias">Observaciones vs inferencias</div>
    </div>
  </div>`;

function esc(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function stripThinkToken(promptText = '') {
  return String(promptText || '').replace(/^\s*<\|think\|>\s*/i, '').trim();
}

function buildEffectiveSystemPrompt(promptText = activeSystemPrompt) {
  const cleanPrompt = stripThinkToken(promptText);
  if (!cleanPrompt) return '';
  return activeThinkingEnabled ? `${THINK_TOKEN}\n${cleanPrompt}` : cleanPrompt;
}

function applySystemPromptToHistory(promptText, preserveConversation = true) {
  const nextPrompt = buildEffectiveSystemPrompt(promptText);
  const conversationOnly = history.filter(msg => msg.role !== 'system');

  if (!nextPrompt) {
    history = preserveConversation ? conversationOnly : [];
    return;
  }

  history = preserveConversation
    ? [{ role: 'system', content: nextPrompt }, ...conversationOnly]
    : [{ role: 'system', content: nextPrompt }];
}
