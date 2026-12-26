// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { STORAGE_KEY, createDefaultState, encodeStateToHash } from '../src/lib/state';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initPrintableSheet } from '../src/formato';
import { initCalculatorApp } from '../src/main';

const rootDir = resolve(__dirname, '..');

function loadHtmlBody(relativePath: string): Document {
  const fullHtml = readFileSync(resolve(rootDir, relativePath), 'utf-8');
  const parser = new DOMParser();
  const parsed = parser.parseFromString(fullHtml, 'text/html');
  document.documentElement.lang = parsed.documentElement.lang;
  document.head.innerHTML = parsed.head.innerHTML;
  document.body.innerHTML = parsed.body.innerHTML;
  return parsed;
}

describe('Integración UI de la calculadora, sorteo, pagos y enlaces hash', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.history.replaceState(null, '', '/');
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  function reload() {
    loadHtmlBody('index.html');
    initCalculatorApp();
  }

  const payment = () => document.querySelector<HTMLInputElement>('#round-checklist input')!;
  const title = () => document.querySelector<HTMLInputElement>('#tanda-title')!.value;
  const banner = () => document.getElementById('shared-link-banner')!;

  function openShared() {
    const local = JSON.stringify({ ...createDefaultState(), title: 'Alias B' });
    localStorage.setItem(STORAGE_KEY, local);
    const hash = encodeStateToHash({ ...createDefaultState(), title: 'Alias A' });
    history.replaceState({ id: 3 }, '', '/ruta/?test=1' + hash);
    reload();
    expect(title()).toBe('Alias A');
    expect(localStorage.getItem(STORAGE_KEY)).toBe(local);
    return { local, hash };
  }

  it.each([true, false])('conserva la URL y pagos al copiar (éxito: %s)', async (success) => {
    history.replaceState(null, '', '/?test=1');
    reload();
    const writeText = vi.fn(async (_url: string) => {
      if (!success) throw new Error('Sin permiso');
    });
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    document.getElementById('btn-copy-url')!.click();
    await Promise.resolve();
    expect(location.hash).toBe('');
    expect(location.search).toBe('?test=1');
    const url = writeText.mock.calls[0]![0];
    expect(url).toMatch(/\/#t=/);
    if (!success) {
      const input = document.querySelector<HTMLInputElement>('#manual-share-url')!;
      expect(input.hidden).toBe(false);
      expect(input.value).toBe(url);
      expect(input.selectionEnd).toBe(url.length);
    }
    payment().click();
    reload();
    expect(payment().checked).toBe(true);
    expect(banner().hidden).toBe(true);
  });

  it('guarda el enlace sin agregar historial y recupera pagos posteriores', () => {
    openShared();
    const length = history.length;
    document.getElementById('btn-save-shared')!.click();
    expect(location.href).toBe(location.origin + '/ruta/?test=1');
    expect(history.state).toEqual({ id: 3 });
    expect(history.length).toBe(length);
    payment().click();
    reload();
    expect(title()).toBe('Alias A');
    expect(payment().checked).toBe(true);
    expect(banner().hidden).toBe(true);
  });

  it('mantiene la importación aislada cuando falla el guardado', () => {
    const { local, hash } = openShared();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => { throw new Error(); });
    document.getElementById('btn-save-shared')!.click();
    expect(banner().hidden).toBe(false);
    expect(location.hash).toBe(hash);
    payment().click();
    expect(localStorage.getItem(STORAGE_KEY)).toBe(local);
  });

  it('recupera la tanda independiente al recargar sin enlace', () => {
    openShared();
    payment().click();
    history.replaceState(null, '', '/');
    reload();
    expect(title()).toBe('Alias B');
    expect(payment().checked).toBe(false);
  });

  it('calcula montos, valida 1 integrante, sortea turnos, reordena y persiste pagos', () => {
    loadHtmlBody('index.html');
    initCalculatorApp();

    const h1 = document.querySelector('h1');
    expect(h1?.textContent?.trim()).toBe('Calculadora de tandas y sorteo de números');
    expect(document.documentElement.lang).toBe('es-MX');

    const titleInput = document.getElementById('tanda-title') as HTMLInputElement;
    const countInput = document.getElementById('participant-count') as HTMLInputElement;
    const amountInput = document.getElementById('contribution-amount') as HTMLInputElement;
    const freqSelect = document.getElementById('frequency-select') as HTMLSelectElement;
    const startInput = document.getElementById('start-date') as HTMLInputElement;
    const errorsBox = document.getElementById('validation-errors') as HTMLDivElement;

    // 1) Probar que 1 integrante muestra alerta de validación
    countInput.value = '1';
    countInput.dispatchEvent(new Event('input'));
    expect(errorsBox.hidden).toBe(false);
    expect(errorsBox.textContent).toContain('al menos 2 integrantes');

    // 2) Configurar tanda quincenal con decimales iniciando en febrero
    titleInput.value = 'Tanda Oficina';
    countInput.value = '4';
    amountInput.value = '250.50';
    freqSelect.value = 'quincenal';
    startInput.value = '2026-02-01';
    startInput.dispatchEvent(new Event('change'));

    expect(errorsBox.hidden).toBe(true);
    expect(document.getElementById('stat-pool')?.textContent).toContain('1,002');
    expect(document.getElementById('stat-total-person')?.textContent).toContain('1,002');
    expect(document.getElementById('stat-duration')?.textContent).toBe('4 rondas');

    // 3) Cargar nombres y ejecutar sorteo justo
    const bulkNames = document.getElementById('bulk-names') as HTMLTextAreaElement;
    bulkNames.value = 'Ana\nBeto\nCarla\nDiego';
    (document.getElementById('btn-apply-names') as HTMLButtonElement).click();
    (document.getElementById('btn-shuffle-turns') as HTMLButtonElement).click();

    const badge = document.getElementById('order-mode-badge') as HTMLSpanElement;
    expect(badge.textContent).toBe('Orden por sorteo al azar');

    const rowsAfterShuffle = Array.from(
      document.querySelectorAll<HTMLInputElement>('#schedule-tbody .inline-name-input'),
    ).map((el) => el.value);
    expect([...rowsAfterShuffle].sort()).toEqual(['Ana', 'Beto', 'Carla', 'Diego']);

    // 4) Orden manual con botón ↓ en la primera fila
    const firstBeforeManual = rowsAfterShuffle[0]!;
    const secondBeforeManual = rowsAfterShuffle[1]!;
    const firstRowButtons = document.querySelectorAll<HTMLButtonElement>(
      '#schedule-tbody tr:first-child .order-btns button',
    );
    firstRowButtons[1]?.click(); // Botón bajar ↓

    const rowsAfterManual = Array.from(
      document.querySelectorAll<HTMLInputElement>('#schedule-tbody .inline-name-input'),
    ).map((el) => el.value);
    expect(rowsAfterManual[0]).toBe(secondBeforeManual);
    expect(rowsAfterManual[1]).toBe(firstBeforeManual);
    expect(badge.textContent).toBe('Orden manual');

    // 5) Vista previa y enlace de WhatsApp
    const waPreview = document.getElementById('wa-preview-content')?.textContent ?? '';
    expect(waPreview).toContain('*Tanda Oficina*');
    const waLink = document.getElementById('btn-share-whatsapp') as HTMLAnchorElement;
    expect(waLink.href.startsWith('https://wa.me/?text=')).toBe(true);

    // 6) Marcar pagos en la ronda 1 y verificar persistencia en localStorage
    const roundCheckboxes = document.querySelectorAll<HTMLInputElement>(
      '#round-checklist input[type="checkbox"]',
    );
    roundCheckboxes[0]!.checked = true;
    roundCheckboxes[0]!.dispatchEvent(new Event('change'));
    roundCheckboxes[1]!.checked = true;
    roundCheckboxes[1]!.dispatchEvent(new Event('change'));

    expect(document.getElementById('round-progress-label')?.textContent).toContain(
      'pagaron 2 de 4 integrantes (50 %)',
    );

    // Generar enlace hash y simular apertura limpia desde URL compartida
    const writeText = vi.fn<(url: string) => Promise<void>>().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    (document.getElementById('btn-copy-url') as HTMLButtonElement).click();
    const generatedHash = new URL(writeText.mock.calls[0]![0]).hash;
    expect(generatedHash.startsWith('#t=')).toBe(true);

    window.localStorage.clear();
    loadHtmlBody('index.html');
    window.history.replaceState(null, '', `/${generatedHash}`);
    initCalculatorApp();

    expect((document.getElementById('shared-link-banner') as HTMLElement).hidden).toBe(
      false,
    );
    expect((document.getElementById('tanda-title') as HTMLInputElement).value).toBe(
      'Tanda Oficina',
    );
    expect(document.getElementById('round-progress-label')?.textContent).toContain(
      'pagaron 2 de 4 integrantes',
    );
  });

  it('renderiza y personaliza el formato imprimible en /formato-de-tanda/', () => {
    loadHtmlBody('formato-de-tanda/index.html');
    initPrintableSheet();

    const rowsSelect = document.getElementById('sheet-rows') as HTMLSelectElement;
    expect(document.querySelectorAll('#sheet-turns-tbody tr')).toHaveLength(10);

    rowsSelect.value = '15';
    rowsSelect.dispatchEvent(new Event('change'));
    expect(document.querySelectorAll('#sheet-turns-tbody tr')).toHaveLength(15);
  });
});

