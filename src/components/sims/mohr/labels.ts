import type { PlaneStress } from '@/lib/physics/mohr';
import { overlaps, type Box, type Measure } from '../shared/canvas';
import { ROW, axisNameAt, circleGeometry, type Layout, type Point } from './geometry';

/**
 * Tuval yazılarının yerleşimi (saf). Değer yazılarının ve eksen adlarının yeri sabittir; dairenin
 * çevresindeki adlar (X′, Y′, σ₁, σ₂, C) aday yerler arasından çakışmayan ilkine konur.
 */
export interface SceneTexts {
  theta: string;
  sigma: string;
  tau: string;
  twoTheta: string;
  /** Kilitliyken yazılan tek değer: uygulanan gerilme */
  applied: string;
}

export interface LabelState extends PlaneStress, SceneTexts {
  angle: number;
  /** Kapı kapalı: daire, döndürme ve bulunan değerler (kapının cevabı) çizilmez. */
  locked: boolean;
}

export type Tone = 'text' | 'muted' | 'angle' | 'normal' | 'shear';

export interface Placed {
  id: string;
  text: string;
  x: number;
  y: number;
  align: 'left' | 'right' | 'center';
  size: number;
  tone: Tone;
  box: Box;
}

export const TICKS = [-100, -50, 0, 50, 100] as const;
export const TAU_AXIS = '+τ aşağı';
export const SIGMA_AXIS = 'σ (MPa)';
/** Dairenin çapı bundan küçükse merkez adı yazılmaz [px yarıçap] */
const CENTER_MIN = 30;

function boxOf(x: number, y: number, align: Placed['align'], width: number, size: number): Box {
  const left = align === 'left' ? x : align === 'right' ? x - width : x - width / 2;
  return { left, right: left + width, top: y - size * 0.62, bottom: y + size * 0.62 };
}

/** Doğru parçası kutudan geçiyor mu (küçük adımlarla örneklenir). */
export function crosses(box: Box, a: Point, b: Point): boolean {
  const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2));
  for (let i = 0; i <= steps; i++) {
    const x = a[0] + ((b[0] - a[0]) * i) / steps;
    const y = a[1] + ((b[1] - a[1]) * i) / steps;
    if (x > box.left && x < box.right && y > box.top && y < box.bottom) return true;
  }
  return false;
}

/** Kutu, dairenin çizgisine biniyor mu? */
export function onRim(box: Box, center: Point, r: number, pad = 1): boolean {
  const dx = Math.max(box.left - center[0], 0, center[0] - box.right);
  const dy = Math.max(box.top - center[1], 0, center[1] - box.bottom);
  const near = Math.hypot(dx, dy);
  const far = Math.hypot(Math.max(center[0] - box.left, box.right - center[0]), Math.max(center[1] - box.top, box.bottom - center[1]));
  return near < r + pad && far > r - pad;
}

