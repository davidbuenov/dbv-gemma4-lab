// =============================================================================
// gemma4-lab — Configuracion de perfiles de prompt y asistente de mejora IA
// Copyright (c) 2026 David Bueno Vallejo · https://davidbuenov.com
// Licensed under the MIT License. See LICENSE for details.
// =============================================================================

const CHECK_RULES = [
  {
    id: 'role',
    weight: 16,
    critical: true,
    evaluate: text => {
      const hasRole = /\brol\b|\beres\b|especialista|experto/.test(text);
      return {
        status: hasRole ? 'ok' : 'error',
        reason: hasRole ? 'Rol detectado.' : 'Falta un rol explicito y especializado.',
      };
    },
  },
  {
    id: 'context',
    weight: 16,
    critical: true,
    evaluate: text => {
      const hasContext = /\bcontexto\b/.test(text);
      const mentionsMulti = /(imagen|pdf|multimodal|evidencia|pagina)/.test(text);
      if (!hasContext) {
        return { status: 'error', reason: 'Falta seccion de contexto.' };
      }
      if (!mentionsMulti) {
        return { status: 'warn', reason: 'Hay contexto, pero no queda claro el uso multimodal.' };
      }
      return { status: 'ok', reason: 'Contexto multimodal definido.' };
    },
  },
  {
    id: 'task',
    weight: 16,
    critical: true,
    evaluate: text => {
      const hasTask = /\btarea\b|\bobjetivo\b/.test(text);
      const hasOperationalVerbs = /(analiza|extrae|valida|resume|clasifica|prioriza|pasos)/.test(text);
      if (!hasTask) {
        return { status: 'error', reason: 'Falta la tarea/objetivo principal.' };
      }
      if (!hasOperationalVerbs) {
        return { status: 'warn', reason: 'La tarea existe, pero no define pasos operativos.' };
      }
      return { status: 'ok', reason: 'Tarea operativa detectada.' };
    },
  },
  {
    id: 'format',
    weight: 18,
    critical: true,
    evaluate: text => {
      const hasFormat = /\bformato\b|json|tabla|schema|estructura|secciones/.test(text);
      const hasConcreteShape = /\{|\}|\"[a-z_]+\"\s*:|columnas|campos|1\)|2\)|3\)/.test(text);
      if (!hasFormat) {
        return { status: 'error', reason: 'Falta contrato de salida verificable.' };
      }
      if (!hasConcreteShape) {
        return { status: 'warn', reason: 'Hay formato, pero sin esquema/estructura concreta.' };
      }
      return { status: 'ok', reason: 'Formato verificable definido.' };
    },
  },
  {
    id: 'uncertainty',
    weight: 18,
    critical: true,
    evaluate: text => {
      const hasUncertainty = /incertidumbre|confidence|confianza|evidencia insuficiente|baja/.test(text);
      const avoidsHallucination = /no invent|no asumir|no asumas/.test(text);
      if (!hasUncertainty) {
        return { status: 'error', reason: 'Falta manejo de incertidumbre/confidence.' };
      }
      if (!avoidsHallucination) {
        return { status: 'warn', reason: 'Sugiere incertidumbre, pero no explicita no inventar/asumir.' };
      }
      return { status: 'ok', reason: 'Reglas de incertidumbre bien definidas.' };
    },
  },
  {
    id: 'clarify',
    weight: 16,
    critical: false,
    evaluate: text => {
      const hasClarify = /aclaraciones|pregunta|si falta contexto|pide contexto|antes de concluir/.test(text);
      return {
        status: hasClarify ? 'ok' : 'warn',
        reason: hasClarify
          ? 'Incluye regla de pedir aclaraciones.'
          : 'No define como pedir aclaraciones cuando falta contexto.',
      };
    },
  },
];

let latestAiReview = null;
let activeAiTab = 'visual';
const LINT_UI_MAX_TOKENS = 2800;
const CUSTOM_PRESET_ID = '__custom__';
const CUSTOM_PRESET = {
  id: CUSTOM_PRESET_ID,
  name: 'Nuevo prompt personalizado',
  description: 'Empieza desde cero o escribe una idea breve y usa Gemma para convertirla en un prompt robusto.',
  prompt: '',
};
let customPresetMeta = {
  name: 'Prompt personalizado',
  id: 'prompt_personalizado',
  description: 'Preset personalizado creado en el editor.',
};
let customIdManuallyEdited = false;

function getPresetById(id) {
  return PROMPT_PRESETS.find(p => p.id === id) || null;
}

function getDefaultPreset() {
  return PROMPT_PRESETS.find(p => p.is_default) || PROMPT_PRESETS[0] || FALLBACK_PRESET;
}

