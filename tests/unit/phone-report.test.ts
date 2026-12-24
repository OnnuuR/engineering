import { describe, expect, it } from 'vitest';
import {
  chooseDevice,
  findingsOf,
  frameStats,
  optionsOf,
  pagesToWalk,
  parseDevices,
  reportHtml,
  smoothness,
  summaryOf,
} from '../../scripts/phone-report.mjs';

const PAGES: [string, string][] = [
  ['me.a.bir', '/makine/statik/konu/bir/'],
  ['me.a.iki', '/makine/statik/konu/iki/'],
  ['me.b.giris', '/makine/dinamik/konu/giris/'],
  ['me.c.giris', '/makine/mukavemet/konu/giris/'],
];
const walked = (args: string[]) => pagesToWalk(optionsOf(args), PAGES).map(([id]) => id);

describe('`pnpm phone` hangi sayfaları gezer', () => {
  it('bayraksız koşu her dersin ilk sayfasını, --all hepsini seçer', () => {
    expect(walked([])).toEqual(['me.a.bir', 'me.b.giris', 'me.c.giris']);
    expect(walked(['--all'])).toHaveLength(PAGES.length);
  });

  it('--page ad ya da kimlik alır ve yinelenebilir; bilinmeyen ve belirsiz adı reddeder', () => {
    expect(walked(['--page', 'iki', '--page', 'me.c.giris'])).toEqual(['me.a.iki', 'me.c.giris']);
    expect(() => walked(['--page', 'yok'])).toThrow('"yok" adlı kavram sayfası yok');
    expect(() => walked(['--page', 'giris'])).toThrow('kimliğini ver: me.b.giris, me.c.giris');
  });

  it('çelişen ve bilinmeyen bayrak hatadır', () => {
    expect(() => optionsOf(['--all', '--page', 'iki'])).toThrow('birlikte verilemez');
    expect(() => optionsOf(['--cdp', 'http://127.0.0.1:9222', '--app', 'a.b'])).toThrow('birlikte verilemez');
    expect(() => optionsOf(['--hepsi'])).toThrow();
    expect(() => optionsOf(['--out', ''])).toThrow('klasör adı');
  });
});

describe('telefonun seçilmesi', () => {
  const list = (...lines: string[]) => parseDevices(['* daemon started successfully', 'List of devices attached', ...lines, ''].join('\r\n'));
  const READY = 'R58M1234               device usb:1-1 product:a51 model:SM_A515F device:a51 transport_id:3';

  it('`adb devices -l` çıktısını okur', () => {
    expect(list(READY, 'emulator-5554  offline')).toEqual([
      { serial: 'R58M1234', state: 'device', model: 'SM A515F' },
      { serial: 'emulator-5554', state: 'offline', model: '' },
    ]);
  });

  it('tek hazır telefonu seçer; hazır olmayan ikinci cihaz karıştırmaz', () => {
    expect(chooseDevice(list(READY)).serial).toBe('R58M1234');
    expect(chooseDevice(list('X1  unauthorized', READY)).serial).toBe('R58M1234');
  });

  it('seçemediğinde ne yapılacağını söyler', () => {
    expect(() => chooseDevice(list())).toThrow('USB hata ayıklama');
    expect(() => chooseDevice(list('X1  unauthorized usb:1-1'))).toThrow('izin verilsin mi');
    expect(() => chooseDevice(list('X1  offline'))).toThrow('hazır değil (offline)');
    expect(() => chooseDevice(list(READY, 'X2  device model:Pixel_7'))).toThrow('--serial X2 (Pixel 7)');
    expect(() => chooseDevice(list(READY), 'YOK')).toThrow('Görünenler: R58M1234');
  });
});

