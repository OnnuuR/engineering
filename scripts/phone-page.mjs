// Telefon sınamasının (phone-check.mjs) sayfanın içinde çalışan işlevleri. Her biri metne çevrilip sayfaya gönderilir:
// kendi dışındaki hiçbir ada başvuramaz, yalnızca JSON'a çevrilebilen değerler alır ve döndürür.

/** Yeni sayfada, sayfanın kendi betiklerinden önce kurulan ölçüm: kapının hazır olduğu an ve dokunuşların gecikmesi. */
export function watch() {
  const state = (window.__telefon = { stamps: null, taps: [], ready: null });
  new MutationObserver((_, observer) => {
    if (!document.querySelector('.gate .options button')) return;
    state.ready = performance.now();
    observer.disconnect();
  }).observe(document, { childList: true, subtree: true });
  new PerformanceObserver((list) => {
    for (const { interactionId, target, duration, processingStart, processingEnd } of list.getEntries()) {
      if (interactionId) state.taps.push({ ms: duration, busy: processingEnd - processingStart, what: target?.className || target?.tagName || '?' });
    }
  }).observe({ type: 'event', durationThreshold: 16, buffered: true });
}

export const visible = () => document.visibilityState === 'visible';
export const hasSim = () => document.querySelector('[data-concept-root]')?.hasAttribute('data-sim') ?? false;
export const readyAt = () => window.__telefon.ready ?? undefined;
/** En geç boyanan dokunuş: süresi, içinde sayfanın betiğinin payı ve dokunulan öğe. */
export const slowestTap = () => window.__telefon.taps.reduce((worst, tap) => (tap.ms > worst.ms ? tap : worst), { ms: 0, busy: 0, what: '' });
export const visibleHeight = () => window.visualViewport.height;
export const shown = (selector) => document.querySelector(selector) !== null;
export const filled = (selector) => (document.querySelector(selector)?.textContent.trim() ?? '') !== '';
export const enabled = (selector) => document.querySelector(selector)?.disabled === false;
export const closeKeyboard = () => document.activeElement?.blur();
export const keyboardClosed = (full) => window.visualViewport.height > full - 40;

/** Adalar yerinde: laboratuvarın çizimi (ya da alıştırması) ve quiz sayfada. */
export const settled = () =>
  document.querySelector('.lab :is([data-sim-stage], [data-case])') !== null && document.querySelector('.quiz .items > li') !== null;

/** Ekran açık kalsın: tarayıcı desteklemiyorsa ya da izin vermezse sessizce geçilir. */
export const keepAwake = () => navigator.wakeLock?.request('screen').then(() => true, () => false);

/** Site cihaza indi mi? Servis çalışanı etkinse ön-önbellek tamamlanmıştır. */
export const offlineReady = async () => Boolean((await navigator.serviceWorker?.getRegistration())?.active);

/** Öğrencinin kendi kaydı: ilerleme ya da tekrar kuyruğunda kart. */
export async function hasProgress() {
  if (localStorage.getItem('atlas.progress.v1')) return true;
  const names = (await indexedDB.databases()).map(({ name }) => name);
  const counts = names.map(
    (name) =>
      new Promise((resolve) => {
        const request = indexedDB.open(name);
        request.onerror = () => resolve(0);
        request.onsuccess = () => {
          const db = request.result;
          const stores = [...db.objectStoreNames];
          if (stores.length === 0) return resolve(db.close() ?? 0);
          const transaction = db.transaction(stores);
          let total = 0;
          for (const store of stores) transaction.objectStore(store).count().onsuccess = (event) => (total += event.target.result);
          transaction.oncomplete = () => resolve(db.close() ?? total);
        };
      }),
  );
  return (await Promise.all(counts)).some((count) => count > 0);
}

export function screenFacts() {
  const { width, height } = window.visualViewport;
  return {
    width: Math.round(width),
    height: Math.round(height),
    ratio: Math.round(window.devicePixelRatio * 1000) / 1000,
    fontPx: parseFloat(getComputedStyle(document.documentElement).fontSize),
    reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
  };
}

