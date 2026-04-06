// =============================================================================
// gemma4-lab — Renderizado UI de chat, notificaciones y estado de servicio
// Copyright (c) 2026 David Bueno Vallejo · https://davidbuenov.com
// Licensed under the MIT License. See LICENSE for details.
// =============================================================================

function hideWelcome() {
  const w = document.getElementById('welcome');
  if (w) w.remove();
}

function renderUserMsg(text, imgs) {
  hideWelcome();
  const chat = document.getElementById('chat');
  const d = document.createElement('div');
  d.className = 'msg user';

  let imgsHtml = '';
  if (imgs.length) {
    imgsHtml = '<div class="msg-imgs">' +
      imgs.map(i => `<img class="msg-img" src="${i.dataUrl}" alt="${esc(i.name)}" data-lightbox-src="${i.dataUrl}">`).join('') +
      '</div>';
  }
  const textHtml = text ? `<div>${esc(text).replace(/\n/g, '<br>')}</div>` : '';

  d.innerHTML =
    `<div class="av">👤</div>` +
    `<div class="bubble">${imgsHtml}${textHtml}</div>`;
  chat.appendChild(d);
  scroll();
}

function renderAssistantMsg(text) {
  const chat = document.getElementById('chat');
  const d = document.createElement('div');
  d.className = 'msg';

  let html;
  try {
    html = marked.parse(text);
  } catch {
    html = esc(text).replace(/\n/g, '<br>');
  }

  const wrap = document.createElement('div');
  wrap.className = 'bubble-wrap';
  wrap.innerHTML =
    `<button class="copy-btn" type="button" data-copy-text="${esc(text)}">Copiar</button>` +
    `<div class="bubble">${html}</div>`;

  d.innerHTML = `<div class="av">🤖</div>`;
  d.appendChild(wrap);
  chat.appendChild(d);
  scroll();
}

function addThinking() {
  const chat = document.getElementById('chat');
  const id = 'th' + Date.now();
  const d = document.createElement('div');
  d.className = 'msg';
  d.id = id;
  d.innerHTML =
    `<div class="av">🤖</div>` +
    `<div class="bubble"><div class="thinking"><span></span><span></span><span></span></div></div>`;
  chat.appendChild(d);
  scroll();
  return id;
}

function removeThinking(id) {
  const el = document.getElementById(id);
  if (el) el.remove();
}

function updateThinking(id, msg) {
  const el = document.getElementById(id);
  if (!el) return;
  const bubble = el.querySelector('.bubble');
  if (!bubble) return;
  bubble.innerHTML = `<div class="thinking"><span></span><span></span><span></span></div><div style="margin-top:7px;font-size:12px;color:var(--text-dim)">${esc(msg)}</div>`;
}

function addErrMsg(msg) {
  const chat = document.getElementById('chat');
  const d = document.createElement('div');
  d.className = 'msg';
  d.innerHTML =
    `<div class="av">⚠️</div>` +
    `<div class="bubble"><span class="err-msg">❌ ${esc(msg)}</span></div>`;
  chat.appendChild(d);
  scroll();
}

function addInfoMsg(msg) {
  const chat = document.getElementById('chat');
  const d = document.createElement('div');
  d.className = 'msg';
  d.innerHTML =
    `<div class="av">ℹ️</div>` +
    `<div class="bubble"><span class="info-msg">${esc(msg)}</span></div>`;
  chat.appendChild(d);
  scroll();
}

function scroll() {
  const c = document.getElementById('chat');
  c.scrollTop = c.scrollHeight;
}

function clearChat() {
  history = activeSystemPrompt ? [{ role: 'system', content: buildEffectiveSystemPrompt(activeSystemPrompt) }] : [];
  attached = [];
  renderStrip();
  document.getElementById('chat').innerHTML = WELCOME_HTML;
  addInfoMsg('Conversacion reiniciada. El perfil actual se mantiene y los siguientes mensajes empiezan un hilo nuevo.');
}

function openLb(src) {
  document.getElementById('lb-img').src = src;
  document.getElementById('lb').classList.add('open');
}

function closeLb() {
  document.getElementById('lb').classList.remove('open');
}

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') closeLb();
});

function copyText(btn) {
  const text = btn.dataset.text;
  navigator.clipboard.writeText(text).then(() => {
    btn.textContent = '✓ Copiado';
    setTimeout(() => {
      btn.textContent = 'Copiar';
    }, 1800);
  });
}

async function checkStatus() {
  const dot = document.getElementById('dot');
  const txt = document.getElementById('status-txt');
  dot.className = 'dot checking';
  txt.textContent = 'Comprobando…';
  try {
    const r = await fetch('/status');
    const d = await r.json();
    if (d.llama_server === 'online') {
      dot.className = 'dot online';
      txt.textContent = 'llama-server online';
    } else {
      dot.className = 'dot offline';
      txt.textContent = 'llama-server offline';
    }
  } catch {
    dot.className = 'dot offline';
    txt.textContent = 'Proxy sin conexión';
  }
}
