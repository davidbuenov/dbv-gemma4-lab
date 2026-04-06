// =============================================================================
// gemma4-lab — Gestion de adjuntos (imagenes/PDF), drag&drop y portapapeles
// Copyright (c) 2026 David Bueno Vallejo · https://davidbuenov.com
// Licensed under the MIT License. See LICENSE for details.
// =============================================================================

// --- Camara ---

let camStream = null;

async function openCamera() {
  const modal = document.getElementById('cam-modal');
  const video = document.getElementById('cam-video');
  try {
    camStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
    video.srcObject = camStream;
    modal.classList.add('open');
  } catch (e) {
    addErrMsg('No se pudo acceder a la camara: ' + (e?.message ?? e));
  }
}

function captureFrame() {
  const video = document.getElementById('cam-video');
  const canvas = document.createElement('canvas');
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  canvas.getContext('2d').drawImage(video, 0, 0);
  const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
  attached.push({ dataUrl, name: 'camara.jpg' });
  renderStrip();
  closeCamera();
}

function closeCamera() {
  const modal = document.getElementById('cam-modal');
  const video = document.getElementById('cam-video');
  modal.classList.remove('open');
  if (camStream) {
    camStream.getTracks().forEach(t => t.stop());
    camStream = null;
  }
  video.srcObject = null;
}

// --- Adjuntos (imagenes y PDF) ---

async function addFiles(files) {
  const pending = [];
  for (const f of files) {
    const name = (f.name || '').toLowerCase();
    const isPdf = f.type === 'application/pdf' || name.endsWith('.pdf');

    if (f.type.startsWith('image/')) {
      pending.push(fileToDataUrl(f).then(dataUrl => {
        attached.push({ dataUrl, name: f.name });
      }));
      continue;
    }

    if (isPdf) {
      pending.push(addPdfAsImages(f));
    }
  }

  if (pending.length) {
    try {
      await Promise.all(pending);
    } catch (e) {
      addErrMsg('No se pudo procesar un archivo adjunto: ' + (e?.message ?? e));
    }
    renderStrip();
  }
}

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = e => resolve(e.target.result);
    reader.onerror = () => reject(new Error('Error leyendo archivo'));
    reader.readAsDataURL(file);
  });
}

async function addPdfAsImages(file) {
  if (!window.pdfjsLib) {
    throw new Error('PDF.js no disponible');
  }

  const bytes = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: bytes }).promise;
  const totalPages = pdf.numPages;
  const pagesToProcess = Math.min(totalPages, PDF_MAX_PAGES);

  for (let pageNum = 1; pageNum <= pagesToProcess; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const baseViewport = page.getViewport({ scale: 1 });
    const scale = Math.max(1, PDF_TARGET_WIDTH / baseViewport.width);
    const viewport = page.getViewport({ scale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    const ctx = canvas.getContext('2d', { alpha: false });
    await page.render({ canvasContext: ctx, viewport }).promise;

    attached.push({
      dataUrl: canvas.toDataURL('image/jpeg', 0.92),
      name: `${file.name} · p${pageNum}`,
    });
  }

  if (totalPages > pagesToProcess) {
    addErrMsg(`PDF "${file.name}" recortado a ${pagesToProcess}/${totalPages} páginas para mantener el chat ágil.`);
  }
}

function renderStrip() {
  const strip = document.getElementById('strip');
  strip.innerHTML = '';
  if (!attached.length) {
    strip.classList.remove('visible');
    return;
  }
  strip.classList.add('visible');

  attached.forEach((img, i) => {
    const d = document.createElement('div');
    d.className = 'thumb-wrap';
    d.innerHTML =
      `<img src="${img.dataUrl}" title="${esc(img.name)}" data-lightbox-src="${img.dataUrl}">` +
      `<button class="thumb-rm" type="button" data-remove-index="${i}">✕</button>`;
    strip.appendChild(d);
  });
}

function removeImg(i) {
  attached.splice(i, 1);
  renderStrip();
}

function onDrop(e) {
  e.preventDefault();
  if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files);
}

function hasFilesInDrag(e) {
  const types = Array.from(e.dataTransfer?.types ?? []);
  return types.includes('Files');
}

function onGlobalDragEnter(e) {
  if (!hasFilesInDrag(e)) return;
  e.preventDefault();
  dragDepth += 1;
  document.body.classList.add('drop-active');
}

function onGlobalDragOver(e) {
  if (!hasFilesInDrag(e)) return;
  e.preventDefault();
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
}

function onGlobalDragLeave(e) {
  if (!hasFilesInDrag(e)) return;
  e.preventDefault();
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) {
    document.body.classList.remove('drop-active');
  }
}

function onGlobalDrop(e) {
  if (!hasFilesInDrag(e)) return;
  e.preventDefault();
  dragDepth = 0;
  document.body.classList.remove('drop-active');

  const files = e.dataTransfer?.files;
  if (files && files.length) addFiles(files);
}

function setupMediaHandlers() {
  document.addEventListener('paste', e => {
    for (const item of (e.clipboardData?.items ?? [])) {
      if (item.type.startsWith('image/')) {
        const f = item.getAsFile();
        const r = new FileReader();
        r.onload = ev => {
          attached.push({ dataUrl: ev.target.result, name: 'pegado.png' });
          renderStrip();
        };
        r.readAsDataURL(f);
      }
    }
  });

  window.addEventListener('dragenter', onGlobalDragEnter);
  window.addEventListener('dragover', onGlobalDragOver);
  window.addEventListener('dragleave', onGlobalDragLeave);
  window.addEventListener('drop', onGlobalDrop);
}
