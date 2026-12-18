import { expect, test, type Page } from './support/test';
import { hydrostaticSim, type HydrostaticParams } from '@/lib/sim/hydrostatic.sim';
import { canvas, recordCanvas, recordedFrame, type Frame } from './support/canvas';
import { layoutOf, openGateAfterDemo, setState, valueIn } from './support/hydrostatic';
import { applyWideText } from './support/wide-text';

/**
 * Depo çiziminin yazıları: hiçbir durumda birbirine, sütunlara ya da tutamaca binmez ve tuvalden
 * taşmaz. Etiketlerin yerleri sabittir, çakışmayı önleyen bir mantık yoktur; her etiketin yeri
 * en uzun yazısına göre seçilmiştir. Burada o seçim, yazıların en uzadığı ve deponun en çok yer
 * kapladığı durumlarda, desteklenen en dar telefondan geniş ekrana kadar sınanır.
 *
 * Tuval metni CSS'ten etkilenmez; yazı tipinden bağımsız sınamak için çizimin kullandığı
 * `measureText` genişletilir (bkz. `canvas-labels.spec.ts`): Inter, CI'daki DejaVu Sans kadar;
 * DejaVu Sans ise yaygın arayüz yazı tiplerinin hepsinden geniş ölçülür.
 */
const WIDEN = 1.25;

/** Tutamacın görünen çemberinin yarıçapı [px]; 44 px'lik dokunma hedefinin içindedir. */
const GRIP_RADIUS = 13;

/**
 * Uç durumlar: sıvının en alçak ve en yüksek, üst bölümün en dar ve en geniş hâli, iki sıvıyla;
 * ayrıca yazıların en çok basamak taşıdığı durum (V = 24,95 m³) ve gösterinin bittiği durum.
 */
const STATES: ReadonlyArray<HydrostaticParams> = [
  ...(['water', 'gasoline'] as const).flatMap((fluid) =>
    [1, 12].flatMap((h) => [0.1, 4.5].map((a2): HydrostaticParams => ({ fluid, h, a2 }))),
  ),
  { fluid: 'water', h: 6.1, a2: 4.5 },
  { fluid: 'water', h: 6, a2: 0.2 },
];

/** Her sahnede tuvale yazılan büyüklükler. */
const ALWAYS_DRAWN = ['force', 'weight', 'forceRatio', 'pBottom', 'h', 'volume'];

const nameOf = ({ fluid, h, a2 }: HydrostaticParams): string => `${fluid}, h = ${h} m, A₂ = ${a2} m²`;

type Rect = Frame['bars'][number];

/** Tutamacın görünen çemberi, tuvalin koordinatlarıyla. */
async function gripOf(page: Page): Promise<Rect> {
  const centre = await page.locator('.handle').evaluate((el) => {
    const stage = (el.closest('.stage') as HTMLElement).querySelector('canvas') as HTMLCanvasElement;
    const a = el.getBoundingClientRect();
    const b = stage.getBoundingClientRect();
    return { x: a.left + a.width / 2 - b.left, y: a.top + a.height / 2 - b.top };
  });
  return {
    left: centre.x - GRIP_RADIUS,
    right: centre.x + GRIP_RADIUS,
    top: centre.y - GRIP_RADIUS,
    bottom: centre.y + GRIP_RADIUS,
  };
}

/** Karedeki çakışmalar: yazı-yazı, yazı-sütun, yazı-tutamaç ve tuvalin kenarlarından taşma. */
function collisions(frame: Frame, height: number, grip: Rect): string[] {
  const overlap = (a: Rect, b: Rect, slack: number) =>
    Math.min(a.right, b.right) - Math.max(a.left, b.left) > slack && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > slack;
  const found: string[] = [];
  frame.texts.forEach((a, i) => {
    for (const b of frame.texts.slice(i + 1)) if (overlap(a, b, 0.5)) found.push(`"${a.text}" ile "${b.text}"`);
    if (frame.bars.some((bar) => overlap(a, bar, 1))) found.push(`"${a.text}" sütunun üstünde`);
    if (overlap(a, grip, 1)) found.push(`"${a.text}" tutamacın altında`);
    if (a.left < -0.5 || a.right > frame.width + 0.5 || a.top < -0.5 || a.bottom > height + 0.5) {
      found.push(`"${a.text}" tuvalden taşıyor`);
    }
  });
  return found;
}

