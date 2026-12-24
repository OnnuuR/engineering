import type { Box } from '@/components/sims/shared/canvas';
import { refuseRawSub, runCollector } from './label-runs';

/**
 * Çizim çağrılarını kaydeden sahte tuval. Tuval metni ve şekilleri DOM'da değildir; neyin nereye
 * çizildiği ancak çağrılar kaydedilerek sınanır. Metin genişliği karakter sayısıyla orantılıdır:
 * `charWidth` ile dar ve geniş sistem yazı tipleri taklit edilir (gerçek genişlik cihazda belli olur).
 */
type Point = [x: number, y: number];

export interface DrawnText extends Box {
  text: string;
  color: string;
  alpha: number;
}

export interface DrawnShape extends Box {
  kind: 'fill' | 'stroke' | 'fillRect' | 'strokeRect';
  /** Kırpılmamış köşe noktaları; `left`…`bottom` kırpma uygulanmış kutudur */
  points: Point[];
  color: string;
  alpha: number;
  lineWidth: number;
  dash: number[];
}

export interface Recording {
  texts: DrawnText[];
  shapes: DrawnShape[];
}

/** 11 px yarı kalın yazıda karakter başına genişlik [px]: ölçülen aralığın üst ucu (DejaVu Sans 6,4-7,3). */
export const DEJAVU_ADVANCE = 7.2;