function getPresetMeta(id) {
  if (id === CUSTOM_PRESET_ID) {
    return {
      ...CUSTOM_PRESET,
      name: customPresetMeta.name || CUSTOM_PRESET.name,
      description: customPresetMeta.description || CUSTOM_PRESET.description,
      export_id: customPresetMeta.id || 'prompt_personalizado',
    };
  }
  return getPresetById(id) || getDefaultPreset();
}

function buildCustomPresetDefaults(seed = '') {
  const suffix = Date.now().toString().slice(-6);
  const normalizedSeed = slugifyPresetId(seed);
  const exportId = normalizedSeed || `prompt_personalizado_${suffix}`;
  const prettyName = seed.trim() || `Prompt personalizado ${suffix}`;
  return {
    name: prettyName,
    id: exportId,
    description: 'Preset personalizado creado en el editor.',
  };
}

function getAutoExportId(name = '') {
  const slug = slugifyPresetId(name);
  return slug || 'prompt_personalizado';
}

function loadCustomPresetMeta() {
  const savedName = localStorage.getItem('gemma4_custom_prompt_name');
  const savedId = localStorage.getItem('gemma4_custom_prompt_id');
  const savedDescription = localStorage.getItem('gemma4_custom_prompt_description');
  customIdManuallyEdited = localStorage.getItem('gemma4_custom_prompt_id_manual') === '1';
  customPresetMeta = {
    name: (savedName || '').trim() || buildCustomPresetDefaults().name,
    id: (savedId || '').trim() || buildCustomPresetDefaults().id,
    description: (savedDescription || '').trim() || 'Preset personalizado creado en el editor.',
  };
}

function saveCustomPresetMeta() {
  localStorage.setItem('gemma4_custom_prompt_name', customPresetMeta.name || 'Prompt personalizado');
  localStorage.setItem('gemma4_custom_prompt_id', customPresetMeta.id || 'prompt_personalizado');
  localStorage.setItem('gemma4_custom_prompt_description', customPresetMeta.description || 'Preset personalizado creado en el editor.');
  localStorage.setItem('gemma4_custom_prompt_id_manual', customIdManuallyEdited ? '1' : '0');
}

function syncCustomMetaInputs() {
  const nameEl = document.getElementById('custom-prompt-name');
  const idEl = document.getElementById('custom-prompt-id');
  const descEl = document.getElementById('custom-prompt-description');
  if (nameEl) nameEl.value = customPresetMeta.name || '';
  if (idEl) idEl.value = customPresetMeta.id || '';
  if (descEl) descEl.value = customPresetMeta.description || '';
}

function updateCustomPromptMetaVisibility() {
  const box = document.getElementById('custom-prompt-meta');
  if (!box) return;
  box.classList.toggle('visible', activePresetKey === CUSTOM_PRESET_ID);
}

function onCustomMetaChange() {
  const nameEl = document.getElementById('custom-prompt-name');
  const idEl = document.getElementById('custom-prompt-id');
  const descEl = document.getElementById('custom-prompt-description');
  const rawName = (nameEl?.value || '').trim();
  const rawId = (idEl?.value || '').trim();
  const autoId = getAutoExportId(rawName || buildCustomPresetDefaults().name);
  const normalizedTypedId = slugifyPresetId(rawId);

  customPresetMeta.name = rawName || buildCustomPresetDefaults().name;
  customIdManuallyEdited = Boolean(normalizedTypedId) && normalizedTypedId !== autoId;
  customPresetMeta.id = customIdManuallyEdited ? normalizedTypedId : autoId;
  customPresetMeta.description = (descEl?.value || '').trim() || 'Preset personalizado creado en el editor.';

  if (idEl) idEl.value = customPresetMeta.id;
  if (nameEl && !nameEl.value.trim()) nameEl.value = customPresetMeta.name;
  if (descEl && !descEl.value.trim()) descEl.value = customPresetMeta.description;

  saveCustomPresetMeta();
  updatePresetDescription();
  syncSimpleCustomEditor();
}

function promoteCurrentPromptToCustom(seedName = '') {
  if (activePresetKey !== CUSTOM_PRESET_ID) {
    const defaults = buildCustomPresetDefaults(seedName);
    customPresetMeta = {
      name: seedName.trim() || defaults.name,
      id: defaults.id,
      description: 'Preset personalizado creado en el editor.',
    };
    customIdManuallyEdited = false;
    activePresetKey = CUSTOM_PRESET_ID;
    const presetSelect = document.getElementById('prompt-preset');
    if (presetSelect) presetSelect.value = CUSTOM_PRESET_ID;
  }

  syncCustomMetaInputs();
  updateCustomPromptMetaVisibility();
  saveCustomPresetMeta();
  updatePresetDescription();
}