describe('Auditoría SEO, metadatos, JSON-LD y archivos públicos requeridos', () => {
  const pages = [
    { file: 'index.html', canonical: 'https://tandafacil-mx.pages.dev/' },
    {
      file: 'como-organizar-una-tanda/index.html',
      canonical: 'https://tandafacil-mx.pages.dev/como-organizar-una-tanda/',
    },
    {
      file: 'formato-de-tanda/index.html',
      canonical: 'https://tandafacil-mx.pages.dev/formato-de-tanda/',
    },
    {
      file: 'preguntas-frecuentes/index.html',
      canonical: 'https://tandafacil-mx.pages.dev/preguntas-frecuentes/',
    },
    {
      file: 'privacidad/index.html',
      canonical: 'https://tandafacil-mx.pages.dev/privacidad/',
    },
    {
      file: 'terminos/index.html',
      canonical: 'https://tandafacil-mx.pages.dev/terminos/',
    },
    {
      file: 'contacto/index.html',
      canonical: 'https://tandafacil-mx.pages.dev/contacto/',
    },
    {
      file: '404.html',
      canonical: 'https://tandafacil-mx.pages.dev/404.html',
    },
  ];

  it('cada página cumple lang="es-MX", title, description, canonical, Open Graph y sin AdSense', () => {
    const parser = new DOMParser();

    for (const page of pages) {
      const html = readFileSync(resolve(rootDir, page.file), 'utf-8');
      const doc = parser.parseFromString(html, 'text/html');

      expect(doc.documentElement.lang).toBe('es-MX');
      expect(doc.title.trim().length).toBeGreaterThan(10);

      const desc = doc
        .querySelector('meta[name="description"]')
        ?.getAttribute('content');
      expect(desc && desc.trim().length > 30).toBe(true);

      const canonical = doc
        .querySelector('link[rel="canonical"]')
        ?.getAttribute('href');
      expect(canonical).toBe(page.canonical);

      expect(
        doc.querySelector('meta[property="og:title"]')?.getAttribute('content'),
      ).toBeTruthy();
      expect(
        doc.querySelector('meta[property="og:description"]')?.getAttribute('content'),
      ).toBeTruthy();
      expect(
        doc.querySelector('meta[property="og:url"]')?.getAttribute('content'),
      ).toBe(page.canonical);

      // Sin scripts ni claves de AdSense
      expect(html.toLowerCase()).not.toContain('adsbygoogle');
      expect(html.toLowerCase()).not.toContain('ca-pub-');
    }
  });

  it('verifica JSON-LD FAQPage, 404 noindex, contacto sin correos y archivo Google exacto', () => {
    const parser = new DOMParser();

    // FAQ JSON-LD válido
    const faqHtml = readFileSync(
      resolve(rootDir, 'preguntas-frecuentes/index.html'),
      'utf-8',
    );
    const faqDoc = parser.parseFromString(faqHtml, 'text/html');
    const jsonLdRaw = faqDoc.querySelector('script[type="application/ld+json"]')?.textContent;
    expect(jsonLdRaw).toBeTruthy();
    const jsonLd = JSON.parse(jsonLdRaw!) as { '@type': string; mainEntity: unknown[] };
    expect(jsonLd['@type']).toBe('FAQPage');
    expect(jsonLd.mainEntity.length).toBeGreaterThanOrEqual(5);

    // 404 con noindex
    const notFoundHtml = readFileSync(resolve(rootDir, '404.html'), 'utf-8');
    const notFoundDoc = parser.parseFromString(notFoundHtml, 'text/html');
    expect(
      notFoundDoc.querySelector('meta[name="robots"]')?.getAttribute('content'),
    ).toContain('noindex');

    // Contacto sin correos inventados, solo enlace a issues
    const contactHtml = readFileSync(resolve(rootDir, 'contacto/index.html'), 'utf-8');
    expect(contactHtml).toContain('https://github.com/juanma280597/tanda-facil/issues');
    expect(contactHtml).not.toContain('mailto:');
    expect(contactHtml).not.toMatch(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/);

    // Verificación Google exacta
    const googleFile = readFileSync(
      resolve(rootDir, 'public/google771980a2437c3e80.html'),
      'utf-8',
    );
    expect(googleFile).toBe('google-site-verification: google771980a2437c3e80.html');

    // robots.txt y sitemap.xml con URLs absolutas de https://tandafacil-mx.pages.dev
    const robots = readFileSync(resolve(rootDir, 'public/robots.txt'), 'utf-8');
    expect(robots).toContain('Sitemap: https://tandafacil-mx.pages.dev/sitemap.xml');
    const sitemap = readFileSync(resolve(rootDir, 'public/sitemap.xml'), 'utf-8');
    expect(sitemap).toContain('<loc>https://tandafacil-mx.pages.dev/</loc>');
    expect(sitemap).not.toContain('404.html');
  });
});
