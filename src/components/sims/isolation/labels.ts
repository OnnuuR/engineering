import { ISOLATION_LIMIT } from '@/lib/physics/isolation';
import { textBox, type Box, type Measure } from '../shared/canvas';
import { BAND, LEG, SLAB, rX, transY, type Layout } from './geometry';

/**
 * Tuvalin yazıları. Eğri iki dörtte bire hiç girmez: r > √2 iken T = 1 çizgisinin üstüne ve r < √2 iken altına. Değer
 * yazısı bu yüzden sağ üstte sabit durur; yalnızca cihazın çubuğunun değeri çubukla birlikte iner çıkar.
 */
export interface Label {
  id: string;
  text: string;
  x: number;
  y: number;
  size: number;
  weight: 500 | 700;
  align: 'left' | 'center' | 'right';
  tone: 'floor' | 'device' | 'text' | 'muted';
}

/** O anki iletilebilirlik ve biçimlenmiş yazısı */
export interface LabelValue {
  trans: number;
  text: string;
}

/** `live` yoksa (kapı kilitli) cihazla ve eğriyle ilgili hiçbir yazı yoktur. */
export function sceneLabels(l: Layout, live: LabelValue | null): Label[] {
  const { mount, bars, plot, font } = l;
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
  const right = plot.x + plot.w;
  const bottom = plot.y + plot.h;
  const name = bars.base + font / 2 + 6;
  // Yay ile sönümleyicinin adı zeminin altındadır; zemin en aşağıdayken de ada değmez.
  const parts = l.compact ? name : mount.floor + l.shake + SLAB + font / 2 + 6;
  const over = (trans: number) => bars.base - trans * l.unit - font / 2 - 5;
  const limit = rX(l, ISOLATION_LIMIT);
  const band = plot.y - BAND / 2;
  return [
    label('spring', 'yay', mount.cx - mount.halfW * LEG, parts, 'center', 'muted'),
    label('damper', 'sönümleyici', mount.cx + mount.halfW * LEG, parts, 'center', 'muted'),
    label('floorName', 'zemin', bars.floorX, name, 'center', 'floor'),
    label('floorValue', '1', bars.floorX, over(1), 'center', 'text'),
    ...[0, 1, 2].map((trans) => label(`t${trans}`, String(trans), plot.x - 6, transY(l, trans), 'right', 'muted')),
    label('axisT', 'T', plot.x - 6, band, 'right', 'device', true),
    ...([['1', 1], ['√2', ISOLATION_LIMIT], ['2', 2], ['3', 3]] as const).map(([text, r]) => label(`r${text}`, text, rX(l, r), bottom + font / 2 + 6, 'center', 'muted')),
    label('axisR', 'frekans oranı r', plot.x + plot.w / 2, bottom + 1.5 * font + 9, 'center', 'muted'),
    ...(live
      ? [
          label('deviceName', 'cihaz', bars.deviceX, name, 'center', 'device'),
          label('deviceValue', live.text, bars.deviceX, over(live.trans), 'center', 'text'),
          label('amplify', 'büyütür', (plot.x + limit) / 2, band, 'center', 'text'),
          label('isolate', 'yalıtır', (limit + right) / 2, band, 'center', 'text'),
          label('trans', `T = ${live.text}`, right - 6, plot.y + font + 2, 'right', 'text', true),
        ]
      : []),
  ];
}

export const labelBox = (label: Label, measure: Measure): Box =>
  textBox(label.x, label.y, measure(label.text, label.size, label.weight), label.size, label.align, 'middle');
