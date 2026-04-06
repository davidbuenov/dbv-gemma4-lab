// =============================================================================
// gemma4-lab — Flujo de chat (envio, cancelacion y parseo de respuesta)
// Copyright (c) 2026 David Bueno Vallejo · https://davidbuenov.com
// Licensed under the MIT License. See LICENSE for details.
// =============================================================================

function setTip(t) {
  const el = document.getElementById('txt');
  el.value = t;
  el.focus();
  autoH(el);
}

function onKey(e) {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    send();
  }
}

function autoH(el) {
  el.style.height = 'auto';
  el.style.height = Math.min(el.scrollHeight, 120) + 'px';
}

// Remove historical image base64 payloads before sending follow-up turns.
function buildApiMessages(msgs) {
  return msgs.map((msg, idx) => {
    const isCurrent = idx === msgs.length - 1;
    if (isCurrent || !Array.isArray(msg.content)) return msg;

    const textParts = msg.content
      .filter(p => p.type === 'text')
      .map(p => p.text);
    const imgCount = msg.content
      .filter(p => p.type === 'image_url')
      .length;
    const prefix = imgCount > 0 ? `[${imgCount} imagen(es) adjunta(s)] ` : '';

    return {
      role: msg.role,
      content: (prefix + textParts.join(' ')).trim() || '[imagen adjunta]'
    };
  });
}

async function requestChat(messages, signal) {
  const res = await fetch('/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages, temperature: 0.7, max_tokens: 2048 }),
    signal,
  });

  let data = {};
  try {
    data = await res.json();
  } catch {
    throw new Error(`Respuesta no JSON del servidor (HTTP ${res.status})`);
  }

  if (!res.ok || data.error) {
    const err = new Error(data.error || `HTTP ${res.status}`);
    err.detail = data.detail || '';
    throw err;
  }

  return data;
}

// Normaliza variantes de salida de llama.cpp y genera un fallback explicito.
function extractAssistantReply(data) {
  const choice = data.choices?.[0] ?? {};
  const msg = choice.message ?? {};
  const assistantContent = (msg.content ?? '').trim();
  const reasoningContent = (msg.reasoning_content ?? '').trim();
  const finishReason = (choice.finish_reason ?? '').toString();

  let reply = assistantContent;
  if (!reply && finishReason === 'length') {
    reply = 'La respuesta se truncó por límite de tokens. Reduce páginas/longitud del prompt o reintenta con una consulta más corta.';
  }
  if (!reply && reasoningContent) {
    reply = 'El runtime devolvió contenido de razonamiento sin una respuesta final visible. Prueba a desactivar el modo de razonamiento o reformular la consulta.';
  }
  if (!reply) reply = '(sin respuesta del modelo)';

  return reply;
}

async function send() {
  if (busy) {
    if (inFlightController) inFlightController.abort();
    return;
  }

  const el = document.getElementById('txt');
  const text = el.value.trim();
  if (!text && !attached.length) return;

  const imgs = attached.slice();
  let content;
  if (imgs.length === 0) {
    content = text;
  } else {
    content = imgs.map(img => ({ type: 'image_url', image_url: { url: img.dataUrl } }));
    if (text) content.push({ type: 'text', text });
  }

  history.push({ role: 'user', content });
  renderUserMsg(text, imgs);

  el.value = '';
  el.style.height = 'auto';
  attached = [];
  renderStrip();

  busy = true;
  const sendBtn = document.getElementById('send-btn');
  sendBtn.disabled = false;
  sendBtn.textContent = '■';
  sendBtn.title = 'Cancelar';
  const tid = addThinking();

  inFlightController = new AbortController();
  inFlightTimeoutId = setTimeout(() => {
    if (inFlightController) inFlightController.abort();
  }, REQUEST_TIMEOUT_MS);

  softNoticeId = setTimeout(() => {
    updateThinking(tid, 'Analizando... puede tardar varios minutos con PDFs largos.');
  }, SOFT_NOTICE_MS);

  try {
    // Para una sola imagen (o solo texto) se reutiliza el historial completo.
    if (imgs.length <= 1) {
      const data = await requestChat(buildApiMessages(history), inFlightController.signal);
      const reply = extractAssistantReply(data);
      removeThinking(tid);
      history.push({ role: 'assistant', content: reply });
      renderAssistantMsg(reply);
    } else {
      // Para PDFs multipagina se analiza cada pagina con contexto sintetico.
      const pageReplies = [];
      for (let i = 0; i < imgs.length; i++) {
        updateThinking(tid, `Analizando página ${i + 1}/${imgs.length}...`);
        const pageContent = [
          { type: 'image_url', image_url: { url: imgs[i].dataUrl } },
          {
            type: 'text',
            text: text
              ? `${text}\n\nContexto: página ${i + 1} de ${imgs.length} del mismo PDF.`
              : `Analiza esta página ${i + 1} de ${imgs.length} del mismo PDF.`,
          },
        ];

        const pageMessages = [];
        if (activeSystemPrompt) {
          pageMessages.push({ role: 'system', content: buildEffectiveSystemPrompt(activeSystemPrompt) });
        }
        pageMessages.push({ role: 'user', content: pageContent });

        const pageData = await requestChat(pageMessages, inFlightController.signal);
        const pageReply = extractAssistantReply(pageData);
        pageReplies.push(`### Página ${i + 1}\n${pageReply}`);
      }

      const mergedReply =
        `Análisis completado por páginas (${imgs.length}).\n\n` +
        pageReplies.join('\n\n');

      removeThinking(tid);
      history.push({ role: 'assistant', content: mergedReply });
      renderAssistantMsg(mergedReply);
    }
  } catch (e) {
    removeThinking(tid);
    if (e.name === 'AbortError') {
      addErrMsg('Solicitud cancelada o agotó el tiempo de espera. Prueba con menos páginas o vuelve a intentar.');
    } else {
      addErrMsg('Error: ' + e.message);
    }
    history.pop();
  } finally {
    if (inFlightTimeoutId) {
      clearTimeout(inFlightTimeoutId);
      inFlightTimeoutId = null;
    }
    if (softNoticeId) {
      clearTimeout(softNoticeId);
      softNoticeId = null;
    }
    inFlightController = null;
  }

  busy = false;
  sendBtn.disabled = false;
  sendBtn.textContent = '▶';
  sendBtn.title = 'Enviar';
  document.getElementById('txt').focus();
}
