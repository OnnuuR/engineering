import type { Curve } from '@/lib/physics/tensile';
import type { View } from '@/lib/sim/tensile.sim';
import { overlaps, textBox, type Box, type Measure } from '../shared/canvas';
import { GRIP, X_AXIS, Y_AXIS, curveBetween, curveSpan, place, profile, strainX, stressY, type Layout, type Pixel, type Shape, type State } from './geometry';

/** Tuval yazılarının yerleşimi (saf): konumlar yalnızca yerleşimden ve durumdan çıkar. */
export interface SceneState {
  view: View;
  curve: Curve;
  /** Çekerek varılan nokta; kopan çubukta kopma noktası */
  top: State;
  /** Çubuğun şu anki noktası; `null`: çubuk koptu */
  now: State | null;
  /** Kalıcı uzama [%] */
  permanent: number;
  /** Akmış çubuğun yükü bırakılıyor: iniş yolu ve yeni akma noktası çizilir */
  released: boolean;
  necked: boolean;
  shape: Shape;
  /** `null`: kapı kilitli; iniş yolu, yeni akma, kalıcı pay ve değerler çizilmez. */
  texts: Record<'status' | 'stress' | 'yield' | 'reyield' | 'permanent' | 'elastic' | 'ultimate' | 'trueStress', string> | null;
}

export type Tone = 'text' | 'muted' | 'point' | 'elastic' | 'permanent' | 'renewed';

export interface Placed {
  id: string;
  text: string;
  x: number;
  y: number;
  align: 'left' | 'right' | 'center';
  size: number;
  weight: number;
  tone: Tone;
  box: Box;
}

/** Yazı ile altındaki eğri arasındaki boşluk, noktanın ve halkanın yarıçapı [px] */
const CLEAR = 9;
export const DOT = 6;
/** Kalıcı uzama bandının eksen üstündeki yüksekliği [px] */
export const BAND = 7;

const tick = (value: number): string => String(value).replace('.', ',');