function sanitizePresets(rawPresets) {
  if (!Array.isArray(rawPresets) || !rawPresets.length) {
    return [FALLBACK_PRESET];
  }

  return rawPresets
    .map(p => ({
      id: String(p?.id || '').trim(),
      name: String(p?.name || '').trim(),
      description: String(p?.description || '').trim(),
      prompt: String(p?.prompt || '').trim(),
      is_default: Boolean(p?.is_default),
    }))
    .filter(p => p.id && p.name && p.prompt);
}

async function loadPromptPresets() {
  try {
    const res = await fetch(PROMPT_PRESETS_URL, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const payload = await res.json();
    const parsed = sanitizePresets(payload?.presets);
    PROMPT_PRESETS = parsed.length ? parsed : [FALLBACK_PRESET];
  } catch {
    PROMPT_PRESETS = [FALLBACK_PRESET];
    addErrMsg('No se pudo cargar prompts/presets.json. Usando preset de respaldo.');
  }
}

function updatePresetDescription() {
  const descEl = document.getElementById('prompt-preset-description');
  const descSimpleEl = document.getElementById('prompt-preset-description-simple');
  const preset = getPresetMeta(activePresetKey);
  const desc = preset.description || 'Sin descripcion.';
  if (descEl) descEl.textContent = desc;
  if (descSimpleEl) descSimpleEl.textContent = desc;
}

function resetAiReviewState(statusText = 'Aun no ejecutada.') {
  const statusEl = document.getElementById('ai-review-status');
  const jsonEl = document.getElementById('ai-review-output-json');
  const textEl = document.getElementById('ai-review-output-text');
  const visualEl = document.getElementById('ai-review-visual');

  if (statusEl) statusEl.textContent = statusText;
  if (jsonEl) {
    jsonEl.classList.remove('visible');
    jsonEl.textContent = '';
  }
  if (textEl) {
    textEl.classList.remove('visible');
    textEl.textContent = '';
  }
  if (visualEl) {
    visualEl.classList.remove('visible');
    visualEl.innerHTML = '';
  }

  latestAiReview = null;
  setAiActionsEnabled(false);
}

function getStrictModeEnabled() {
  return localStorage.getItem('gemma4_strict_mode') === '1';
}

function setStrictModeEnabled(enabled) {
  localStorage.setItem('gemma4_strict_mode', enabled ? '1' : '0');
}

function getThinkingModeEnabled() {
  return localStorage.getItem('gemma4_thinking_mode') === '1';
}

function setThinkingModeEnabled(enabled) {
  localStorage.setItem('gemma4_thinking_mode', enabled ? '1' : '0');
}

function syncThinkingUi() {
  const btn = document.getElementById('think-toggle-btn');
  if (!btn) return;
  btn.classList.toggle('active', activeThinkingEnabled);
  btn.setAttribute('aria-pressed', activeThinkingEnabled ? 'true' : 'false');
  btn.textContent = activeThinkingEnabled ? '🧠 Razonamiento: ON' : '🧠 Razonamiento: OFF';
}

function toggleThinkingMode() {
  activeThinkingEnabled = !activeThinkingEnabled;
  setThinkingModeEnabled(activeThinkingEnabled);
  syncThinkingUi();
  if (activeSystemPrompt) {
    applySystemPromptToHistory(activeSystemPrompt, true);
    addInfoMsg(activeThinkingEnabled
      ? 'Modo de razonamiento activado. Los siguientes mensajes se enviarán con <|think|> en el system prompt.'
      : 'Modo de razonamiento desactivado. Los siguientes mensajes volverán al flujo estándar.');
  }
}

function setCheckState(ruleId, status) {
  const itemEl = document.getElementById(`check-${ruleId}`);
  const stateEl = document.getElementById(`check-${ruleId}-state`);
  if (!itemEl || !stateEl) return;

  itemEl.classList.remove('ok', 'warn', 'error');
  itemEl.classList.add(status);

  if (status === 'ok') stateEl.textContent = '✓';
  else if (status === 'warn') stateEl.textContent = '!';
  else stateEl.textContent = '✕';
}

function evaluatePromptDeterministic(promptText) {
  const normalized = (promptText || '').toLowerCase();
  let score = 0;
  let criticalFails = 0;
  let warnings = 0;

  const results = CHECK_RULES.map(rule => {
    const out = rule.evaluate(normalized);
    let earned = 0;

    if (out.status === 'ok') earned = rule.weight;
    if (out.status === 'warn') earned = Math.round(rule.weight * 0.5);

    if (out.status === 'error' && rule.critical) criticalFails += 1;
    if (out.status === 'warn') warnings += 1;

    score += earned;
    return { ...rule, ...out, earned };
  });

  return {
    results,
    score,
    criticalFails,
    warnings,
    passed: criticalFails === 0,
  };
}

function renderDeterministicValidation(result) {
  result.results.forEach(r => setCheckState(r.id, r.status));

  const scoreEl = document.getElementById('prompt-checklist-score');
  const msgEl = document.getElementById('prompt-validator-msg');
  const strict = getStrictModeEnabled();

  if (scoreEl) scoreEl.textContent = `(${result.score}/100)`;

  if (!msgEl) return;
  msgEl.classList.remove('ok', 'error');

  if (strict && !result.passed) {
    msgEl.classList.add('error');
    msgEl.textContent = `Modo estricto activo: faltan ${result.criticalFails} criterio(s) critico(s). Corrige antes de iniciar chat.`;
    return;
  }

  if (result.passed && result.warnings === 0) {
    msgEl.classList.add('ok');
    msgEl.textContent = 'Prompt robusto: todos los criterios clave estan cubiertos.';
    return;
  }

  msgEl.textContent = `Prompt util, pero con ${result.warnings} advertencia(s). Puedes mejorarlo antes de iniciar.`;
}

function refreshChecklistFromEditor() {
  const box = document.getElementById('system-prompt-box');
  if (!box) return;
  const result = evaluatePromptDeterministic(box.value || '');
  renderDeterministicValidation(result);
}

function setupPromptEditorHandlers() {
  const box = document.getElementById('system-prompt-box');
  if (!box || box.dataset.bound === '1') return;
  box.addEventListener('input', refreshChecklistFromEditor);
  box.dataset.bound = '1';
}

function onStrictModeToggle() {
  const toggle = document.getElementById('strict-mode-toggle');
  setStrictModeEnabled(Boolean(toggle?.checked));
  refreshChecklistFromEditor();
}

function setAiActionsEnabled(enabled) {
  const applyBtn = document.getElementById('ai-apply-btn');
  const exportBtn = document.getElementById('ai-export-btn');
  if (applyBtn) applyBtn.disabled = !enabled;
  if (exportBtn) exportBtn.disabled = !enabled;
}

function setAiReviewTab(tab) {
  activeAiTab = tab;
  const tabs = ['visual', 'json', 'text'];
  tabs.forEach(key => {
    const tabBtn = document.getElementById(`ai-tab-${key}`);
    if (tabBtn) tabBtn.classList.toggle('active', key === tab);
  });

  const visual = document.getElementById('ai-review-visual');
  const json = document.getElementById('ai-review-output-json');
  const text = document.getElementById('ai-review-output-text');
  if (visual) visual.classList.toggle('visible', tab === 'visual');
  if (json) json.classList.toggle('visible', tab === 'json');
  if (text) text.classList.toggle('visible', tab === 'text');
}

function listToHtml(items) {
  if (!Array.isArray(items) || !items.length) return '<li>(sin elementos)</li>';
  return items.map(it => `<li>${esc(String(it))}</li>`).join('');
}

function buildAiReviewTextView(analysisJson, analysisText) {
  if (!analysisJson || typeof analysisJson !== 'object') {
    return analysisText || '(sin contenido)';
  }

  const score = analysisJson.score ?? '?';
  const verdict = analysisJson.verdict ?? 'unknown';
  const strengths = Array.isArray(analysisJson.strengths) ? analysisJson.strengths : [];
  const issues = Array.isArray(analysisJson.issues) ? analysisJson.issues : [];
  const improvements = Array.isArray(analysisJson.improvements) ? analysisJson.improvements : [];

  const out = [];
  out.push(`Resumen: score=${score}, verdict=${verdict}`);
  out.push('');
  out.push('Fortalezas:');
  if (strengths.length) strengths.forEach(s => out.push(`- ${s}`));
  else out.push('- (sin fortalezas reportadas)');
  out.push('');
  out.push('Issues:');
  if (issues.length) issues.forEach(i => out.push(`- ${i}`));
  else out.push('- (sin issues reportados)');
  out.push('');
  out.push('Mejoras sugeridas:');
  if (improvements.length) improvements.forEach(i => out.push(`- ${i}`));
  else out.push('- (sin mejoras sugeridas)');
  out.push('');
  out.push('Prompt revisado propuesto:');
  out.push(analysisJson.revised_prompt || '(no incluido por el modelo)');

  return out.join('\n');
}

function renderAiReviewVisual(analysisJson) {
  const visualEl = document.getElementById('ai-review-visual');
  if (!visualEl) return;

  if (!analysisJson || typeof analysisJson !== 'object') {
    visualEl.innerHTML = '<div class="ai-box">No se pudo interpretar una respuesta JSON estructurada.</div>';
    return;
  }

  const score = analysisJson.score ?? '?';
  const verdict = analysisJson.verdict ?? 'unknown';
  const strengths = analysisJson.strengths || [];
  const issues = analysisJson.issues || [];
  const improvements = analysisJson.improvements || [];
  const revisedPrompt = analysisJson.revised_prompt || '';

  visualEl.innerHTML = `
    <div class="ai-metric-row">
      <span class="ai-chip">Score: ${esc(String(score))}</span>
      <span class="ai-chip">Verdict: ${esc(String(verdict))}</span>
      <span class="ai-chip">Revised prompt: ${revisedPrompt ? 'disponible' : 'no disponible'}</span>
    </div>
    <div class="ai-grid">
      <div class="ai-box">
        <h4>Fortalezas</h4>
        <ul>${listToHtml(strengths)}</ul>
      </div>
      <div class="ai-box">
        <h4>Issues</h4>
        <ul>${listToHtml(issues)}</ul>
      </div>
      <div class="ai-box" style="grid-column: 1 / -1;">
        <h4>Mejoras sugeridas</h4>
        <ul>${listToHtml(improvements)}</ul>
      </div>
    </div>
    <div class="ai-revised">
      <h4>Prompt revisado propuesto</h4>
      <pre>${esc(String(revisedPrompt || '(no incluido por el modelo)'))}</pre>
    </div>
  `;
}

function getSuggestedPresetObject() {
  const revisedPrompt = latestAiReview?.analysis_json?.revised_prompt;
  if (!revisedPrompt) return null;

  const basePreset = getPresetById(activePresetKey) || getDefaultPreset();
  const suffix = Date.now().toString().slice(-6);
  return {
    id: `${basePreset.id}_gemma_${suffix}`,
    name: `${basePreset.name} (Mejora Gemma)`,
    description: `Generado con revision semantica de Gemma sobre ${basePreset.id}.`,
    prompt: revisedPrompt,
  };
}

function slugifyPresetId(value) {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
}

function downloadPresetObject(presetObject, statusMessage) {
  const text = JSON.stringify(presetObject, null, 2);
  const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${presetObject.id}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);

  const statusEl = document.getElementById('ai-review-status');
  if (statusEl) statusEl.textContent = statusMessage || `Preset exportado: ${presetObject.id}.json.`;
}

