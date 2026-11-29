import { expect, test, type Locator, type Page } from '@playwright/test';
import { computeLayout, type Layout } from '@/components/sims/venturi/renderer';
import { PROFILE } from '@/lib/physics/venturi';
import { WIDE_TEXT } from './support/wide-text';

/**
 * Venturi tuvalinin yazıları ve sayısal okumalar: tuvaldeki etiketler birbirine ve sütunlara
 * binmez, hız ve Mach uyarısı tuvalde de görünür, geçersiz durumda kayıp gerçekmiş gibi
 * sunulmaz, tablo en dar telefona sığar.
 *
 * Tuval metni CSS'ten etkilenmez; yazı tipinden bağımsız sınamak için çizimin kullandığı
 * `measureText` genişletilir. Çizim etiketleri ölçerek yerleştirir: daha geniş bir yazı tipinde
 * vereceği kararları burada verir, kaydedilen kutular da aynı (geniş) ölçüyle hesaplanır.
 */
const CONCEPT = '/makine/akiskanlar-mekanigi/bernoulli/bernoulli-denklemi/';
/**
 * Tuvaldeki etiketlerde DejaVu Sans (CI'daki sistem yazı tipi) Inter'den %10-30 geniştir. Bu katsayıyla
 * Inter, DejaVu kadar; DejaVu ise yaygın arayüz yazı tiplerinin hepsinden geniş ölçülür.
 */
const WIDEN = 1.25;

const throatSlider = (page: Page) => page.getByRole('slider', { name: /Boğaz kesit alanı/ });
const speedSlider = (page: Page) => page.getByRole('slider', { name: /Giriş hızı/ });
const canvas = (page: Page) => page.locator('.stage canvas');
const preset = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();
const fluid = (page: Page, name: string) => page.locator('label.segment', { hasText: name }).click();
const alerts = (page: Page) => page.locator('.alerts');
const status = (page: Page) => page.locator('.view > [role="status"]');

async function openGate(page: Page): Promise<void> {
  await page.goto(CONCEPT);
  await page.getByRole('button', { name: 'Azalır', exact: true }).click();
  // Gösteri, çizim ekrana girince oynar; hareket azaltılmışken boğazı doğrudan 20 cm²'ye getirir.
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(throatSlider(page)).toHaveValue('20');
}

async function openAdvanced(page: Page): Promise<void> {
  const details = page.locator('.controls details');
  if (!(await details.evaluate((el) => (el as HTMLDetailsElement).open))) await details.locator('summary').click();
}

async function enableLoss(page: Page): Promise<void> {
  await openAdvanced(page);
  await page.getByLabel(/Gerçek akışkan/).check();
}

interface Recorded {
  text: string;
  left: number;
  right: number;
  top: number;
  bottom: number;
  color: string;
  /** Metin, ayrılan genişliğe sığması için sıkıştırıldı mı? */
  squeezed: boolean;
}

interface Frame {
  texts: Recorded[];
  bars: Array<Pick<Recorded, 'left' | 'right' | 'top' | 'bottom'>>;
  width: number;
}

/**
 * Tuvale çizilen son karenin yazılarını ve sütunlarını kaydeder (kare `clearRect` ile başlar).
 * `widen`, yazı genişliği ölçümünü o katla büyütür.
 */
