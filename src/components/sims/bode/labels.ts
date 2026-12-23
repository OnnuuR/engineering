import type { LowPass } from '@/lib/physics/bode';
import { overlaps, textBox, type Box, type Measure } from '../shared/canvas';
import { OMEGA_TICKS, RULER, RUNGS, TURNS, curveOf, dbY, omegaX, wallsOf, type Layout, type Pixel } from './geometry';

/** Sahnenin durumu; yazılan değerler tablodaki ve kaydırıcılardaki metindir. */
export interface SceneState {
  omega: number;
  system: LowPass;
  ratio: number;
  db: number;
  /** Faz [rad]; eksi, geride */
  phase: number;
  /** `null`: kapı kilitli; eğri, top, köşe, çıkış ve basamakların karşılığı olan katlar çizilmez. */
  texts: Record<'db' | 'ratio' | 'lag' | 'corner', string> | null;
}

export type Tone = 'text' | 'muted' | 'input' | 'corner';

export interface Placed {
  id: string;
  text: string;
  x: number;
  y: number;
  align: 'left' | 'right' | 'center';
  size: number;
  weight: 500 | 700;
  tone: Tone;
  box: Box;
}

/** Topun yarıçapı [px] */
export const BALL = 7;
/** Yazıların rayla (üstünde durabilen topun payıyla) ve çubukla arası [px] */
const RAIL_GAP = BALL + 1;
const GAP = 6;
/** Basamağın karşılığı olan kat: 0 dB'de 1, her basamakta onda biri. Sonuncusu sığmazsa üslü yazılır. */
const FOLDS = [['1'], ['1/10'], ['1/100'], ['1/1000'], ['1/10.000', '1/10⁴']] as const;

/** Doğru parçası kutuya giriyor mu? Eğri soldan sağa iner: kutunun yatay aralığındaki parçası, düşeyde de kutuya değiyorsa. */
function hits([x1, y1]: Pixel, [x2, y2]: Pixel, box: Box, pad: number): boolean {
  const from = Math.max(x1, box.left - pad);
  const to = Math.min(x2, box.right + pad);
  if (from > to) return false;
  const y = (x: number): number => y1 + ((y2 - y1) * (x - x1)) / (x2 - x1);
  return y(to) >= box.top - pad && y(from) <= box.bottom + pad;
}
const crosses = (line: readonly Pixel[], box: Box, pad: number): boolean => line.some((to, i) => i > 0 && hits(line[i - 1]!, to, box, pad));

