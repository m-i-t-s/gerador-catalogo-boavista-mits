/* ============================================================
   EXPORTAÇÃO PDF v4 — MITS
   "Fotografa" cada página .page do preview e monta um PDF A4.

   Como funciona (em duas camadas por página):
   1. Um clone isolado da página é montado fora da tela. As fotos
      são medidas (posição/tamanho exatos do preview) e depois
      trocadas por um pixel transparente do mesmo tamanho.
   2. A html-to-image captura só texto, logo e fundo — a parte
      que funciona bem em qualquer celular.
   3. Cada foto é desenhada direto no canvas (ctx.drawImage) na
      posição medida, com object-fit e grayscale reproduzidos.
      Isso evita o bug do WebKit/celular em que imagens dentro do
      SVG interno da html-to-image somem.

   Por que o PDF não abria no celular:
   - Páginas em PNG a 3x com as fotos dentro geravam PDFs enormes
     (dezenas de MB), que estouravam a memória do navegador ou
     saíam corrompidos. Agora cada página vira JPEG.
   - No celular, o navegador bloqueia downloads disparados muito
     depois do toque do usuário (a geração leva vários segundos).
     Agora, no celular, o botão vira "Abrir PDF pronto" e o
     segundo toque abre a folha de compartilhamento nativa
     (Salvar em Arquivos, WhatsApp, e-mail...) ou o download.
   - Imagens que já tinham falhado travavam a espera para sempre.
     Todas as esperas agora têm tempo-limite.
   ============================================================ */

const EXPORT_PAGE_W = 794;
const EXPORT_PAGE_H = 1123;
const EXPORT_BUTTON_LABEL = 'Baixar PDF';
const EXPORT_JPEG_QUALITY = 0.92;
const EXPORT_BLANK_GIF = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

const EXPORT_UA = navigator.userAgent || '';
const EXPORT_IS_IOS = /iP(hone|ad|od)/.test(EXPORT_UA) || (/Macintosh/.test(EXPORT_UA) && navigator.maxTouchPoints > 1);
const EXPORT_IS_ANDROID = /Android/i.test(EXPORT_UA);
const EXPORT_IS_SAFARI = /^((?!chrome|android|crios|fxios|edgios).)*safari/i.test(EXPORT_UA);
const EXPORT_IS_MOBILE = EXPORT_IS_IOS || EXPORT_IS_ANDROID || (
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(pointer: coarse)').matches &&
  window.innerWidth < 1024
);

/* Resoluções tentadas por página (a segunda é o plano B se faltar memória). */
const EXPORT_PIXEL_RATIOS = EXPORT_IS_MOBILE ? [2, 1.5] : [3, 2];

const EXPORT_BLOB_CACHE = new Map();
let exportPendingPdf = null;
let exportBusy = false;

/* ---------- utilidades gerais ---------- */

function expWithTimeout(promise, ms, label){
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('Tempo esgotado: ' + label)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function expNextFrames(){
  return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
}

function expReleaseCanvas(canvas){
  // Libera a memória de canvas imediatamente (essencial no iOS).
  if(canvas){ canvas.width = 0; canvas.height = 0; }
}

async function waitForFonts(){
  if(document.fonts && document.fonts.ready){
    try{ await expWithTimeout(document.fonts.ready, 15000, 'fontes'); }catch(error){}
  }
}

/* Espera as imagens sem nunca travar: imagens já concluídas (inclusive
   as que falharam) contam como prontas, e há tempo-limite. Usa
   addEventListener para não apagar o onerror do próprio catálogo. */
function waitForImages(container, timeoutMs = 20000){
  const images = [...container.querySelectorAll('img')].filter(img => img.getAttribute('src'));
  return Promise.all(images.map(img => {
    if(img.complete) return Promise.resolve();
    return expWithTimeout(new Promise(resolve => {
      img.addEventListener('load', resolve, { once: true });
      img.addEventListener('error', resolve, { once: true });
    }), timeoutMs, 'imagem').catch(() => {});
  }));
}

/* ---------- carregamento e decodificação de imagens ---------- */

async function expFetchBlob(src){
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = setTimeout(() => { if(controller) controller.abort(); }, 25000);
  try{
    const response = await fetch(src, { cache: 'force-cache', signal: controller ? controller.signal : undefined });
    if(!response.ok) throw new Error('HTTP ' + response.status);
    const blob = await response.blob();
    if(!blob.size) throw new Error('imagem vazia');
    return blob;
  }finally{
    clearTimeout(timer);
  }
}

/* Um download por URL completa (query string incluída) por exportação. */
function expGetBlob(src){
  if(!EXPORT_BLOB_CACHE.has(src)){
    const promise = expFetchBlob(src);
    promise.catch(() => EXPORT_BLOB_CACHE.delete(src));
    EXPORT_BLOB_CACHE.set(src, promise);
  }
  return EXPORT_BLOB_CACHE.get(src);
}

/* Decodifica já no tamanho necessário quando o navegador permite,
   economizando memória com fotos de alta resolução. */
async function expDecodeBlob(blob, targetW, targetH){
  if(typeof createImageBitmap === 'function'){
    if(targetW && targetH){
      try{
        const bitmap = await createImageBitmap(blob, { resizeWidth: targetW, resizeHeight: targetH, resizeQuality: 'high' });
        return { source: bitmap, width: bitmap.width, height: bitmap.height, release: () => bitmap.close && bitmap.close() };
      }catch(error){}
    }
    try{
      const bitmap = await createImageBitmap(blob);
      return { source: bitmap, width: bitmap.width, height: bitmap.height, release: () => bitmap.close && bitmap.close() };
    }catch(error){}
  }

  const url = URL.createObjectURL(blob);
  try{
    const img = await new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Falha ao decodificar imagem'));
      image.src = url;
    });
    try{ if(typeof img.decode === 'function') await img.decode(); }catch(error){}
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, release: () => URL.revokeObjectURL(url) };
  }catch(error){
    URL.revokeObjectURL(url);
    throw error;
  }
}

