import { formatById } from '@/lib/sim/display';
import { LAW_NAMES, camSim, type CamParams } from '@/lib/sim/cam.sim';
import type { SimQuantities } from '@/lib/sim/types';
import type { StripId } from './geometry';

/**
 * Görünümün metinleri (saf). Kapı kilitliyken yalnızca yol yazılır: hız ile ivme kapının cevabını taşır. Sıçrama
 * açısında, sıçramanın sonrası yazılır.
 */
const HIDDEN = '—';
const say = (q: SimQuantities, id: string): string => formatById(camSim, q, id);
const isBounded = (value: number | boolean | undefined): boolean => Number.isFinite(value);

/** Büyüklüğün kam açısındaki değeri; iğnenin değeri yoktur, yönü yazılır. */
const nowText = (q: SimQuantities, id: StripId): string => (id !== 'a' || isBounded(q.a) ? say(q, id) : (q.a as number) > 0 ? 'yukarı iğne' : 'aşağı iğne');

const PEAKS = { s: 'lift', v: 'vMax', a: 'aMax' } as const;
/** Büyüklüğün bir turdaki en büyük değeri */
export const peakText = (q: SimQuantities, id: StripId): string => (isBounded(q[PEAKS[id]]) ? say(q, PEAKS[id]) : 'sınırsız');

/** Tablonun son satırı: ivmenin dört bölüm sınırında ne yaptığı */
export const jumpText = (q: SimQuantities, locked: boolean): string =>
  locked ? HIDDEN : q.smooth ? 'yok' : isBounded(q.jump) ? `dört basamak, ${say(q, 'jump')}` : 'dört sınırsız iğne';

interface ReadoutRow {
  id: StripId;
  label: string;
  symbol: string;
  now: string;
  peak: string;
}

export const readoutRows = (q: SimQuantities, locked: boolean): ReadoutRow[] =>
  (['s', 'v', 'a'] as const).map((id) => {
    const { label, symbol } = camSim.quantities[id]!;
    const hidden = locked && id !== 's';
    return { id, label, symbol, now: hidden ? HIDDEN : nowText(q, id), peak: hidden ? HIDDEN : peakText(q, id) };
  });

/** İzleyicinin o açıda ne yaptığı; bölüm sınırında yeni başlayan hareket */
function doing(theta: number): string {
  const turn = theta % 360;
  if (turn === 30) return 'çıkmaya başlıyor';
  if (turn === 120) return 'üstte durdu';
  if (turn === 180) return 'inmeye başlıyor';
  if (turn === 270) return 'altta durdu';
  if (turn > 30 && turn < 120) return 'çıkıyor';
  if (turn > 180 && turn < 270) return 'iniyor';
  return turn > 120 && turn < 180 ? 'üstte bekliyor' : 'altta bekliyor';
}

const reading = (q: SimQuantities): string => `yol ${nowText(q, 's')}, hız ${nowText(q, 'v')}, ivme ${nowText(q, 'a')}`;

/** İvme eğrisinin sıçramaları, sözle */
function jumps(q: SimQuantities): string {
  if (q.smooth) return `Yol eğrisi köşesizdir, ivme hiç sıçramaz; tepesi ${peakText(q, 'a')}.`;
  if (isBounded(q.jump)) return `Yol eğrisi köşesizdir, ama ivme 30°, 120°, 180° ve 270°'de ${say(q, 'jump')} sıçrar.`;
  return "Yol eğrisinde ve kamın çevresinde dört köşe var. 30° ve 270°'de ivme yukarı iğnedir: kam izleyiciye vurur. 120° ve 180°'de aşağı iğnedir: izleyici kamdan kopar.";
}

export function stageLabel({ law, theta }: CamParams, q: SimQuantities, locked: boolean): string {
  const scene =
    `${say(q, 'speed')} ile saat yönünün tersine dönen kam, üstünde sivri uçlu izleyici; ${LAW_NAMES[law]} yasasının yol eğrisi kamın çevresine sarılı. ` +
    `Kam açısı ${say(q, 'theta')}: izleyici ${doing(theta)}, `;
  if (locked) return `${scene}yol ${nowText(q, 's')}. Hız ve ivme tahminden sonra çizilir.`;
  return `${scene}${reading(q)}. ${jumps(q)}`;
}

export function summaryText({ law, theta }: CamParams, q: SimQuantities, locked: boolean): string {
  const head = `Hareket yasası ${LAW_NAMES[law]}, kam ${say(q, 'speed')}, kam açısı ${say(q, 'theta')}: izleyici ${doing(theta)}`;
  if (locked) return `${head}, yol ${nowText(q, 's')}.`;
  return `${head}, ${reading(q)}. Bir turda tepe hız ${peakText(q, 'v')}, tepe ivme ${peakText(q, 'a')}. İvmede sıçrama: ${jumpText(q, false)}.`;
}