export function placeLabels(l: Layout, s: SceneState, measure: Measure): Placed[] {
  const size = l.font;
  const placed: Placed[] = [];
  const put = (id: string, text: string, x: number, y: number, align: Placed['align'], tone: Tone, weight = 400): Placed => {
    const label = { id, text, x, y, align, size, weight, tone, box: textBox(x, y, measure(text, size, weight), size, align, 'middle') };
    placed.push(label);
    return label;
  };
  const { plot, bar } = l;
  const edge = l.width - 4;
  /** Eğrinin üstünde, `x`e ortalı; tuvalden taşmaz, altında kalan eğri parçasına ve üstündeki noktaya değmez. */
  const above = (id: string, text: string, x: number, tone: Tone): Placed => {
    const half = measure(text, size, 400) / 2;
    const at = Math.min(edge - half, Math.max(plot.x + 6 + half, x));
    return put(id, text, at, curveSpan(l, s.curve, at - half - DOT, at + half + DOT).top - CLEAR - size / 2, 'center', tone);
  };

  const row = plot.bottom + DOT + 1 + size / 2;
  for (const t of X_AXIS[l.view].ticks) put(`x${t}`, tick(t), strainX(l, t), row, 'center', 'muted');
  for (const t of Y_AXIS.ticks) put(`y${t}`, tick(t), plot.x - 7, stressY(l, t), 'right', 'muted');
  put('sigma', 'σ (MPa)', 4, 12, 'left', 'muted');
  put('epsilon', 'ε %', plot.x - 9, row, 'right', 'muted');
  if (!s.texts) return placed;
  const { texts } = s;
  put('status', texts.status, l.width - 6, 12, 'right', 'text', 700);

  if (l.view === 'near') {
    const first = above('yield', texts.yield, strainX(l, 100 * s.curve.yield.strain), 'text');
    if (s.released) {
      const renewed = above('reyield', texts.reyield, strainX(l, s.top[0]), 'renewed');
      if (overlaps(renewed.box, first.box, 6, 2)) {
        placed.pop();
        put('reyield', texts.reyield, renewed.x, Math.min(renewed.y, first.y - size - 3), 'center', 'renewed');
      }
    }
    // Uzamanın iki payı yan yana; dar ekranda sola kayar.
    const widths = [texts.permanent, texts.elastic].map((text) => measure(text, size, 400)) as [number, number];
    const from = Math.min(plot.x, l.width - 6 - widths[0] - 12 - widths[1]);
    put('permanent', texts.permanent, from, bar.bottom + 13, 'left', 'permanent');
    put('elastic', texts.elastic, from + widths[0] + 12, bar.bottom + 13, 'left', 'elastic');
  } else {
    above('ultimate', texts.ultimate, strainX(l, 100 * s.curve.peak.strain), 'text');
    const text = s.now ? texts.trueStress : texts.permanent;
    const middle = l.gauge.x + profile(l, s.shape).at(-1)![0] / 2;
    put('waist', text, Math.max(6 + measure(text, size, 400) / 2, middle), bar.bottom + 13, 'center', s.now ? 'point' : 'permanent');
  }

  // İki paralel çizginin arasında: yazı, yatık çizgilere ve iniş yolundaki noktaya değmeden sığarsa.
  if (s.released) {
    const y = plot.bottom - BAND - 5 - size / 2;
    const from = pathX(l, s, y - size / 2) - (strainX(l, s.permanent) - plot.x) + 6;
    const to = pathX(l, s, y + size / 2 + DOT) - DOT - 2;
    if (to - from >= measure('kalıcı uzama', size, 400)) put('gap', 'kalıcı uzama', (from + to) / 2, y, 'center', 'permanent');
  }

  if (s.now) put('stress', texts.stress, ...besidePoint(l, s, s.now, measure(texts.stress, size, 400), size), 'point');
  if (l.view === 'whole') {
    // Kopma noktasının adı en son: yeri doluysa yazılmaz, çarpının anlamı lejanttadır.
    const [x, y] = place(l, [100 * s.curve.fracture.strain, s.curve.fracture.stress]);
    const right = x + 12 + measure('kopma', size, 400) <= edge;
    const label = right ? put('fracture', 'kopma', x + 12, y, 'left', 'muted') : above('fracture', 'kopma', x, 'muted');
    if (placed.some((other) => other !== label && overlaps(other.box, label.box, 2))) placed.pop();
  }
  return placed;
}

/** İniş yolunun `y` yüksekliğindeki yeri [px] */
const pathX = (l: Layout, s: SceneState, y: number): number =>
  strainX(l, s.permanent + (100 * Math.max(0, l.plot.bottom - y) * Y_AXIS.max) / l.plot.h / s.curve.modulus);

/**
 * Noktanın değeri eğrinin altında, sağda ya da solda durur. Yan, yalnızca varılan uzamadan seçilir (yük bırakılırken
 * yazı karşıya atlamaz): eğriden kaçmak için yükseklikte en az kayan yan; eşitse sağ.
 */
function besidePoint(l: Layout, s: SceneState, now: State, width: number, size: number): [x: number, y: number, align: 'left' | 'right'] {
  const { plot } = l;
  const spot = (side: 'sağ' | 'sol', state: State): { x: number; y: number; slip: number } => {
    const [px, py] = place(l, state);
    const wanted = py + 15;
    if (side === 'sağ') {
      const y = Math.min(Math.max(wanted, curveSpan(l, s.curve, px, px + 14 + width).bottom + CLEAR + size / 2), plot.bottom - 13);
      // Kenara yakın noktada yazı biraz sokulur; eksene inen noktada çizgi yazının üst köşesine doğru yatar.
      const x = Math.max(px + DOT + 2, Math.min(px + 14, l.width - 4 - width), pathX(l, s, y - size / 2) + 8);
      return { x, y, slip: x + width > l.width - 4 ? Infinity : y - wanted };
    }
    const x = Math.min(px, pathX(l, s, Math.min(wanted, plot.bottom - 34) + size / 2)) - 9;
    const y = Math.max(wanted, curveSpan(l, s.curve, x - width, x).bottom + CLEAR + size / 2);
    return { x, y: Math.min(y, plot.bottom - 34), slip: x - width < plot.x + 4 ? Infinity : y - wanted };
  };
  const side = spot('sol', s.top).slip < spot('sağ', s.top).slip ? 'sol' : 'sağ';
  const { x, y } = spot(side, now);
  return [x, y, side === 'sağ' ? 'left' : 'right'];
}

