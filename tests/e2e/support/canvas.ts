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

/** Tuvale çizilen son kare: yazılar, dikdörtgenler ve tuvalin CSS genişliği. */
export interface Frame {
  texts: Recorded[];
  bars: Array<Pick<Recorded, 'left' | 'right' | 'top' | 'bottom'>>;
  width: number;
}

/**
 * Tuvale çizilen son karenin yazılarını ve dikdörtgenlerini kaydeder (kare `clearRect` ile başlar).
 * Sayfa açılmadan önce çağrılır. `widen`, yazı genişliği ölçümünü o katla büyütür: çizim etiketleri
 * ölçerek yerleştirir, daha geniş bir yazı tipinde vereceği kararları böylece burada verir.
 */
export async function recordCanvas(page: Page, widen = 1): Promise<void> {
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

/** `recordCanvas` ile kaydedilen son kare. Karenin güncel olduğunu çağıran güvenceye alır. */
export function recordedFrame(page: Page): Promise<Frame> {
  return page.evaluate(() => {
    const frame = (window as unknown as { __frame: { texts: Recorded[]; bars: Frame['bars'] } }).__frame;
    const element = document.querySelector('.stage canvas') as HTMLCanvasElement;
    return { texts: frame.texts, bars: frame.bars, width: element.clientWidth };
  });
}
