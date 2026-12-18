import { expect, MOBIL, test, type Page } from './support/test';
import { chartDrop, handlePosition, type Layout } from '@/components/sims/venturi/renderer';
import { chartScale, positionOf, requiredZoom } from '@/components/sims/venturi/scale';
import { PROFILE, pressureFloor, solveVenturi, type VenturiInput } from '@/lib/physics/venturi';
import { toVenturiInput, type VenturiParams } from '@/lib/sim/venturi.sim';
import {
  canvas,
  CONCEPT,
  layoutOf,
  openGateAfterDemo,
  pixels,
  stationX,
  throatSlider,
  type Rgba,
} from './support/concept';

/**
 * Venturi tuvalinin çizimi: piksel okuyarak sınanır. Beklenen konumlar, çizimin
 * kullandığı saf fonksiyonlardan (yerleşim, ölçek, fizik) hesaplanır; test çizimin
 * NE gösterdiğini sınar, sabit koordinat ezberlemez.
 *
 * Duraklatma testi dışında hareket azaltılmıştır: parçacık yerine sabit oklar çizilir,
 * ölçek geçişleri animasyonsuzdur; böylece okunan pikseller kararlıdır.
 */

const preset = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();

const WATER: VenturiParams = { fluid: 'water', v1: 2, a2: 50, p1: 50_000, loss: false };
const CARBURETOR: VenturiParams = { fluid: 'air', v1: 4, a2: 5, p1: 0, loss: false };

const share = (list: Rgba[], test: (pixel: Rgba) => boolean) => list.filter(test).length / list.length;
const near = (target: [number, number, number], tolerance = 28) => (pixel: Rgba) =>
  pixel[3] > 200 && target.every((channel, i) => Math.abs((pixel[i] as number) - channel) <= tolerance);

const isOrange = near([255, 157, 77]); // --c-dynamic
const isStaticBlue = near([106, 168, 255]); // --c-static
const isRed = near([255, 123, 123]); // --bad
const isGreen = near([95, 211, 141]); // --c-elevation
const isStreak = near([255, 240, 214]); // giriş hızındaki akış izi (krem)
const isEmpty = (pixel: Rgba) => pixel[3] === 0;

/** Basıncın grafikteki düşey konumu (CSS pikseli), çizimle aynı ölçek kuralından. */
function chartY(layout: Layout, input: VenturiInput): (pa: number) => number {
  const result = solveVenturi(input);
  const scale = chartScale(result.total1, requiredZoom(result.total1, chartDrop(input, result)));
  return (pa) => layout.topY + positionOf(pa, scale) * (layout.clipY - layout.topY);
}


test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

test('tuval, piksel boyutuyla aynı CSS kutusuna çizilir; tutamaç çizilen duvarın üstündedir', { tag: MOBIL }, async ({ page }) => {
  await openGateAfterDemo(page);
  await expect
    .poll(() =>
      canvas(page).evaluate((el) => {
        const c = el as HTMLCanvasElement;
        const rect = c.getBoundingClientRect();
        const dpr = Math.min(2, window.devicePixelRatio);
        return [c.width / dpr - rect.width, c.height / dpr - rect.height];
      }),
    )
    .toEqual([0, 0]);

  // Tutamacın merkezi, yerleşimin hesapladığı boğaz duvarındadır (kenarlık kayması yok).
  const layout = await layoutOf(page);
  const expected = handlePosition(layout, toVenturiInput({ ...WATER, a2: 20 }));
  const offset = await page.locator('.handle').evaluate((el) => {
    const stage = (el.closest('.stage') as HTMLElement).querySelector('canvas') as HTMLCanvasElement;
    const a = el.getBoundingClientRect();
    const b = stage.getBoundingClientRect();
    return { x: a.left + a.width / 2 - b.left, y: a.top + a.height / 2 - b.top };
  });
  expect(offset.x).toBeCloseTo(expected.x, 0);
  expect(offset.y).toBeCloseTo(expected.y, 0);
});

test('vakumda boğaz sütunu turuncu kalır: atmosferin altı dolguyla kapatılmaz', async ({ page }) => {
  await openGateAfterDemo(page);
  await preset(page, 'Karbüratör');
  const layout = await layoutOf(page);
  const input = toVenturiInput(CARBURETOR);
  const y = chartY(layout, input);
  const top = y(0) + 4;
  const bottom = y(solveVenturi(input).p2Gauge) - 4;
  expect(bottom - top).toBeGreaterThan(40);

  // Sütunun içinden dikey bir şerit: turuncu baskın, üstünde yalnızca seyrek tarama.
  const x = stationX(layout, PROFILE.station2) + layout.barWidth / 4;
  await expect.poll(async () => share(await pixels(page, x, top, 1, bottom - top), isOrange)).toBeGreaterThan(0.45);
  // Açıklamada taramanın karşılığı vardır.
  await expect(page.locator('.legend')).toContainText('taralı: atmosfer basıncının altı (vakum)');
  await expect(page.locator('.legend')).toContainText('gri taralı: kalıcı kayıp');
});

