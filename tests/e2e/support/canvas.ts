import type { Locator, Page } from '@playwright/test';

/**
 * Tuvale çizen her görünümün testlerinde ortak olan parçalar: tuvalin kendisi ve çizilen
 * yazılarla dikdörtgenleri kaydeden dinleyici. Tuval metni DOM'da değildir; neyin nereye
 * yazıldığı ancak çizim çağrıları kaydedilerek sınanır.
 */
export const canvas = (page: Page): Locator => page.locator('.stage canvas');

/** Tuvale yazılmış bir metin ve kapladığı kutu [CSS px]. */
export interface Recorded {
  text: string;
  left: number;
  right: number;
  top: number;
  bottom: number;
  color: string;
  /** Metin, ayrılan genişliğe sığması için sıkıştırıldı mı? */
  squeezed: boolean;
}

/** Tuvale çizilen son kare: yazılar, dikdörtgenler, doldurulan yollar ve tuvalin CSS genişliği. */
export interface Frame {
  texts: Recorded[];
  bars: Array<Pick<Recorded, 'left' | 'right' | 'top' | 'bottom'>>;
  /** `Path2D` olarak doldurulan çokgenler (ok uçları), köşe köşe [CSS px] */
  shapes: Array<Array<[x: number, y: number]>>;
  width: number;
}

/**
 * Tuvale çizilen son karenin yazılarını, dikdörtgenlerini ve doldurulan `Path2D` çokgenlerini
 * kaydeder (kare `clearRect` ile başlar). Sayfa açılmadan önce çağrılır. `widen`, yazı genişliği
 * ölçümünü o katla büyütür: çizim etiketleri ölçerek yerleştirir, daha geniş bir yazı tipinde
 * vereceği kararları böylece burada verir.
 */
export async function recordCanvas(page: Page, widen = 1): Promise<void> {
  await page.addInitScript((factor) => {
    const proto = CanvasRenderingContext2D.prototype;
    const frame = { texts: [] as unknown[], bars: [] as unknown[], shapes: [] as number[][][] };
    (window as unknown as { __frame: typeof frame }).__frame = frame;
    const measure = proto.measureText;
    proto.measureText = function (text: string) {
      return { width: measure.call(this, text).width * factor } as TextMetrics;
    };
    const clearRect = proto.clearRect;
    proto.clearRect = function (...args: Parameters<typeof clearRect>) {
      frame.texts = [];
      frame.bars = [];
      frame.shapes = [];
      return clearRect.apply(this, args);
    };
    // Yol nesnesi köşelerini kendisi taşımaz: kurulurken alt yolları ayrıca tutulur, doldurulunca kareye geçer.
    const subpaths = new WeakMap<Path2D, number[][][]>();
    const moveTo = Path2D.prototype.moveTo;
    Path2D.prototype.moveTo = function (x: number, y: number) {
      subpaths.set(this, [...(subpaths.get(this) ?? []), [[x, y]]]);
      return moveTo.call(this, x, y);
    };
    const lineTo = Path2D.prototype.lineTo;
    Path2D.prototype.lineTo = function (x: number, y: number) {
      subpaths.get(this)?.at(-1)?.push([x, y]);
      return lineTo.call(this, x, y);
    };
    const fill = proto.fill;
    proto.fill = function (...args: unknown[]) {
      if (args[0] instanceof Path2D) frame.shapes.push(...(subpaths.get(args[0]) ?? []));
      return (fill as (...rest: unknown[]) => void).apply(this, args);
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

/** `recordCanvas` ile kaydedilen son kare. Karenin güncel olduğunu çağıran güvenceye alır. */
export function recordedFrame(page: Page): Promise<Frame> {
  return page.evaluate(() => {
    const frame = (window as unknown as { __frame: Omit<Frame, 'width'> }).__frame;
    const element = document.querySelector('.stage canvas') as HTMLCanvasElement;
    return { ...frame, width: element.clientWidth };
  });
}

export type Rgba = [number, number, number, number];

/**
 * Tuvalin o an taşıdığı karenin bir dikdörtgeni, CSS pikseli koordinatlarıyla. Alan tarayıcıda okunur:
 * telefon boyutunda bile yüzbinlerce sayıyı sayfadan teste taşımak, sınanan iddiadan uzun sürer. Bu
 * yüzden iki çıktı vardır: pikseller ya da yalnızca parmak izi. Karenin güncel olduğunu çağıran
 * güvenceye alır.
 */
function sample(page: Page, x: number, y: number, width: number, height: number, as: 'pixels'): Promise<Rgba[]>;
function sample(page: Page, x: number, y: number, width: number, height: number, as: 'digest'): Promise<string>;
function sample(page: Page, x: number, y: number, width: number, height: number, as: 'pixels' | 'digest') {
  return canvas(page).evaluate(
    async (el, request) => {
      const k = (el as HTMLCanvasElement).width / el.clientWidth;
      const ctx = (el as HTMLCanvasElement).getContext('2d');
      if (!ctx) throw new Error('tuval bağlamı yok');
      const { data } = ctx.getImageData(
        Math.round(request.x * k),
        Math.round(request.y * k),
        Math.max(1, Math.round(request.width * k)),
        Math.max(1, Math.round(request.height * k)),
      );
      if (request.as === 'digest') {
        const hash = await crypto.subtle.digest('SHA-1', data);
        return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
      }
      const out: [number, number, number, number][] = [];
      for (let i = 0; i < data.length; i += 4) {
        out.push([data[i] as number, data[i + 1] as number, data[i + 2] as number, data[i + 3] as number]);
      }
      return out;
    },
    { x, y, width, height, as },
  );
}

/** Dikdörtgenin pikselleri (satır satır). */
export const readPixels = (page: Page, x: number, y: number, width: number, height: number): Promise<Rgba[]> =>
  sample(page, x, y, width, height, 'pixels');

/** Dikdörtgenin parmak izi: iki karenin o bölgesi pikseli pikseline aynıysa izleri de aynıdır. */
export const digestPixels = (page: Page, x: number, y: number, width: number, height: number): Promise<string> =>
  sample(page, x, y, width, height, 'digest');