/** Öğeyi ekranın ortasına getirir; parmağın dokunacağı nokta ve (varsa) üstünü örten öğe. */
export async function spotOf(selector) {
  const element = document.querySelector(selector);
  if (!element) return null;
  element.scrollIntoView({ block: 'center', behavior: 'instant' });
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const box = element.getBoundingClientRect();
  const x = box.left + box.width / 2;
  const y = box.top + box.height / 2;
  const top = document.elementFromPoint(x, y);
  const cover = top && !element.contains(top) && !top.contains(element) ? `<${top.tagName.toLowerCase()} class="${top.className}">` : null;
  const view = window.visualViewport;
  return { point: { x: x - view.offsetLeft, y: y - view.offsetTop }, cover };
}

/** Kontrollerin değerleri ve kaydırıcıların okunan metinleri. Gösteri değeri her karede, metni yalnızca bitince yazar. */
export function controlsState() {
  const inputs = [...document.querySelectorAll('.controls input')];
  return {
    values: inputs.map((input) => (input.type === 'range' ? input.value : input.checked)).join('|'),
    texts: inputs.map((input) => input.getAttribute('aria-valuetext') ?? '').join('|'),
  };
}

/**
 * Çizimi ekrana getirir ve gösteriyi izler: değerler `before` durumundan ayrılınca başlamış, kaydırıcının okunan metni
 * değişince bitmiştir (ParamControls.svelte metni gösteri boyunca dondurur). Kare zamanları yalnızca bu aralıktandır.
 */
export async function watchDemo(before) {
  document.querySelector('[data-sim-stage]').scrollIntoView({ block: 'center', behavior: 'instant' });
  const inputs = [...document.querySelectorAll('.controls input')];
  const values = () => inputs.map((input) => (input.type === 'range' ? input.value : input.checked)).join('|');
  const texts = () => inputs.map((input) => input.getAttribute('aria-valuetext') ?? '').join('|');
  const stamps = [];
  let started = null;
  const opened = performance.now();
  for (;;) {
    const now = await new Promise((resolve) => requestAnimationFrame(resolve));
    if (started === null && values() !== before.values) started = now;
    if (started !== null) stamps.push(now);
    if (texts() !== before.texts) return { state: 'bitti', stamps };
    const waited = performance.now() - opened;
    if (started === null && waited > 5000) return { state: 'başlamadı', stamps: [] };
    if (waited > 15_000) return { state: 'bitmedi', stamps: [] };
  }
}

/**
 * Öğrenci en alttaki ana kaydırıcıyı oynatırken çizimin ne kadarı ekranın dışında kalır? Yüksekliğine oranı: 0, çizim ile
 * kaydırıcıların hepsi tek ekrana sığıyor demektir.
 */
export function benchShortfall() {
  const stage = document.querySelector('[data-sim-stage]');
  const header = document.querySelector('.site-header');
  const stuck = header && ['sticky', 'fixed'].includes(getComputedStyle(header).position) ? header.getBoundingClientRect().height : 0;
  window.scrollBy({ top: stage.getBoundingClientRect().top - stuck - 4, behavior: 'instant' });
  const sliders = document.querySelectorAll('.controls > .fields input[type=range]');
  const { bottom, height } = stage.getBoundingClientRect();
  const lowest = Math.max(bottom, ...[...sliders].map((slider) => slider.getBoundingClientRect().bottom));
  return Math.max(0, Math.min(1, (lowest - window.visualViewport.height) / height));
}

