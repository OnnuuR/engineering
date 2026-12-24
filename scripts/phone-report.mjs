// `pnpm phone` komutunun saf yarısı: bayraklar, `adb` çıktısının okunması, kare sayımı, hükümler ve rapor.
// Telefon ve tarayıcı istemez; tests/unit/phone-report.test.ts sınar.
import { parseArgs } from 'node:util';

/** Hata iletisiyle çıkmak için: yığın izi yazılmaz. */
export class PhoneError extends Error {}

/**
 * Akıcılık eşikleri [kare/s, ms]: ekran 60 Hz de olsa 120 Hz de göz bunun altını takılma olarak görür. En uzun kare ayrıca
 * sınırlanır: ortalama ve p95, hızlı ekranda yarım saniyelik tek bir donmayı bile gizler.
 */
const SMOOTH = { fps: 50, p95: 34, worst: 100 };
const USABLE_FPS = 30;
/** Dokunuştan sonraki ilk boyamaya kadar geçen süre [ms]; üstü gecikme olarak hissedilir. */
const SLOW_TAP_MS = 200;
/** Kaydırıcıyı oynatırken çizimin bu kadarından fazlası ekranın dışındaysa öğrenci sonucu göremez. */
const HIDDEN_SHARE = 0.2;
/** Sürüklenen kaydırıcının ekranda bu kadardan çok yer değiştirmesi [px] hissedilir. */
const SLIP_PX = 8;
/** Sayfa açılışından kapının dokunulabilir olmasına kadar geçen süre [ms]. */
const SLOW_READY_MS = 2500;

/**
 * Komut satırı.
 * @param {string[]} args
 */
export function optionsOf(args) {
  let values;
  try {
    ({ values } = parseArgs({
      args,
      options: {
        all: { type: 'boolean', default: false },
        page: { type: 'string', multiple: true, default: [] },
        app: { type: 'string' },
        serial: { type: 'string' },
        adb: { type: 'string' },
        out: { type: 'string', default: '.phone-check' },
        cdp: { type: 'string' },
      },
    }));
  } catch (error) {
    throw new PhoneError(error instanceof Error ? error.message : String(error));
  }
  if (values.out.trim() === '') throw new PhoneError('--out bir klasör adı ister.');
  if (values.all && values.page.length > 0) throw new PhoneError('--all ile --page birlikte verilemez.');
  if (values.cdp && (values.app || values.serial || values.adb)) {
    throw new PhoneError('--cdp bu bilgisayardaki bir tarayıcıya bağlanır; --app, --serial ve --adb ile birlikte verilemez.');
  }
  return values;
}

const parts = (path) => path.split('/').filter(Boolean);

/**
 * Gezilecek sayfalar: `--all` hepsini, `--page` adı verilenleri, bayraksız koşu her dersin ilk sayfasını seçer.
 * @param {{ all: boolean, page: string[] }} options
 * @param {[id: string, path: string][]} pages
 * @returns {[id: string, path: string][]}
 */
export function pagesToWalk({ all, page }, pages) {
  if (all) return pages;
  if (page.length === 0) {
    const courses = new Set();
    return pages.filter(([, path]) => {
      const course = parts(path).slice(0, 2).join('/');
      return courses.has(course) ? false : courses.add(course);
    });
  }
  return page.map((name) => {
    const found = pages.filter(([id, path]) => id === name || parts(path).at(-1) === name);
    if (found.length === 1) return found[0];
    throw new PhoneError(
      found.length === 0
        ? `"${name}" adlı kavram sayfası yok.`
        : `"${name}" birden çok sayfanın adı; kimliğini ver: ${found.map(([id]) => id).join(', ')}`,
    );
  });
}

/**
 * `adb devices -l` çıktısı.
 * @param {string} text
 * @returns {{ serial: string, state: string, model: string }[]}
 */