describe('akıcılık', () => {
  const every = (gap: number, count = 60) => Array.from({ length: count }, (_, index) => index * gap);

  it('kare zamanlarından ortalama hızı ve en kötü kareyi hesaplar', () => {
    const stats = frameStats([...every(10, 21), 300]);
    expect(stats?.frames).toBe(21);
    expect(stats?.fps).toBeCloseTo(70, 6);
    expect(stats?.worst).toBe(100);
  });

  it('60 ve 120 Hz ekranda akıcı hareketi akıcı, seyrek kareyi takılma sayar', () => {
    expect(smoothness(frameStats(every(1000 / 60)))).toBe('akıcı');
    expect(smoothness(frameStats(every(1000 / 120)))).toBe('akıcı');
    expect(smoothness(frameStats(every(25)))).toBe('arada takılıyor');
    expect(smoothness(frameStats(every(50)))).toBe('takılıyor');
  });

  // Her eşiğin hemen iki yanı: ortalama hız, yirmi kareden birinin süresi, en uzun kare.
  it.each([
    [{ fps: 50, p95: 34, worst: 100 }, 'akıcı'],
    [{ fps: 49, p95: 34, worst: 100 }, 'arada takılıyor'],
    [{ fps: 50, p95: 35, worst: 100 }, 'arada takılıyor'],
    [{ fps: 50, p95: 34, worst: 101 }, 'arada takılıyor'],
    [{ fps: 30, p95: 90, worst: 300 }, 'arada takılıyor'],
    [{ fps: 29, p95: 90, worst: 300 }, 'takılıyor'],
  ])('%j: %s', (stats, verdict) => {
    expect(smoothness({ frames: 100, ...stats })).toBe(verdict);
  });

  it('120 Hz ekranda ortalaması kusursuz görünen tek bir yarım saniyelik donmayı saklamaz', () => {
    const stamps = every(1000 / 120, 200);
    const frozen = [...stamps.slice(0, 100), ...stamps.slice(100).map((time) => time + 500)];
    expect(frameStats(frozen)!.fps).toBeGreaterThan(90);
    expect(smoothness(frameStats(frozen))).toBe('arada takılıyor');
  });

  it('kare gelmediyse akıcı demez', () => {
    expect(frameStats([])).toBeNull();
    expect(smoothness(null)).toBe('ölçülemedi');
  });
});

describe('bulgular', () => {
  const GOOD = {
    name: 'iyi',
    errors: [],
    overflow: 0,
    gate: true,
    demo: 'bitti',
    demoFrames: { frames: 60, fps: 60, p95: 17, worst: 18 },
    bench: 0,
    drag: { followed: true, slipped: 0, text: '1 → 9, beklenen 9', frames: { frames: 50, fps: 60, p95: 17, worst: 18 } },
    redrawn: true,
    quiz: { total: 3, answered: 3 },
    keyboard: 'görünüyor',
    enrolled: true,
    worked: true,
    ready: 900,
    tap: { ms: 80, busy: 5, what: 'option' },
  };
  const texts = (change: object) => findingsOf({ ...GOOD, ...change }).map(({ level, text }) => `${level}: ${text}`);

  it('sorunsuz sayfa bulgu üretmez; sınırdaki değer de sorun değildir', () => {
    expect(texts({})).toEqual([]);
    expect(texts({ drag: { ...GOOD.drag, slipped: 8 }, bench: 0.2, ready: 2500, tap: { ms: 200, busy: 0, what: '' } })).toEqual([]);
  });

  it.each([
    [{ failure: 'laboratuvar açılmadı' }, 'hata: laboratuvar açılmadı'],
    [{ errors: ['TypeError: x'] }, 'hata: konsol: TypeError: x'],
    [{ overflow: 1, wide: ['<table class="t">'] }, 'hata: sayfa yana 1 px taşıyor (<table class="t">)'],
    [{ gate: false }, 'hata: tahmin seçeneğine dokunmak kapıyı açmadı'],
    [{ demo: 'bitmedi' }, 'hata: gösteri bitmedi'],
    [{ demo: 'başlamadı' }, 'hata: gösteri başlamadı'],
    [{ drag: null }, 'hata: kullanılabilir kaydırıcı yok'],
    [{ drag: { ...GOOD.drag, followed: false } }, 'hata: kaydırıcı parmağı izlemedi (1 → 9, beklenen 9)'],
    [{ drag: { ...GOOD.drag, slipped: 9 } }, 'hata: sürüklerken kaydırıcı parmağın altından 9 px kaydı'],
    [{ exercise: false }, 'hata: alıştırma seçime yanıt vermedi'],
    [{ redrawn: false }, 'hata: kaydırıcı çizimi değiştirmedi'],
    [{ quiz: { total: 3, answered: 2 } }, 'hata: quizde 1 soru cevap almadı'],
    [{ keyboard: 'örttü' }, 'hata: klavye açılınca cevap kutusu görünmüyor'],
    [{ enrolled: false }, 'hata: kartlar tekrar kuyruğuna eklenmedi'],
    [{ worked: false }, 'hata: "Sıra sende" sorusu cevaba yanıt vermedi'],
    [{ bench: 0.21 }, 'uyarı: en alttaki kaydırıcıyı oynatırken çizimin yüzde 21 kadarı ekranın dışında kalıyor'],
    [{ ready: 2501 }, 'uyarı: sayfa geç açıldı (2501 ms)'],
    [{ tap: { ms: 201, busy: 12, what: 'option' } }, 'uyarı: dokunuşa geç yanıt verdi (201 ms, 12 ms betikte; option)'],
    [{ drag: { ...GOOD.drag, frames: { frames: 40, fps: 40, p95: 40, worst: 70 } } }, 'uyarı: kaydırıcı arada takılıyor (ortalama 40 kare/s, en uzun kare 70 ms)'],
    [{ demoFrames: { frames: 40, fps: 22, p95: 60, worst: 90 } }, 'uyarı: gösteri takılıyor (ortalama 22 kare/s, en uzun kare 90 ms)'],
  ])('%j', (change, expected) => {
    expect(texts(change)).toEqual([expected]);
  });

  it('yapılamayan adım bulgu uydurmaz: yalnızca sayfanın neden düştüğü yazılır', () => {
    expect(findingsOf({ name: 'x', failure: 'sayfa açılmadı', errors: [] })).toEqual([{ level: 'hata', text: 'sayfa açılmadı' }]);
  });
});