/** İlk açık kaydırıcı: parmağın basacağı yer, iki ucu ve o anki değeri. */
export async function sliderSpot() {
  const slider = [...document.querySelectorAll('.controls input[type=range]')].find((input) => !input.disabled && input.getBoundingClientRect().width > 0);
  if (!slider) return null;
  const view = window.visualViewport;
  const inView = () => slider.getBoundingClientRect().bottom <= view.height;
  if (!inView()) slider.scrollIntoView({ block: 'end', behavior: 'instant' });
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  window.__telefon.slider = slider;
  const [min, max, value] = [Number(slider.min), Number(slider.max), slider.valueAsNumber];
  const box = slider.getBoundingClientRect();
  // Tutamacın ortası, kaydırıcının uçlarından yarım tutamaç içeridedir.
  const thumb = Math.min(24, box.height);
  const point = (v) => ({ x: box.left + thumb / 2 + ((v - min) / (max - min)) * (box.width - thumb) - view.offsetLeft, y: box.top + box.height / 2 - view.offsetTop });
  return { at: { value: point(value), low: point(min), high: point(max) }, value, min, max, top: box.top };
}

/** Kaydırıcının değeri ve ekrandaki yeri. Sayfanın kayması değil, bu yer önemlidir: tarayıcı içerik oynamasın diye sayfayı kaydırabilir. */
export const sliderState = () => ({ value: window.__telefon.slider.valueAsNumber, top: window.__telefon.slider.getBoundingClientRect().top });

export function recordFrames() {
  const own = (window.__telefon.stamps = []);
  const tick = (now) => {
    if (window.__telefon.stamps !== own) return;
    own.push(now);
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

export function takeFrames() {
  const { stamps } = window.__telefon;
  window.__telefon.stamps = null;
  return stamps;
}

/** Çizimin küçültülmüş özeti ve okuma tablosu. Tuvalin kendisi okunmaz: geri okunan tuvali tarayıcı ekran kartından alabilir. */
export function outcome() {
  const readout = document.querySelector('[data-sim-readout]')?.textContent ?? '';
  const canvas = document.querySelector('[data-sim-stage] canvas');
  if (!canvas) return { picture: document.querySelector('[data-sim-stage] svg')?.outerHTML ?? '', readout };
  const small = Object.assign(document.createElement('canvas'), { width: 96, height: 72 });
  const context = small.getContext('2d', { willReadFrequently: true });
  context.drawImage(canvas, 0, 0, 96, 72);
  return { picture: context.getImageData(0, 0, 96, 72).data.join(), readout };
}

export const quizKinds = () => [...document.querySelectorAll('.quiz .items > li')].map((item) => (item.querySelector('.option') ? 'choice' : 'number'));

/** Öğeyi içinde durduğu kapalı bölümleri açıp ekrana getirir; sayfada yoksa `false`. */
export function reveal(selector) {
  const element = document.querySelector(selector);
  for (let parent = element?.parentElement; parent; parent = parent.parentElement) if (parent.tagName === 'DETAILS') parent.open = true;
  element?.scrollIntoView({ block: 'center', behavior: 'instant' });
  return Boolean(element);
}

/** Klavye kutuyu örttü mü? Klavye açılmadıysa `null`: örtüp örtmediği bilinemez. */
export function keyboardOver(selector, full) {
  const view = window.visualViewport;
  const box = document.querySelector(selector).getBoundingClientRect();
  if (view.height > full - 120) return null;
  return box.top >= view.offsetTop && box.bottom <= view.offsetTop + view.height ? 'görünüyor' : 'örttü';
}

/** Bütün açılır bölümler açıkken sayfanın yana taşması [px] ve taşan ilk öğeler. */
export async function overflow() {
  for (const details of document.querySelectorAll('details')) details.open = true;
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  // `innerWidth` değil: taşan sayfayı telefon küçültüp sığdırır, `innerWidth` de onunla büyür.
  const width = document.documentElement.clientWidth;
  const over = Math.max(0, document.documentElement.scrollWidth - width);
  const scrolled = (element) => element.parentElement && (['auto', 'scroll', 'hidden', 'clip'].includes(getComputedStyle(element.parentElement).overflowX) || scrolled(element.parentElement));
  const wide = over
    ? [...document.querySelectorAll('body *')].filter((element) => element.getBoundingClientRect().right > width + 1 && !scrolled(element)).slice(0, 3)
    : [];
  return { overflow: over, wide: wide.map((element) => `<${element.tagName.toLowerCase()} class="${element.className}">`) };
}