function buildCurrentEditorPresetObject() {
  const prompt = (document.getElementById('system-prompt-box').value || '').trim();
  if (!prompt) return null;

  const selectedKey = document.getElementById('prompt-preset').value;
  const basePreset = getPresetMeta(selectedKey);
  if (selectedKey !== CUSTOM_PRESET_ID) {
    promoteCurrentPromptToCustom(`${basePreset.name} personalizado`);
  }

  onCustomMetaChange();

  return {
    id: customPresetMeta.id,
    name: customPresetMeta.name,
    description: customPresetMeta.description,
    prompt,
  };
}

function normalizePromptForCompare(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function isMeaningfulPromptChange(currentPrompt, revisedPrompt) {
  const a = normalizePromptForCompare(currentPrompt);
  const b = normalizePromptForCompare(revisedPrompt);
  return a !== b;
}

function applyGemmaImprovement() {
  const suggestion = getSuggestedPresetObject();
  const statusEl = document.getElementById('ai-review-status');
  if (!suggestion) {
    statusEl.textContent = 'La revision actual no incluye revised_prompt aplicable.';
    return;
  }

  const box = document.getElementById('system-prompt-box');
  if (!isMeaningfulPromptChange(box.value, suggestion.prompt)) {
    statusEl.textContent = 'No se aplica: la mejora propuesta es equivalente al prompt actual (convergencia alcanzada).';
    return;
  }

  box.value = suggestion.prompt;
  box.focus();
  refreshChecklistFromEditor();
  statusEl.textContent = 'Mejora aplicada al editor. Revisa y guarda si te convence.';
}

function exportGemmaPresetJson() {
  const suggestion = getSuggestedPresetObject();
  const statusEl = document.getElementById('ai-review-status');
  if (!suggestion) {
    statusEl.textContent = 'No hay improved prompt exportable en la ultima revision.';
    return;
  }

  downloadPresetObject(suggestion, `Preset exportado: ${suggestion.id}.json (pegable en presets.json).`);
}

function exportCurrentPromptPresetJson() {
  const statusEl = document.getElementById('ai-review-status');
  const presetObject = buildCurrentEditorPresetObject();
  if (!presetObject) {
    if (statusEl) statusEl.textContent = 'Exportacion cancelada o prompt vacio.';
    return;
  }

  downloadPresetObject(presetObject, `Tu preset actual se exporto como ${presetObject.id}.json.`);
}

async function runAiPromptReview() {
  return runGemmaPromptAssist('review');
}

async function improvePromptWithGemma() {
  return runGemmaPromptAssist('expand');
}

async function runGemmaPromptAssist(mode = 'review') {
  const prompt = (document.getElementById('system-prompt-box').value || '').trim();
  const statusEl = document.getElementById('ai-review-status');
  const jsonEl = document.getElementById('ai-review-output-json');
  const textEl = document.getElementById('ai-review-output-text');
  const visualEl = document.getElementById('ai-review-visual');
  const isExpandMode = mode === 'expand';

  if (!prompt) {
    resetAiReviewState(
      isExpandMode
        ? 'Escribe una idea base antes de pedir a Gemma que la convierta en prompt.'
        : 'Escribe un prompt antes de lanzar la revision con Gemma.'
    );
    return;
  }

  statusEl.textContent = isExpandMode
    ? 'Gemma esta construyendo un prompt mejorado...'
    : 'Analizando con Gemma...';
  resetAiReviewState(statusEl.textContent);

  try {
    const res = await fetch('/prompt-lint', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt, max_tokens: LINT_UI_MAX_TOKENS, mode }),
    });

    const data = await res.json();
    if (!res.ok || data.error) {
      throw new Error(data.error || `HTTP ${res.status}`);
    }

    latestAiReview = data;
    const convergedByModel = Boolean(data.analysis_json?.converged);
    const hasRevised = Boolean(data.analysis_json?.revised_prompt);
    const meaningfulChange = hasRevised
      ? isMeaningfulPromptChange(prompt, data.analysis_json.revised_prompt)
      : false;

    if (isExpandMode) {
      statusEl.textContent = meaningfulChange
        ? `Gemma propuso una version mejorada (${data.elapsed_sec?.toFixed?.(1) ?? '?'}s). Revisa el prompt revisado y aplicalo si te convence.`
        : `Gemma analizo tu idea (${data.elapsed_sec?.toFixed?.(1) ?? '?'}s), pero no propuso cambios sustanciales.`;
    } else if (convergedByModel || (hasRevised && !meaningfulChange)) {
      statusEl.textContent = `Revision completada (${data.elapsed_sec?.toFixed?.(1) ?? '?'}s). Convergencia detectada: no se recomiendan cambios sustanciales.`;
    } else {
      statusEl.textContent = `Revision completada (${data.elapsed_sec?.toFixed?.(1) ?? '?'}s).`;
    }
    jsonEl.textContent = data.analysis_json
      ? JSON.stringify(data.analysis_json, null, 2)
      : '(Gemma no devolvio JSON parseable)';
    textEl.textContent = buildAiReviewTextView(data.analysis_json, data.analysis_text || '(sin contenido)');
    renderAiReviewVisual(data.analysis_json);

    setAiActionsEnabled(Boolean(data.analysis_json?.revised_prompt) && meaningfulChange);
    setAiReviewTab(activeAiTab || 'visual');
  } catch (err) {
    resetAiReviewState(`No se pudo ejecutar la revision IA: ${err.message}`);
  }
}

