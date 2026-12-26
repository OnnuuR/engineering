#!/usr/bin/env node
/*
 * Derlenmiş siteyi (astro build çıktısı), bilinmeyen bir alt yolun altında ve korumalı bir
 * çerçevede açılabilen, kendi kendine yeten bir önizleme paketine çevirir. Kaynağa dokunmaz.
 *
 * KULLANIM
 *   pnpm build
 *   pnpm preview:bundle --surum <sıra adı> --tarih <YYYY-AA-GG...>
 *
 *   --surum          (zorunlu) kutuda görünen sıra adı; ör. 1, 2, 3 (commit kimliği kabul edilmez: sayfa herkese açık olabilir)
 *   --tarih          (zorunlu) derleme tarihi; ör. "$(git log -1 --format=%cI)"
 *   --dist           derlenmiş site (varsayılan: dist)
 *   --cikti          paketin yazılacağı dizin (varsayılan: .preview-site)
 *   --guncellemeler  [{ "tarih": "YYYY-AA-GG", "metin": "Tek cümle." }, ...], yeniden eskiye (varsayılan: scripts/preview-updates.json)
 *   --moduller       rolldown'ın bulunduğu node_modules (varsayılan: node_modules; rolldown oraya Vite ile gelir)
 *   --arama-etiketi  barındıranın arama özeti için okuduğu meta etiketinin adı; verilmezse etiket yazılmaz
 *   --yedeksiz       depolama yedeğini koymaz; yalnızca kaynağın kendi davranışını ölçmek için
 *
 * Varsayılan yollar depo köküne, elle verilen yollar çalışılan dizine göredir.
 *
 * Çıktı dizini her koşuda silinip baştan kurulur (içinde bu betiğin ürettiği bir paket yoksa ve
 * dizin boş değilse betik durur). Beklenmeyen her durumda (tanınmayan kök yol, kırık bağ, değişen
 * modül biçimi, sınır aşımı) sessizce bozuk paket üretmek yerine hata verir.
 *
 * NEDEN TEK KLASİK BETİK: `allow-same-origin` olmayan çerçevede sayfanın kaynağı "null"dır; modül
 * betikleri, dinamik import, fetch ve yazı tipi dosyaları o durumda CORS başlığı ister. Bütün
 * modüller sayfaların `defer` ile yüklediği tek IIFE'de toplanır, kart verisi sayfaya, yazı
 * tipleri CSS'e gömülür; paket sunucunun CORS başlığına bağlı kalmaz.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const KOK = fileURLToPath(new URL('..', import.meta.url));
const { values: arg } = parseArgs({
  options: {
    dist: { type: 'string', default: path.join(KOK, 'dist') },
    cikti: { type: 'string', default: path.join(KOK, '.preview-site') },
    surum: { type: 'string' },
    tarih: { type: 'string' },
    guncellemeler: { type: 'string', default: path.join(KOK, 'scripts/preview-updates.json') },
    moduller: { type: 'string', default: path.join(KOK, 'node_modules') },
    'arama-etiketi': { type: 'string' },
    yedeksiz: { type: 'boolean', default: false },
  },
});
const dur = (ileti) => {
  throw new Error(`bundle: ${ileti}`);
};
for (const ad of ['surum', 'tarih']) if (!arg[ad]) dur(`--${ad} gerekli`);
if (/^(?=.*[a-f])[0-9a-f]{7,40}$/i.test(arg.surum)) dur('--surum bir commit kimliğine benziyor; kutuda görüneceği için sıra adı verin (ör. 1)');
const ARAMA_ETIKETI = arg['arama-etiketi'];
if (ARAMA_ETIKETI !== undefined && !/^[a-z][a-z0-9:_-]{0,40}$/.test(ARAMA_ETIKETI)) {
  dur('--arama-etiketi küçük harfle başlayan, en çok 41 karakterlik bir ad olmalı (a-z, 0-9, ":", "_", "-")');
}

const DIST = path.resolve(arg.dist);
const CIKTI = path.resolve(arg.cikti);
const MODULLER = path.resolve(arg.moduller);
const ISARET = 'data-onizleme-surumu';

const ARAMA =
  'Türkçe, etkileşimli bir mühendislik ders sitesinin önizlemesi. Her kavram sayfasında önce bir tahmin yapılır, ' +
  'sonra kaydırıcılarla canlı bir simülasyon oynatılır, kısa bir quiz çözülür ve kartlar aralıklı tekrar kuyruğuna eklenir. ' +
  'Konular makine mühendisliğinin on iki dersinden: statik, termodinamik, malzeme, dinamik, mukavemet, akışkanlar, makine teorisi, ' +
  'makine elemanları, ısı transferi, kontrol, titreşim ve imal usulleri. ' +
  'Koyu lacivert zeminde mavi ve turuncu çizimler, formüller ve kartlar vardır; ana sayfada sürüm ve son güncellemeler yazar.';
if (ARAMA.length >= 600) dur('arama metni 600 karakterden kısa olmalı');

/** Yalnızca barındırıcıya, kurulu uygulamaya ya da çevrim dışı kullanıma ait dosyalar. */
const DISARIDA = [/^_headers$/, /^robots\.txt$/, /^sitemap.*\.xml$/, /^manifest\.webmanifest$/, /^sw\.js$/, /^workbox-.*\.js$/, /^icons\//, /^cevrimdisi\//];
const IZINLI = new Set(['.html', '.css', '.js', '.json', '.svg', '.png', '.jpg', '.jpeg', '.gif', '.webp', '.woff2', '.woff', '.ttf']);

// ---------------------------------------------------------------- girdi

const dosyalar = new Set(
  fs
    .readdirSync(DIST, { recursive: true, withFileTypes: true })
    .filter((d) => d.isFile())
    .map((d) => path.relative(DIST, path.join(d.parentPath, d.name)).split(path.sep).join('/')),
);
if (!dosyalar.has('index.html')) dur(`${DIST} içinde index.html yok`);
const disarida = (yol) => DISARIDA.some((k) => k.test(yol));
const oku = (yol) => fs.readFileSync(path.join(DIST, yol), 'utf8');

/**
 * Kaynaktaki yolun paketteki adı. Barındırıcı "_" ile başlayan yol parçalarını kendine ayırır:
 * "_astro/_concept_.X.css" -> "varlik/concept.css". Derinlik değişmez, göreli önekler geçerli kalır. Stil ve betik adında
 * içerik özeti yoktur: özet her derlemede değişir ve hiçbir satırı değişmeyen sayfaları da yeniden yükletirdi.
 */
const VARLIK_DIZINI = 'varlik';
const cikisAdi = (yol) =>
  yol
    .replace(/^_astro\//, `${VARLIK_DIZINI}/`)
    .split('/')
    .map((p) => (p.startsWith('_') ? p.replace(/^_+/, '').replace(/^([^.]*?)_+(?=\.|$)/, '$1') : p))
    .join('/')
    .replace(new RegExp(`^(${VARLIK_DIZINI}/[^./]+)\\.[\\w-]{8}\\.css$`), '$1.css');
const adlar = new Map();
for (const d of dosyalar) {
  const c = cikisAdi(d);
  if (adlar.has(c)) dur(`ad çakışması: "${d}" ve "${adlar.get(c)}" pakette aynı adı alıyor (${c})`);
  adlar.set(c, d);
}

/** Kökten başlayan adresi kaynaktaki dosyaya çevirir: "/makine/#x" -> { yol: "makine/index.html", ek: "#x" }. Tanınmıyorsa null. */
function coz(adres) {
  const m = /^\/(?!\/)([^?#]*)(\?[^#]*)?(#.*)?$/.exec(adres);
  if (!m) return null;
  let yol;
  try {
    yol = decodeURIComponent(m[1]);
  } catch {
    return null;
  }
  for (const aday of [yol, `${yol}index.html`, `${yol}/index.html`]) {
    if (dosyalar.has(aday)) return { yol: aday, ek: m[3] ?? '' };
  }
  return null;
}
const kokOf = (sayfa) => '../'.repeat(sayfa.split('/').length - 1) || './';

// ---------------------------------------------------------------- çıktı

const yazilan = new Map();
/** `yol` kaynaktaki addır; pakete `cikisAdi` ile girer. Pakete yazılan başvurular da aynı işlevden geçer. */
const koy = (yol, icerik) => yazilan.set(cikisAdi(yol), Buffer.isBuffer(icerik) ? icerik : Buffer.from(icerik));
const kacis = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const VARLIK = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#34;': '"', '&#39;': "'", '&#38;': '&' };
const coz_ = (s) => s.replace(/&(?:amp|lt|gt|quot|#34|#39|#38);/g, (v) => VARLIK[v]);

// ---------------------------------------------------------------- CSS

const MIME = { '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf' };

/** `taban`: CSS'in durduğu yerden köke göreli önek. */
function cssCevir(css, taban) {
  // Yazı tipi: önce gömülü woff2, o engellenirse aynı dosyanın göreli yolu. woff ve ttf eski tarayıcılar içindi.
  css = css.replace(/@font-face\s*\{[^}]*\}/g, (blok) =>
    blok.replace(/src\s*:\s*([^;}]+)/, (hepsi, deger) => {
      const adres = /url\(\s*["']?(\/[^"')]+\.woff2)["']?\s*\)/.exec(deger)?.[1];
      if (!adres) return hepsi;
      const hedef = coz(adres) ?? dur(`yazı tipi yok: ${adres}`);
      const ham = fs.readFileSync(path.join(DIST, hedef.yol));
      koy(hedef.yol, ham);
      return `src:url(data:${MIME['.woff2']};base64,${ham.toString('base64')}) format("woff2"),url(${taban}${cikisAdi(hedef.yol)}) format("woff2")`;
    }),
  );
  return css.replace(/url\(\s*(["']?)(\/[^"')]*)\1\s*\)/g, (_, __, adres) => {
    const hedef = coz(adres) ?? dur(`CSS'te tanınmayan kök yol: ${adres}`);
    koy(hedef.yol, fs.readFileSync(path.join(DIST, hedef.yol)));
    return `url(${taban}${cikisAdi(hedef.yol)}${hedef.ek})`;
  });
}

// ---------------------------------------------------------------- JS

const bul = (paket) => {
  const adaylar = [path.join(MODULLER, paket)];
  const pnpm = path.join(MODULLER, '.pnpm');
  if (fs.existsSync(pnpm)) {
    const uygun = fs.readdirSync(pnpm).filter((d) => d.startsWith(`${paket}@`));
    uygun.sort((a, b) => b.localeCompare(a, 'en', { numeric: true }));
    for (const d of uygun) adaylar.push(path.join(pnpm, d, 'node_modules', paket));
  }
  return adaylar.find((a) => fs.existsSync(path.join(a, 'package.json'))) ?? dur(`${paket} bulunamadı (${MODULLER})`);
};

/** Cihaz veritabanı açılamıyorsa tekrar kuyruğu `localStorage`da (o da yoksa onun bellek içi yedeğinde) tutulur. */
function dbYedegi(kod) {
  const adlar = {};
  for (const ad of ['countMissing', 'enrollCards', 'loadAll', 'logReview']) {
    adlar[ad] = new RegExp(`\\b${ad}:\\(\\)=>([\\w$]+)`).exec(kod)?.[1] ?? dur(`tekrar veritabanı modülünde ${ad} bulunamadı`);
    if (!new RegExp(`async function ${adlar[ad].replace(/\$/g, '\\$')}\\(`).test(kod)) dur(`${ad} bir işlev bildirimi değil`);
  }
  return `${kod}
;(() => {
  const asil = { countMissing: ${adlar.countMissing}, enrollCards: ${adlar.enrollCards}, loadAll: ${adlar.loadAll}, logReview: ${adlar.logReview} };
  const ANAHTAR = 'atlas.onizleme.tekrar.v1';
  let bellek = null;
  const oku = () => {
    if (bellek) return bellek;
    try { return JSON.parse(localStorage.getItem(ANAHTAR)) ?? { enrollments: [], events: [] }; } catch { return { enrollments: [], events: [] }; }
  };
  const yaz = (d) => { try { localStorage.setItem(ANAHTAR, JSON.stringify(d)); } catch { bellek = d; } };
  const eksik = (d, id, anahtarlar) => {
    const var_ = new Set(d.enrollments.filter((e) => e.conceptId === id).map((e) => e.cardKey));
    return anahtarlar.filter((a) => !var_.has(a));
  };
  const yedek = {
    async countMissing(id, anahtarlar) { return eksik(oku(), id, anahtarlar).length; },
    async enrollCards(id, anahtarlar, simdi) {
      const d = oku(), yeni = eksik(d, id, anahtarlar);
      yaz({ ...d, enrollments: [...d.enrollments, ...yeni.map((cardKey) => ({ cardKey, conceptId: id, enrolledAt: simdi }))] });
      return yeni.length;
    },
    async logReview(cardKey, grade, ts, gorulen) {
      const d = oku();
      if (d.events.filter((e) => e.cardKey === cardKey).length !== gorulen) return false;
      yaz({ ...d, events: [...d.events, { cardKey, grade, ts }] });
      return true;
    },
    async loadAll() { return oku(); },
  };
  // Bir kez denenir: gerçek veritabanı açılıyorsa hep o kullanılır.
  let secim;
  const sec = () => (secim ??= asil.loadAll().then(() => asil, () => yedek));
  ${Object.entries(adlar)
    .map(([ad, yerel]) => `${yerel} = async (...a) => (await sec()).${ad}(...a);`)
    .join('\n  ')}
})();
`;
}

/** Modülü paketlenmeden önce uyarlar. */
function modulCevir(yol, kod, sayac) {
  // Derleyicinin ön yükleme listesi: "_astro/..." dizgeleri paketteki adlarını alır.
  kod = kod.replace(/(["'`])(_astro\/[^"'`]+)\1/g, (_, t, d) => {
    if (!dosyalar.has(d)) dur(`${yol}: ön yükleme listesinde tanınmayan dosya "${d}"`);
    return `${t}${cikisAdi(d)}${t}`;
  });
  if (/\/preload-helper\.[^/]+\.js$/.test(yol)) {
    // Derleyicinin ön yükleme yardımcısı "/" önekli adresler kurar. JS'in tamamı zaten bu pakette; yalnızca CSS kalır.
    const ad = /export\{([\w$]+) as ([\w$]+)\};?\s*$/.exec(kod)?.[2] ?? dur('ön yükleme yardımcısının biçimi değişmiş');
    return `const css = new Map();
const yukle = (d) => { if (!css.has(d)) css.set(d, new Promise((tamam, hata) => {
  const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = self.__atlas.kok + d;
  if ([...document.styleSheets].some((s) => s.href === l.href)) return tamam();
  l.onload = tamam; l.onerror = () => { css.delete(d); hata(new Error('CSS yüklenemedi: ' + d)); }; document.head.append(l); }));
  return css.get(d); };
const f = (al, dep) => Promise.all((dep ?? []).filter((d) => d.endsWith('.css')).map(yukle)).then(al);
export { f as ${ad} };`;
  }
  if (/\bimport\.meta\b/.test(kod)) dur(`${yol}: import.meta kullanımı desteklenmiyor`);
  if (kod.includes('/sw.js')) {
    const yeni = kod.replace(/(["'`])serviceWorker\1\s*in\s*navigator/g, 'false');
    if (yeni === kod) dur(`${yol}: servis çalışanı kaydı kapatılamadı`);
    sayac.sw += 1;
    return yeni;
  }
  if (/enrollments:/.test(kod) && /reviewLog:/.test(kod) && /countMissing/.test(kod)) {
    sayac.db += 1;
    return arg.yedeksiz ? kod : dbYedegi(kod);
  }
  return kod;
}

async function jsPaketi() {
  const rolldown = bul('rolldown');
  const giris = JSON.parse(fs.readFileSync(path.join(rolldown, 'package.json'), 'utf8')).exports['.'];
  const { rolldown: kur } = await import(pathToFileURL(path.join(rolldown, giris.import ?? giris.default ?? giris)).href);
  // Servis çalışanı kitaplığı listede yer almaz: onu yalnızca kapatılan kayıt ister, paketleyici eler.
  const moduller = [...dosyalar].filter((d) => /^_astro\/.*\.m?js$/.test(d) && !/\/workbox-/.test(d)).sort();
  if (moduller.length === 0) dur('_astro altında JS yok');
  const sayac = { sw: 0, db: 0 };
  const GIRIS = '\0atlas-giris';
  const paket = await kur({
    input: GIRIS,
    platform: 'browser',
    onLog(duzey, kayit) {
      if (kayit.code === 'UNRESOLVED_IMPORT') dur(kayit.message);
      if (duzey === 'warn' && kayit.code !== 'EVAL') console.warn(`uyarı (JS): ${kayit.message}`);
    },
    plugins: [
      {
        name: 'atlas',
        resolveId: (id) => (id === GIRIS ? id : null),
        load: (id) => {
          if (id === GIRIS) {
            return `self.__atlas.hazir({\n${moduller.map((m) => `${JSON.stringify(cikisAdi(m))}: () => import(${JSON.stringify(path.join(DIST, m))}),`).join('\n')}\n});`;
          }
          const yol = path.relative(DIST, id).split(path.sep).join('/');
          return dosyalar.has(yol) ? modulCevir(yol, oku(yol), sayac) : null;
        },
      },
    ],
  });
  const { output } = await paket.generate({ format: 'iife', codeSplitting: false, minify: true });
  await paket.close?.();
  if (output.length !== 1) dur(`tek JS dosyası beklenirken ${output.length} çıktı üretildi`);
  if (sayac.sw !== 1) dur(`servis çalışanını kaydeden 1 modül beklenirdi, ${sayac.sw} bulundu`);
  if (sayac.db !== 1) dur(`tekrar veritabanını tutan 1 modül beklenirdi, ${sayac.db} bulundu`);
  const kod = output[0].code;
  if (kod.includes('/sw.js') || /serviceWorker\.register/.test(kod)) dur('servis çalışanı kaydı pakette kalmış');
  // Betiğin ürettiği `href="/..."` bağlarını çalışma anındaki düzeltici çevirir; başka kök yol kabul edilmez.
  const kokBag = new Set();
  for (const m of kod.matchAll(/(["'`])(\/[^"'`\s<>\\]*)\1/g)) {
    if (!coz(m[2])) continue;
    if (!/href=$/.test(kod.slice(Math.max(0, m.index - 5), m.index)) && m[2] !== '/') dur(`JS içinde çevrilemeyen kök yol: ${m[2]}`);
    if (m[2] !== '/') kokBag.add(m[2]);
  }
  const yol = `${VARLIK_DIZINI}/atlas.js`;
  koy(yol, kod);
  return { yol, moduller: new Set(moduller), kokBag: [...kokBag] };
}

// ---------------------------------------------------------------- her sayfanın başındaki betik

const GECICI = 'Bu önizlemede ilerlemen ve kartların kalıcı saklanmaz: önizlemeyi kapatır ya da yenilersen silinir.';

function basBetigi(kok) {
  const yedek = `
  // localStorage / sessionStorage yoksa ya da erişimde hata fırlatıyorsa bellek içi yedek. Kayıt aynı çerçevede sayfadan
  // sayfaya pencere adında taşınır, çerçeve kapanınca silinir. Ada yalnızca bu durumda ve ilk kayıtta dokunulur; çerçevenin
  // önceden bir adı varsa yerini kayıt alır, yoksa "kuyruğa eklendi" denen kartlar ilk sayfa değişiminde kaybolurdu.
  const ON = 'atlas-onizleme:';
  let kayit = {}, gecici = false;
  try { if (window.name.startsWith(ON)) kayit = JSON.parse(window.name.slice(ON.length)); } catch {}
  const tasi = () => { try { window.name = ON + JSON.stringify(kayit); } catch {} };
  for (const ad of ['localStorage', 'sessionStorage']) {
    try { const d = window[ad]; d.setItem('atlas.deneme', '1'); d.removeItem('atlas.deneme'); continue; } catch {}
    if (ad === 'localStorage') gecici = true;
    const v = (kayit[ad] ??= {}), var_ = (k) => Object.prototype.hasOwnProperty.call(v, k);
    const depo = {
      getItem: (k) => (var_(k) ? v[k] : null),
      setItem: (k, d) => { v[k] = String(d); tasi(); },
      removeItem: (k) => { delete v[k]; tasi(); },
      clear: () => { for (const k in v) delete v[k]; tasi(); },
      key: (i) => Object.keys(v)[i] ?? null,
      get length() { return Object.keys(v).length; },
    };
    try { Object.defineProperty(window, ad, { value: depo, configurable: true }); } catch {}
  }
  // Kalıcı depolama yoksa sayfa bunu söyler: ana sayfadaki kutuda, alt bilgide ve kartların eklendiği yerde.
  if (gecici) {
    addEventListener('DOMContentLoaded', () => {
      for (const e of document.querySelectorAll('[data-atlas-gecici]')) e.hidden = false;
      for (const e of document.querySelectorAll('[data-atlas-sakla]')) e.textContent = 'yalnızca bu önizleme açık kaldığı sürece saklanır';
    });
    const isaretle = () => {
      for (const e of document.querySelectorAll('.after > .enroll:not([data-atlas-not])')) {
        e.dataset.atlasNot = '';
        const p = document.createElement('p');
        p.className = 'small muted';
        p.textContent = ${JSON.stringify(GECICI)};
        e.after(p);
        const t = e.parentElement.querySelector('textarea');
        if (t) t.placeholder = 'Kendi cümlen. Yalnızca bu önizleme açıkken saklanır.';
      }
    };
    new MutationObserver(isaretle).observe(document, { subtree: true, childList: true });
  }`;
  return `<script>(() => {${arg.yedeksiz ? '' : yedek}
  // Paketin betiği: modüller buradan istenir (adalar ve sayfa betikleri).
  const kok = ${JSON.stringify(kok)};
  let coz;
  const moduller = new Promise((r) => (coz = r));
  const al = (ad) => moduller.then((m) => { const f = m[String(ad).replace(/^.*?(${VARLIK_DIZINI}\\/[^?#]+).*$/, '$1')]; if (!f) throw new Error('Modül yok: ' + ad); return f(); });
  self.__atlas = {
    kok: new URL(kok, document.baseURI).href,
    al,
    hazir(m) { const s = document.currentScript; coz(m); for (const ad of (s.dataset.girisler || '').split(' ')) if (ad) al(ad); },
  };
  // Sayfaya gömülü veri: kaynağı "null" olan çerçevede fetch kendi dosyasına da ulaşamayabilir.
  const asil = window.fetch;
  window.fetch = function (adres, ...ek) {
    const veri = typeof adres === 'string' && document.querySelector('script[data-atlas-veri="' + CSS.escape(adres) + '"]');
    return veri ? Promise.resolve(new Response(veri.textContent, { headers: { 'Content-Type': 'application/json' } })) : asil.call(this, adres, ...ek);
  };
  // Form göndermeye izin verilmeyen çerçevede tarayıcı submit olayını hiç üretmez (sayısal quiz maddeleri cevap almaz).
  // Olay burada elle verilir; Enter da tarayıcıda gönderme düğmesinin tıklaması olarak gelir. Gerçek gönderim yoktur.
  addEventListener('click', (e) => {
    const d = e.target instanceof Element ? e.target.closest('button, input') : null;
    if (!d || d.type !== 'submit' || !d.form || d.disabled || e.defaultPrevented) return;
    e.preventDefault();
    if (d.form.noValidate || d.form.reportValidity()) d.form.dispatchEvent(new SubmitEvent('submit', { bubbles: true, cancelable: true, submitter: d }));
  });
  // Betiklerin sonradan eklediği kökten başlayan bağlar ("/tekrar/") bu sayfaya göre çevrilir.
  const duzelt = (a) => {
    const m = /^\\/(?!\\/)([^?#]*)[^#]*(#.*)?$/.exec(a.getAttribute('href') ?? '');
    if (m) a.setAttribute('href', kok + (/\\.[a-z0-9]+$/i.test(m[1]) ? m[1] : m[1].replace(/([^/])$/, '$1/') + 'index.html') + (m[2] ?? ''));
  };
  new MutationObserver((liste) => {
    for (const k of liste) {
      if (k.type === 'attributes') duzelt(k.target);
      else for (const n of k.addedNodes) if (n.nodeType === 1) { if (n.matches('a[href^="/"]')) duzelt(n); n.querySelectorAll('a[href^="/"]').forEach(duzelt); }
    }
  }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['href'] });
})();</script>`;
}

// ---------------------------------------------------------------- HTML

const ADRES = new Set(['href', 'src', 'poster', 'action', 'formaction', 'data', 'xlink:href', 'component-url', 'renderer-url', 'before-hydration-url']);
const MODUL = new Set(['component-url', 'renderer-url', 'before-hydration-url']);
const PARCA = /<!--[\s\S]*?-->|<script\b[^>]*>[\s\S]*?<\/script>|<style\b[^>]*>[\s\S]*?<\/style>|<[a-zA-Z][^\s/>]*(?:\s+[^\s=>/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?|\s*\/(?!>))*\s*\/?>/g;
const OZNITELIK = /(\s+)([^\s=>/]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g;

function sayfaCevir(sayfa, js) {
  const kok = kokOf(sayfa);
  const girisler = [];
  const veriler = new Set();

  const goreli = (adres) => {
    const hedef = coz(adres) ?? dur(`${sayfa}: tanınmayan kök yol "${adres}"`);
    if (disarida(hedef.yol)) dur(`${sayfa}: pakete girmeyen dosyaya bağ "${adres}"`);
    // Aynı sayfanın içindeki hedef: yalnızca parça kalır ki sayfa yeniden yüklenmesin.
    if (hedef.yol === sayfa && hedef.ek) return hedef.ek;
    if (!/\.(html|js|css|json)$/.test(hedef.yol)) koy(hedef.yol, fs.readFileSync(path.join(DIST, hedef.yol)));
    return `${kok}${cikisAdi(hedef.yol)}${hedef.ek}`;
  };

  const prop = (deger) => {
    if (Array.isArray(deger)) return deger.map(prop);
    if (deger && typeof deger === 'object') return Object.fromEntries(Object.entries(deger).map(([k, v]) => [k, prop(v)]));
    if (typeof deger !== 'string' || !/^\/[^/\s]/.test(deger)) return deger;
    const hedef = coz(deger);
    if (!hedef) return console.warn(`uyarı: ${sayfa}: ada özelliğinde tanınmayan "${deger}"`), deger;
    if (!hedef.yol.endsWith('.json')) return goreli(deger);
    veriler.add(hedef.yol);
    return hedef.yol;
  };

  const etiket = (ham) => {
    const ad = /^<([^\s/>]+)/.exec(ham)[1].toLowerCase();
    if (ad === 'link') {
      const rel = /\srel="([^"]*)"/.exec(ham)?.[1] ?? '';
      if (/^(manifest|canonical|alternate|sitemap|apple-touch-icon|modulepreload|preload|prefetch|preconnect|dns-prefetch)$/.test(rel)) return '';
    }
    if (ad === 'meta' && /\sproperty="og:url"/.test(ham)) return '';
    if (ad === 'meta' && /\sname="viewport"/.test(ham)) return ham.replace(/,\s*viewport-fit=cover/, '');
    if (ad === 'meta') ham = ham.replace(' Türkçe, ücretsiz, çevrim dışı çalışır.', ' Türkçe ve ücretsiz.');
    // Dış bağ çerçevenin içinde açılırsa ve hedef çerçevelenmeyi reddederse geriye hata ekranı kalır. Yeni sekmeye izin
    // yoksa bağ açılmaz ama sayfa yerinde durur; adres ipucunda okunur.
    const dis = ad === 'a' && /\shref="(https?:\/\/[^"]*)"/i.exec(ham)?.[1];
    if (dis) {
      const rel = new Set([...(/\srel="([^"]*)"/.exec(ham)?.[1] ?? '').split(/\s+/).filter(Boolean), 'noopener']);
      const ipucu = /\stitle=/.test(ham) ? '' : ` title="Yeni sekmede açılır: ${dis}"`;
      return `${ham.replace(/\s(?:target|rel)="[^"]*"/g, '').replace(/\s*\/?>$/, '')} target="_blank" rel="${[...rel].join(' ')}"${ipucu}>`;
    }
    return ham.replace(OZNITELIK, (hepsi, bosluk, oz, c, t, y) => {
      const deger = coz_(c ?? t ?? y);
      const yaz = (yeni) => (yeni === deger ? hepsi : `${bosluk}${oz}="${kacis(yeni)}"`);
      if (oz === 'props' && ad === 'astro-island') return yaz(JSON.stringify(prop(JSON.parse(deger))));
      if (oz === 'srcset') return yaz(deger.replace(/(^|,\s*)(\/[^\s,]+)/g, (_, on, a) => on + goreli(a)));
      if (oz === 'style') return yaz(cssCevir(deger, kok));
      if (!/^\/(?!\/)/.test(deger)) return hepsi;
      if (MODUL.has(oz)) {
        const m = deger.slice(1);
        if (!js.moduller.has(m)) dur(`${sayfa}: ada modülü yok "${deger}"`);
        return yaz(cikisAdi(m));
      }
      if (ADRES.has(oz)) return yaz(goreli(deger));
      if (coz(deger) && deger !== '/') dur(`${sayfa}: <${ad} ${oz}="${deger}"> beklenmeyen bir öznitelikte kök yol`);
      return hepsi;
    });
  };

  const betik = (ham) => {
    const [, ac, ic] = /^(<script\b[^>]*>)([\s\S]*)<\/script>$/.exec(ham);
    const src = /\ssrc="([^"]*)"/.exec(ac)?.[1];
    if (src) {
      if (!/\stype="module"/.test(ac)) return `${etiket(ac)}</script>`;
      const m = src.replace(/^\//, '');
      if (!js.moduller.has(m)) dur(`${sayfa}: sayfa betiği yok "${src}"`);
      if (!girisler.includes(cikisAdi(m))) girisler.push(cikisAdi(m));
      return '';
    }
    if (/\stype="module"/.test(ac)) dur(`${sayfa}: satır içi modül betiği desteklenmiyor`);
    // Astro'nun ada çalıştırıcısı bileşenleri dinamik import ile ister; istek paketin betiğine gider.
    const yeni = ic.replace(/\bimport\(/g, 'self.__atlas.al(');
    for (const k of yeni.matchAll(/(["'`])(\/[^"'`\s<>\\]+)\1/g)) if (coz(k[2])) dur(`${sayfa}: satır içi betikte kök yol "${k[2]}"`);
    return `${ac}${yeni}</script>`;
  };

  let html = oku(sayfa).replace(PARCA, (p) => {
    if (p.startsWith('<!--')) return p;
    if (/^<script\b/.test(p)) return betik(p);
    if (/^<style\b/.test(p)) return cssCevir(p, kok);
    return etiket(p);
  });

  let bas = '';
  if (sayfa === 'index.html' && ARAMA_ETIKETI) bas += `<meta name="${ARAMA_ETIKETI}" content="${kacis(ARAMA)}">`;
  if (sayfa === 'index.html') bas += KUTU_STILI;
  bas += basBetigi(kok);
  for (const v of veriler) {
    // Kart içeriğindeki kavram adresleri bu sayfaya göre çevrilir.
    const veri = JSON.stringify(prop(JSON.parse(oku(v)))).replace(/</g, '\\u003c');
    bas += `<script type="application/json" data-atlas-veri="${kacis(v)}">${veri}</script>`;
  }
  const basla = html.indexOf('</title>');
  if (basla < 0) dur(`${sayfa}: <title> yok`);
  const yer = basla + '</title>'.length;
  html = html.slice(0, yer) + bas + html.slice(yer);
  html = html.replace(/<\/head>/, () => `<script defer src="${kok}${js.yol}" data-girisler="${girisler.join(' ')}"></script></head>`);

  const SOZ = 'yalnızca bu cihazda saklanır';
  if (html.split(SOZ).length !== 2) dur(`${sayfa}: alt bilgideki "${SOZ}" sözü bir kez beklenirdi`);
  html = html.replace(SOZ, `<span data-atlas-sakla>${SOZ}</span>`);

  if (sayfa === 'index.html') {
    const kahraman = html.indexOf('</section>', html.indexOf('<main'));
    if (kahraman < 0) dur('ana sayfada kutunun yeri (ilk bölümün sonu) bulunamadı');
    const son = kahraman + '</section>'.length;
    html = html.slice(0, son) + kutu() + html.slice(son);
  }
  return html;
}

// ---------------------------------------------------------------- önizleme kutusu

const KUTU_STILI = `<style>
.onizleme{padding-block:0 clamp(1.75rem,5vw,3rem)}
.onizleme .card{height:auto}
.onizleme-bas{display:flex;flex-wrap:wrap;align-items:center;gap:.4rem .9rem;margin-bottom:.4rem}
.onizleme-bas h2{margin:0;font-size:1.1rem}
.onizleme-bas .tag{white-space:normal}
.onizleme p{margin:0 0 .4rem}
.onizleme summary{display:list-item;padding-block:.6rem;min-height:2.75rem;color:var(--accent);font-weight:650;cursor:pointer}
.onizleme ul{display:grid;gap:.55rem;margin:.2rem 0 .3rem;padding:0;list-style:none}
.onizleme li{display:grid;grid-template-columns:7.5rem minmax(0,1fr);gap:0 1rem;margin:0}
.onizleme time{color:var(--muted);white-space:nowrap}
@media (max-width:34rem){.onizleme li{grid-template-columns:minmax(0,1fr)}}
</style>`;

const gun = (iso) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso) ?? dur(`tarih YYYY-AA-GG ile başlamalı: "${iso}"`);
  const yazi = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  return { iso: m[0], yazi: yazi.format(new Date(`${m[0]}T00:00:00Z`)) };
};

function kutu() {
  const t = gun(arg.tarih);
  const liste = JSON.parse(fs.readFileSync(arg.guncellemeler, 'utf8'));
  if (!Array.isArray(liste) || liste.length === 0) dur('güncelleme listesi boş');
  const satirlar = liste.map((g) => {
    if (typeof g.metin !== 'string' || typeof g.tarih !== 'string') dur('her güncelleme { tarih, metin } olmalı');
    const d = gun(g.tarih);
    return `<li><time datetime="${d.iso}">${d.yazi}</time><span>${kacis(g.metin)}</span></li>`;
  });
  return `<section class="onizleme" ${ISARET}="${kacis(arg.surum)}" aria-labelledby="onizleme-baslik"><div class="container"><div class="card"><div class="onizleme-bas"><h2 id="onizleme-baslik">Önizleme sürümü</h2><span class="tag">Sürüm ${kacis(arg.surum)}</span><span class="tag">Derleme: <time datetime="${t.iso}">${t.yazi}</time></span></div><p class="muted">Kavram sayfaları inceleme bekliyor; içerikleri henüz bir alan uzmanının onayından geçmedi.</p><p class="muted" data-atlas-gecici hidden>${GECICI}</p><details><summary>Son güncellemeler</summary><ul class="small">${satirlar.join('')}</ul></details></div></div></section>`;
}

// ---------------------------------------------------------------- kur

const js = await jsPaketi();
const sayfalar = [...dosyalar].filter((d) => d.endsWith('.html') && !disarida(d)).sort();
for (const s of sayfalar) koy(s, sayfaCevir(s, js));
for (const c of [...dosyalar].filter((d) => /^_astro\/.*\.css$/.test(d))) koy(c, cssCevir(oku(c), kokOf(c)));

// ---------------------------------------------------------------- denetle

for (const [yol, icerik] of yazilan) {
  if (yol.split('/').some((p) => /^[_.]/.test(p))) dur(`yol parçası "_" ya da "." ile başlıyor (barındırıcı kabul etmez): ${yol}`);
  if (/\.(html|css|js|json|svg)$/.test(yol) && icerik.includes('_astro/')) dur(`${yol}: eski varlık dizinine ("_astro/") başvuru kaldı`);
  if (!IZINLI.has(path.extname(yol).toLowerCase())) dur(`izin verilmeyen biçim: ${yol}`);
  if (icerik.length > 32 * 2 ** 20) dur(`32 MiB'tan büyük: ${yol}`);
  if (!yol.endsWith('.html')) continue;
  const html = icerik.toString().replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/g, (b) => b.slice(0, b.indexOf('>') + 1));
  const kalan = /\s(?:href|src|srcset|poster|action|component-url|renderer-url)="\/(?!\/)[^"]*"/.exec(html);
  if (kalan) dur(`${yol}: kök yol kaldı:${kalan[0]}`);
  if (/çevrim dışı çalışır/.test(html)) dur(`${yol}: pakette olmayan çevrim dışı kullanım vadediliyor`);
  for (const [a] of html.matchAll(/<a\b[^>]*\shref=["']?https?:[^>]*>/gi)) if (!a.includes('target="_blank"')) dur(`${yol}: dış bağ çerçevede açılır: ${a}`);
  for (const [, adres] of html.matchAll(/\s(?:href|src|poster)="([^"]*)"/g)) {
    if (/^(#|[a-z][a-z0-9+.-]*:)/i.test(adres)) continue;
    const hedef = path.posix.normalize(path.posix.join(path.posix.dirname(yol), adres.replace(/[?#].*$/, '')));
    if (!yazilan.has(hedef)) dur(`${yol}: kırık bağ "${adres}"`);
  }
}
const toplam = [...yazilan.values()].reduce((t, b) => t + b.length, 0);
if (yazilan.size > 256) dur(`256 dosya sınırı aşıldı: ${yazilan.size}`);
if (toplam > 64 * 2 ** 20) dur(`64 MiB sınırı aşıldı: ${toplam}`);

if (fs.existsSync(CIKTI) && fs.readdirSync(CIKTI).length > 0) {
  const eski = path.join(CIKTI, 'index.html');
  if (!fs.existsSync(eski) || !fs.readFileSync(eski, 'utf8').includes(ISARET)) dur(`${CIKTI} dolu ve bu betiğin paketi değil; silinmedi`);
}
// Dizinin kendisi değil içi silinir: orada açık bir kabuk ya da sunucu varsa çalışmaya devam eder.
fs.mkdirSync(CIKTI, { recursive: true });
for (const ad of fs.readdirSync(CIKTI)) fs.rmSync(path.join(CIKTI, ad), { recursive: true, force: true });
for (const [yol, icerik] of yazilan) {
  fs.mkdirSync(path.dirname(path.join(CIKTI, yol)), { recursive: true });
  fs.writeFileSync(path.join(CIKTI, yol), icerik);
}

console.log(`Paket: ${CIKTI}\n${sayfalar.length} sayfa, ${yazilan.size} dosya, ${toplam} bayt (${(toplam / 2 ** 20).toFixed(2)} MiB)`);
console.log('En büyük beş dosya:');
for (const [yol, b] of [...yazilan].sort((a, b) => b[1].length - a[1].length).slice(0, 5)) console.log(`  ${b.length}  ${yol}`);
console.log(`Pakete girmeyenler: ${[...dosyalar].filter(disarida).join(', ')}`);
console.log(`Çalışma anında çevrilecek kök bağlar: ${js.kokBag.join(', ') || 'yok'}`);
