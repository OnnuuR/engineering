import { textBox, type Box, type Measure } from '../shared/canvas';
import type { Layout } from './geometry';

/** Tuvalin yazıları. Tür, açı ve toplamlar iki kutunun dışındaki satırlardadır; yalnızca mafsal adları mekanizmanın içindedir. */
export interface Label {
  id: 'kind' | 'mu' | 'input' | 'output' | 'left' | 'leftSum' | 'right' | 'rightSum' | 'sign';
  text: string;
  x: number;
  y: number;
  size: number;
  weight: 500 | 700;
  align: 'left' | 'center' | 'right';
  tone: 'input' | 'output' | 'text' | 'muted' | 'bad';
}

/** Kapı açıkken yazılanlar; kilitliyken yalnızca mafsal adları kalır. */
export interface Live {
  kind: string;
  extremes: string;
  middles: string;
  excess: number;
  /** O andaki aktarma açısı, tam derece */
  mu: number;
}

/** Alışılmış tasarım sınırı [°]: altında aktarma açısı uyarı rengindedir. */
export const LOW_TRANSMISSION = 40;

export function sceneLabels(l: Layout, ground: number, live: Live | null): Label[] {
  const { linkage, balance, font } = l;
  const label = (id: Label['id'], text: string, x: number, y: number, align: Label['align'], tone: Label['tone'], weight: Label['weight'] = 500): Label => ({
    id, text, x, y, size: font, weight, align, tone,
  });
  const center = linkage.x + linkage.w / 2;
  const reach = (l.scale * ground) / 2;
  const below = linkage.y + linkage.h / 2 + 24;
  // İki ad birbirinden uzağa bakar: en kısa sabit çubukta da ayrı kalırlar.
  const pivots = [
    label('input', 'giriş', center - reach + 6, below, 'right', 'input', 700),
    label('output', 'çıkış', center + reach - 6, below, 'left', 'output', 700),
  ];
  if (!live) return pivots;
  const row = font + 12;
  const [first, second] = [balance.y + balance.h + row / 2, balance.y + balance.h + row / 2 + font + 4];
  const low = live.mu < LOW_TRANSMISSION;
  const [left, middle, right] = [balance.x + balance.w * 0.22, balance.x + balance.w / 2, balance.x + balance.w * 0.78];
  return [
    ...pivots,
    label('kind', live.kind, linkage.x + 5, linkage.y - row / 2, 'left', 'text', 700),
    label('mu', `aktarma açısı ${live.mu}°${low ? ', düşük' : ''}`, linkage.x + 5, linkage.y + linkage.h + row / 2, 'left', low ? 'bad' : 'text'),
    label('left', 'kısa + uzun', left, first, 'center', 'muted'),
    label('leftSum', live.extremes, left, second, 'center', 'text', 700),
    label('sign', live.excess > 0 ? '>' : live.excess < 0 ? '<' : '=', middle, second, 'center', 'text', 700),
    label('right', 'öbür ikisi', right, first, 'center', 'muted'),
    label('rightSum', live.middles, right, second, 'center', 'text', 700),
  ];
}

export const labelBox = (label: Label, measure: Measure): Box =>
  textBox(label.x, label.y, measure(label.text, label.size, label.weight), label.size, label.align, 'middle');
