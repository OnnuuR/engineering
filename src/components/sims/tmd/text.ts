import { tieUnits } from '@/lib/format';
import type { Link } from '@/lib/physics/tmd';
import { formatById } from '@/lib/sim/display';
import { tmdSim, type TmdParams } from '@/lib/sim/tmd.sim';
import type { SimQuantities } from '@/lib/sim/types';
import type { LabelTexts } from './labels';

/**
 * Görünümün metinleri (saf). Kapı kilitliyken yalnızca öğrencinin ayarladığı değerler söylenir: kulenin genliği kapının
 * cevabıdır, bloksuz ve kilitli değerler de onu ele verir.
 */
export const HIDDEN = '—';
const NO_BLOCK = 'blok yok';
const say = (q: SimQuantities, id: string): string => formatById(tmdSim, q, id);

/** Açıklama listesi; `swatch` görünümün stilindeki renk anahtarıdır. */
export const LEGEND: ReadonlyArray<{ swatch: string; text: string }> = [
  { swatch: 'tower', text: 'Kule: tepesinin gidip geldiği aralık, genlik oranı ve eğrisi' },
  { swatch: 'block', text: 'Blok: gidip geldiği aralık ve kuleyi çekişi' },
  { swatch: 'bare', text: 'Aynı rüzgârda bloksuz kule; iki çentik, blok kilitliyken' },
  { swatch: 'wind', text: 'Rüzgârın kuvveti' },
  { swatch: 'natural', text: tieUnits('Kesikli dikey çizgi: kulenin doğal frekansı (r = 1)') },
];

export interface ReadoutRow {
  id: 'tower' | 'bare' | 'block' | 'pull' | 'lag' | 'worst';
  label: string;
  symbol: string;
  value: string;
}

export function readoutRows(q: SimQuantities, link: Link, locked: boolean): ReadoutRow[] {
  const ofBlock = (id: string): string => (link === 'none' ? NO_BLOCK : say(q, id));
  const rows: ReadoutRow[] = [
    { id: 'tower', label: 'Kulenin genlik oranı', symbol: 'M₁', value: say(q, 'tower') },
    { id: 'bare', label: 'Aynı rüzgârda bloksuz kule', symbol: '', value: say(q, 'bare') },
    { id: 'block', label: 'Bloğun genlik oranı', symbol: 'M₂', value: ofBlock('block') },
    { id: 'pull', label: 'Bloğun çekişi, rüzgârın katı', symbol: '', value: ofBlock('pull') },
    { id: 'lag', label: 'Çekişin faz açısı', symbol: 'φ', value: ofBlock('lag') },
    { id: 'worst', label: 'Kule, en kötü frekansta', symbol: '', value: tieUnits(`${say(q, 'worst')} (r = ${say(q, 'worstR')})`) },
  ];
  return locked ? rows.map((row) => ({ ...row, value: HIDDEN })) : rows;
}

/** Tuvalin değer yazıları; tablonun metniyle aynıdır. */
export const sceneTexts = (q: SimQuantities, link: Link): LabelTexts => ({
  tower: say(q, 'tower'),
  bare: say(q, 'bare'),
  block: link === 'none' ? null : say(q, 'block'),
});

/** Çekişin rüzgâra göre zamanı, sözle; sınır yuvarlanmış açıya bakar, tabloyla çelişmez. */
export function lagWords(q: SimQuantities): string {
  const degrees = Math.round(q.lag as number);
  const near = Math.abs(degrees - 180) <= 10 ? ', ona neredeyse tam zıt' : degrees <= 30 ? ', neredeyse onunla birlikte' : '';
  return `rüzgârın ${say(q, 'lag')} gerisinde${near}`;
}

const SETUP: Record<Link, string> = {
  none: 'Tepesinde blok yok.',
  locked: 'Tepesine bir blok kilitli; kuleyle birlikte gidiyor.',
  free: 'Tepesindeki rayda, yay ve sönümleyiciyle kuleye bağlı bir blok var.',
};
const TOWER = 'Yandan görünen ince bir kule; rüzgâr onu iki yana itiyor.';

export function stageLabel(q: SimQuantities, link: Link, locked: boolean): string {
  if (locked) return `${TOWER} ${SETUP[link]} Salınımlar ve okumalar tahminden sonra görünür.`;
  const tower = link === 'none' ? `Kulenin genlik oranı ${say(q, 'tower')}.` : `Kulenin genlik oranı ${say(q, 'tower')}; bloksuz olsaydı ${say(q, 'bare')} olurdu.`;
  const block = link === 'none' ? '' : ` Bloğunki ${say(q, 'block')}: kuleyi rüzgârın ${say(q, 'pull')} katı kuvvetle, ${lagWords(q)} çekiyor.`;
  return `${TOWER} ${SETUP[link]} ${tower}${block} Kulenin frekansa göre genlik eğrisi, bloksuz hâlininkiyle birlikte çizili; en kötü frekansta genlik oranı ${say(q, 'worst')}.`;
}

export function summaryText(q: SimQuantities, { link }: Pick<TmdParams, 'link'>, locked: boolean): string {
  const setup = { none: 'Blok yok', locked: 'Kilitli blok', free: `Serbest blok, ayar oranı ${say(q, 'f')}` }[link];
  const head = `${setup}, frekans oranı ${say(q, 'r')}`;
  if (locked) return `${head}.`;
  if (link === 'none') return `${head}: kulenin genlik oranı ${say(q, 'tower')}.`;
  return `${head}: kulenin genlik oranı ${say(q, 'tower')}, bloksuz ${say(q, 'bare')}. Bloğunki ${say(q, 'block')}; çekişi rüzgârın ${say(q, 'pull')} katı, ${lagWords(q)}.`;
}
