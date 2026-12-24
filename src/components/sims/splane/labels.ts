import type { PoleZero } from '@/lib/physics/splane';
import { textBox, type Box, type Measure } from '../shared/canvas';
import { GRIP, MARK, RESPONSE_AXIS, TIME_AXIS, mapX, mapY, responseY, settlingX, timeX, zeroPlace, type Layout } from './geometry';

/** Sahnenin durumu ve yazılacak değerler */
export interface SceneState extends PoleZero {
  texts: { sigma: string; omega: string; zero: string; start: string; settling: string };
  /** Kapı kilitli: harita çizilir, basamak cevabı ve sonuçları çizilmez. */
  locked: boolean;
}

export type Tone = 'muted' | 'calm' | 'cliff' | 'pole' | 'zero' | 'final';

export interface Placed {
  id: string;
  text: string;
  x: number;
  y: number;
  align: 'left' | 'right' | 'center';
  size: number;
  weight: 500 | 700;
  tone: Tone;
  box: Box;
}

/**
 * Yazılar satırlara ayrılmıştır ki hiçbir durumda çakışmasınlar: haritanın üst satırı (iki yarının hükmü), alt satırı
 * (ölçek), gerçek eksenin hemen üstü (sıfır) ve hemen altı (σ), düşey eksenin × olmayan yanı (ω_d). Grafiğin yazıları
 * çerçevesinin dışındadır.
 */
export function placeLabels(l: Layout, s: SceneState, measure: Measure): Placed[] {
  const placed: Placed[] = [];
  const { map, plot, rows, font } = l;
  const [axis, ground] = l.origin;
  const right = map.x + map.w;
  const put = (id: string, text: string, x: number, y: number, align: Placed['align'], tone: Tone, weight: Placed['weight'] = 700): void => {
    placed.push({ id, text, x, y, align, size: font, weight, tone, box: textBox(x, y, measure(text, font, weight), font, align, 'middle') });
  };
  /** Ortası `x`'te; kutusu [left, right] içinde kalır. */
  const centered = (id: string, text: string, x: number, y: number, left: number, limit: number, tone: Tone): void => {
    const half = measure(text, font, 700) / 2;
    put(id, text, Math.max(left + half, Math.min(limit - half, x)), y, 'center', tone);
  };

  const strip = 3 + font / 2;
  put('calm', '×: söner', map.x + 7, map.y + strip, 'left', 'calm');
  put('cliff', '×: büyür', right - 7, map.y + strip, 'right', 'cliff');
  put('scale', 'kare: 1 rad/s', map.x + 7, map.y + map.h - strip, 'left', 'muted', 500);

  const beside = MARK + 3 + font / 2;
  if (s.sigma < 0) centered('sigma', s.texts.sigma, mapX(l, s.sigma), ground + beside, map.x + 3, axis - 4, 'pole');
  else centered('sigma', s.texts.sigma, mapX(l, s.sigma), ground + beside, axis + 9, right - 3, 'pole');
  // Eksenin × olmayan yanında, sürükleme halkasının dışında
  if (s.sigma < 0) put('omega', s.texts.omega, axis + 10, mapY(l, s.omega), 'left', 'pole');
  else put('omega', s.texts.omega, axis - GRIP - 4, mapY(l, s.omega), 'right', 'pole');
  const zero = zeroPlace(l, s);
  const above = ground - beside;
  if (zero === null) put('zero', s.texts.zero, map.x + 5, above, 'left', 'zero');
  else if (zero === 'left') put('zero', `← ${s.texts.zero}`, map.x + 5, above, 'left', 'zero');
  else if (zero === 'right') {
    // Dar telefonda harf aralığı açılınca yalnızca sayı sığar.
    const full = `${s.texts.zero} →`;
    const fits = measure(full, font, 700) <= right - 5 - (axis + 9);
    put('zero', fits ? full : full.replace('z = ', ''), right - 5, above, 'right', 'zero');
  }
  else if (s.inverse < 0) centered('zero', s.texts.zero, zero[0], above, map.x + 3, axis - 4, 'zero');
  else centered('zero', s.texts.zero, zero[0], above, axis + 9, right - 3, 'zero');

  for (const value of RESPONSE_AXIS.ticks)
    put(`y${value}`, String(value).replace('-', '−'), plot.x - 6, responseY(l, value), 'right', value === 1 ? 'final' : 'muted', value === 1 ? 700 : 500);
  for (const time of TIME_AXIS.ticks) put(`t${time}`, time === TIME_AXIS.max ? `${time} s` : String(time), timeX(l, time), rows.seconds, time === TIME_AXIS.max ? 'right' : 'center', 'muted', 500);
  if (s.locked) return placed;

  put('start', s.texts.start, plot.x, rows.start, 'left', 'zero');
  const flag = settlingX(l, s);
  const edge = plot.x + plot.w;
  if (flag !== null) centered('settling', s.texts.settling, flag, rows.settling, plot.x - 20, edge, 'pole');
  else put('settling', s.sigma < 0 ? `${s.texts.settling} →` : s.texts.settling, edge, rows.settling, 'right', 'pole');
  return placed;
}