describe('rapor', () => {
  const device = { phone: true, name: 'Samsung SM-A515F', android: '13', browser: 'Chrome/140', width: 412, height: 730, ratio: 2.6, fontPx: 16, reducedMotion: false };
  const page = (name: string, level?: 'hata' | 'uyarı', more = {}) => ({ name, shot: `${name}.jpg`, findings: level ? [{ level, text: `<${name}>` }] : [], ...more });
  const pages = [page('temiz'), page('uyarili', 'uyarı'), page('hatali', 'hata')];

  it('özet telefonu, sayımı ve önce hatalı sayfaları yazar', () => {
    const text = summaryOf({ device, pages, offline: { ok: true, text: 'çalışıyor' } });
    expect(text).toContain('Telefon: Samsung SM-A515F, Android 13, Chrome/140');
    expect(text).toContain('Çevrim dışı açılış: çalışıyor');
    expect(text).toContain('3 sayfa gezildi: 1 hatalı, 1 uyarılı, 1 temiz.');
    expect(text.indexOf('hatali')).toBeLessThan(text.indexOf('uyarili'));
    expect(text).not.toContain('temiz\n  ');
  });

  it('klavye açılmadıysa sorunsuz demez, ölçülmediğini yazar', () => {
    expect(summaryOf({ device, pages })).toContain('ÖLÇÜLMEDİ');
    expect(summaryOf({ device, pages: [page('a', undefined, { keyboard: 'görünüyor' }), page('b', 'hata', { keyboard: 'örttü' })] })).toContain(
      'Ekran klavyesi: 2 sayfada açıldı, 1 sayfada cevap kutusunu örttü',
    );
  });

  it('karesi ölçülemeyen sayfa sayılır; hareketi azaltan telefon belirtilir', () => {
    const measured = page('a', undefined, { demo: 'bitti', demoFrames: { fps: 60 }, drag: { frames: { fps: 60 } } });
    expect(summaryOf({ device, pages: [measured] })).not.toContain('Kare hızı');
    expect(summaryOf({ device, pages: [measured, page('b', undefined, { demo: 'bitti', demoFrames: null, drag: { frames: null } })] })).toContain('Kare hızı ÖLÇÜLEMEDİ: 1 sayfada gösteri, 1 sayfada kaydırıcı');
    expect(summaryOf({ device: { ...device, reducedMotion: true }, pages })).toContain('hareketi azalt AÇIK');
  });

  it('bilgisayardaki tarayıcının sonucu telefon sonucu diye okunamaz; yarıda kalan koşu bunu söyler', () => {
    expect(summaryOf({ device: { ...device, phone: false }, pages })).toMatch(/^TELEFON DEĞİL/);
    expect(summaryOf({ device, pages, stopped: 'kablo çıktı' })).toContain('YARIDA KALDI: kablo çıktı');
  });

  it('rapor sayfası metni kaçışlar, her sayfanın görüntüsünü ve en uzun kareyi gösterir', () => {
    const stats = { frames: 60, fps: 58, p95: 17, worst: 91 };
    const html = reportHtml({ device, pages: [...pages, page('olculen', undefined, { sim: true, ready: 800, demoFrames: stats, drag: { frames: null } })] });
    expect(html).toContain('Gösteri: 58 kare/s, en uzun kare 91 ms');
    expect(html).toContain('Kaydırıcı: ölçülemedi');
    expect(html).toContain('<img src="hatali.jpg"');
    expect(html).toContain('hata: &lt;hatali&gt;');
    expect(html).not.toContain('<hatali>');
  });
});