/** Çizgi kutuya giriyor mu? Kutunun dışında kalan parçalar ucuz elenir. */
function crosses(box: Box, line: readonly Pixel[]): boolean {
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1]!, line[i]!];
    if (Math.max(a[0], b[0]) < box.left || Math.min(a[0], b[0]) > box.right || Math.max(a[1], b[1]) < box.top || Math.min(a[1], b[1]) > box.bottom) continue;
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1])));
    for (let k = 0; k <= n; k++) {
      const [x, y] = [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n];
      if (x > box.left - 1 && x < box.right + 1 && y > box.top - 1 && y < box.bottom + 1) return true;
    }
  }
  return false;
}

/** Yerleşmiş yazıların birbirine, eğriye, iniş yoluna, noktaya, çubuğa ve kenara binmeleri (test için). */
export function collisions(l: Layout, s: SceneState, labels: ReadonlyArray<{ id: string; box: Box }>): string[] {
  const { plot, bar } = l;
  const dot = ([x, y]: readonly [number, number]): Box => ({ left: x - DOT, right: x + DOT, top: y - DOT, bottom: y + DOT });
  const obstacles: Array<[string, Box]> = [
    ['σ ekseni', { left: plot.x - 1, right: plot.x + 1, top: plot.y, bottom: plot.bottom }],
    ['ε ekseni', { left: plot.x, right: plot.x + plot.w, top: plot.bottom - 1, bottom: plot.bottom + 1 }],
    ['çubuk', { left: l.view === 'near' ? 0 : l.gauge.x - GRIP, right: l.width, top: bar.top, bottom: bar.bottom }],
  ];
  const lines: Array<[string, Pixel[]]> = [['eğri', curveBetween(s.curve, 0, s.texts ? X_AXIS[l.view].max : s.top[0]).map((state) => place(l, state))]];
  if (s.now) obstacles.push(['nokta', dot(place(l, s.now))]);
  if (s.released) {
    lines.push(['iniş yolu', [place(l, [s.permanent, 0]), place(l, s.top)]]);
    obstacles.push(['yeni akma noktası', dot(place(l, s.top))]);
    obstacles.push(['kalıcı uzama', { left: plot.x, right: strainX(l, s.permanent), top: plot.bottom - BAND, bottom: plot.bottom }]);
  }
  const found: string[] = [];
  for (const [i, a] of labels.entries()) {
    if (a.box.left < 0 || a.box.right > l.width || a.box.top < 0 || a.box.bottom > l.height) found.push(`${a.id} tuvalin dışında`);
    for (const b of labels.slice(i + 1)) if (overlaps(a.box, b.box, 0)) found.push(`${a.id} × ${b.id}`);
    for (const [name, box] of obstacles) if (overlaps(a.box, box, 0)) found.push(`${a.id} × ${name}`);
    // Eksenin solundaki ve altındaki sayılar çizgilere hiç yaklaşmaz.
    if (a.box.right < plot.x || a.box.top > plot.bottom) continue;
    for (const [name, line] of lines) if (crosses(a.box, line)) found.push(`${a.id} × ${name}`);
  }
  return [...new Set(found)];
}