export function parseDevices(text) {
  return text
    .split(/\r?\n/)
    .slice(1 + text.split(/\r?\n/).findIndex((line) => line.startsWith('List of devices')))
    .map((line) => /^(\S+)\s+(device|unauthorized|offline|no permissions|authorizing|connecting|recovery|sideload|bootloader)\b(.*)$/.exec(line.trim()))
    .filter((match) => match !== null)
    .map(([, serial, state, rest]) => ({ serial, state, model: /\bmodel:(\S+)/.exec(rest)?.[1]?.replaceAll('_', ' ') ?? '' }));
}

/**
 * Sınanacak telefon. Seçim belirsizse ya da telefon hazır değilse ne yapılacağını söyleyen bir hata fırlatır.
 * @param {ReturnType<typeof parseDevices>} devices
 * @param {string} [serial]
 */
export function chooseDevice(devices, serial) {
  const wanted = serial === undefined ? devices : devices.filter((device) => device.serial === serial);
  if (wanted.length === 0) {
    throw new PhoneError(
      serial === undefined || devices.length === 0
        ? 'Telefon görünmüyor. Kabloyu tak; telefonda Ayarlar > Telefon hakkında > Derleme numarası satırına 7 kez dokun, sonra Geliştirici seçenekleri içinde "USB hata ayıklama"yı aç. Kablo yalnızca şarj ediyorsa bildirimden "Dosya aktarımı"nı seç.'
        : `Seri numarası "${serial}" olan telefon yok. Görünenler: ${devices.map((device) => device.serial).join(', ')}`,
    );
  }
  if (wanted.some((device) => device.state === 'unauthorized' || device.state === 'authorizing') && !wanted.some(isReady)) {
    throw new PhoneError('Telefon izin bekliyor: kilidini aç ve ekrandaki "USB hata ayıklamasına izin verilsin mi?" sorusunu onayla.');
  }
  const [ready, ...others] = wanted.filter(isReady);
  if (!ready) throw new PhoneError(`Telefon hazır değil (${wanted.map(({ state }) => state).join(', ')}). Kabloyu çıkarıp yeniden tak.`);
  if (others.length > 0) {
    throw new PhoneError(`Birden çok cihaz bağlı, birini seç: ${[ready, ...others].map(({ serial: id, model }) => `--serial ${id} (${model || 'adsız'})`).join(', ')}`);
  }
  return ready;
}

const isReady = (device) => device.state === 'device';

/**
 * Kare zamanlarından [ms] akıcılık. İki kareden az veri bir şey söylemez: `null`.
 * @param {number[]} stamps
 * @returns {{ frames: number, fps: number, p95: number, worst: number } | null}
 */
export function frameStats(stamps) {
  const gaps = stamps.slice(1).map((time, index) => time - stamps[index]);
  if (gaps.length < 2) return null;
  const sorted = [...gaps].sort((a, b) => a - b);
  return {
    frames: gaps.length,
    fps: (1000 * gaps.length) / (stamps.at(-1) - stamps[0]),
    p95: sorted[Math.min(sorted.length - 1, Math.ceil(0.95 * sorted.length) - 1)],
    worst: sorted.at(-1),
  };
}

/** @param {ReturnType<typeof frameStats>} stats */
export function smoothness(stats) {
  if (stats === null) return 'ölçülemedi';
  if (stats.fps >= SMOOTH.fps && stats.p95 <= SMOOTH.p95 && stats.worst <= SMOOTH.worst) return 'akıcı';
  return stats.fps >= USABLE_FPS ? 'arada takılıyor' : 'takılıyor';
}

const px = (value) => `${Math.round(value)} px`;
const ms = (value) => `${Math.round(value)} ms`;

/**
 * Bir sayfanın ölçümlerinden bulgular. `hata`: öğrenci bir şeyi yapamaz ya da göremez. `uyarı`: yapar ama kötü hisseder.
 * Ölçülmemiş alan (sayfa o adıma gelemeden düştüyse) bulgu üretmez; düşmenin kendisi `failure` olarak gelir.
 * @param {Record<string, any>} page
 * @returns {{ level: 'hata' | 'uyarı', text: string }[]}
 */