function setSetupTab(tab) {
  ['simple', 'advanced'].forEach(key => {
    document.getElementById(`tab-${key}`)?.classList.toggle('active', key === tab);
    document.getElementById(`stab-${key}`)?.classList.toggle('active', key === tab);
  });
  localStorage.setItem('gemma4_setup_tab', tab);
}

function updateSimpleCustomEditorVisibility() {
  const box = document.getElementById('simple-custom-editor');
  if (!box) return;
  box.classList.toggle('visible', activePresetKey === CUSTOM_PRESET_ID);
}

function syncSimpleCustomEditor() {
  const simpleName = document.getElementById('simple-custom-name');
  const simplePrompt = document.getElementById('simple-custom-prompt');
  const mainPrompt = document.getElementById('system-prompt-box');
  if (simpleName) simpleName.value = customPresetMeta.name || '';
  if (simplePrompt && mainPrompt) simplePrompt.value = mainPrompt.value || '';
}

function syncSimplePreview() {
  const box = document.getElementById('system-prompt-box');
  const preview = document.getElementById('simple-prompt-preview');
  const simpleSelect = document.getElementById('prompt-preset-simple');
  if (preview && box) preview.value = box.value;
  if (simpleSelect) simpleSelect.value = activePresetKey;
  syncSimpleCustomEditor();
  updateSimpleCustomEditorVisibility();
}