export function placeLabels(l: Layout, s: SceneState, measure: Measure): Placed[] {
  const { plot, font: size } = l;
  const placed: Placed[] = [];
  const make = (id: string, text: string, x: number, y: number, align: Placed['align'], tone: Tone, weight: Placed['weight'] = 500): Placed => ({
    id, text, x, y, align, size, weight, tone, box: textBox(x, y, measure(text, size, weight), size, align, 'middle'),
  });
  const put = (...args: Parameters<typeof make>): Placed => {
    const label = make(...args);
    placed.push(label);
    return label;
  };
  const right = plot.x + plot.w;
  const bottom = plot.y + plot.h;
  const header = plot.y - 6 - size / 2 - 5;
  const ticks = bottom + 8 + size / 2;

  const title = put('dB', 'dB', plot.x - RAIL_GAP, header, 'right', 'muted');
  for (const rung of RUNGS) put(`db${rung}`, String(rung).replace('-', '−'), plot.x - RAIL_GAP, dbY(l, rung), 'right', 'muted');
  // Frekans ekseni: eşit aralık, eşit kat. "×10" yalnızca iki işaretin arasına sığarsa yazılır.
  put('omega', 'ω', plot.x - 14, ticks, 'right', 'muted');
  for (const omega of OMEGA_TICKS.slice(0, -1)) put(`w${omega}`, String(omega).replace('.', ','), omegaX(l, omega), ticks, 'center', 'muted');
  put('w100', '100\u202frad/s', right - measure('100', size, 500) / 2, ticks, 'left', 'muted');
  const tens = OMEGA_TICKS.slice(1).map((omega) => make(`x${omega}`, '×10', omegaX(l, omega / Math.sqrt(10)), ticks, 'center', 'muted'));
  if (!tens.some((ten) => placed.some((other) => overlaps(ten.box, other.box, 3, 0)))) placed.push(...tens);

  const caption = (panel: Layout['input']): number => panel.y + panel.h + 7 + size / 2;
  const above = l.input.y - 7 - size / 2;
  put('input', 'giriş', l.input.x, above, 'left', 'input', 700);
  // Yatay eksen zamandır: geride kalan tepe bu yüzden sağdadır. Frekans artınca dalga sıklaşmaz, hep iki tur görünür.
  // Yazı ikisini de söyler; sağdaki en uzun gecikme yazısına değecekse kısalır, eksenin adı kalır.
  const time = [`zaman →, her frekansta ${TURNS} tur`, `zaman →, ${TURNS} tur`, 'zaman →'];
  const roomEnd = Math.min(l.output.x, l.output.x + l.output.w - measure('179° geride', size, 500)) - 8;
  put('time', time.find((text) => l.input.x + measure(text, size, 500) <= roomEnd) ?? time.at(-1)!, l.input.x, caption(l.input), 'left', 'muted');
  put('wall', s.system.stages === 2 ? '2 duvar' : 'duvar', l.wall.center, above, 'center', 'muted');
  const middle = (y: number): number => y + l.bars.h / 2;
  put('input-bar', 'giriş', l.bars.x - GAP, middle(l.bars.input), 'right', 'input', 700);
  put('input-value', '1', l.bars.x + l.bars.w + GAP, middle(l.bars.input), 'left', 'input', 700);
  put('output', 'çıkış', l.output.x + l.output.w, above, 'right', 'text', 700);
  put('output-bar', 'çıkış', l.bars.x - GAP, middle(l.bars.output), 'right', 'text', 700);
  if (!s.texts) return placed;

  const fold = put('fold', 'çıkış/giriş', Math.min(right + RAIL_GAP + 1, l.width - 4 - measure('çıkış/giriş', size, 500)), header, 'left', 'muted');
  for (const [i, rung] of RUNGS.entries()) {
    const text = FOLDS[i]!.find((candidate) => right + RAIL_GAP + 1 + measure(candidate, size, 500) <= l.width - 1) ?? FOLDS[i]!.at(-1)!;
    put(`fold${rung}`, text, right + RAIL_GAP + 1, dbY(l, rung), 'left', 'text');
    if (i > 0) put(`step${rung}`, '÷10', right + RAIL_GAP + 1, dbY(l, rung + 10), 'left', 'muted');
  }
  const corner = [`ωₖ = ${s.texts.corner}`, 'ωₖ'].map((text) => make('corner', text, omegaX(l, s.system.corner), header, 'center', 'corner', 700));
  placed.push(corner.find(({ box }) => ![title, fold].some((other) => overlaps(box, other.box, 6, 0))) ?? corner.at(-1)!);

  // Topun yazısı: merdivenin içinde, eğriye ve öbür yazılara değmeyen ilk yer.
  const ball: Pixel = [omegaX(l, s.omega), dbY(l, s.db)];
  const curve = curveOf(l, s.system);
  const near = BALL + 5;
  const place = (align: Placed['align'], dx: number, dy: number): Placed => make('db', s.texts!.db, ball[0] + dx, ball[1] + dy, align, 'text', 700);
  // Topun altındaki yazı sol raya taşacaksa sağa kayar; geniş yazıda sol raya yaslanır.
  const flush = plot.x + 4 - ball[0];
  const nudge = Math.max(0, flush + measure(s.texts.db, size, 700) / 2);
  const places = [
    place('left', near, -near), place('right', -near, near + 2), place('right', -near, 0), place('right', -near - 8, 0),
    ...[0, 8, 16, 24, 32, 40, 48, 56].flatMap((more) => [
      place('center', nudge, near + 8 + more), place('right', -near, near + 2 + more), place('left', flush, near + 8 + more), place('left', near, near + 2 + more),
    ]),
  ];
  const free = ({ box }: Placed): boolean =>
    box.left >= plot.x + 4 && box.right <= right - 4 && box.top >= plot.y + 4 && box.bottom <= bottom + size / 2 + 1 &&
    !crosses(curve, box, 3) && !placed.some((other) => overlaps(box, other.box, 4, 1));
  placed.push(places.find(free) ?? places[0]!);

  put('lag', `${s.texts.lag} geride`, l.output.x + l.output.w, caption(l.output), 'right', 'text');
  put('output-value', s.texts.ratio, l.bars.x + l.bars.w * s.ratio + GAP, middle(l.bars.output), 'left', 'text', 700);
  for (const { ratio, text } of RULER)
    put(`ruler${ratio}`, text, l.bars.x + l.bars.w * ratio, l.bars.output + l.bars.h + 7 + size / 2, 'center', 'muted');
  return placed;
}

/** Yerleşmiş yazıların birbirine, eğriye, topa, duvara ve kenara binmeleri (test için). */
export function collisions(l: Layout, s: SceneState, labels: ReadonlyArray<{ id: string; box: Box }>): string[] {
  const found: string[] = [];
  const curve = s.texts ? curveOf(l, s.system) : [];
  const [x, y] = [omegaX(l, s.omega), dbY(l, s.db)];
  const ball: Box = { left: x - BALL, right: x + BALL, top: y - BALL, bottom: y + BALL };
  const walls = wallsOf(l, s.system).map((w) => ({ left: w.x, right: w.x + w.w, top: w.y, bottom: w.y + w.h }));
  for (const [i, a] of labels.entries()) {
    if (a.box.left < 0 || a.box.right > l.width || a.box.top < 0 || a.box.bottom > l.height) found.push(`${a.id} tuvalin dışında`);
    for (const b of labels.slice(i + 1)) if (overlaps(a.box, b.box, 0)) found.push(`${a.id} × ${b.id}`);
    if (crosses(curve, a.box, 0)) found.push(`${a.id} × eğri`);
    if (s.texts && overlaps(a.box, ball, 0)) found.push(`${a.id} × top`);
    for (const wall of walls) if (overlaps(a.box, wall, 0)) found.push(`${a.id} × duvar`);
  }
  return found;
}