function bounds(points: readonly Point[]): Box {
  // Taramalar on binlerce sahne çizer: ara dizi kurmadan tek geçiş.
  let left = Infinity;
  let right = -Infinity;
  let top = Infinity;
  let bottom = -Infinity;
  for (const [x, y] of points) {
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  return { left, right, top, bottom };
}

function intersect(a: Box, b: Box | null): Box {
  if (!b) return a;
  return {
    left: Math.max(a.left, b.left),
    right: Math.min(a.right, b.right),
    top: Math.max(a.top, b.top),
    bottom: Math.min(a.bottom, b.bottom),
  };
}

/** `Path2D` karşılığı: yalnızca köşe noktalarını toplar. */
class RecordedPath {
  readonly points: Point[] = [];
  moveTo(x: number, y: number): void {
    this.points.push([x, y]);
  }
  lineTo(x: number, y: number): void {
    this.points.push([x, y]);
  }
  closePath(): void {}
}

const once = <T>(compute: (text: string) => T) => {
  const known = new Map<string, T>();
  return (text: string): T => {
    let value = known.get(text);
    if (value === undefined) known.set(text, (value = compute(text)));
    return value;
  };
};
/** Yazı tipinin boyu [px] ve metnin karakter sayısı: taramalar aynı birkaç metni on binlerce kez ölçer. */
const fontPxOf = once((font) => Number(/([\d.]+)px/.exec(font)?.[1] ?? 10));
const lengthOf = once((text) => [...text].length);

/** `save()` ile saklanan, `restore()` ile geri konan durum */
type SavedState = Pick<
  RecordingContext,
  'fillStyle' | 'strokeStyle' | 'globalAlpha' | 'lineWidth' | 'lineJoin' | 'lineCap' | 'textAlign' | 'textBaseline' | 'font'
> & { dash: number[]; clipBox: Box | null };

class RecordingContext {
  fillStyle: string | object = '';
  strokeStyle: string | object = '';
  globalAlpha = 1;
  lineWidth = 1;
  lineJoin = 'miter';
  lineCap = 'butt';
  textAlign = 'start';
  textBaseline = 'alphabetic';
  font = '10px sans-serif';

  readonly recording: Recording = { texts: [], shapes: [] };
  private readonly addText = runCollector(this.recording.texts);
  private dash: number[] = [];
  private clipBox: Box | null = null;
  private path: Point[] = [];
  private readonly stack: SavedState[] = [];

  constructor(private readonly charWidth: number) {}

  private get fontPx(): number {
    return fontPxOf(this.font);
  }

  save(): void {
    this.stack.push({
      fillStyle: this.fillStyle,
      strokeStyle: this.strokeStyle,
      globalAlpha: this.globalAlpha,
      lineWidth: this.lineWidth,
      lineJoin: this.lineJoin,
      lineCap: this.lineCap,
      textAlign: this.textAlign,
      textBaseline: this.textBaseline,
      font: this.font,
      dash: this.dash,
      clipBox: this.clipBox,
    });
  }

  restore(): void {
    const saved = this.stack.pop();
    if (!saved) return;
    this.fillStyle = saved.fillStyle;
    this.strokeStyle = saved.strokeStyle;
    this.globalAlpha = saved.globalAlpha;
    this.lineWidth = saved.lineWidth;
    this.lineJoin = saved.lineJoin;
    this.lineCap = saved.lineCap;
    this.textAlign = saved.textAlign;
    this.textBaseline = saved.textBaseline;
    this.font = saved.font;
    this.dash = saved.dash;
    this.clipBox = saved.clipBox;
  }

  setTransform(): void {}

  clearRect(): void {
    this.recording.texts.length = 0;
    this.recording.shapes.length = 0;
  }

  setLineDash(dash: number[]): void {
    this.dash = dash;
  }

  beginPath(): void {
    this.path = [];
  }

  moveTo(x: number, y: number): void {
    this.path.push([x, y]);
  }

  lineTo(x: number, y: number): void {
    this.path.push([x, y]);
  }

  closePath(): void {}

  quadraticCurveTo(_cx: number, _cy: number, x: number, y: number): void {
    this.path.push([x, y]);
  }

  /** Köşeyi yuvarlayan yay: kutu için köşe noktası ve ikinci doğrultunun noktası yeter (üst sınır). */
  arcTo(x1: number, y1: number, x2: number, y2: number): void {
    this.path.push([x1, y1], [x2, y2]);
  }

  arc(x: number, y: number, radius: number): void {
    this.path.push([x - radius, y - radius], [x + radius, y + radius]);
  }

  rect(x: number, y: number, width: number, height: number): void {
    this.path.push([x, y], [x + width, y + height]);
  }

  roundRect(x: number, y: number, width: number, height: number): void {
    this.path.push([x, y], [x + width, y + height]);
  }

  clip(): void {
    this.clipBox = intersect(bounds(this.path), this.clipBox);
  }

  private shape(kind: DrawnShape['kind'], points: Point[]): void {
    if (points.length === 0) return;
    const filled = kind === 'fill' || kind === 'fillRect';
    const { left, right, top, bottom } = intersect(bounds(points), this.clipBox);
    this.recording.shapes.push({
      kind,
      points,
      left,
      right,
      top,
      bottom,
      color: String(filled ? this.fillStyle : this.strokeStyle),
      alpha: this.globalAlpha,
      lineWidth: this.lineWidth,
      dash: this.dash,
    });
  }

  fill(path?: RecordedPath): void {
    this.shape('fill', [...(path?.points ?? this.path)]);
  }

  stroke(path?: RecordedPath): void {
    this.shape('stroke', [...(path?.points ?? this.path)]);
  }

  fillRect(x: number, y: number, width: number, height: number): void {
    this.shape('fillRect', [
      [x, y],
      [x + width, y + height],
    ]);
  }

  strokeRect(x: number, y: number, width: number, height: number): void {
    this.shape('strokeRect', [
      [x, y],
      [x + width, y + height],
    ]);
  }

  createLinearGradient(x0: number, y0: number, x1: number, y1: number): { addColorStop(offset: number, color: string): void } {
    // Dolgu rengi olarak okunabilsin diye geçişin kendisi metne çevrilir.
    const stops: string[] = [];
    return {
      addColorStop: (offset, color) => void stops.push(`${offset}:${color}`),
      toString: () => `gradient(${x0},${y0},${x1},${y1};${stops.join(';')})`,
    } as { addColorStop(offset: number, color: string): void };
  }

  measureText(text: string): { width: number } {
    refuseRawSub(text);
    return { width: lengthOf(text) * this.charWidth * (this.fontPx / 11) };
  }

  strokeText(): void {}

  /** `maxWidth` verilirse tuval gibi metni o genişliğe sıkıştırır. */
  fillText(text: string, x: number, y: number, maxWidth?: number): void {
    const size = this.fontPx;
    const width = Math.min(this.measureText(text).width, maxWidth ?? Infinity);
    const left = this.textAlign === 'right' ? x - width : this.textAlign === 'center' ? x - width / 2 : x;
    const top = this.textBaseline === 'bottom' ? y - size : this.textBaseline === 'top' ? y : y - size / 2;
    const box = { left, right: left + width, top, bottom: top + size };
    this.addText({ text, ...box, color: String(this.fillStyle), alpha: this.globalAlpha }, size);
  }
}

/**
 * Kayıt tutan tuval bağlamı ve `Path2D` karşılığı. Çizim `Path2D`'yi genel addan kurar; çağıran
 * onu `vi.stubGlobal('Path2D', RecordedPath)` ile yerine koyar.
 */
export function recordingCanvas(charWidth = DEJAVU_ADVANCE): { ctx: CanvasRenderingContext2D; recording: Recording } {
  const context = new RecordingContext(charWidth);
  return { ctx: context as unknown as CanvasRenderingContext2D, recording: context.recording };
}

export { RecordedPath };