export function placeLabels(l: Layout, s: LabelState, measure: Measure): Placed[] {
  const size = l.compact ? 12 : 13;
  const placed: Placed[] = [];
  const put = (id: string, text: string, x: number, y: number, align: Placed['align'], tone: Tone, at = size): Placed => {
    const label = { id, text, x, y, align, size: at, tone, box: boxOf(x, y, align, measure(text, at, 400), at) };
    placed.push(label);
    return label;
  };

  // Eksenler: ölçek sayıları bölmenin altında, τ ekseninin yönü sol altta, σ'nın birimi sağ altta.
  const small = size - 1;
  for (const tick of TICKS) {
    // Dar tuvalde ±50 yazılmaz: geniş metin aralığında komşusuna binerdi.
    if (l.s < 0.8 && Math.abs(tick) === 50) continue;
    put(`tick${tick}`, String(tick).replace('-', '−'), l.ox + tick * l.s, l.bottom - 9, 'center', 'muted', small);
  }
  put('tauAxis', TAU_AXIS, l.left + 5, l.bottom - 27, 'left', 'muted', small);
  put('sigmaAxis', SIGMA_AXIS, l.right - 5, l.bottom - 27, 'right', 'muted', small);

  // Elemanın değerleri. Telefonda ad ile değer iki satırda ("σ_{x′}" / "50 MPa"), geniş tuvalde tek satırda.
  const rows: ReadonlyArray<readonly [string, string, Tone]> = s.locked
    ? [['applied', s.applied, 'normal']]
    : [['theta', s.theta, 'angle'], ['sigma', s.sigma, 'normal'], ['tau', s.tau, 'shear']];
  let y = l.textY;
  for (const [id, text, tone] of rows) {
    if (l.compact) {
      const [name = '', value = ''] = text.split(' = ');
      if (id === 'theta') {
        put(id, text, l.textX, y, 'left', tone);
        y += 22;
        continue;
      }
      put(`${id}Name`, `${name} =`, l.textX, y, 'left', tone);
      put(id, value, l.textX, y + 15, 'left', tone);
      y += 37;
    } else {
      put(id, text, l.textX, y, 'center', tone);
      y += ROW;
    }
  }
  if (s.locked) return placed;

  const [ax, ay] = axisNameAt(l, s.angle);
  const half = measure('x′', size, 400) / 2 + 1;
  put('axis', 'x′', Math.min(l.width - half, Math.max(half, ax)), ay, 'center', 'muted');
  put('twoTheta', s.twoTheta, l.left + 5, l.top + (l.compact ? 14 : 18), 'left', 'angle');

  const g = circleGeometry(l, s, s.angle);
  if (g.r < 0.5) {
    put('x', 'X′ = Y′', g.center[0], g.center[1] - 16, 'center', 'text');
    return placed;
  }
  const pick = (id: string, text: string, tone: Tone, candidates: ReadonlyArray<readonly [number, number, Placed['align']]>, extra: (box: Box) => boolean) => {
    const width = measure(text, size, 400);
    const free = candidates.find(([x, cy, align]) => {
      const box = boxOf(x, cy, align, width, size);
      return box.left >= l.left + 1 && box.right <= l.right - 1 && !placed.some((p) => overlaps(box, p.box, 2)) && !extra(box);
    });
    const [x, cy, align] = free ?? candidates[0]!;
    put(id, text, x, cy, align, tone);
  };
  const [cx, cy] = g.center;
  const rim = (box: Box) => onRim(box, g.center, g.r);
  // Yüzlerin adları: yarıçap yönünde dışarıda; yer yoksa çember boyunca biraz kayar.
  const outward = ([px, py]: Point) =>
    [15, 18, 21].flatMap((out) =>
      [0, 0.12, -0.12, 0.25, -0.25, 0.4, -0.4, 0.55, -0.55].map((turn) => {
        const a = Math.atan2(py - cy, px - cx) + turn * Math.min(1, 40 / g.r);
        return [cx + (g.r + out) * Math.cos(a), cy + (g.r + out) * Math.sin(a), 'center'] as const;
      }),
    );
  pick('x', 'X′', 'text', outward(g.x), rim);
  pick('y', 'Y′', 'text', outward(g.y), rim);
  const offsets = [-11, 11, -17, 17, -23, 23, -29, 29, -36, 36];
  // Önce dairenin dışında, ucun üstünde ya da altında; tuvalin kenarında yer yoksa içeride.
  const beside = (side: 1 | -1) => [
    ...offsets.flatMap((dy) => [6, 12, 0].map((dx) => [cx + side * (g.r + dx), cy + dy, side > 0 ? 'left' : 'right'] as const)),
    ...[10, 14, 18, 24, 30].flatMap((dx) => [-13, 13].map((dy) => [cx + side * (g.r - dx), cy + dy, side > 0 ? 'right' : 'left'] as const)),
  ];
  const ends = (box: Box) => rim(box) || crosses(box, g.x, g.y) || crosses(box, g.x, [g.x[0], l.oy]);
  pick('s1', 'σ₁', 'text', beside(1), ends);
  pick('s2', 'σ₂', 'text', beside(-1), ends);
  if (g.r >= CENTER_MIN) {
    // Merkezin adı çap çizgisinin, noktadan inen dikmenin ve σ ekseninin dışında.
    const lines = (box: Box) => rim(box) || crosses(box, g.x, g.y) || crosses(box, g.x, [g.x[0], l.oy]) || crosses(box, [l.ox, l.top], [l.ox, l.bottom]);
    const around = [13, -13, 17, -17].flatMap((dy) => [0, 10, -10, 16, -16].map((dx) => [cx + dx, cy + dy, 'center'] as const));
    pick('c', 'C', 'muted', around, lines);
  }
  return placed;
}

/** Yerleşmiş yazıların çakışmaları (test ve denetim için). */
export function collisions(l: Layout, s: LabelState, labels: readonly Placed[]): string[] {
  const found: string[] = [];
  const g = circleGeometry(l, s, s.angle);
  for (const [i, a] of labels.entries()) {
    if (a.box.left < 0 || a.box.right > l.width || a.box.top < 0 || a.box.bottom > l.height) found.push(`${a.id} tuvalin dışında`);
    for (const b of labels.slice(i + 1)) if (overlaps(a.box, b.box, 0)) found.push(`${a.id} × ${b.id}`);
    if (!s.locked && g.r >= 0.5 && onRim(a.box, g.center, g.r, 0)) found.push(`${a.id} × daire`);
  }
  return found;
}
