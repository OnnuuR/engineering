import { inputOf, type Member } from '@/lib/physics/planetary';
import { MEMBER_NAMES, type PlanetaryParams } from '@/lib/sim/planetary.sim';
import type { SimQuantities } from '@/lib/sim/types';
import { textBox, type Box, type Measure } from '../shared/canvas';
import type { Layout } from './geometry';
import { countOf, ratioOf, relativeOf, turnOf } from './text';

/**
 * Tuvalin yazıları: üç üyenin ve planetin tur sayaçları. Hepsi dişlilerin dışındaki alandadır (telefonda altta, geniş
 * ekranda sağda). Kapı kilitliyken yalnızca adlar ve tutulan üye yazılır.
 */
export type Tone = 'sun' | 'arm' | 'ring' | 'planet' | 'relative' | 'text' | 'muted';

interface Label {
  id: string;
  text: string;
  x: number;
  y: number;
  size: number;
  weight: 500 | 700;
  align: 'left' | 'center' | 'right';
  tone: Tone;
}

type Piece = Pick<Label, 'id' | 'text' | 'tone' | 'weight' | 'size'>;

/** Bir üyenin takımdaki işi */
const roleOf = (member: Member, held: Member): string => (member === held ? 'tutulu' : member === inputOf(held) ? 'giriş' : 'çıkış');

const widthOf = (pieces: readonly Piece[], gap: number, measure: Measure): number =>
  pieces.reduce((sum, { text, size, weight }) => sum + measure(text, size, weight), gap * (pieces.length - 1));

/** Soldan başlayan bir satırın art arda gelen parçaları */
function flow(pieces: readonly Piece[], x: number, y: number, gap: number, measure: Measure): Label[] {
  let left = x;
  return pieces.map((piece) => {
    const label: Label = { ...piece, x: left, y, align: 'left' };
    left += measure(piece.text, piece.size, piece.weight) + gap;
    return label;
  });
}

const ORDER: readonly Member[] = ['sun', 'arm', 'ring'];

export function sceneLabels(l: Layout, params: PlanetaryParams, q: SimQuantities, locked: boolean, measure: Measure): Label[] {
  const { panel, compact, font } = l;
  const big = font + (compact ? 1 : 2);
  const name = (id: Member | 'planet'): Piece => ({ id: `${id}-name`, text: MEMBER_NAMES[id], tone: id, weight: 700, size: font });
  const role = (id: Member): Piece => ({ id: `${id}-role`, text: roleOf(id, params.held), tone: 'muted', weight: 500, size: font });
  const turns = (id: Member | 'planet'): Piece => ({ id: `${id}-turns`, text: turnOf(q, id), tone: 'text', weight: 700, size: big });
  const part = (id: string, text: string, tone: Tone): Piece => ({ id, text, tone, weight: 700, size: font });
  const arm = part('arm-part', `kolla ${countOf(q, 'arm')}`, 'arm');
  const plus = part('plus', '+', 'text');
  const relative = part('relative-part', `kola göre ${relativeOf(q, 'planet')}`, 'relative');
  // Dar sağ sütunda geniş metin aralığıyla sığmayan ad düşer, simgesi kalır.
  const full = part('ratio', `çevrim oranı i = ${ratioOf(q)}`, 'text');
  const ratio = compact || panel.x + widthOf([full], 0, measure) < l.width - 6 ? full : { ...full, text: `i = ${ratioOf(q)}` };
  /** Kilitliyken yalnızca tutulan üyenin işi yazılır: sorunun düzeneğidir, cevabı değil. */
  const roles = (member: Member): Piece[] => (locked && member !== params.held ? [] : [role(member)]);

  /** `line`inci satır (0'dan), önünde `gaps` öbek arası varken */
  const y = (line: number, gaps: number): number => panel.y + (line + 0.5) * panel.line + gaps * panel.gap;
  if (compact) {
    const centered = (pieces: readonly Piece[], index: number, space: number): Label[] => {
      // En uzun toplam ("kolla 0,00 + kola göre −12,00") 320 px'te geniş metin aralığıyla ancak düz yazıyla sığar.
      const row = widthOf(pieces, space, measure) <= panel.w ? pieces : pieces.map((piece): Piece => ({ ...piece, weight: 500 }));
      return flow(row, panel.x + (panel.w - widthOf(row, space, measure)) / 2, y(index, 1), space, measure);
    };
    return [
      ...ORDER.flatMap((member, i) =>
        [name(member), ...(locked ? [] : [turns(member)]), ...roles(member)].map(
          (piece, index): Label => ({ ...piece, x: panel.x + (panel.w * (i + 0.5)) / 3, y: y(index, 0), align: 'center' }),
        ),
      ),
      ...centered(locked ? [name('planet')] : [name('planet'), turns('planet')], 3, 8),
      ...(locked ? [] : [...centered([arm, plus, relative], 4, 5), ...centered([ratio], 5, 0)]),
    ];
  }
  const line = (pieces: readonly Piece[], index: number, gaps: number) => flow(pieces, panel.x, y(index, gaps), 10, measure);
  return [
    ...ORDER.flatMap((member, i) => [...line([name(member), ...roles(member)], 2 * i, i), ...(locked ? [] : line([turns(member)], 2 * i + 1, i))]),
    ...line(locked ? [name('planet')] : [name('planet'), turns('planet')], 6, 3),
    ...(locked ? [] : [...line([arm], 7, 3), ...line([plus, relative], 8, 3), ...line([ratio], 9, 4)]),
  ];
}

export const labelBox = (label: Label, measure: Measure): Box =>
  textBox(label.x, label.y, measure(label.text, label.size, label.weight), label.size, label.align, 'middle');