function onSimplePresetChange() {
  const simpleSelect = document.getElementById('prompt-preset-simple');
  const mainSelect = document.getElementById('prompt-preset');
  if (!simpleSelect || !mainSelect) return;
  mainSelect.value = simpleSelect.value;
  onPresetChange();
}

function onSimpleCustomNameChange() {
  if (activePresetKey !== CUSTOM_PRESET_ID) return;
  const nameEl = document.getElementById('simple-custom-name');
  const name = (nameEl?.value || '').trim();
  customPresetMeta.name = name || buildCustomPresetDefaults().name;
  if (!customIdManuallyEdited) {
    customPresetMeta.id = getAutoExportId(customPresetMeta.name);
  }
  const advNameEl = document.getElementById('custom-prompt-name');
  const advIdEl = document.getElementById('custom-prompt-id');
  if (advNameEl) advNameEl.value = customPresetMeta.name;
  if (advIdEl) advIdEl.value = customPresetMeta.id;
  saveCustomPresetMeta();
  updatePresetDescription();
}

function onSimpleCustomPromptInput() {
  if (activePresetKey !== CUSTOM_PRESET_ID) return;
  const simplePrompt = document.getElementById('simple-custom-prompt');
  const mainPrompt = document.getElementById('system-prompt-box');
  if (!simplePrompt || !mainPrompt) return;
  mainPrompt.value = simplePrompt.value;
  localStorage.setItem('gemma4_system_prompt', mainPrompt.value);
  refreshChecklistFromEditor();
  syncSimplePreview();
}

