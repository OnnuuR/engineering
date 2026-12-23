import table from '@/data/water-isobars.json' with { type: 'json' };

/**
 * Pistonun basıncını sabit tuttuğu kapalı silindirde 1 kg su, 20 °C sıvıdan başlayarak ısı alır. Sabit basınçta
 * alınan ısı entalpi artışıdır: h = h(P, 20 °C) + q. Durum h'den okunur: h_f'nin altında sıkıştırılmış sıvı, h_g'nin
 * üstünde kızgın buhar, arada x = (h − h_f)/(h_g − h_f) olan karışım. Özellikler IAPWS-IF97'den üretilmiş tablodandır
 * (`scripts/generate-water-isobars.py`); burada yalnızca düğümler arasında doğrusal ara değer bulunur.
 *
 * Birimler: basınç kPa, sıcaklık °C, özgül hacim m³/kg, ısı ve entalpi kJ/kg.
 */
export type Phase = 'liquid' | 'mixture' | 'steam';

export interface Saturation {
  p: number;
  t: number;
  /** Doymuş sıvının (f) ve doymuş buharın (g) özgül hacmi ve entalpisi */
  vf: number;
  vg: number;
  hf: number;
  hg: number;
}

type SaturationRow = readonly [p: number, t: number, vf: number, vg: number, hf: number, hg: number];
type Node = readonly [h: number, t: number, v: number];

/** Doyma çizgisi, 60 kPa'dan kritik noktaya */
export const SATURATION: readonly Saturation[] = (table.saturation as unknown as readonly SaturationRow[]).map(
  ([p, t, vf, vg, hf, hg]) => ({ p, t, vf, vg, hf, hg }),
);
const ISOBARS = table.isobars as unknown as ReadonlyArray<{ p: number; liquid: readonly Node[]; steam: readonly Node[] }>;

/** Tablodaki basınç; düğüm olmayan basınç hata verir. */
export function saturation(p: number): Saturation {
  const row = SATURATION.find((entry) => entry.p === p);
  if (!row) throw new RangeError(`phasechange: ${p} kPa tabloda yok`);
  return row;
}

function isobar(p: number): { liquid: readonly Node[]; steam: readonly Node[] } {
  const row = ISOBARS.find((entry) => entry.p === p);
  if (!row) throw new RangeError(`phasechange: ${p} kPa'lık eşbasınç eğrisi tabloda yok`);
  return row;
}

/** Düğümler arasında entalpiye göre doğrusal ara değer; tablonun dışı hata verir. */
function between(nodes: readonly Node[], h: number): { t: number; v: number } {
  const i = nodes.findIndex((node) => node[0] >= h);
  if (i < 0 || h < nodes[0]![0]) throw new RangeError(`phasechange: ${h} kJ/kg tablonun dışında`);
  const [a, b] = [nodes[Math.max(0, i - 1)]!, nodes[i]!];
  const f = i === 0 ? 0 : (h - a[0]) / (b[0] - a[0]);
  return { t: a[1] + f * (b[1] - a[1]), v: a[2] + f * (b[2] - a[2]) };
}

export interface WaterState {
  phase: Phase;
  t: number;
  v: number;
  /** Buharın kütlece payı: sıvıda 0, karışımda kuruluk derecesi, kızgın buharda 1 */
  steamMass: number;
  /** Buharın hacimce payı */
  steamVolume: number;
}

/** `p` basıncında, 20 °C'den başlayarak `q` ısısı almış suyun durumu */
export function heated(p: number, q: number): WaterState {
  const { liquid, steam } = isobar(p);
  const h = liquid[0]![0] + q;
  const [[hf, t, vf], [hg, , vg]] = [liquid.at(-1)!, steam[0]!];
  if (h < hf) return { phase: 'liquid', ...between(liquid, h), steamMass: 0, steamVolume: 0 };
  if (h > hg) return { phase: 'steam', ...between(steam, h), steamMass: 1, steamVolume: 1 };
  const x = (h - hf) / (hg - hf);
  const v = vf + x * (vg - vf);
  return { phase: 'mixture', t, v, steamMass: x, steamVolume: (x * vg) / v };
}

/** Isıtmanın başından `q`ya kadar geçilen durumlar: tablo düğümleri ve son durum */
export function heatingPath(p: number, q: number): Array<{ t: number; v: number }> {
  const { liquid, steam } = isobar(p);
  const end = liquid[0]![0] + q;
  const passed = [...liquid, ...steam].filter(([h]) => h < end).map(([, t, v]) => ({ t, v }));
  const { t, v } = heated(p, q);
  return [...passed, { t, v }];
}
