import type { Page } from '@playwright/test';
import { computeLayout, type Layout } from '@/components/sims/venturi/renderer';
import { canvas } from './canvas';

/**
 * Venturi çizimini okuyan testlerin yardımcıları: çizimin yerleşimi, kesitlerin tuvaldeki yeri,
 * pikseller ve tutamaç. Görünümün çizim döngüsü tuval ekranda değilken uyur; tuvali okuyan her
 * yardımcı bu yüzden önce `canvasOnScreen` çağırır.
 */

/** Tuvalin CSS boyutundan, çizimin kullandığı yerleşim. */
export async function layoutOf(page: Page): Promise<Layout> {
  const box = await canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
  return computeLayout(box.width, box.height);
}

/** Kesitin (0: boru başı, 1: boru sonu) tuvaldeki yatay konumu [CSS px]. */
export const stationX = (layout: Layout, station: number): number =>
  layout.pipeLeft + station * (layout.pipeRight - layout.pipeLeft);

/**
 * Tuvali ekrana getirir ve çizim döngüsüne bir kare çizecek kadar zaman tanır. Döngü, tuval
 * ekranda değilken uyur: telefonda bir hazır ayara ya da alttaki bir kontrole dokunmak tuvali
 * ekranın dışına kaydırır ve durum değişse de tuvalde eski kare kalır. Değişikliğin son karesinin
 * çizilip çizilmediği, kaydırmanın gözlemciye ne zaman bildirildiğine bağlı bir yarıştır; tuvali
 * okuyan her yardımcı önce bunu çağırır.
 */
export async function canvasOnScreen(page: Page): Promise<void> {
  await canvas(page).scrollIntoViewIfNeeded();
  // Görünürlük bildirimi bir kare sonra gelir, çizim ondan sonraki karededir.
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const wait = (frames: number): void => {
          if (frames === 0) resolve();
          else requestAnimationFrame(() => wait(frames - 1));
        };
        wait(3);
      }),
  );
}

export type Rgba = [number, number, number, number];

/** Tuvalden bir dikdörtgenin pikselleri (CSS pikseli koordinatlarıyla; satır satır). */
export async function pixels(page: Page, x: number, y: number, width: number, height: number): Promise<Rgba[]> {
  await canvasOnScreen(page);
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

/**
 * Tutamaca sürüklemeden basıp bırakır: değeri değiştirmeyen en küçük "kendi eliyle" etkileşim.
 * Tutamaç ekranda olmalıdır; fare görünüm alanının dışına basamaz.
 */
export async function pressHandle(page: Page): Promise<void> {
  const box = await page.locator('.handle').boundingBox();
  if (!box) throw new Error('tutamaç görünmüyor');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.up();
}