async function initPromptSetup() {
  await loadPromptPresets();
  loadCustomPresetMeta();
  setupPromptEditorHandlers();

  const presetSelect = document.getElementById('prompt-preset');
  presetSelect.innerHTML = PROMPT_PRESETS
    .map(preset => `<option value="${preset.id}">${esc(preset.name)}</option>`)
    .join('') + `<option value="${CUSTOM_PRESET_ID}">${esc(CUSTOM_PRESET.name)}</option>`;

  const strictToggle = document.getElementById('strict-mode-toggle');
  strictToggle.checked = getStrictModeEnabled();
  activeThinkingEnabled = getThinkingModeEnabled();
  syncThinkingUi();
  setAiActionsEnabled(false);
  setAiReviewTab('visual');

  const defaultPreset = getDefaultPreset();
  const savedKey = localStorage.getItem('gemma4_prompt_preset') || defaultPreset.id;
  activePresetKey = savedKey === CUSTOM_PRESET_ID
    ? CUSTOM_PRESET_ID
    : (getPresetById(savedKey)?.id || defaultPreset.id);
  presetSelect.value = activePresetKey;

  const savedText = localStorage.getItem('gemma4_system_prompt');
  const selectedPreset = getPresetMeta(activePresetKey);
  if (savedText && savedText.trim()) {
    const cleanSavedPrompt = stripThinkToken(savedText);
    document.getElementById('system-prompt-box').value = cleanSavedPrompt;
    if (!localStorage.getItem('gemma4_thinking_mode') && cleanSavedPrompt !== savedText.trim()) {
      activeThinkingEnabled = true;
      setThinkingModeEnabled(true);
      syncThinkingUi();
    }
  } else {
    document.getElementById('system-prompt-box').value = selectedPreset.prompt;
  }

  syncCustomMetaInputs();
  updateCustomPromptMetaVisibility();
  updatePresetDescription();
  refreshChecklistFromEditor();

  const simpleSelect = document.getElementById('prompt-preset-simple');
  if (simpleSelect) {
    simpleSelect.innerHTML = PROMPT_PRESETS
      .map(preset => `<option value="${preset.id}">${esc(preset.name)}</option>`)
      .join('') + `<option value="${CUSTOM_PRESET_ID}">${esc(CUSTOM_PRESET.name)}</option>`;
  }
  syncSimplePreview();
  updateSimpleCustomEditorVisibility();
  setSetupTab(localStorage.getItem('gemma4_setup_tab') || 'simple');
}