function expDecodeTarget(job, dw, dh){
  if(!job.natW || !job.natH) return null;
  const fitScale = job.fit === 'cover'
    ? Math.max(dw / job.natW, dh / job.natH)
    : Math.min(dw / job.natW, dh / job.natH);
  const scale = Math.min(1, fitScale);
  return {
    w: Math.max(1, Math.round(job.natW * scale)),
    h: Math.max(1, Math.round(job.natH * scale))
  };
}

/* ---------- desenho ---------- */

function expDrawWithObjectFit(ctx, source, natW, natH, dx, dy, dw, dh, fit){
  if(!natW || !natH) return;
  if(fit === 'cover'){
    const scale = Math.max(dw / natW, dh / natH);
    const sw = dw / scale, sh = dh / scale;
    const sx = (natW - sw) / 2, sy = (natH - sh) / 2;
    ctx.drawImage(source, sx, sy, sw, sh, dx, dy, dw, dh);
  }else if(fit === 'contain' || fit === 'scale-down'){
    const scale = Math.min(dw / natW, dh / natH);
    const w = natW * scale, h = natH * scale;
    ctx.drawImage(source, dx + (dw - w) / 2, dy + (dh - h) / 2, w, h);
  }else{
    ctx.drawImage(source, dx, dy, dw, dh);
  }
}

/* Grayscale pixel a pixel (mesma fórmula do CSS grayscale(100%)),
   garantido em qualquer navegador. */
function expApplyGrayscale(canvas){
  const ctx = canvas.getContext('2d');
  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const px = imageData.data;
  for(let i = 0; i < px.length; i += 4){
    const y = 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2];
    px[i] = px[i + 1] = px[i + 2] = y;
  }
  ctx.putImageData(imageData, 0, 0);
}

async function expDrawJob(ctx, job, scale){
  const blob = await expGetBlob(job.src);
  const dx = job.x * scale, dy = job.y * scale;
  const dw = job.w * scale, dh = job.h * scale;
  const target = expDecodeTarget(job, dw, dh);
  const decoded = await expDecodeBlob(blob, target && target.w, target && target.h);

  try{
    if(job.gray){
      const temp = document.createElement('canvas');
      temp.width = Math.max(1, Math.round(dw));
      temp.height = Math.max(1, Math.round(dh));
      const tctx = temp.getContext('2d');
      tctx.imageSmoothingEnabled = true;
      tctx.imageSmoothingQuality = 'high';
      expDrawWithObjectFit(tctx, decoded.source, decoded.width, decoded.height, 0, 0, temp.width, temp.height, job.fit);
      expApplyGrayscale(temp);
      ctx.drawImage(temp, dx, dy, dw, dh);
      expReleaseCanvas(temp);
    }else{
      expDrawWithObjectFit(ctx, decoded.source, decoded.width, decoded.height, dx, dy, dw, dh, job.fit);
    }
  }finally{
    decoded.release();
  }
}

/* ---------- preparação de uma página ---------- */

