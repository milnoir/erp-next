(function () {
  const normalize = (value) => String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

  const setupSearch = () => {
    const search = document.querySelector('[data-destination-expo-search]');
    const cards = Array.from(document.querySelectorAll('[data-destination-card]'));

    if (!search || cards.length === 0) {
      return;
    }

    const apply = () => {
      const query = normalize(search.value);
      cards.forEach((card) => {
        const text = normalize(card.getAttribute('data-search-text'));
        card.hidden = query !== '' && !text.includes(query);
      });
    };

    search.addEventListener('input', apply);
    apply();
  };

  const html2pdfUrl = 'https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js';
  const html2canvasUrl = 'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js';
  const jsPdfUrl = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js';
  let html2pdfLoading = null;
  let html2canvasLoading = null;
  let jsPdfLoading = null;
  let pdfLibrariesPreloaded = false;

  const loadScript = (url, getLibrary, loadingPromise, setLoadingPromise, errorMessage) => {
    const existing = getLibrary();
    if (existing) {
      return Promise.resolve(existing);
    }

    if (loadingPromise) {
      return loadingPromise;
    }

    const promise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = url;
      script.async = true;
      script.onload = () => {
        const library = getLibrary();
        if (!library) {
          reject(new Error(errorMessage));
          return;
        }

        resolve(library);
      };
      script.onerror = () => reject(new Error(errorMessage));
      document.head.appendChild(script);
    });

    setLoadingPromise(promise);
    return promise;
  };

  const loadHtml2Pdf = () => {
    return loadScript(
      html2pdfUrl,
      () => window.html2pdf,
      html2pdfLoading,
      (promise) => { html2pdfLoading = promise; },
      'Impossible de charger le generateur PDF.'
    );
  };

  const loadHtml2Canvas = () => {
    return loadScript(
      html2canvasUrl,
      () => window.html2canvas,
      html2canvasLoading,
      (promise) => { html2canvasLoading = promise; },
      'Impossible de charger le moteur de rendu PDF.'
    );
  };

  const loadJsPdf = () => {
    return loadScript(
      jsPdfUrl,
      () => window.jspdf && window.jspdf.jsPDF,
      jsPdfLoading,
      (promise) => { jsPdfLoading = promise; },
      'Impossible de charger le moteur PDF.'
    );
  };

  const loadPdfLibraries = async () => {
    const [html2canvas, jsPDF] = await Promise.all([
      loadHtml2Canvas().catch(() => null),
      loadJsPdf().catch(() => null),
    ]);
    const html2pdf = html2canvas && jsPDF ? null : await loadHtml2Pdf();

    return { html2pdf, html2canvas, jsPDF };
  };

  const preloadPdfLibraries = () => {
    if (pdfLibrariesPreloaded || !document.querySelector('[data-destination-pdf-download]')) {
      return;
    }

    pdfLibrariesPreloaded = true;
    loadPdfLibraries().catch((error) => {
      pdfLibrariesPreloaded = false;
      console.warn('[Triplan] PDF libraries preload failed', error);
    });
  };

  const schedulePdfLibrariesPreload = () => {
    if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(preloadPdfLibraries, { timeout: 1600 });
      return;
    }

    window.setTimeout(preloadPdfLibraries, 800);
  };

  const waitForImages = (root) => {
    const images = Array.from(root.querySelectorAll('img') || []);
    const waits = images
      .filter((image) => !image.complete)
      .map((image) => new Promise((resolve) => {
        image.addEventListener('load', resolve, { once: true });
        image.addEventListener('error', resolve, { once: true });
      }));

    return Promise.all(waits).then(() => Promise.all(images.map(image =>
      typeof image.decode === 'function' ? image.decode().catch(() => undefined) : undefined)));
  };

  const waitForFonts = (doc = document) => {
    if (!doc.fonts || !doc.fonts.ready) {
      return Promise.resolve();
    }

    return Promise.all([doc.fonts.ready, ...[400, 700, 900].map(weight => doc.fonts.load(`${weight} 12px Lato`))]).catch(() => undefined);
  };

  const waitForReflow = () => new Promise((resolve) => {
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(resolve);
    });
  });

  const forceVisibleForCapture = (element) => {
    if (!element) {
      return;
    }

    element.hidden = false;
    element.removeAttribute('aria-hidden');
    Object.assign(element.style, {
      position: 'relative',
      top: '0',
      right: 'auto',
      bottom: 'auto',
      left: '0',
      display: 'block',
      visibility: 'visible',
      opacity: '1',
      width: '794px',
      maxWidth: '794px',
      height: 'auto',
      margin: '0',
      overflow: 'visible',
      transform: 'none',
    });
  };

  const createRenderSource = async (source) => {
    const host = document.createElement('iframe');
    const content = source instanceof HTMLTemplateElement
      ? source.content.querySelector('[data-destination-pdf-source]')
      : source;
    if (!content) {
      throw new Error('Le contenu PDF de cette destination est indisponible.');
    }
    host.className = 'tp-destination-pdf-render-host';
    host.setAttribute('aria-hidden', 'true');
    host.title = 'Préparation du PDF';
    document.body.appendChild(host);
    try {
      // Measure and capture in the same fixed-width document, isolated from CRM
      // typography, responsive rules, tables and other offscreen PDF templates.
      const doc = host.contentDocument;
      doc.open();
      doc.write('<!doctype html><html><head></head><body style="margin:0"></body></html>');
      doc.close();
      const styles = Array.from(document.querySelectorAll('link[rel="stylesheet"]')).filter(link =>
        /destination-expo\.css|fonts\.googleapis\.com/.test(link.href));
      await Promise.all(styles.map(link => new Promise((resolve, reject) => {
        const copy = doc.createElement('link');
        copy.rel = 'stylesheet';
        copy.href = link.href;
        const failed = () => /destination-expo\.css/.test(copy.href) ? reject(new Error('Styles PDF indisponibles.')) : resolve();
        const timeout = window.setTimeout(failed, 15000);
        copy.onload = () => { window.clearTimeout(timeout); resolve(); };
        copy.onerror = () => { window.clearTimeout(timeout); failed(); };
        doc.head.appendChild(copy);
      })));
      const clone = doc.importNode(content, true);
      clone.setAttribute('data-destination-pdf-capture', '');
      forceVisibleForCapture(clone);
      doc.body.appendChild(clone);
      return { host, clone };
    } catch (error) {
      host.remove();
      throw error;
    }
  };

  const preparePdfImages = async (source) => {
    if (!source.dataset.pdfImagesUrl) return;
    const body = new URLSearchParams({
      action: 'triplan_destination_pdf_images',
      nonce: source.dataset.pdfImagesNonce,
      destination_id: source.dataset.pdfDestination,
    });
    const response = await fetch(source.dataset.pdfImagesUrl, { method: 'POST', credentials: 'same-origin', body });
    const result = await response.json();
    if (!response.ok || !result.success) throw new Error(result.data?.message || 'Images PDF indisponibles.');
    source.querySelectorAll('img').forEach(image => {
      const data = result.data.images[image.getAttribute('src')];
      if (!data) throw new Error('Une image du PDF est indisponible.');
      image.removeAttribute('srcset');
      image.loading = 'eager';
      image.src = data;
    });
  };

  const busyButtons = new WeakMap();
  const setButtonBusy = (button, busy) => {
    if (!button) {
      return;
    }

    if (busy) {
      if (busyButtons.has(button)) return;
      busyButtons.set(button, {
        html: button.innerHTML, disabled: button.disabled,
        attributes: ['aria-label', 'aria-busy', 'title'].map(name => [name, button.getAttribute(name)]),
      });
      button.disabled = true;
      button.setAttribute('aria-busy', 'true');
      button.setAttribute('aria-label', 'Génération du PDF en cours');
      button.setAttribute('title', 'Génération du PDF en cours');
      button.innerHTML = '<i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i>' +
        (button.hasAttribute('data-pdf-icon-only') ? '' : ' Génération…');
      return;
    }

    const original = busyButtons.get(button);
    if (!original) return;
    button.disabled = original.disabled;
    button.innerHTML = original.html;
    original.attributes.forEach(([name, value]) => {
      if (value === null) button.removeAttribute(name);
      else button.setAttribute(name, value);
    });
    busyButtons.delete(button);
  };

  const pageRenderOptions = {
    scale: 2,
    useCORS: true,
    allowTaint: false,
    backgroundColor: '#ffffff',
    logging: false,
    scrollX: 0,
    scrollY: 0,
    windowWidth: 794,
    windowHeight: 1122,
    width: 794,
    height: 1122,
    onclone: async (doc) => {
      await waitForFonts(doc);
      await waitForImages(doc);
    },
    // html2canvas clones the document. Exclude the catalogue and inactive
    // sources, while preserving styles loaded inside the CRM's main element.
    ignoreElements: (element) => element.tagName === 'TEMPLATE' || element.matches(
      '[data-destination-expo], [data-pdf-inactive], [data-destination-pdf-source]:not([data-destination-pdf-capture])'
    ),
  };

  const lockPdfPageSize = (page) => {
    Object.assign(page.style, {
      width: '794px',
      minHeight: '1122px',
      height: '1122px',
      overflow: 'hidden',
    });
  };

  const lockPdfPageSizes = (source) => {
    Array.from(source.querySelectorAll('.tp-destination-pdf-page')).forEach(lockPdfPageSize);
  };

  const canvasLooksBlank = (canvas) => {
    const context = canvas.getContext('2d');
    if (!context) {
      return false;
    }

    const width = canvas.width;
    const height = canvas.height;
    if (!width || !height) {
      return true;
    }

    const imageData = context.getImageData(0, 0, width, height).data;
    const pixelCount = imageData.length / 4;
    const stride = Math.max(1, Math.floor(pixelCount / 12000));

    for (let pixel = 0; pixel < pixelCount; pixel += stride) {
      const index = pixel * 4;
      const red = imageData[index];
      const green = imageData[index + 1];
      const blue = imageData[index + 2];
      const alpha = imageData[index + 3];

      if (alpha > 0 && (red < 245 || green < 245 || blue < 245)) {
        return false;
      }
    }

    return true;
  };

  const downloadBlob = (blob, filename) => {
    if (!blob || blob.size < 1024) {
      throw new Error('Le fichier PDF genere est vide.');
    }

    const urlApi = window.URL || window.webkitURL;
    if (!urlApi || typeof urlApi.createObjectURL !== 'function') {
      throw new Error('Le navigateur ne peut pas preparer le telechargement PDF.');
    }

    const url = urlApi.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    link.remove();

    if (typeof link.download === 'undefined') {
      window.open(url, '_blank', 'noopener');
    }

    window.setTimeout(() => {
      urlApi.revokeObjectURL(url);
    }, 60000);
  };

  const downloadPdfBlob = (pdf, filename) => {
    if (!pdf || typeof pdf.output !== 'function') {
      throw new Error('Le fichier PDF n a pas pu etre finalise.');
    }

    downloadBlob(pdf.output('blob'), filename);
  };

  const addPageLinks = (pdf, page) => {
    const pageBounds = page.getBoundingClientRect();
    if (!pageBounds.width || !pageBounds.height) {
      return;
    }

    Array.from(page.querySelectorAll('a[href]')).forEach((link) => {
      const linkBounds = link.getBoundingClientRect();
      const href = link.getAttribute('href');
      if (!href || !linkBounds.width || !linkBounds.height) {
        return;
      }

      pdf.link(
        ((linkBounds.left - pageBounds.left) / pageBounds.width) * 210,
        ((linkBounds.top - pageBounds.top) / pageBounds.height) * 297,
        (linkBounds.width / pageBounds.width) * 210,
        (linkBounds.height / pageBounds.height) * 297,
        { url: href }
      );
    });
  };

  const getContent = (page) => page.querySelector('.tp-destination-pdf-content');
  const getContentLimit = (page) => {
    const footer = page.querySelector('.tp-destination-pdf-footer');
    return footer ? footer.getBoundingClientRect().top - 18 : page.getBoundingClientRect().top + 1010;
  };

  const cropPdfPhotos = async (source) => {
    // html2canvas does not implement object-fit. Bake the cover crop into each
    // image at print resolution, instead of stretching a square photograph.
    for (const image of source.querySelectorAll('.tp-destination-pdf-hero img, .tp-destination-pdf-day__images img')) {
      if (!image.naturalWidth || !image.naturalHeight) throw new Error('Image PDF illisible.');
      const bounds = image.getBoundingClientRect();
      const canvas = source.ownerDocument.createElement('canvas');
      canvas.width = Math.round(bounds.width * 2);
      canvas.height = Math.round(bounds.height * 2);
      const ratio = Math.max(canvas.width / image.naturalWidth, canvas.height / image.naturalHeight);
      const width = canvas.width / ratio;
      const height = canvas.height / ratio;
      canvas.getContext('2d').drawImage(image, (image.naturalWidth - width) / 2, (image.naturalHeight - height) / 2, width, height, 0, 0, canvas.width, canvas.height);
      image.src = canvas.toDataURL('image/jpeg', 0.95);
    }
    await waitForImages(source);
  };
  const pageOverflows = (page) => {
    const content = getContent(page);
    // Check descendants as well: a grid's own box can fit while a child protrudes.
    return content && [content, ...content.querySelectorAll('*')].some(element =>
      element.getBoundingClientRect().bottom > getContentLimit(page) + 0.5);
  };

  const paginatePdfPages = async (source) => {
    const doc = source.ownerDocument;
    const originalPages = Array.from(source.querySelectorAll('.tp-destination-pdf-page'));
    if (!originalPages.length) return;
    const groups = [];
    let pendingTitle = null;
    const collect = (element, section) => {
      if (element.matches('.tp-destination-pdf-section-title')) {
        pendingTitle = element;
      } else if (element.matches('.tp-destination-pdf-program, .tp-destination-pdf-two-cols, .tp-destination-pdf-stack')) {
        Array.from(element.children).forEach(child => collect(child, section));
      } else {
        groups.push({ element, section, title: pendingTitle });
        pendingTitle = null;
      }
    };
    originalPages.forEach(page => {
      const section = page.querySelector('.tp-destination-pdf-header > span')?.textContent || 'Destination';
      Array.from(getContent(page)?.children || []).forEach(child => collect(child, section));
    });
    const template = originalPages[0].cloneNode(true);
    originalPages.forEach(page => page.remove());
    let page;
    let content;
    let pageCount = 0;
    const newPage = (section) => {
      if (++pageCount > 200) throw new Error('Le programme dépasse la limite de pages du PDF.');
      page = template.cloneNode(true);
      content = getContent(page);
      content.replaceChildren();
      const label = page.querySelector('.tp-destination-pdf-header > span');
      if (label) label.textContent = section;
      lockPdfPageSize(page);
      source.appendChild(page);
    };
    newPage('Destination');

    // Split an exceptionally long rich-text item without losing inline markup.
    const splitRichItem = (item, slot) => {
      const textRoot = item.querySelector('.tp-destination-pdf-richtext') ||
        (item.matches('li, .is-included, .is-excluded') ? item.lastElementChild : item);
      const walker = doc.createTreeWalker(textRoot, 4);
      const textNodes = [];
      let node;
      while ((node = walker.nextNode())) textNodes.push(node);
      const text = textNodes.map(node => node.textContent).join('');
      const cuts = Array.from(text.matchAll(/\s+/g), match => match.index + match[0].length).filter(cut => cut < text.length);
      const fragment = (cut, tail) => {
        let remaining = cut;
        let boundary = textNodes[0];
        for (const textNode of textNodes) {
          boundary = textNode;
          if (remaining <= textNode.length) break;
          remaining -= textNode.length;
        }
        const range = doc.createRange();
        range.selectNodeContents(textRoot);
        if (tail) range.setStart(boundary, remaining);
        else range.setEnd(boundary, remaining);
        const copy = item.cloneNode(true);
        const target = item === textRoot ? copy :
          (copy.querySelector('.tp-destination-pdf-richtext') || copy.lastElementChild);
        target.replaceChildren(range.cloneContents());
        return copy;
      };
      let low = 0;
      let high = cuts.length - 1;
      let best = -1;
      while (low <= high) {
        const middle = Math.floor((low + high) / 2);
        const prefix = fragment(cuts[middle], false);
        slot.appendChild(prefix);
        const fits = !pageOverflows(page);
        prefix.remove();
        if (fits) { best = middle; low = middle + 1; }
        else high = middle - 1;
      }
      if (best < 0) throw new Error('Un élément du PDF ne tient pas dans la page.');
      return [fragment(cuts[best], false), fragment(cuts[best], true)];
    };

    for (const group of groups) {
      const { element, title, section } = group;
      if (title) content.appendChild(title);
      content.appendChild(element);
      if (!pageOverflows(page)) continue;
      element.remove();

      const unitContainer = element.querySelector('.tp-destination-pdf-list, .tp-destination-pdf-inclusions, .tp-destination-pdf-qna, .tp-destination-pdf-date-grid');
      if (!unitContainer) {
        if (title) title.remove();
        if (content.children.length) newPage(section);
        if (title) content.appendChild(title);
        content.appendChild(element);
        if (pageOverflows(page)) throw new Error('Un bloc du PDF dépasse la hauteur imprimable.');
        continue;
      }
      const units = Array.from(unitContainer.children).map(node => [node]);
      const photos = element.querySelector('.tp-destination-pdf-day__images');
      // The square photo rail starts beside the day's first activity. Continued
      // text uses the full width once those photos have appeared, without duplicates.
      if (photos) {
        if (units.length) units[0].push(photos);
        else units.push([photos]);
      }
      const shellTemplate = element.cloneNode(true);
      shellTemplate.querySelector('.tp-destination-pdf-list, .tp-destination-pdf-inclusions, .tp-destination-pdf-qna, .tp-destination-pdf-date-grid').replaceChildren();
      shellTemplate.querySelector('.tp-destination-pdf-day__images')?.remove();
      let shell;
      let slot;
      let count = 0;
      const startShell = (continuation) => {
        shell = shellTemplate.cloneNode(true);
        slot = shell.querySelector('.tp-destination-pdf-list, .tp-destination-pdf-inclusions, .tp-destination-pdf-qna, .tp-destination-pdf-date-grid');
        if (continuation) {
          const heading = shell.querySelector('h2, h3');
          if (heading) heading.textContent += ' (suite)';
        }
        content.appendChild(shell);
        count = 0;
      };
      startShell(false);
      for (let index = 0; index < units.length; index += 1) {
        const batch = units[index];
        batch.forEach(unit => (unit.matches('.tp-destination-pdf-day__images') ? slot.parentElement : slot).appendChild(unit));
        if (!pageOverflows(page)) { count += batch.length; continue; }
        batch.forEach(unit => unit.remove());
        const hadPrefix = count > 0;
        if (!hadPrefix) shell.remove();
        if (title?.parentElement === content && !hadPrefix) title.remove();
        if (hadPrefix || content.children.length) {
          newPage(section);
          if (title && !title.parentElement) content.appendChild(title);
          startShell(hadPrefix || index > 0);
          index -= 1;
          continue;
        }
        // One item alone exceeds a fresh page. Split at a word boundary, preserving HTML.
        startShell(index > 0);
        if (batch.length > 1) {
          units.splice(index, 1, ...batch.map(unit => [unit]));
          index -= 1;
          continue;
        }
        const [prefix, suffix] = splitRichItem(batch[0], slot);
        slot.appendChild(prefix);
        units.splice(index + 1, 0, [suffix]);
        newPage(section);
        startShell(true);
      }
    }
    Array.from(source.querySelectorAll('.tp-destination-pdf-page')).forEach((rendered, index, pages) => {
      if (!getContent(rendered)?.children.length) { rendered.remove(); return; }
      if (pageOverflows(rendered)) throw new Error('Le contenu PDF dépasse la zone imprimable.');
      const footer = rendered.querySelector('.tp-destination-pdf-footer');
      if (footer) {
        const number = doc.createElement('span');
        number.className = 'tp-destination-pdf-page-number';
        number.textContent = `${index + 1} / ${pages.length}`;
        footer.appendChild(number);
      }
    });
  };

  const renderWithCanvas = async (source, filename, html2canvas, JsPDF) => {
    const pages = Array.from(source.querySelectorAll('.tp-destination-pdf-page'));
    if (pages.length === 0) {
      throw new Error('Aucune page PDF a exporter.');
    }

    const pdf = new JsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });

    // Capture one A4 page at the document origin; exclude the other pages from
    // each canvas clone so capture cost does not grow with the full itinerary.
    pages.forEach(page => { page.style.display = 'none'; page.setAttribute('data-pdf-inactive', ''); });

    for (let index = 0; index < pages.length; index += 1) {
      const page = pages[index];
      page.style.display = 'block';
      page.removeAttribute('data-pdf-inactive');
      lockPdfPageSize(page);
      await waitForReflow();

      const canvas = await html2canvas(page, pageRenderOptions);
      if (canvasLooksBlank(canvas)) {
        throw new Error('La page PDF capturee est vide.');
      }


      const image = canvas.toDataURL('image/jpeg', 0.96);

      if (index > 0) {
        pdf.addPage();
      }

      pdf.addImage(image, 'JPEG', 0, 0, 210, 297);
      addPageLinks(pdf, page);
      page.style.display = 'none';
      page.setAttribute('data-pdf-inactive', '');
    }

    downloadPdfBlob(pdf, filename);
  };

  const renderWithHtml2PdfFallback = (source, filename, html2pdf) => {
    const options = {
      margin: 0,
      filename,
      image: { type: 'jpeg', quality: 0.96 },
      html2canvas: {
        scale: 2,
        useCORS: true,
        allowTaint: false,
        backgroundColor: '#ffffff',
        logging: false,
        scrollX: 0,
        scrollY: 0,
        windowWidth: 794,
        windowHeight: source.scrollHeight || 1122,
        ignoreElements: pageRenderOptions.ignoreElements,
        onclone: pageRenderOptions.onclone,
      },
      jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
      pagebreak: { mode: ['css', 'legacy'], before: '.tp-destination-pdf-page:not(:first-child)' },
      enableLinks: true,
    };

    return html2pdf()
      .set(options)
      .from(source)
      .toPdf()
      .get('pdf')
      .then((pdf) => {
        downloadPdfBlob(pdf, filename);
      });
  };

  // Generates and downloads one destination's PDF from its source (an element or an inert template); throws on failure.
  const generatePdf = async (source) => {
    let renderHost = null;

    try {
      const { html2pdf, html2canvas, jsPDF } = await loadPdfLibraries();
      const renderSource = await createRenderSource(source);
      renderHost = renderSource.host;
      lockPdfPageSizes(renderSource.clone);
      await preparePdfImages(renderSource.clone);
      // html2canvas draws into a canvas owned by the calling document. Its font
      // faces must be loaded as well as those used to measure the isolated page.
      await Promise.all([waitForFonts(document), waitForFonts(renderSource.clone.ownerDocument)]);
      await waitForImages(renderSource.clone);
      await waitForReflow();
      await paginatePdfPages(renderSource.clone);
      await cropPdfPhotos(renderSource.clone);
      await waitForReflow();

      const filename = renderSource.clone.dataset.pdfFilename || 'destination-triplan.pdf';
      if (html2canvas && jsPDF) {
        await renderWithCanvas(renderSource.clone, filename, html2canvas, jsPDF);
      } else {
        await renderWithHtml2PdfFallback(renderSource.clone, filename, html2pdf);
      }
    } finally {
      if (renderHost) {
        renderHost.remove();
      }
    }
  };

  const downloadPdf = async (button) => {
    const sourceSelector = button.getAttribute('data-pdf-source');
    const source = sourceSelector ? document.querySelector(sourceSelector) : null;

    if (!source) {
      return;
    }

    setButtonBusy(button, true);

    try {
      await generatePdf(source);
    } catch (error) {
      console.error('[Triplan] PDF export failed', error);
      window.TriplanAlerts.message('Impossible de generer le PDF pour le moment.');
    } finally {
      setButtonBusy(button, false);
    }
  };

  const setupPdfButtons = () => {
    document.addEventListener('mouseover', (event) => {
      if (event.target.closest('[data-destination-pdf-download]')) {
        preloadPdfLibraries();
      }
    });

    document.addEventListener('focusin', (event) => {
      if (event.target.closest('[data-destination-pdf-download]')) {
        preloadPdfLibraries();
      }
    });

    document.addEventListener('click', (event) => {
      const button = event.target.closest('[data-destination-pdf-download]');
      if (!button || button.disabled || busyButtons.has(button)) {
        return;
      }

      event.preventDefault();
      downloadPdf(button);
    });
  };

  // CRM Next (#644) loads this file on demand, after DOMContentLoaded, and calls the same generator.
  window.TriplanDestinationPdf = { generate: generatePdf };

  document.addEventListener('DOMContentLoaded', () => {
    setupSearch();
    setupPdfButtons();
    schedulePdfLibrariesPreload();
  });
}());
