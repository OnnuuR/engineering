import { formatById } from '@/lib/sim/display';
import { REGIME_NAMES, boilingSim, solvePoint, type BoilingParams } from '@/lib/sim/boiling.sim';
import { T_MELT } from '@/lib/physics/boiling';
import type { SimQuantities } from '@/lib/sim/types';
import type { SceneState } from './labels';

/** Görünümün metinleri (saf): ekran okuyucu adı, durulunca okunan özet, tablo, uyarı ve tuval yazıları. */
export const HIDDEN = '—';

const say = (q: SimQuantities, id: string): string => formatById(boilingSim, q, id);
export const regimeName = (p: BoilingParams): string => REGIME_NAMES[solvePoint(p).regime];

export function stageLabel(p: BoilingParams, q: SimQuantities, locked: boolean): string {
  if (locked) return 'Isıtılan bir yüzey, üstünde su ve boş bir kaynama eğrisi grafiği. Eğri ve kabarcıklar tahminden sonra çizilir.';
  return (
    `Isıtılan yüzey ${say(q, 'surface')}, üstündeki su ${say(q, 'water')}: ${regimeName(p)}. ` +
    `Yanındaki eğride ısı akısı tepeye çıkar, düşer ve yeniden artar; yüzeyin noktası ${say(q, 'flux')} akıda.` +
    (p.mode === 'guc' ? ' İki yatay ok, tepeden ve en düşük akıdan karşı kola sıçramayı gösterir.' : '')
  );
}

export function summaryText(p: BoilingParams, q: SimQuantities, locked: boolean): string {
  if (locked) return p.mode === 'guc' ? 'Isıtıcının gücünü sen ayarlıyorsun.' : 'Yüzeyin sıcaklığını sen ayarlıyorsun.';
  return `Yüzey ${say(q, 'surface')}, ısı akısı ${say(q, 'flux')}: ${regimeName(p)}.${q.melted ? ' Bakır bu sıcaklıkta erir.' : ''}`;
}

/** Yüzey bakırın erime sıcaklığını aşınca; kilitliyken yazılmaz. */
export function warning(q: SimQuantities, locked: boolean): string | null {
  if (locked || !q.melted) return null;
  return `Yanma: yüzey, bakırın erime sıcaklığını (${T_MELT}\u202f°C) aştı. Buradaki sıcaklık kaba bir hesaptır.`;
}

export interface ReadoutRow {
  id: string;
  label: string;
  symbol: string;
  value: string;
}

export function readoutRows(p: BoilingParams, q: SimQuantities, locked: boolean): ReadoutRow[] {
  const row = (id: string, label: string, symbol: string, value = say(q, id)): ReadoutRow => ({ id, label, symbol, value: locked ? HIDDEN : value });
  return [
    row('regime', 'Kaynama biçimi', '', regimeName(p)),
    row('flux', 'Isı akısı', 'q'),
    row('surface', 'Yüzey sıcaklığı', 'T_y'),
    row('water', 'Suyun sıcaklığı', 'T_d'),
    row('excess', 'Sıcaklık fazlası', 'ΔT_e'),
    row('critical', 'Kritik ısı akısı', 'q_k'),
    row('lowest', 'En düşük akı', 'q_m'),
  ];
}

/** Tuvalin durumu; yazılan değerler tablonun metniyle aynıdır. */
export function sceneState(p: BoilingParams, q: SimQuantities, locked: boolean): SceneState {
  const { excess, flux, regime } = solvePoint(p);
  return {
    mode: p.mode, excess, flux: flux / 1000, regime,
    texts: locked ? null : { regime: regimeName(p), surface: `yüzey ${say(q, 'surface')}`, flux: `q ${say(q, 'flux')}` },
  };
}