async function expPreparePage(page, stage){
  stage.innerHTML = '';

  const clone = page.cloneNode(true);
  clone.style.margin = '0';
  clone.style.boxShadow = 'none';
  clone.style.transform = 'none';
  clone.style.zoom = '1';
  clone.style.width = EXPORT_PAGE_W + 'px';
  clone.style.height = EXPORT_PAGE_H + 'px';

  const originals = [...page.querySelectorAll('img')];
  const clones = [...clone.querySelectorAll('img')];

  clones.forEach((img, index) => {
    const original = originals[index];
    img.removeAttribute('loading');
    img.removeAttribute('srcset');
    img.removeAttribute('crossorigin');
    const src = original ? (original.currentSrc || original.src || '') : '';
    img.dataset.exportSrc = src;
    if(src) img.src = src;
  });

  stage.appendChild(clone);
  await waitForImages(clone);
  await expNextFrames();

  // Mede cada foto exatamente como o layout do preview a posiciona.
  const pageRect = clone.getBoundingClientRect();
  const jobs = [];
  let missing = 0;

  clones.forEach(img => {
    const src = img.dataset.exportSrc;
    const style = getComputedStyle(img);
    const rect = img.getBoundingClientRect();
    const shown = src && style.display !== 'none' && style.visibility !== 'hidden' && rect.width >= 1 && rect.height >= 1;

    if(shown && img.naturalWidth > 0){
      jobs.push({
        src,
        x: rect.left - pageRect.left,
        y: rect.top - pageRect.top,
        w: rect.width,
        h: rect.height,
        natW: img.naturalWidth,
        natH: img.naturalHeight,
        fit: style.objectFit || 'fill',
        gray: /grayscale/i.test(style.filter || '')
      });
      // Congela o tamanho medido antes de trocar a imagem.
      img.style.width = rect.width + 'px';
      img.style.height = rect.height + 'px';
      img.style.maxWidth = 'none';
      img.style.maxHeight = 'none';
    }else if(shown){
      missing++;
    }

    img.style.visibility = 'hidden';
    img.src = EXPORT_BLANK_GIF;
  });

  await waitForImages(clone);
  await expNextFrames();
  return { clone, jobs, missing };
}

/* ---------- captura e composição ---------- */

async function expCaptureBase(clone, pixelRatio, backgroundColor, fontEmbedCSS){
  const options = {
    pixelRatio,
    cacheBust: false,
    includeQueryParams: true,
    backgroundColor,
    width: EXPORT_PAGE_W,
    height: EXPORT_PAGE_H,
    style: { margin: '0', boxShadow: 'none', transform: 'none', zoom: '1' }
  };
  if(fontEmbedCSS) options.fontEmbedCSS = fontEmbedCSS;

  // WebKit às vezes perde recursos embutidos na primeira renderização.
  const passes = (EXPORT_IS_IOS || EXPORT_IS_SAFARI) ? 2 : 1;
  let canvas = null;
  for(let pass = 0; pass < passes; pass++){
    expReleaseCanvas(canvas);
    canvas = await expWithTimeout(htmlToImage.toCanvas(clone, options), 60000, 'captura da página');
  }
  return canvas;
}

async function expRenderPageJPEG(prepared, backgroundColor, fontEmbedCSS, stats){
  let lastError;

  for(const pixelRatio of EXPORT_PIXEL_RATIOS){
    let canvas = null;
    try{
      canvas = await expCaptureBase(prepared.clone, pixelRatio, backgroundColor, fontEmbedCSS);
      const scale = canvas.width / EXPORT_PAGE_W;
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      let failed = 0;
      for(const job of prepared.jobs){
        try{
          await expDrawJob(ctx, job, scale);
        }catch(error){
          failed++;
          console.warn('Imagem não incluída no PDF:', job.src, error);
        }
      }

      const data = canvas.toDataURL('image/jpeg', EXPORT_JPEG_QUALITY);
      if(!data || data.length < 1000) throw new Error('o aparelho ficou sem memória para a página');

      stats.failedImages += failed + prepared.missing;
      return data;
    }catch(error){
      lastError = error;
      console.warn(`Página falhou em pixelRatio ${pixelRatio}; tentando resolução menor.`, error);
    }finally{
      expReleaseCanvas(canvas);
    }
  }

  throw lastError;
}

/* ---------- entrega do arquivo ---------- */

function expAnchorDownload(result){
  const a = document.createElement('a');
  a.href = result.url;
  a.download = result.filename;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => a.remove(), 0);
}

function expOpenOrDownload(result){
  if(EXPORT_IS_IOS){
    const opened = window.open(result.url, '_blank');
    if(opened) return;
  }
  expAnchorDownload(result);
}

/* Chamada diretamente no toque do usuário (sem await antes),
   para o navegador do celular permitir compartilhar/baixar. */
function expDeliverPdf(result){
  /*
    Sempre abre o PDF pronto em uma nova aba primeiro.
    Assim dá para conferir todas as páginas antes de usar
    o botão Compartilhar/Salvar do próprio navegador.
  */
  const opened = window.open(result.url, '_blank');

  if(opened){
    try{ opened.opener = null; }catch(error){}
    return;
  }

  /*
    Fallback caso o navegador bloqueie a nova aba.
  */
  expAnchorDownload(result);
}

