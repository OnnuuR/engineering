import { textBox, type Box, type Measure } from '../shared/canvas';
import type { Layout } from './geometry';
import type { SceneTexts, Variants } from './text';

/** Tuvalin yazıları: φ dışında hepsi çizimin dışındaki satırlarda durur. Yazı ölçüsü dışarıdan gelir. */
export interface Label {
  id: 'section' | 'length' | 'torque' | 'core' | 'coreMass' | 'coreTorque' | 'twist' | 'mass' | 'stress' | 'solid';
  text: string;
  x: number;
  /** Orta çizgi */
  y: number;
  size: number;
  weight: 500 | 700;
  align: 'left' | 'center' | 'right';
  /** `torque`: tork payının (halkaların) rengi; `stress`: kayma gerilmesinin; `twist`: boya çizgisinin; `mass`: kütlenin */
  tone: 'text' | 'muted' | 'torque' | 'stress' | 'twist' | 'mass';
}

/** `coreRadius` çizilen göbeğin yarıçapıdır [px]: iki payı hemen altında durur. */
export function placeLabels(l: Layout, texts: SceneTexts, coreRadius: number, measure: Measure): Label[] {
  const { width, font, row, section, core, side, bars, rows } = l;
  const edge = 6;
  const out: Label[] = [];
  /** Yazıyı `room` enine sığan ilk yazılışıyla koyar; boş yazılış atlanır. */
  const put = (id: Label['id'], variants: Variants | null, at: number, y: number, room: number, tone: Label['tone'], align: Label['align'] = 'left', weight: Label['weight'] = 700) => {
    if (!variants) return;
    const text = variants.find((variant) => measure(variant, font, weight) <= room) ?? variants.at(-1)!;
    if (text !== '') out.push({ id, text, x: at, y, size: font, weight, align, tone });
  };
  const middle = (section[0] + l.rim + core[0] - l.coreRim) / 2;
  /** Göbeğin sütunu: kesitten çizimin sağ kenarına, ortası göbeğin merkezinde */
  const column = 2 * Math.min(width - edge - core[0], core[0] - middle);
  const { open } = texts;

  put('section', texts.section, section[0], rows.titles, 2 * Math.min(section[0] - (l.compact ? edge : side.right), middle - section[0]) - 8, 'muted', 'center', 500);
  const torque = texts.torque[0];
  const torqueWidth = measure(torque, font, 700);
  put('torque', texts.torque, side.right, rows.side, Infinity, 'text', 'right');
  put('length', texts.length, side.left, rows.side, side.right - torqueWidth - 12 - side.left, 'muted', 'left', 500);
  if (!open) return out;

  put('core', open.core, core[0], rows.titles, column, 'muted', 'center', 500);
  const under = core[1] + coreRadius + 4 + row / 2;
  put('coreMass', open.coreMass, core[0], under, column, 'mass', 'center');
  put('coreTorque', open.coreTorque, core[0], under + row, column, 'torque', 'center');
  // Milin üst yarısında, tork okunun solunda: boya çizgisi hep eksenin altında kalır.
  put('twist', open.twist, side.right - 22, side.y - font / 2 - 5, Infinity, 'twist', 'right');
  const room = width - bars.left - edge;
  put('mass', open.mass, bars.left, rows.mass, room, 'mass');
  put('stress', open.stress, bars.left, rows.stress, room, 'stress');
  // %100 yazısı çizgisinin altında, sağ kenardan taşmadan.
  const solid = open.solid.find((variant) => measure(variant, font, 500) <= room) ?? open.solid.at(-1)!;
  const half = measure(solid, font, 500) / 2;
  put('solid', [solid], Math.max(bars.left + half, Math.min(width - edge - half, bars.solid)), rows.solid, Infinity, 'muted', 'center', 500);
  return out;
}

export const labelBox = (label: Label, measure: Measure): Box =>
  textBox(label.x, label.y, measure(label.text, label.size, label.weight), label.size, label.align, 'middle');