export function findingsOf(page) {
  const found = [];
  const error = (when, text) => when && found.push({ level: 'hata', text });
  const warn = (when, text) => when && found.push({ level: 'uyarı', text });
  error(page.failure, page.failure);
  for (const text of page.errors ?? []) error(true, `konsol: ${text}`);
  error(page.overflow > 0, `sayfa yana ${px(page.overflow)} taşıyor${page.wide?.length ? ` (${page.wide.join('; ')})` : ''}`);
  error(page.gate === false, 'tahmin seçeneğine dokunmak kapıyı açmadı');
  error(page.demo === 'başlamadı' || page.demo === 'bitmedi', `gösteri ${page.demo}`);
  error(page.drag === null, 'kullanılabilir kaydırıcı yok');
  error(page.drag && !page.drag.followed, `kaydırıcı parmağı izlemedi (${page.drag?.text})`);
  error(page.drag?.slipped > SLIP_PX, `sürüklerken kaydırıcı parmağın altından ${px(page.drag?.slipped)} kaydı`);
  error(page.redrawn === false, 'kaydırıcı çizimi değiştirmedi');
  error(page.exercise === false, 'alıştırma seçime yanıt vermedi');
  error(page.quiz && page.quiz.answered < page.quiz.total, `quizde ${page.quiz?.total - page.quiz?.answered} soru cevap almadı`);
  error(page.keyboard === 'örttü', 'klavye açılınca cevap kutusu görünmüyor');
  error(page.enrolled === false, 'kartlar tekrar kuyruğuna eklenmedi');
  error(page.worked === false, '"Sıra sende" sorusu cevaba yanıt vermedi');
  warn(page.bench > HIDDEN_SHARE, `en alttaki kaydırıcıyı oynatırken çizimin yüzde ${Math.round(100 * page.bench)} kadarı ekranın dışında kalıyor`);
  warn(page.ready > SLOW_READY_MS, `sayfa geç açıldı (${ms(page.ready)})`);
  warn(page.tap?.ms > SLOW_TAP_MS, `dokunuşa geç yanıt verdi (${ms(page.tap?.ms)}, ${ms(page.tap?.busy)} betikte; ${page.tap?.what})`);
  for (const [name, stats] of [['gösteri', page.demoFrames], ['kaydırıcı', page.drag?.frames]]) {
    if (!stats) continue;
    const verdict = smoothness(stats);
    warn(verdict !== 'akıcı', `${name} ${verdict} (ortalama ${Math.round(stats.fps)} kare/s, en uzun kare ${ms(stats.worst)})`);
  }
  return found;
}

const framesText = (stats) => (stats ? `${Math.round(stats.fps)} kare/s, en uzun kare ${ms(stats.worst)}` : 'ölçülemedi');

/**
 * Koşunun künyesi: telefon, ekran, çevrim dışı sonucu ve sayım.
 * @param {{ device: Record<string, any>, pages: Record<string, any>[], offline?: { ok: boolean, text: string }, stopped?: string }} report
 */
function headerOf({ device, pages, offline, stopped }) {
  const bad = pages.filter(hasError).length;
  const warned = pages.filter((page) => !hasError(page) && page.findings.length > 0).length;
  return [
    device.phone
      ? `Telefon: ${device.name}, Android ${device.android}, ${device.app ? `uygulama ${device.app}, ` : ''}${device.browser}`
      : `TELEFON DEĞİL: ${device.browser}. Bu koşu yalnızca betiği sınar, telefon hakkında bir şey söylemez.`,
    `Ekran: ${device.width}×${device.height} px, piksel oranı ${device.ratio}, yazı ${device.fontPx} px${device.reducedMotion ? ', hareketi azalt AÇIK (gösteriler oynamaz, sonuca atlar)' : ''}`,
    ...(offline ? [`Çevrim dışı açılış: ${offline.text}`] : []),
    ...unmeasuredFrames(pages),
    keyboardLine(pages),
    ...(stopped ? [`YARIDA KALDI: ${stopped}`] : []),
    `${pages.length} sayfa gezildi: ${bad} hatalı, ${warned} uyarılı, ${pages.length - bad - warned} temiz.`,
  ];
}