function expClearPending(){
  if(!exportPendingPdf) return;
  try{ URL.revokeObjectURL(exportPendingPdf.url); }catch(error){}
  exportPendingPdf = null;
  const button = document.getElementById('print');
  if(button){
    button.textContent = EXPORT_BUTTON_LABEL;
    button.classList.remove('primary-button');
    button.classList.add('secondary-button');
  }
}

function expSetPending(result){
  expClearPending();
  exportPendingPdf = result;
  els.print.textContent = 'Abrir PDF pronto';
  els.print.classList.remove('secondary-button');
  els.print.classList.add('primary-button');
  if(els.status) els.status.textContent = 'PDF pronto. Toque em "Abrir PDF pronto" para salvar ou compartilhar.';
}

/* Se o catálogo mudar, o PDF pronto deixa de valer. */
(function watchCatalogChanges(){
  const catalog = document.getElementById('catalog');
  if(catalog && typeof MutationObserver === 'function'){
    new MutationObserver(() => { if(!exportBusy) expClearPending(); })
      .observe(catalog, { childList: true });
  }
})();

/* ---------- exportação ---------- */

async function downloadPDF(){
  // Segundo toque no celular: entrega o PDF já gerado.
  if(exportPendingPdf){
    expDeliverPdf(exportPendingPdf);
    return;
  }
  if(exportBusy) return;

  const pages = [...els.catalog.querySelectorAll('.page')];
  if(!pages.length) return;

  if(!window.htmlToImage || !window.jspdf){
    alert('Bibliotecas de exportação não carregaram. Confira a conexão e recarregue a página.');
    return;
  }

  exportBusy = true;
  els.print.disabled = true;
  const setLabel = text => { els.print.textContent = text; };
  setLabel('Preparando...');

  const stage = document.createElement('div');
  stage.setAttribute('aria-hidden', 'true');
  stage.style.cssText = `position:fixed;left:-10000px;top:0;width:${EXPORT_PAGE_W}px;height:${EXPORT_PAGE_H}px;overflow:hidden;pointer-events:none;`;
  document.body.appendChild(stage);
  document.body.classList.add('exporting-pdf');

  const stats = { failedImages: 0 };
  let result = null;

  try{
    await waitForFonts();
    await waitForImages(els.catalog);

    setLabel('Embutindo fontes...');
    let fontEmbedCSS = '';
    try{
      fontEmbedCSS = await expWithTimeout(htmlToImage.getFontEmbedCSS(els.catalog), 30000, 'fontes');
    }catch(error){
      console.warn('Fontes serão embutidas página a página.', error);
    }

    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });

    for(let i = 0; i < pages.length; i++){
      setLabel(`Página ${i + 1}/${pages.length}...`);
      const page = pages[i];
      const isDark = page.classList.contains('catalog-cover') || page.classList.contains('catalog-back-cover');
      const backgroundColor = isDark ? '#000000' : '#ffffff';

      const prepared = await expPreparePage(page, stage);
      const jpeg = await expRenderPageJPEG(prepared, backgroundColor, fontEmbedCSS, stats);
      stage.innerHTML = '';

      if(i > 0) pdf.addPage('a4', 'portrait');
      pdf.addImage(jpeg, 'JPEG', 0, 0, 210, 297, `mits-page-${i}`, 'FAST');
    }

    setLabel('Finalizando PDF...');
    const blob = pdf.output('blob');
    const slug = (els.coverLine1.value || 'catalogo')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const filename = `${slug || 'catalogo'}-mits.pdf`;
    result = { blob, filename, url: URL.createObjectURL(blob) };
  }catch(error){
    console.error(error);
    alert('O PDF não foi gerado.\n\nDetalhe: ' + (error && error.message ? error.message : error) + '\n\nSe continuar, tente com menos obras selecionadas.');
  }finally{
    document.body.classList.remove('exporting-pdf');
    stage.remove();
    EXPORT_BLOB_CACHE.clear();
    exportBusy = false;
    els.print.disabled = false;
    setLabel(EXPORT_BUTTON_LABEL);
  }

  if(!result) return;

  if(EXPORT_IS_MOBILE){
    expSetPending(result);
  }else{
    expAnchorDownload(result);
    setTimeout(() => URL.revokeObjectURL(result.url), 60000);
  }

  if(stats.failedImages){
    alert(`Atenção: ${stats.failedImages} imagem(ns) não puderam ser incluídas no PDF. Confira se elas aparecem no preview.`);
  }
}