function onPresetChange() {
  const presetSelect = document.getElementById('prompt-preset');
  activePresetKey = presetSelect.value;
  const preset = getPresetMeta(activePresetKey);
  document.getElementById('system-prompt-box').value = stripThinkToken(preset.prompt);
  syncCustomMetaInputs();
  updateCustomPromptMetaVisibility();
  updatePresetDescription();
  syncSimplePreview();
  updateSimpleCustomEditorVisibility();
  refreshChecklistFromEditor();
  resetAiReviewState('Preset cargado. Puedes revisarlo o mejorarlo con Gemma.');
}

function resetPromptText() {
  const preset = getPresetMeta(activePresetKey);
  document.getElementById('system-prompt-box').value = stripThinkToken(preset.prompt);
  refreshChecklistFromEditor();
  resetAiReviewState('Prompt restaurado desde el preset activo.');
}

function startNewPromptDraft() {
  const box = document.getElementById('system-prompt-box');
  customPresetMeta = buildCustomPresetDefaults();
  customIdManuallyEdited = false;
  activePresetKey = CUSTOM_PRESET_ID;
  document.getElementById('prompt-preset').value = CUSTOM_PRESET_ID;
  box.value = '';
  syncCustomMetaInputs();
  updateCustomPromptMetaVisibility();
  saveCustomPresetMeta();
  box.focus();
  updatePresetDescription();
  syncSimplePreview();
  refreshChecklistFromEditor();
  resetAiReviewState('Nuevo borrador creado sin borrar nada adicional. Asigna nombre en el bloque de prompt personalizado y escribe una idea breve o usa la plantilla RCTF.');
}

function insertRctfTemplate() {
  const box = document.getElementById('system-prompt-box');
  const template = [
    'Rol:',
    '- Eres [rol experto] especializado en [dominio].',
    '',
    'Contexto:',
    '- Entrada multimodal: imagenes, texto y PDFs por pagina.',
    '- Restricciones: no inventar datos; indicar incertidumbre cuando aplique.',
    '',
    'Tarea:',
    '- Objetivo principal: [que debe conseguir].',
    '- Pasos de trabajo: 1) observar, 2) extraer, 3) validar, 4) resumir.',
    '',
    'Formato:',
    '- Salida en [tabla|JSON|lista] con campos definidos.',
    '- Incluir confidence por bloque y una seccion de riesgos/ambiguedades.',
    '- Si falta contexto, pide aclaraciones concretas antes de concluir.',
    '- Si el mensaje del usuario es solo social o muy corto (ej.: hola, ok, gracias), responde breve y natural (1-2 lineas) sin activar analisis extenso.',
  ].join('\n');

  promoteCurrentPromptToCustom();
  box.value = template;
  box.focus();
  refreshChecklistFromEditor();
  resetAiReviewState('Plantilla RCTF cargada en el borrador personalizado.');
}

function updateProfilePill() {
  const pill = document.getElementById('profile-pill');
  const label = getPresetMeta(activePresetKey).name || 'Personalizado';
  if (!activeSystemPrompt) {
    pill.classList.remove('visible');
    return;
  }
  pill.textContent = `Perfil: ${label}`;
  pill.classList.add('visible');
}

function openSetup(fromSession = false) {
  const preset = getPresetMeta(activePresetKey);
  if (fromSession) {
    document.getElementById('system-prompt-box').value = activeSystemPrompt || preset.prompt;
    document.getElementById('prompt-preset').value = activePresetKey;
  }
  updatePresetDescription();
  refreshChecklistFromEditor();
  document.getElementById('setup-screen').classList.remove('hidden');
}

function applyPromptAndStart() {
  const selectedKey = document.getElementById('prompt-preset').value;
  const promptText = stripThinkToken(document.getElementById('system-prompt-box').value || '');
  const preset = getPresetMeta(selectedKey);
  const isSessionUpdate = !document.getElementById('setup-screen').classList.contains('hidden')
    && document.getElementById('chat').children.length > 0
    && !document.getElementById('welcome');

  const validation = evaluatePromptDeterministic(promptText || preset.prompt);
  if (getStrictModeEnabled() && !validation.passed) {
    renderDeterministicValidation(validation);
    return;
  }

  activePresetKey = preset.id;
  activeSystemPrompt = promptText || preset.prompt;

  localStorage.setItem('gemma4_prompt_preset', activePresetKey);
  localStorage.setItem('gemma4_system_prompt', activeSystemPrompt);

  applySystemPromptToHistory(activeSystemPrompt, isSessionUpdate);
  updateProfilePill();
  syncThinkingUi();
  document.getElementById('setup-screen').classList.add('hidden');
  if (isSessionUpdate) {
    addInfoMsg(`Perfil actualizado a "${preset.name}". La nueva personalidad se aplicara a los siguientes mensajes.`);
  }
  document.getElementById('txt').focus();
}
