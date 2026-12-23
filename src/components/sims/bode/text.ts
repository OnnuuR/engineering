import { formatNumber } from '@/lib/format';
import { bodeSim, systemOf, type BodeParams } from '@/lib/sim/bode.sim';
import { formatById } from '@/lib/sim/display';
import type { SimQuantities } from '@/lib/sim/types';
import type { SceneState } from './labels';

/** Görünümün metinleri (saf). Kapı kilitliyken yalnızca öğrencinin ayarladıkları söylenir; sonuçlar tek tiredir. */
const HIDDEN = '—';
const say = (q: SimQuantities, id: string): string => formatById(bodeSim, q, id);

/** Genlik oranı iki anlamlı basamakla (0,71; 0,10; 0,010): oran on bin kat değişir, sabit basamak küçüğünü 0 yazardı. */
export function ratioText(ratio: number): string {
  const digits = ratio.toPrecision(2).split('.')[1]?.length ?? 0;
  return formatNumber(ratio, Math.max(2, digits));
}
/** Gecikme, artı işaretle: yönü yanındaki "geride" söyler. */
const lagText = (q: SimQuantities): string => `${formatNumber(-(q.phase as number), 0)}°`;
const wallsText = (p: BodeParams): string => (p.walls === 'iki' ? 'art arda ve birbirinden uzak iki duvar' : 'bir duvar');

interface ReadoutRow {
  id: string;
  label: string;
  symbol: string;
  value: string;
}

export function readoutRows(q: SimQuantities, locked: boolean): ReadoutRow[] {
  return (['db', 'ratio', 'phase', 'relative', 'tau'] as const).map((id) => {
    const { label, symbol } = bodeSim.quantities[id]!;
    return { id, label, symbol, value: locked ? HIDDEN : id === 'ratio' ? ratioText(q.ratio as number) : say(q, id) };
  });
}

const settings = (p: BodeParams, q: SimQuantities): string => `Girişin açısal frekansı ${say(q, 'omega')}, köşe frekansı ${say(q, 'corner')}, ${wallsText(p)}`;
const result = (q: SimQuantities): string => `genlik eğrisi ${say(q, 'db')}, çıkışın genliği girişin ${ratioText(q.ratio as number)} katı, çıkış ${lagText(q)} geride`;

export function stageLabel(p: BodeParams, q: SimQuantities, locked: boolean): string {
  if (locked) {
    return (
      'Boş bir Bode diyagramı: solda 0 ile −80 dB arasında eşit aralıklı basamaklar, altta frekans. Altında duvara gelen dalganın zaman grafiği ve giriş çubuğu. ' +
      'Eğri, çıkış dalgası ve okumalar tahminden sonra görünür.'
    );
  }
  return (
    'Bode diyagramının genlik eğrisi, merdiven biçiminde bir ölçeğin üstünde: köşe frekansına kadar neredeyse düz, sonra yokuş aşağı. ' +
    'Top, girişin frekansında eğrinin üstündedir. Altında duvara gelen ve duvardan çıkan dalganın zaman grafiği ile iki genlik çubuğu vardır. ' +
    `${settings(p, q)}: ${result(q)}.`
  );
}

export const summaryText = (p: BodeParams, q: SimQuantities, locked: boolean): string => (locked ? `${settings(p, q)}.` : `${settings(p, q)}: ${result(q)}.`);

/** Tuvalin durumu; yazılan değerler tablonun ve kaydırıcıların metniyle aynıdır. */
export function sceneState(p: BodeParams, q: SimQuantities, locked: boolean): SceneState {
  return {
    omega: q.omega as number,
    system: systemOf(p),
    ratio: q.ratio as number,
    db: q.db as number,
    phase: ((q.phase as number) * Math.PI) / 180,
    texts: locked ? null : { db: say(q, 'db'), ratio: ratioText(q.ratio as number), lag: lagText(q), corner: say(q, 'corner') },
  };
}
