import { textBox, type Box, type Measure } from '../shared/canvas';
import { phaseY, plotXOf, ratioY, type Layout } from './geometry';

/**
 * Tuvalin yazıları. Yerleri durumdan bağımsızdır: her yazı, hiçbir durumda eğrinin, okun ya da ibrenin
 * girmediği bir köşede durur (birim testi bütün ızgarada sınar). Genlik yazısı eğrinin alçak kaldığı sağ
 * üstte, faz yazısı eğrinin 90°'nin üstünde kaldığı sağ alttadır.
 */
export interface Label {
  id: string;
  text: string;
  x: number;
  y: number;
  size: number;
  weight: 500 | 700;
  align: 'left' | 'center' | 'right';
  tone: 'force' | 'mass' | 'phase' | 'text' | 'muted';
}

export interface LabelTexts {
  ratio: string;
  phase: string;
}

/** `texts` yoksa (kapı kilitli) değer yazan iki etiket hiç yazılmaz. */
export function sceneLabels(l: Layout, texts: LabelTexts | null): Label[] {
  const { mass, amplitude: a, phase: p, dial, font } = l;
  const label = (id: string, text: string, x: number, y: number, align: Label['align'], tone: Label['tone'], big = false): Label => ({
    id,
    text,
    x,
    y,
    size: big ? font + 2 : font,
    weight: big ? 700 : 500,
    align,
    tone,
  });
  const head = mass.eq - l.reach - mass.halfH - 13;
  const foot = mass.ground - 10;
  const tick = (id: string, text: string, y: number) => label(id, text, a.x - 6, y, 'right', 'muted');
  const right = a.x + a.w;
  return [
    label('x', 'x', mass.cx - mass.arm, head, 'center', 'mass', true),
    label('F', 'F', mass.cx + mass.arm, head, 'center', 'force', true),
    label('spring', 'yay', mass.cx - mass.halfW - 2, foot, 'right', 'muted'),
    label('damper', 'sönüm', mass.cx + mass.halfW + 2, foot, 'left', 'muted'),
    tick('m1', '1', ratioY(a, 1)),
    tick('m3', '3', ratioY(a, 3)),
    tick('m5', '5', ratioY(a, 5)),
    tick('p0', '0', phaseY(p, 0) - 4),
    tick('p90', '90', phaseY(p, 90)),
    tick('p180', '180', phaseY(p, 180) + 4),
    ...[1, 2, 3].map((r) => label(`r${r}`, String(r), plotXOf(p, r), p.y + p.h + font / 2 + 5, 'center', 'muted')),
    label('axis', 'frekans oranı r', p.x + p.w / 2, p.y + p.h + 1.5 * font + 8, 'center', 'muted'),
    label('ratioName', 'genlik oranı M', right, a.y + font / 2 + 2, 'right', 'mass'),
    label('phaseName', 'faz açısı φ (°)', right, p.y + p.h - font / 2 - 6, 'right', 'phase'),
    ...(texts
      ? [
          label('ratio', `M = ${texts.ratio}`, right, a.y + 1.5 * font + 9, 'right', 'text', true),
          label('phase', `φ = ${texts.phase}`, dial.cx, dial.cy + dial.radius + font / 2 + 10, 'center', 'text', true),
        ]
      : []),
  ];
}

export const labelBox = (label: Label, measure: Measure): Box =>
  textBox(label.x, label.y, measure(label.text, label.size, label.weight), label.size, label.align, 'middle');