async function recordCanvas(page: Page, widen = 1): Promise<void> {
  await page.addInitScript((factor) => {
    const proto = CanvasRenderingContext2D.prototype;
    const frame = { texts: [] as unknown[], bars: [] as unknown[] };
    (window as unknown as { __frame: typeof frame }).__frame = frame;
    const measure = proto.measureText;
    proto.measureText = function (text: string) {
      return { width: measure.call(this, text).width * factor } as TextMetrics;
    };
    const clearRect = proto.clearRect;
    proto.clearRect = function (...args: Parameters<typeof clearRect>) {
      frame.texts = [];
      frame.bars = [];
      return clearRect.apply(this, args);
    };
    const bar = (x: number, y: number, w: number, h: number) => {
      if (Math.abs(w) < 0.5 || Math.abs(h) < 0.5) return;
      frame.bars.push({ left: Math.min(x, x + w), right: Math.max(x, x + w), top: Math.min(y, y + h), bottom: Math.max(y, y + h) });
    };
    const fillRect = proto.fillRect;
    proto.fillRect = function (...args: Parameters<typeof fillRect>) {
      bar(...args);
      return fillRect.apply(this, args);
    };
    const strokeRect = proto.strokeRect;
    proto.strokeRect = function (...args: Parameters<typeof strokeRect>) {
      bar(...args);
      return strokeRect.apply(this, args);
    };
    // Taramalar bir dikdörtgene kırpılarak çizilir: o dikdörtgen de sütunun parçasıdır.
    const rect = proto.rect;
    proto.rect = function (...args: Parameters<typeof rect>) {
      bar(args[0], args[1], args[2], args[3]);
      return rect.apply(this, args);
    };
    const fillText = proto.fillText;
    proto.fillText = function (text: string, x: number, y: number, maxWidth?: number) {
      const size = Number(/([\d.]+)px/.exec(this.font)?.[1] ?? 10);
      const natural = this.measureText(text).width;
      const width = maxWidth === undefined ? natural : Math.min(natural, maxWidth);
      const left = this.textAlign === 'right' ? x - width : this.textAlign === 'center' ? x - width / 2 : x;
      const top = this.textBaseline === 'bottom' ? y - size : this.textBaseline === 'top' ? y : y - size / 2;
      frame.texts.push({
        text,
        left,
        right: left + width,
        top,
        bottom: top + size,
        color: String(this.fillStyle),
        squeezed: natural > width,
      });
      return maxWidth === undefined ? fillText.call(this, text, x, y) : fillText.call(this, text, x, y, maxWidth);
    };
  }, widen);
}

const frameOf = (page: Page): Promise<Frame> =>
  page.evaluate(() => {
    const frame = (window as unknown as { __frame: { texts: Recorded[]; bars: Frame['bars'] } }).__frame;
    const element = document.querySelector('.stage canvas') as HTMLCanvasElement;
    return { texts: frame.texts, bars: frame.bars, width: element.clientWidth };
  });

/** Çizilen yazılar (birim boşluğu sıradan boşluğa çevrilmiş). */
const textsOf = async (page: Page) => (await frameOf(page)).texts.map((item) => item.text.replace(' ', ' '));

async function layoutOf(page: Page): Promise<Layout> {
  const box = await canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
  return computeLayout(box.width, box.height);
}

/** Karedeki çakışmalar: yazı-yazı, yazı-sütun ve tuvalin yan kenarından taşma. */
function collisions(frame: Frame, layout: Layout): string[] {
  const overlap = (a: Frame['bars'][number], b: Frame['bars'][number], slack: number) =>
    Math.min(a.right, b.right) - Math.max(a.left, b.left) > slack && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > slack;
  // Kesit adları ("giriş", "boğaz", "çıkış") borunun altındadır ve ayrı sınanır.
  const labels = frame.texts.filter((item) => item.top < layout.centerY);
  const found: string[] = [];
  labels.forEach((a, i) => {
    for (const b of labels.slice(i + 1)) if (overlap(a, b, 0.5)) found.push(`"${a.text}" ile "${b.text}"`);
    if (frame.bars.some((bar) => overlap(a, bar, 1))) found.push(`"${a.text}" sütunun üstünde`);
    if (a.left < -0.5 || a.right > frame.width + 0.5) found.push(`"${a.text}" tuvalden taşıyor`);
  });
  return found;
}

type Rgba = [number, number, number, number];

/** Tuvalden bir dikdörtgenin pikselleri (CSS pikseli koordinatlarıyla; satır satır). */
async function pixels(page: Page, x: number, y: number, width: number, height: number): Promise<Rgba[]> {
  return canvas(page).evaluate(
    (el, area) => {
      const k = (el as HTMLCanvasElement).width / el.clientWidth;
      const ctx = (el as HTMLCanvasElement).getContext('2d');
      if (!ctx) throw new Error('tuval bağlamı yok');
      const { data } = ctx.getImageData(
        Math.round(area.x * k),
        Math.round(area.y * k),
        Math.max(1, Math.round(area.width * k)),
        Math.max(1, Math.round(area.height * k)),
      );
      const out: [number, number, number, number][] = [];
      for (let i = 0; i < data.length; i += 4) {
        out.push([data[i] as number, data[i + 1] as number, data[i + 2] as number, data[i + 3] as number]);
      }
      return out;
    },
    { x, y, width, height },
  );
}

const isOrange = (pixel: Rgba) =>
  pixel[3] > 200 && [255, 157, 77].every((channel, i) => Math.abs((pixel[i] as number) - channel) <= 28); // --c-dynamic

