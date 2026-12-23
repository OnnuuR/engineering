import type { Weld } from '@/lib/physics/weld';
import { overlaps, textBox, type Box, type Measure } from '../shared/canvas';
import { ARROW, PAD, quickness, stripX, topX, type Layout } from './geometry';

/** Tuval yazılarının yerleşimi (saf): konumlar yalnızca yerleşimden ve durumdan çıkar. */
export interface SceneState {
  weld: Weld;
  /** Eksende 800 ve 500 °C'ye inilen yerlerin arka uzaklığı [mm] */
  behind: { from: number; to: number };
  /** Kesitte, üst yüzde: dikişin yarı genişliği ve ITAB'ın dış sınırı [mm] */
  bead: number;
  outer: number;
  /** Soğuma süresi [s] */
  t85: number;
  /** Kapı kapalı: yalnızca levha ve ark; kuyruk, iz, renk ve yazı yoktur. */
  locked: boolean;
  /** Tablodakiyle aynı biçimlendirilmiş değerler */
  texts: { t: string; t85: string; haz: string; speed: string };
}

export type Tone = 'text' | 'muted' | 'band';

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

export function placeLabels(l: Layout, s: SceneState, measure: Measure): Placed[] {
  const placed: Placed[] = [];
  const wide = (text: string, weight = 400) => measure(text, l.font, weight);
  const inside = l.width - 2 * PAD;
  const put = (id: string, text: string, x: number, y: number, align: Placed['align'], tone: Tone, weight = 400): Placed => {
    const label: Placed = { id, text, x, y, align, size: l.font, weight, tone, box: textBox(x, y, wide(text, weight), l.font, align, 'middle') };
    placed.push(label);
    return label;
  };
  /** Sığan ilk yazım; hiçbiri sığmazsa sonuncusu */
  const fitting = (options: readonly string[], room: number, weight = 400): string => options.find((option) => wide(option, weight) <= room) ?? options.at(-1)!;

  const title = put('top', 'Üstten bakış', PAD, l.top.title, 'left', 'text', 700);
  const arrow = l.width - PAD - ARROW - 6;
  put('speed', fitting([`kaynak yönü, ${s.texts.speed}`, s.texts.speed], arrow - title.box.right - 10), arrow, l.top.title, 'right', 'muted');

  // Süre, ölçtüğü parçanın altında ortalanır; kenara yakınsa tuvalin içine çekilir.
  const time = fitting([`800\u202f°C'den 500\u202f°C'ye ${s.texts.t85}`, `t₈/₅ = ${s.texts.t85}`], inside, 700);
  const middle = topX(l, -(s.behind.from + s.behind.to) / 2);
  const half = wide(time, 700) / 2;
  put('time', time, Math.min(l.width - PAD - half, Math.max(PAD + half, middle)), l.top.caption, 'center', 'band', 700);

  put('section', fitting(['Kesit (büyütülmüş), soğuduktan sonra', 'Kesit, soğuduktan sonra'], inside, 700), PAD, l.section.title, 'left', 'text', 700);
  const { axis, scale, names } = l.section;
  const bead = put('bead', 'dikiş', axis, names, 'center', 'text');
  put('thickness', fitting([`kalınlık ${s.texts.t}`, s.texts.t], bead.box.left - 10 - PAD), PAD, names, 'left', 'text');
  // ITAB'ın adı ölçü çizgisinin üstündedir; "dikiş" sözcüğüne binmesin diye sağa kayar.
  const from = bead.box.right + 10;
  const haz = fitting([`ITAB ${s.texts.haz}`, s.texts.haz], l.width - 4 - from);
  put('haz', haz, Math.max(from, axis + ((s.bead + s.outer) / 2) * scale - wide(haz) / 2), names, 'left', 'text');

  const ends = [['çabuk soğudu: sert', 'yavaş soğudu: yumuşak'], ['sert', 'yumuşak']] as const;
  const [hard, soft] = ends.find((pair) => wide(pair[0]) + wide(pair[1]) + 16 <= inside) ?? ends[1];
  put('hard', hard, l.strip.left, l.strip.names, 'left', 'muted');
  put('soft', soft, l.strip.right, l.strip.names, 'right', 'muted');
  return placed;
}

/** Kaynak yönünün oku, ölçü çizgileri ve renk ölçeğinin işareti: yazıların kaçındığı ince öğeler */
function marksOf(l: Layout, s: SceneState): Array<[string, Box]> {
  const { axis, scale, surface } = l.section;
  const x = stripX(l, quickness(s.t85));
  return [
    ['yön oku', { left: l.width - PAD - ARROW, right: l.width - PAD, top: l.top.title - 4, bottom: l.top.title + 4 }],
    ['süre ölçüsü', { left: topX(l, -s.behind.to), right: topX(l, -s.behind.from), top: l.top.span - 4, bottom: l.top.span + 4 }],
    ['ITAB ölçüsü', { left: axis + s.bead * scale, right: axis + s.outer * scale, top: surface - 8, bottom: surface }],
    ['renk ölçeği', l.strip],
    ['işaret', { left: x - 6, right: x + 6, top: l.strip.top - 9, bottom: l.strip.bottom }],
  ];
}

/** Yerleşmiş yazıların birbirine, levhaya, ölçülere, renk ölçeğine ve kenara binmeleri (test için). */
export function collisions(l: Layout, s: SceneState, labels: ReadonlyArray<{ text: string; box: Box }>): string[] {
  const found: string[] = [];
  const { surface, scale } = l.section;
  const solid: Array<[string, Box]> = [
    ['levha (üstten)', l.top.plate],
    ['levha (kesit)', { left: 0, right: l.width, top: surface, bottom: surface + s.weld.thickness * scale }],
    ...marksOf(l, s),
  ];
  for (const [i, { text, box }] of labels.entries()) {
    if (box.left < 0 || box.right > l.width || box.top < 0 || box.bottom > l.height) found.push(`${text} tuvalin dışında`);
    for (const other of labels.slice(i + 1)) if (overlaps(box, other.box, 0)) found.push(`${text} × ${other.text}`);
    for (const [name, body] of solid) if (overlaps(box, body, 0)) found.push(`${text} × ${name}`);
  }
  return [...new Set(found)];
}