/** Karesi ölçülemeyen sayfaların sayısı; hepsi ölçüldüyse satır yok. */
function unmeasuredFrames(pages) {
  const demo = pages.filter((page) => page.demo && !page.demoFrames).length;
  const drag = pages.filter((page) => page.drag && !page.drag.frames).length;
  return demo + drag > 0 ? [`Kare hızı ÖLÇÜLEMEDİ: ${demo} sayfada gösteri, ${drag} sayfada kaydırıcı`] : [];
}

/** Klavye açılmadıysa kutuyu örtmediği söylenemez: ölçülmeyen şey sorunsuz sayılmaz. */
function keyboardLine(pages) {
  const typed = pages.filter((page) => page.keyboard !== undefined);
  if (typed.length === 0) return 'Ekran klavyesi: hiç açılmadı, cevap kutusunu örtüp örtmediği ÖLÇÜLMEDİ';
  return `Ekran klavyesi: ${typed.length} sayfada açıldı, ${typed.filter((page) => page.keyboard === 'örttü').length} sayfada cevap kutusunu örttü`;
}

/** @param {Record<string, any>} page */
export const hasError = (page) => page.findings.some((finding) => finding.level === 'hata');

/**
 * Terminale yazılan özet: künye, sonra hatalı ve uyarılı sayfaların bulguları.
 * @param {Parameters<typeof headerOf>[0]} report
 */
export function summaryOf(report) {
  const lines = headerOf(report);
  const listed = [...report.pages.filter(hasError), ...report.pages.filter((page) => !hasError(page) && page.findings.length > 0)];
  for (const page of listed) lines.push('', page.name, ...page.findings.map(({ level, text }) => `  ${level}: ${text}`));
  return lines.join('\n');
}

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const html = (value) => String(value).replace(/[&<>"]/g, (character) => ESCAPES[character]);

/**
 * Ekran görüntülü rapor sayfası; görüntüler aynı klasördedir.
 * @param {Parameters<typeof headerOf>[0]} report
 */
export function reportHtml(report) {
  const cards = report.pages.map(
    (page) => `<article>
<h2>${html(page.name)}</h2>
${page.shot ? `<img src="${html(page.shot)}" alt="${html(page.name)} sayfasının ekran görüntüsü" loading="lazy">` : ''}
${page.sim ? `<p>Açılış ${page.ready === undefined ? 'ölçülemedi' : ms(page.ready)}<br>Gösteri: ${framesText(page.demoFrames)}<br>Kaydırıcı: ${framesText(page.drag?.frames)}</p>\n` : ''}<ul>${page.findings.map(({ level, text }) => `<li class="${level === 'hata' ? 'error' : 'warn'}">${html(`${level}: ${text}`)}</li>`).join('') || '<li>Sorun yok</li>'}</ul>
</article>`,
  );
  return `<!doctype html><html lang="tr"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Telefon sınaması</title>
<style>:root{color-scheme:dark}body{margin:0;padding:1.5rem;background:#0b1020;color:#e8edf7;font:16px/1.5 system-ui,sans-serif}pre{white-space:pre-wrap;font:inherit;max-width:70rem}
main{display:grid;grid-template-columns:repeat(auto-fill,minmax(17rem,1fr));gap:1rem;align-items:start}article{background:#121a2e;border-radius:.75rem;padding:1rem}h2{font-size:1rem;margin:0 0 .6rem}
img{width:100%;border-radius:.5rem}ul{margin:0;padding-left:1.1rem}.error{color:#ff9c9c}.warn{color:#ffd28a}</style>
<h1>Telefon sınaması</h1><pre>${html(headerOf(report).join('\n'))}</pre><main>${cards.join('\n')}</main></html>\n`;
}