const stationX = (layout: Layout, station: number) => layout.pipeLeft + station * (layout.pipeRight - layout.pipeLeft);

/** Verilen kesitteki hız okunun boru ekseni üzerindeki boyu [CSS px]. */
async function arrowLength(page: Page, layout: Layout, station: number): Promise<number> {
  const centre = stationX(layout, station);
  const reach = (layout.pipeRight - layout.pipeLeft) * 0.12;
  const row = await pixels(page, centre - reach, layout.centerY - 0.5, reach * 2, 1);
  return (row.filter(isOrange).length / row.length) * reach * 2;
}

const pageOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test.beforeEach(async ({ page }) => {
  // Hareket azaltılmışken akış sabit oklarla çizilir, ölçek geçişleri animasyonsuzdur: kareler kararlıdır.
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

/**
 * Dar tuvalde en çok yazının üst üste geldiği durumlar. Her biri "Düz boru" hazır ayarından
 * (su, 2 m/s, 50 kPa, kayıp kapalı) başlar.
 */
const CROWDED: Record<string, (page: Page) => Promise<void>> = {
  'Hızlı hava': (page) => preset(page, 'Hızlı hava'),
  'Hızlı hava, kayıp açık': async (page) => {
    await preset(page, 'Hızlı hava');
    await enableLoss(page);
  },
  kavitasyon: async (page) => {
    await throatSlider(page).fill('2');
    await speedSlider(page).fill('6');
  },
  'kavitasyon, giriş basıncı 0': async (page) => {
    await throatSlider(page).fill('2');
    await speedSlider(page).fill('6');
    await openAdvanced(page);
    await page.getByRole('slider', { name: /Giriş basıncı/ }).fill('0');
  },
  'kavitasyon, kayıp açık': async (page) => {
    await throatSlider(page).fill('2');
    await speedSlider(page).fill('6');
    await enableLoss(page);
  },
  'yağ, mutlak basınç sıfırın altında, kayıp açık': async (page) => {
    await fluid(page, 'Yağ');
    await throatSlider(page).fill('2');
    await speedSlider(page).fill('6');
    await enableLoss(page);
  },
};

for (const width of [320, 360]) {
  test(`${width} px'lik telefonda, daha geniş bir yazı tipiyle de tuvaldeki yazılar çakışmaz`, async ({ page }) => {
    await page.setViewportSize({ width, height: 740 });
    await recordCanvas(page, WIDEN);
    await openGate(page);
    for (const [name, enter] of Object.entries(CROWDED)) {
      await preset(page, 'Düz boru');
      await enter(page);
      await canvas(page).scrollIntoViewIfNeeded();
      const layout = await layoutOf(page);
      expect(layout.compact, name).toBe(true);
      // Durum yerleşince son kare kararlıdır.
      await expect.poll(async () => collisions(await frameOf(page), layout), { message: name }).toEqual([]);
      // Değer etiketleri gerçekten çizilmiştir (boş kare "çakışma yok" diye geçmesin).
      expect((await textsOf(page)).filter((text) => /Pa$|m\/s$/.test(text)).length, name).toBeGreaterThanOrEqual(6);
    }
  });
}

test('geniş tuvalde hiçbir yazı sıkıştırılmaz ve çakışmaz', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await recordCanvas(page, WIDEN);
  await openGate(page);
  for (const [name, enter] of Object.entries(CROWDED)) {
    await preset(page, 'Düz boru');
    await enter(page);
    await canvas(page).scrollIntoViewIfNeeded();
    const layout = await layoutOf(page);
    expect(layout.compact, name).toBe(false);
    await expect.poll(async () => collisions(await frameOf(page), layout), { message: name }).toEqual([]);
    expect((await frameOf(page)).texts.filter((item) => item.squeezed), name).toEqual([]);
    // Geniş tuvalde çıkışın etiketleri de vardır ve atmosfer çizgisinin adı tam yazılır.
    const texts = await textsOf(page);
    expect(texts.filter((text) => /m\/s$/.test(text)), name).toHaveLength(3);
    expect(texts, name).toContain('atmosfer');
  }
});

test('tuvalde her kesitin hızı yazar; Ma > 0,3 iken boğazın yanında uyarı çıkar', async ({ page }) => {
  await recordCanvas(page);
  await openGate(page);
  // Gösteri sonu: v₂ = 2 · 50/20 = 5 m/s.
  await expect.poll(() => textsOf(page)).toEqual(expect.arrayContaining(['2,00 m/s', '5,00 m/s', '12,5 kPa', '39,5 kPa']));
  expect((await textsOf(page)).some((text) => text.startsWith('Ma'))).toBe(false);

  // Hızlı hava: v₂ = 6 · 25 = 150 m/s, Ma = 150/343 = 0,44.
  await preset(page, 'Hızlı hava');
  await expect.poll(() => textsOf(page)).toEqual(expect.arrayContaining(['6,00 m/s', '150,00 m/s']));
  const cue = (await frameOf(page)).texts.find((item) => item.text.startsWith('Ma'));
  expect(['Ma = 0,44 > 0,3', 'Ma > 0,3']).toContain(cue?.text);
  expect(cue?.color).toBe('#fbbf24'); // --warn
});

test('toplam basınç çizgisinin etiketi formüldeki terimlerin rengindedir', async ({ page }) => {
  await recordCanvas(page);
  await openGate(page);
  await expect.poll(() => textsOf(page)).toContain('½ρv²');
  const colour = async (text: string) => (await frameOf(page)).texts.find((item) => item.text === text)?.color;
  expect(await colour('p')).toBe('#6aa8ff'); // --c-static
  expect(await colour('½ρv²')).toBe('#ff9d4d'); // --c-dynamic
  // Sayfadaki formülün terimleri de aynı renkleri taşır.
  const term = (kind: string) =>
    page.locator(`[data-hl="${kind}"]`).first().evaluate((el) => getComputedStyle(el).color);
  expect(await term('static')).toBe('rgb(106, 168, 255)');
  expect(await term('dynamic')).toBe('rgb(255, 157, 77)');
});

test('buhar basıncı tanımsız akışkanda sınır çizgisinin adı "mutlak vakum"dur', async ({ page }) => {
  await recordCanvas(page);
  await openGate(page);
  await fluid(page, 'Yağ');
  await throatSlider(page).fill('2');
  await speedSlider(page).fill('6');
  await expect(alerts(page)).toContainText('Model geçersiz.');
  await expect.poll(() => textsOf(page)).toContain('mutlak vakum');
  expect(await textsOf(page)).not.toContain('mutlak sıfır');
});

test('durağan gösterimde boğaz daralırken giriş oku kısalmaz, boğaz oku uzar', async ({ page }) => {
  await openGate(page);
  const layout = await layoutOf(page);
  const inlet = () => arrowLength(page, layout, PROFILE.station1);
  const throat = () => arrowLength(page, layout, PROFILE.station2);

  await preset(page, 'Düz boru');
  await expect.poll(inlet).toBeGreaterThan(6);
  const straight = await inlet();
  expect(Math.abs((await throat()) - straight)).toBeLessThanOrEqual(2);

  // Gösterinin bittiği durum (hız 2,5 katı) ve Venturimetre (4 katı): giriş oku yerinde durur.
  await throatSlider(page).fill('20');
  await expect.poll(async () => (await throat()) / straight).toBeGreaterThan(2);
  expect(Math.abs((await inlet()) - straight)).toBeLessThanOrEqual(2);
  await preset(page, 'Venturimetre');
  await expect.poll(async () => (await throat()) / straight).toBeGreaterThan(3.2);
  expect(Math.abs((await inlet()) - straight)).toBeLessThanOrEqual(2);
});

test.describe('kalıcı kayıp', () => {
  test('gösteri sonunda 1,05 kPa yazar ve neyin yüzdesi olduğunu söyler', async ({ page }) => {
    await openGate(page);
    await enableLoss(page);
    // ½·1000·(5² − 2²) = 10,5 kPa; %10'u 1,05 kPa. Tabloda çıkış 49,0 kPa görünür.
    await expect(alerts(page)).toContainText(/Kalıcı kayıp 1,05\s?kPa \(giriş-boğaz basınç farkının %10'u\)\./);
    await expect(status(page)).toContainText(/Kalıcı kayıp 1,05\s?kPa\./);
    await expect(page.locator('tr.row-static td').nth(2)).toHaveText(/^49,0\s?kPa$/);
    await expect(page.locator('td.invalid, td.doubtful')).toHaveCount(0);
  });

  test('model geçersizken kayıp sayı olarak verilmez; çıkış değerleri de geçersiz işaretlenir', async ({ page }) => {
    await openGate(page);
    // A₂ = 5,5 cm²: kavitasyon başlamıştır; kayıp açılınca çıkış 33,7 kPa ile sınırın üstünde kalır.
    await throatSlider(page).fill('5.5');
    await enableLoss(page);
    await expect(alerts(page)).toContainText('Kavitasyon.');
    await expect(alerts(page)).toContainText('Kalıcı kayıp hesaplanamıyor.');
    await expect(alerts(page)).not.toContainText(/Kalıcı kayıp \d/);
    await expect(status(page)).toContainText('Kalıcı kayıp hesaplanamıyor.');

    const statics = page.locator('tr.row-static td');
    const totals = page.locator('tr.row-total td');
    await expect(statics.nth(0)).not.toHaveClass(/invalid/);
    await expect(statics.nth(1)).toHaveClass(/invalid/);
    await expect(statics.nth(2)).toHaveClass(/invalid/);
    await expect(statics.nth(2)).toHaveText(/^33,7\s?kPa\s*\(model geçersiz\)$/);
    // Boğazdaki toplam yapı gereği giriştekine eşittir; yalnızca çıkıştaki toplam kayıptan türer.
    await expect(totals.nth(0)).not.toHaveClass(/invalid/);
    await expect(totals.nth(1)).not.toHaveClass(/invalid/);
    await expect(totals.nth(2)).toHaveClass(/invalid/);
    await expect(totals.nth(2)).toContainText('(model geçersiz)');
  });

  test('Ma > 0,3 iken kayıptan türeyen çıkış değerleri de şüpheli işaretlenir', async ({ page }) => {
    await openGate(page);
    await preset(page, 'Hızlı hava');
    await expect(page.locator('td.doubtful')).toHaveCount(1);
    await enableLoss(page);
    await expect(page.locator('td.doubtful')).toHaveCount(3);
    await expect(page.locator('tr.row-static td').nth(2)).toHaveClass(/doubtful/);
    await expect(page.locator('tr.row-total td').nth(2)).toHaveClass(/doubtful/);
    await expect(page.locator('tr.row-total td').nth(1)).not.toHaveClass(/doubtful/);
    await expect(page.locator('td.invalid')).toHaveCount(0);
  });

  test('anahtarın açıklaması difüzörü ve kalıcı kaybı tanımlar', async ({ page }) => {
    await openGate(page);
    await openAdvanced(page);
    await expect(page.getByLabel('Gerçek akışkan (difüzör kaybı)')).toHaveAccessibleDescription(
      /Boğazdan sonra genişleyen bölümde \(difüzör\).*geri kazanılamaz; buna kalıcı kayıp denir/,
    );
  });
});

test('Mach uyarısı kısaltmayı açar', async ({ page }) => {
  await openGate(page);
  await preset(page, 'Hızlı hava');
  const alert = alerts(page).locator('.alert--warn');
  await expect(alert).toHaveText(/^Ma = 0,44 > 0,3\./);
  await expect(alert).toContainText('Mach sayısı sınırın üstünde: bu hızda havanın yoğunluğu belirgin biçimde değişir');
});

test('açıklama dört girdili bir listedir; her girdi görsel anahtarıyla başlar', async ({ page }) => {
  await openGate(page);
  const legend = page.locator('.legend');
  await expect(legend).toHaveRole('list');
  await expect(legend.getByRole('listitem')).toHaveText([
    'mavi: statik basınç (koyu: yüksek, açık: düşük; girişe göre)',
    'turuncu: hız ve dinamik basınç',
    'taralı: atmosfer basıncının altı (vakum)',
    'gri taralı: kalıcı kayıp',
  ]);
});

test('canlı quiz maddesinin doğru cevabı formüldeki sayıdır: 2,50² = 6,25', async ({ page }) => {
  await openGate(page);
  const item = page.locator('.quiz .items > li').nth(1);
  await expect(item.locator('.prompt')).toContainText('A₁/A₂ = 2,50');
  const input = item.getByRole('textbox');
  await input.fill('3');
  await input.press('Enter');
  await expect(item.locator('.feedback')).toContainText('Yanlış. Doğru cevap: 6,25 kat.');
});

test('geri gelen ziyaretçiye sayfa açılışında simülasyon özeti okunmaz', async ({ page }) => {
  await openGate(page);
  await page.reload();
  // Kapı açıktır (tahmin kayıtlı): duyuru bölgesi ekran okuyucuya açıktır ama boş kalır.
  await expect(throatSlider(page)).toBeEnabled();
  await expect(status(page)).toBeAttached();
  await page.waitForTimeout(1500);
  await expect(status(page)).toHaveText('');

  // Öğrencinin yaptığı değişiklik ise duyurulur: v₂ = 2 · 50/25 = 4 m/s.
  await throatSlider(page).fill('25');
  await expect(status(page)).toContainText('Boğazda hız 4,00 m/s');
});

test.describe('okuma tablosu', () => {
  /** Tablonun kaydırma kutusundan taşan kısmı [px]. */
  const tableOverflow = (page: Page) =>
    page.locator('.readout').evaluate((el) => (el.querySelector('table') as HTMLElement).scrollWidth - el.clientWidth);

  async function enterCavitationWithLoss(page: Page): Promise<void> {
    await openGate(page);
    await throatSlider(page).fill('2');
    await speedSlider(page).fill('6');
    await enableLoss(page);
    await expect(page.locator('tr.row-total td.invalid')).toHaveCount(1);
  }

  test('320 px ekranda en uzun değerlerle de dört sütun sığar; sayfa yana kaymaz', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await enterCavitationWithLoss(page);
    await expect(page.locator('tr.row-static td').nth(1)).toHaveText(/^−11,18\s?MPa\s*\(model geçersiz\)$/);
    expect(await tableOverflow(page)).toBeLessThanOrEqual(0);
    expect(await pageOverflow(page)).toBe(0);
    // "Çıkış" sütunu kutunun içindedir.
    const lastHeader = await page.locator('.readout thead th').last().boundingBox();
    const readout = await page.locator('.readout').boundingBox();
    expect((lastHeader?.x ?? 0) + (lastHeader?.width ?? 0)).toBeLessThanOrEqual((readout?.x ?? 0) + (readout?.width ?? 0) + 0.5);
  });

  test('gizli "(model geçersiz)" metni kaydırma kutusundan kaçıp sayfayı genişletmez', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await enterCavitationWithLoss(page);
    // Geniş metinde tablo kutusuna sığmayabilir (kutu kendi içinde kayar); sayfa yine de kaymamalı.
    await page.addStyleTag({ content: WIDE_TEXT });
    await expect.poll(() => pageOverflow(page)).toBe(0);
    const hidden = page.locator('.readout td .sr-only');
    await expect(hidden).toHaveCount(3);
    expect(await hidden.first().evaluate((el) => (el as HTMLElement).offsetParent?.className)).toContain('readout');
  });

  for (const wide of [false, true]) {
    test(`360 px ekranda değer ile birimi aynı satırda kalır${wide ? ' (geniş metin)' : ''}`, async ({ page }) => {
      await page.setViewportSize({ width: 360, height: 740 });
      await openGate(page);
      if (wide) await page.addStyleTag({ content: WIDE_TEXT });
      const cell = page.locator('tr.row-static td').first();
      await expect(cell).toHaveText(/^50,0\s?kPa$/);
      // Hücrenin metni tek satırdır (satır yüksekliğini, iki satıra kırılabilen satır başlığı da büyütür;
      // bu yüzden hücrenin değil metnin kutularına bakılır).
      const lines = (target: Locator) =>
        target.evaluate((el) => {
          const range = document.createRange();
          range.selectNodeContents(el);
          return new Set(Array.from(range.getClientRects(), (box) => Math.round(box.top))).size;
        });
      await expect.poll(() => lines(cell)).toBe(1);
    });
  }
});

test.describe('zorlanmış renkler', () => {
  test.use({ forcedColors: 'active' });

  test('sahne kendi koyu zeminini korur; açıklamadaki renk anahtarları görünür kalır', async ({ page }) => {
    await openGate(page);
    const stage = page.locator('.stage');
    expect(await stage.evaluate((el) => getComputedStyle(el).forcedColorAdjust)).toBe('none');
    // Tema zemini açık renge çevirseydi tuvalin beyaz çizgileri ve etiketleri görünmez olurdu.
    expect(await stage.evaluate((el) => getComputedStyle(el).backgroundImage)).toContain('linear-gradient');

    const swatches = page.locator('.legend .swatch');
    await expect(swatches).toHaveCount(4);
    for (const swatch of await swatches.all()) {
      const style = await swatch.evaluate((el) => {
        const computed = getComputedStyle(el);
        return {
          adjust: computed.forcedColorAdjust,
          border: computed.borderTopWidth,
          painted: computed.backgroundImage !== 'none' || computed.backgroundColor !== 'rgba(0, 0, 0, 0)',
        };
      });
      expect(style).toEqual({ adjust: 'none', border: '1px', painted: true });
    }
  });
});
