import { PUMP } from '@/lib/sim/npsh.sim';
import { overlaps, textBox, type Box, type Measure } from '../shared/canvas';
import { boilingSpan, headY, heightY, pipeAxis, pressurePath, slopeX, type Layout, type Pixel, type SceneState } from './geometry';

/**
 * Tuval yazılarının yerleşimi (saf): konumlar yalnızca yerleşimden, durumdan ve yazının ölçüsünden çıkar. Yeri duruma
 * göre değişen yazılar, istenen yere en yakın boş yere konur: çizgiye, düzeylere, ayraçlara ve öbür yazılara binmez.
 */
export type Tone = 'text' | 'muted' | 'water' | 'vapor' | 'npshr' | 'height' | 'warn';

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

/** Yazının çevresindeki boşluk [px] */
const GAP = 3;

export function placeLabels(l: Layout, s: SceneState, measure: Measure): Placed[] {
  const placed: Placed[] = [];
  const { font, compact, x, section, chart } = l;
  const line = font + 3;
  const small = font - 1;
  const make = (id: string, text: string, px: number, py: number, align: Placed['align'], tone: Tone, weight: Placed['weight'] = 700, size = font): Placed => ({
    id, text, x: px, y: py, align, size, weight, tone, box: textBox(px, py, measure(text, size, weight), size, align, 'middle'),
  });
  const obstacles: Box[] = [];
  const free = ({ box }: Placed): boolean =>
    box.left >= 0 && box.right <= l.width && box.bottom <= l.height && [...placed.map((other) => other.box), ...obstacles].every((other) => !overlaps(other, box, GAP, 1));
  /** Sığan ilk yazım; hiçbiri sığmazsa yazı düşer. */
  const fit = (...options: Placed[]): void => void placed.push(...options.filter(free).slice(0, 1));
  /**
   * `y`ye en yakın boş yer; öbek birlikte taşınır. Birden çok yazım verilirse istenen yere sığan ilki, hiçbiri sığmazsa
   * en az kayanı seçilir.
   */
  const near = (y: number, ...blocks: Array<(y: number) => Placed[]>): void => {
    const found = blocks.flatMap((block) => {
      for (let shift = 0; shift < l.height; shift += 2) {
        for (const at of [y - shift, y + shift]) {
          const items = block(at);
          if (items.every((item) => item.box.top > chart.top && free(item))) return [{ items, shift }];
        }
      }
      return [];
    });
    const best = found.find(({ shift }) => shift <= line) ?? found.sort((a, b) => a.shift - b.shift)[0];
    if (best) placed.push(...best.items);
  };

  // Tesisat kesiti ve yer adları
  const right = x.eye + section.pump;
  const warm = (...style: [Placed['weight'], number]) => make('temperature', s.texts.temperature, x.tank / 2 + 1, (section.surface + section.bottom) / 2, 'center', 'text', ...style);
  fit(...[warm(700, font), warm(500, small)].filter(({ box }) => box.left > 5));
  const high = (text: string, ...style: [Placed['weight'], number]) => make('z', text, right + (compact ? 21 : 44), (heightY(l, s.z) + section.surface) / 2, 'left', 'height', ...style);
  fit(high(`z ${s.texts.z}`, 700, font), high(s.texts.z, 700, font), high(s.texts.z, 500, small));
  const name = (id: string, text: string, px: number, align: Placed['align']) => make(id, text, px, l.names, align, 'muted', 500, small);
  const [tank, inlet, eye] = [name('depo', 'depo', x.tank / 2, 'center'), name('giris', 'giriş', x.inlet + 8, 'right'), name('goz', 'çark gözü', x.eye - 14, 'left')] as const;
  placed.push(tank, inlet, eye);
  const pipe = (x.tank + x.inlet) / 2 - 6;
  fit(name('boru', 'emme borusu', pipe, 'center'), name('boru', 'emme borusu', inlet.box.left - 7, 'right'), name('boru', 'boru', pipe, 'center'));
  fit(name('basma', 'basma', Math.max(x.eye + 3.4 * section.pump, eye.box.right + 10), 'left'), name('basma', 'basma', l.width - 4, 'right'));

  // Basınç kesiti: engeller çizginin kendisi, iki yatay düzey, iki ayraç ve çökmenin işaretidir.
  const [level, top, bottom] = [headY(l, s.vapor), headY(l, s.inlet), headY(l, s.inlet - PUMP.required)];
  /** Kırık çizginin üstünden dört piksel arayla engel geçirir; `half` çizginin yarı kalınlığıdır. */
  const block = (points: readonly Pixel[], half = 0): void => {
    for (let i = 1; i < points.length; i++) {
      const [a, b] = [points[i - 1]!, points[i]!];
      const parts = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4);
      for (let k = 0; k <= parts; k++) {
        const [px, py] = [a[0] + ((b[0] - a[0]) * k) / parts, a[1] + ((b[1] - a[1]) * k) / parts];
        obstacles.push({ left: px, right: px, top: py - half, bottom: py + half });
      }
    }
  };
  block(pressurePath(l, s));
  block(pipeAxis(l, s.z), 6);
  for (const y of s.locked ? [chart.zero] : [level, chart.zero]) obstacles.push({ left: 0, right: l.width, top: y - 1, bottom: y + 1 });
  const span = s.locked ? null : boilingSpan(l, s);
  const reach = compact ? 9 : 12;
  if (!s.locked && s.region !== 'starved') {
    obstacles.push({ left: x.inlet - 5, right: x.inlet + 5, top, bottom: level }, { left: x.eye - 5, right: x.eye + 5, top, bottom });
    if (span) obstacles.push({ left: span.to - reach, right: span.to + reach, top: level - reach, bottom: level + reach });
  }
  // Çizimin birimi (metre su) burada bir kez yazılır; öbür yazılar yalnızca "m" der.
  const air = (text: string) => (y: number) => [make('air', text, 4, y, 'left', 'water')];
  near(headY(l, s.air) - line / 2 - 3, air(`${compact ? 'hava' : 'hava basıncı'} ${s.texts.air} su`), air(`hava ${s.texts.air}`), air(s.texts.air));
  const zero = (px: number, align: Placed['align'], text = '0: mutlak vakum') => make('zero', text, px, chart.zero + small / 2 + 5, align, 'muted', 500, small);
  if (s.locked) return [...placed, zero(4, 'left')];
  const zeros = [zero(4, 'left'), zero(l.width - 4, 'right'), zero(l.width - 4, 'right', '0')];
  // Durumun iki satırı hep yazılır; üçüncüsü (pay, tabloda da vardır) boruya değecekse düşer.
  s.texts.verdict.forEach((text, i) => {
    const row = make(`verdict-${i}`, text, 4, 5 + line * (i + 0.5), 'left', s.region === 'sound' ? 'text' : 'warn');
    if (i < 2 || free(row)) placed.push(row);
  });

  // Buhar basıncının adı düzeyin altındaki şerittedir; şerit inceyse sıfır çizgisinin altına iner.
  const shallow = chart.zero - level < line + 5;
  near((shallow ? chart.zero : level) + line / 2 + 2, (y) => [make('vapor', `${compact ? 'buhar' : 'buhar basıncı'} ${s.texts.vapor}`, 4, y, 'left', 'vapor')]);
  if (s.region === 'starved') {
    placed.push(make('boils', 'burada kaynar', span!.from + 5, level - line / 2 - 3, 'left', 'warn'));
    near(level + 2.5 * line, (y) => ['pompaya', 'buhar gelir'].map((text, i) => make(`dry-${i}`, text, (x.inlet + l.width) / 2, y + (i - 0.5) * line, 'center', 'muted', 500)));
    // Şerit inceyken (8 m'de 52 ve 53 °C) buhar basıncının adı da sıfır çizgisinin altındadır: sıfırın adı sağa geçer.
    fit(...zeros);
    return placed;
  }
  /** Yamacın `y` yüksekliğindeki yeri: sağındaki yazı çizgiye değmez. */
  const slope = (y: number): number => slopeX(l, (bottom - y) / chart.scale);
  if (span) near(level - line / 2 - 3, (y) => [make('burst', 'çöker', Math.max(span.to + reach + 4, slope(y - line / 2) + 7), y, 'left', 'warn')]);
  /** Ad ve değer: iki satırda, sığmıyorsa yan yana */
  const measured = (id: string, title: string, value: string, y: number, align: Placed['align'], tone: Tone, at: (top: number) => number) =>
    near(
      y,
      (mid) => [title, value].map((text, i) => make(i === 0 ? `${id}-name` : id, text, at(mid - line), mid + (i - 0.5) * line, align, tone)),
      (mid) => [make(id, `${title} ${value}`, at(mid - line / 2), mid, align, tone)],
    );
  measured('npshr', 'NPSH_r', s.texts.npshr, (top + bottom) / 2, 'left', 'npshr', (y) => slope(y) + 9);
  measured('npsha', 'NPSH_a', s.texts.npsha, (top + level) / 2, 'right', 'text', () => x.inlet - 10);
  fit(...zeros);
  return placed;
}