test('kavitasyonda grafik buhar basıncında durur: sınır çizgisi var, altında sütun yok', async ({ page }) => {
  await openGateAfterDemo(page);
  await throatSlider(page).fill('2');
  const layout = await layoutOf(page);
  const input = toVenturiInput({ ...WATER, a2: 2 });
  const y = chartY(layout, input);
  const limitY = y(pressureFloor(input.fluid));
  expect(limitY).toBeLessThan(layout.clipY - 20);

  // Sınır çizgisi: kesikli, kırmızı; boğaz sütununun sağında boş bir bölgede örneklenir.
  const from = stationX(layout, PROFILE.station2) + layout.barWidth;
  await expect
    .poll(async () => share(await pixels(page, from, limitY - 1, layout.barWidth * 2, 2), isRed))
    .toBeGreaterThan(0.25);
  // Sınırın altı boş: sütun da eğri de eksi megapaskallara uzamaz.
  const below = await pixels(page, stationX(layout, PROFILE.station2) - layout.barWidth / 2, limitY + 4, layout.barWidth, layout.clipY - limitY - 4);
  expect(share(below, isEmpty)).toBe(1);

  // Tabloda da aynı değer geçersiz diye işaretlidir.
  await expect(page.locator('td.invalid')).toHaveCount(1);
  await expect(page.locator('td.invalid')).toContainText('(model geçersiz)');
});

test('ρgz terimine dokununca çizim soluklaşmaz; boru ekseni yeşille gösterilir', async ({ page }) => {
  await openGateAfterDemo(page);
  // Yerleşim her okumada yeniden hesaplanır: geniş ekranda yapışık bölme ekrana sığsın diye çizimin
  // yüksekliği bölmenin geri kalanına bağlıdır; gösteriden sonra görevlere işaret eden satır birkaç
  // saniye görünür ve çizim o süre kısalır.
  const bar = async () => {
    const layout = await layoutOf(page);
    const y = chartY(layout, toVenturiInput({ ...WATER, a2: 20 }));
    return (await pixels(page, stationX(layout, PROFILE.station1), (y(0) + y(50_000)) / 2, 1, 1))[0] as Rgba;
  };
  const axis = async () => {
    const layout = await layoutOf(page);
    return pixels(page, layout.pipeLeft + 4, layout.centerY - 0.5, (layout.pipeRight - layout.pipeLeft) * 0.2, 1);
  };

  await expect.poll(async () => isStaticBlue(await bar())).toBe(true);
  expect(share(await axis(), isGreen)).toBe(0);

  const term = page.locator('[data-hl="elevation"]').first();
  await term.click();
  await expect(term).toHaveClass(/is-active/);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect.poll(async () => share(await axis(), isGreen)).toBeGreaterThan(0.2);
  // Statik basınç sütunu tam görünür kalır (soluklaşsaydı alfa 51'e inerdi).
  expect(isStaticBlue(await bar())).toBe(true);
});

test('akış duraklatılınca parçacıkların yerini hız okları alır', async ({ page }) => {
  // Bu dosyadaki öbür testlerin aksine animasyon açıktır: duraklatılacak bir akış olmalı.
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto(CONCEPT);
  await page.getByRole('button', { name: 'Azalır', exact: true }).click();
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(throatSlider(page)).toHaveValue('20', { timeout: 10_000 }); // gösteri bitti
  const layout = await layoutOf(page);

  // Giriş kesitinin, hız okunun uzanmadığı baş tarafı: akış sürerken içinden izler geçer.
  const inlet = () =>
    pixels(
      page,
      layout.pipeLeft + 4,
      layout.centerY - layout.maxRadius * 0.8,
      (stationX(layout, PROFILE.station1) - layout.pipeLeft) * 0.5,
      layout.maxRadius * 1.6,
    );
  await expect.poll(async () => share(await inlet(), isStreak)).toBeGreaterThan(0);

  await page.getByRole('button', { name: 'Akışı duraklat' }).click();
  // Donmuş parçacıklar kalmaz; akış, hareket azaltılmış kipteki gibi oklarla gösterilir.
  await expect.poll(async () => share(await inlet(), isStreak)).toBe(0);
  const throatAxis = await pixels(page, stationX(layout, PROFILE.station2), layout.centerY - 0.5, 1, 1);
  expect(isOrange(throatAxis[0] as Rgba)).toBe(true);
});

test('en dar telefonda "çıkış" etiketi tuvalden taşmaz', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await openGateAfterDemo(page);
  const layout = await layoutOf(page);
  expect(layout.width).toBeLessThan(300);
  const y = layout.centerY + layout.maxRadius + 14;
  const circle = stationX(layout, PROFILE.station3);

  // Etiket dairenin soluna geçmiştir...
  await expect
    .poll(async () => share(await pixels(page, circle - 40, y - 7, 26, 14), (pixel) => !isEmpty(pixel)))
    .toBeGreaterThan(0.05);
  // ...ve tuvalin sağ kenarına değen bir şey yoktur.
  const edge = await pixels(page, layout.width - 3, y - 8, 3, 16);
  expect(share(edge, isEmpty)).toBe(1);
});
