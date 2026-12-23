import { textBox, type Box, type Measure } from '../shared/canvas';
import { speedX, type Layout } from './geometry';

/** Tuvalin yazıları. Hepsi çizimlerin dışındaki satırlarda durur; yalnızca şeridin iki yazısı işaretiyle birlikte kayar. */
export type Tone = 'text' | 'muted' | 'shaft' | 'heavy' | 'critical';

export interface Label {
  id: 'side' | 'heavy' | 'speed' | 'critical' | 'end' | 'axis' | 'bend' | 'lead';
  text: string;
  x: number;
  y: number;
  size: number;
  weight: 500 | 700;
  align: 'left' | 'center' | 'right';
  tone: Tone;
}

/** Ağır yanın kavise göre yeri: dışta, dik yönde ya da içte */
export type Place = 'out' | 'across' | 'in';

export interface SceneState {
  locked: boolean;
  speed: number;
  critical: number;
  /** [mm] ve [m] */
  diameter: number;
  span: number;
  bend: number;
  /** [rad]; duran milde NaN */
  lead: number;
  /** Duran milde kavis yoktur: `null` */
  place: Place | null;
  /** Tablonun yazdığı değerler */
  texts: { speed: string; critical: string; bend: string; lead: string };
}

const PLACE_TEXT: Readonly<Record<Place, string>> = { out: 'ağır yan: dışta', across: 'ağır yan: dik', in: 'ağır yan: içte' };
/** Yazının sağındaki işaretin (nokta, artı) payı [px] */
export const ICON = 14;

export function sceneLabels(l: Layout, s: SceneState, measure: Measure): Label[] {
  const { rows, font, strip, side, end } = l;
  const label = (id: Label['id'], text: string, x: number, y: number, align: Label['align'], tone: Tone, weight: Label['weight'] = 500): Label => ({
    id, text, x, y, size: font, weight, align, tone,
  });
  /** Şeritteki yerinin ortasında, şeridin iki ucundan taşmadan */
  const along = (text: string, speed: number, weight: number): number => {
    const half = measure(text, font, weight) / 2;
    return Math.min(strip.x + strip.w - half, Math.max(strip.x + half, speedX(l, speed)));
  };
  const speed = `n = ${s.texts.speed}`;
  const critical = `kritik hız ${s.texts.critical}`;
  const view = l.compact ? '' : ' bakış';
  return [
    label('side', `yandan${view}`, 8, rows.titles, 'left', 'muted'),
    label('speed', speed, along(speed, s.speed, 700), rows.speed, 'center', 'text', 700),
    label('critical', critical, along(critical, s.critical, 700), rows.critical, 'center', 'critical', 700),
    label('end', `uçtan${view}`, end.left, rows.endTitles, 'left', 'muted'),
    label('axis', 'eksen O', end.right - ICON, rows.endTitles, 'right', 'text'),
    ...(s.locked
      ? []
      : [
          label('heavy', s.place ? PLACE_TEXT[s.place] : 'ağır yan', side.right + 8 - ICON, rows.titles, 'right', 'heavy'),
          label('bend', `y = ${s.texts.bend}·e`, l.compact ? end.left : end.x, rows.bend, l.compact ? 'left' : 'center', 'shaft', 700),
          label('lead', `φ = ${s.texts.lead}`, l.compact ? end.right : end.x, rows.lead, l.compact ? 'right' : 'center', 'heavy', 700),
        ]),
  ];
}

export const labelBox = (label: Label, measure: Measure): Box =>
  textBox(label.x, label.y, measure(label.text, label.size, label.weight), label.size, label.align, 'middle');
