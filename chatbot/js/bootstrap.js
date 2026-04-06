// =============================================================================
// gemma4-lab — Bootstrap de inicializacion del cliente web
// Copyright (c) 2026 David Bueno Vallejo · https://davidbuenov.com
// Licensed under the MIT License. See LICENSE for details.
// =============================================================================

function initPdfWorker() {
  if (window.pdfjsLib) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  }
}

function bindStaticEvents() {
  document.getElementById('open-setup-btn')?.addEventListener('click', () => openSetup(true));
  document.getElementById('clear-chat-btn')?.addEventListener('click', clearChat);
  document.getElementById('stab-simple')?.addEventListener('click', () => setSetupTab('simple'));
  document.getElementById('stab-advanced')?.addEventListener('click', () => setSetupTab('advanced'));
  document.getElementById('prompt-preset-simple')?.addEventListener('change', onSimplePresetChange);
  document.getElementById('simple-custom-name')?.addEventListener('input', onSimpleCustomNameChange);
  document.getElementById('simple-custom-prompt')?.addEventListener('input', onSimpleCustomPromptInput);
  document.getElementById('simple-apply-btn')?.addEventListener('click', applyPromptAndStart);
  document.getElementById('prompt-preset')?.addEventListener('change', onPresetChange);
  document.getElementById('custom-prompt-name')?.addEventListener('input', onCustomMetaChange);
  document.getElementById('custom-prompt-id')?.addEventListener('input', onCustomMetaChange);
  document.getElementById('custom-prompt-description')?.addEventListener('input', onCustomMetaChange);
  document.getElementById('new-prompt-btn')?.addEventListener('click', startNewPromptDraft);
  document.getElementById('insert-rctf-btn')?.addEventListener('click', insertRctfTemplate);
  document.getElementById('strict-mode-toggle')?.addEventListener('change', onStrictModeToggle);
  document.getElementById('think-toggle-btn')?.addEventListener('click', toggleThinkingMode);
  document.getElementById('improve-prompt-btn')?.addEventListener('click', improvePromptWithGemma);
  document.getElementById('review-prompt-btn')?.addEventListener('click', runAiPromptReview);
  document.getElementById('ai-tab-visual')?.addEventListener('click', () => setAiReviewTab('visual'));
  document.getElementById('ai-tab-json')?.addEventListener('click', () => setAiReviewTab('json'));
  document.getElementById('ai-tab-text')?.addEventListener('click', () => setAiReviewTab('text'));
  document.getElementById('ai-apply-btn')?.addEventListener('click', applyGemmaImprovement);
  document.getElementById('ai-export-btn')?.addEventListener('click', exportGemmaPresetJson);
  document.getElementById('reset-prompt-btn')?.addEventListener('click', resetPromptText);
  document.getElementById('export-current-prompt-btn')?.addEventListener('click', exportCurrentPromptPresetJson);
  document.getElementById('apply-profile-btn')?.addEventListener('click', applyPromptAndStart);
  document.getElementById('attach-btn')?.addEventListener('click', () => document.getElementById('file-input')?.click());
  document.getElementById('cam-btn')?.addEventListener('click', openCamera);
  document.getElementById('cam-capture-btn')?.addEventListener('click', captureFrame);
  document.getElementById('cam-close-btn')?.addEventListener('click', closeCamera);
  document.getElementById('file-input')?.addEventListener('change', event => {
    const input = event.currentTarget;
    if (!(input instanceof HTMLInputElement) || !input.files?.length) return;
    addFiles(input.files);
    input.value = '';
  });
  document.getElementById('txt')?.addEventListener('keydown', onKey);
  document.getElementById('txt')?.addEventListener('input', event => {
    const target = event.currentTarget;
    if (target instanceof HTMLTextAreaElement) autoH(target);
  });
  document.getElementById('send-btn')?.addEventListener('click', send);
  document.getElementById('lb')?.addEventListener('click', closeLb);
  document.getElementById('chat')?.addEventListener('dragover', event => event.preventDefault());
  document.getElementById('chat')?.addEventListener('drop', onDrop);
}

function bindDelegatedEvents() {
  document.addEventListener('click', event => {
    const target = event.target;
    if (!(target instanceof Element)) return;

    const tipEl = target.closest('[data-tip]');
    if (tipEl) {
      const tip = tipEl.getAttribute('data-tip');
      if (tip) setTip(tip);
      return;
    }

    const lightboxEl = target.closest('[data-lightbox-src]');
    if (lightboxEl) {
      const src = lightboxEl.getAttribute('data-lightbox-src');
      if (src) openLb(src);
      return;
    }

    const removeBtn = target.closest('[data-remove-index]');
    if (removeBtn) {
      const index = Number(removeBtn.getAttribute('data-remove-index'));
      if (!Number.isNaN(index)) removeImg(index);
      return;
    }

    const copyBtn = target.closest('[data-copy-text]');
    if (copyBtn instanceof HTMLButtonElement) {
      copyText(copyBtn);
    }
  });
}

async function initApp() {
  initPdfWorker();
  await initPromptSetup();
  bindStaticEvents();
  bindDelegatedEvents();
  setupMediaHandlers();
  checkStatus();
  setInterval(checkStatus, STATUS_POLL_MS);
  openSetup(false);
}

initApp();