/** Farkı karşılayan çeperin tuvaldeki adı; F/W "1,00" yazılırken ve üst bölümde sıvı yokken farkın adı yoktur. */
function wallNameIn(state: HydrostaticParams): string | undefined {
  const quantities = hydrostaticSim.solve({ ...state });
  return quantities.forceAboveWeight === true ? 'tavan' : quantities.forceBelowWeight === true ? 'basamak' : undefined;
}

/** Sayfayı duruma getirir ve o durumun çizildiği kareyi döndürür. */
async function frameIn(page: Page, state: HydrostaticParams): Promise<Frame> {
  await setState(page, state);
  const expected = ALWAYS_DRAWN.map((id) => valueIn(state, id));
  // Kare güncel: modelin bu durumda yazdığı her değer tuvaldedir (boş ya da eski kare geçmesin).
  await expect
    .poll(async () => (await recordedFrame(page)).texts.map((item) => item.text), { message: nameOf(state) })
    .toEqual(expect.arrayContaining(expected));
  return recordedFrame(page);
}

test.beforeEach(async ({ page }) => {
  // Gösteri beklenmesin: üst bölüm doğrudan hedefine gelir.
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

/**
 * Yazıların genişlediği iki ayrı yol. Chromium, tuval öğesine uygulanan harf ve sözcük aralığını
 * tuvale çizilen yazıya da uygular: metin aralığını genişleten kullanıcının (WCAG 1.4.12) tuvaldeki
 * etiketleri de genişler ve sayfanın metni çizimin çevresinde yeniden yerleşir.
 */
const WIDENINGS = [
  { name: 'daha geniş bir yazı tipi', measure: WIDEN, spacing: false },
  { name: 'genişletilmiş metin aralığı', measure: 1, spacing: true },
];

// Yazının iki genişleme yolu en dar telefonda; metin aralığı geniş sahnede de. Etiketlerin yuvaları
// sabittir: 360, 412 ve 600 px'teki çakışmalar bu üç durumun arasındadır.
for (const { width, height, compact, widenings } of [
  { width: 320, height: 568, compact: true, widenings: WIDENINGS },
  { width: 1280, height: 800, compact: false, widenings: WIDENINGS.filter((widening) => widening.spacing) },
]) {
  for (const { name, measure, spacing } of widenings) {
    test(`${width} px, ${name}: uç durumlarda tuvaldeki yazılar çakışmaz ve taşmaz`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await recordCanvas(page, measure);
      await openGateAfterDemo(page);
      if (spacing) await applyWideText(page);

      for (const state of STATES) {
        const where = nameOf(state);
        const frame = await frameIn(page, state);
        const stage = await canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
        expect(frame.width, where).toBe(stage.width);
        // Dar sahne yalnızca görevlerin dayandığı etiketleri ve cetvelin iki ucunu çizer; geniş sahnede
        // cetvelin ara sayıları da vardır. Sıvının adı her sahnededir.
        expect(stage.width < 520, where).toBe(compact);
        const texts = frame.texts.map((item) => item.text);
        expect(texts, where).toEqual(expect.arrayContaining(['0', '12 m', state.fluid === 'water' ? 'Su' : 'Benzin']));
        expect(texts.includes('4'), where).toBe(!compact);
        expect(collisions(frame, stage.height, await gripOf(page)), where).toEqual([]);
        if (compact) continue;
        // Geniş sahnede farkın adı ve değeri, çeperin kuvveti varken her zaman yazılır ve W sütununun
        // sol kenarından başlar: F sütununa ve altına girmez.
        const name = wallNameIn(state);
        const tag = frame.texts.find((item) => item.text === 'tavan' || item.text === 'basamak');
        expect(tag?.text, where).toBe(name);
        if (!name) continue;
        const { weightBarX, baseY } = await layoutOf(page);
        const value = frame.texts.find((item) => item.text === valueIn(state, 'stepForce') && item.top > baseY);
        expect(value?.left, `${where}: farkın değeri`).toBeCloseTo(weightBarX, 6);
        expect(tag?.left, `${where}: farkın adı`).toBeGreaterThan(weightBarX);
      }
    });
  }
}
