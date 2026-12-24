import { TURN_AT, WIND_SPEED, hasTurned } from '@/lib/physics/streakline';
import { formatById } from '@/lib/sim/display';
import { headingTo, streaklineSim, type StreaklineParams } from '@/lib/sim/streakline.sim';
import type { SimQuantities } from '@/lib/sim/types';

/** Görünümün metinleri (saf). Kapı kilitliyken okumaların hiçbiri yazılmaz ve duman anlatılmaz. */
const text = (q: SimQuantities, id: string): string => formatById(streaklineSim, q, id);

const HIDDEN = '—';

/** Lejant, çizimdeki üç biçimle: noktalar, düz çizgi, kesikli çizgiler. */
export const LEGEND = [
  { swatch: 'smoke', text: 'İz çizgisi: bacadan çıkan bütün toplar, yani duman' },
  { swatch: 'early', text: 'Soluk toplar: ilk rüzgârda çıkanlar' },
  { swatch: 'path', text: 'Yörünge: ilk topun yolu' },
  { swatch: 'stream', text: 'Akım çizgileri: şu anki rüzgâr' },
] as const;

/** O an esen rüzgârın döndüğü açı: dönüşe dek 0 */
const nowTurn = ({ t, turn }: StreaklineParams): number => (hasTurned(t) ? turn : 0);
/** Yönü adıyla, adı yoksa açısıyla da: "kuzeye", "doğu ile kuzey arasına (30°)" */
const towards = (turn: number): string => (turn % 45 === 0 ? headingTo(turn) : `${headingTo(turn)} (${turn}°)`);
const bent = (p: StreaklineParams): boolean => hasTurned(p.t) && p.turn !== 0;
/** Geri dönen rüzgârda üç çizgi tek doğrunun üstündedir ama birbirini örtmez. */
const apart = ({ turn }: StreaklineParams): string => (turn === 180 ? 'ayrı, ama aynı doğruda' : 'ayrı');

interface ReadoutRow {
  id: string;
  label: string;
  value: string;
  /** Değer yönü sözle anlatır: dar tabloda satır kırabilir */
  words: boolean;
}

export function readoutRows(p: StreaklineParams, q: SimQuantities, locked: boolean): ReadoutRow[] {
  const row = (id: string, label: string, value: string, words = false): ReadoutRow => ({ id, label, value: locked ? HIDDEN : value, words });
  return [
    row('wind', 'Şu anki rüzgâr', towards(nowTurn(p)), true),
    row('length', 'Dumanın boyu (topun aldığı yol)', text(q, 'length')),
    row('corner', 'Dumanın köşesi, bacadan', bent(p) ? `${text(q, 'corner')} ${headingTo(p.turn)}` : 'köşe yok', true),
    row('distance', 'İlk top, bacadan', text(q, 'distance')),
    row('together', 'Üç çizgi', p.t === 0 ? 'henüz yok' : q.together ? 'üst üste' : apart(p), true),
  ];
}

/** Dumanın ve ilk topun yolunun biçimi, sözle: ikisi de aynı iki parçadan oluşur, sıraları terstir. */
function shapes(p: StreaklineParams, q: SimQuantities): string {
  if (p.t === 0) return 'Bacadan henüz duman çıkmadı';
  if (!bent(p)) return `Duman, ilk topun yolu ve akım çizgisi üst üste: bacadan ${text(q, 'length')} doğuya dümdüz`;
  const [first, second] = [text({ ...q, length: WIND_SPEED * TURN_AT }, 'length'), text(q, 'corner')];
  const folded = p.turn === 180 ? '; kendi üstüne katlanıyor' : '';
  const home = (q.distance as number) < 0.05;
  return (
    `Duman bacadan ${second} ${towards(p.turn)}, oradan ${first} doğuya uzanıyor${folded}. ` +
    `İlk top ise önce ${first} doğuya, sonra ${second} ${towards(p.turn)} gitti; şimdi ${home ? 'yine bacanın üstünde' : `bacadan ${text(q, 'distance')} uzakta`}`
  );
}

const windNow = (p: StreaklineParams): string => `${text({ t: p.t }, 't')} geçti, rüzgâr ${towards(nowTurn(p))} esiyor`;

export const summaryText = (p: StreaklineParams, q: SimQuantities, locked: boolean): string =>
  locked ? `${windNow(p)}.` : `${windNow(p)}. ${shapes(p, q)}.${bent(p) ? ` Üç çizgi ${apart(p)}.` : ''}`;

export function stageLabel(p: StreaklineParams, q: SimQuantities, locked: boolean): string {
  const wind = p.turn === 0 ? 'Rüzgâr hep doğuya eser' : `İlk ${TURN_AT} saniye rüzgâr doğuya, sonra ${towards(p.turn)} eser`;
  const scene = `Tepeden bakılan bir harita, kuzeyi yukarıda: içinde bir baca, üstünde rüzgâr günlüğü. ${wind}; hızı hep ${text(q, 'speed')}.`;
  return locked ? `${scene} Duman ve çizgiler tahminden sonra görünür.` : `${scene} ${shapes(p, q)}. Akım çizgileri ${towards(nowTurn(p))} bakan koşut doğrular.`;
}
