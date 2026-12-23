import steam from '@/data/steam-table.json' with { type: 'json' };

/**
 * Basit ideal Rankine çevrimi: izentropik pompa ve türbin, basınç kaybı yok. Suyun özellikleri IAPWS-IF97'den
 * üretilmiş tablodan gelir (`scripts/generate-steam-table.py`); burada yalnızca ara değer bulunur.
 *
 * Birimler: basınç kPa (doyma) ya da MPa (kazan), sıcaklık °C, entalpi ve iş kJ/kg, entropi kJ/kg·K.
 * Oran alınan her yerde sıcaklık kelvine çevrilir.
 */
export interface Saturation {
  t: number;
  /** Doymuş sıvının özgül hacmi [m³/kg] */
  vf: number;
  hf: number;
  hg: number;
  sf: number;
  sg: number;
}

type Row = readonly [p: number, t: number, vf: number, hf: number, hg: number, sf: number, sg: number];
const SATURATION = steam.saturation as unknown as readonly Row[];
const TEMPERATURES: readonly number[] = steam.temperatures;
const SUPERHEATED = steam.superheated as ReadonlyArray<{ p: number; h: Array<number | null>; s: Array<number | null> }>;

const KELVIN = 273.15;
const lerp = (a: number, b: number, f: number): number => a + (b - a) * f;

/** `x`'i içeren aralık ve içindeki yeri; tablonun dışı hata verir. */
function bracket(nodes: readonly number[], x: number, what: string): { i: number; f: number } {
  const last = nodes.length - 1;
  if (!(x >= nodes[0]!) || !(x <= nodes[last]!)) throw new RangeError(`rankine: ${what} tablonun dışında (${x})`);
  const i = Math.max(0, nodes.findIndex((node) => node >= x) - 1);
  return { i, f: (x - nodes[i]!) / (nodes[i + 1]! - nodes[i]!) };
}

const LOG_P = SATURATION.map(([p]) => Math.log(p));

/** Doymuş sıvı ve buhar; ara değer basıncın logaritmasında doğrusaldır. */
export function saturation(kpa: number): Saturation {
  const { i, f } = bracket(LOG_P, Math.log(kpa), 'doyma basıncı');
  const at = (column: 1 | 2 | 3 | 4 | 5 | 6) => lerp(SATURATION[i]![column], SATURATION[i + 1]![column], f);
  return { t: at(1), vf: at(2), hf: at(3), hg: at(4), sf: at(5), sg: at(6) };
}

/** Kızgın buhar: basınç ve sıcaklıkta doğrusal ara değer. Doymamış bölgeye uzanan ara değer hata verir. */
export function superheated(mpa: number, t: number): { h: number; s: number } {
  const p = bracket(SUPERHEATED.map((row) => row.p), mpa, 'kazan basıncı');
  const c = bracket(TEMPERATURES, t, 'buhar sıcaklığı');
  const read = (key: 'h' | 's'): number => {
    let sum = 0;
    for (const [di, wp] of [[0, 1 - p.f], [1, p.f]] as const)
      for (const [dj, wt] of [[0, 1 - c.f], [1, c.f]] as const) {
        if (wp * wt === 0) continue;
        const value = SUPERHEATED[p.i + di]![key][c.i + dj];
        if (value == null) throw new RangeError(`rankine: ${mpa} MPa, ${t} °C kızgın buhar değil`);
        sum += wp * wt * value;
      }
    return sum;
  };
  return { h: read('h'), s: read('s') };
}

export interface RankineInput {
  /** Kazan basıncı [MPa], türbin girişindeki sıcaklık [°C], kondenser basıncı [kPa] */
  pb: number;
  t3: number;
  pk: number;
}

export interface RankineResult {
  h1: number;
  h2: number;
  h3: number;
  h4: number;
  /** s₁ = s₂ ve s₃ = s₄ */
  s1: number;
  s3: number;
  /** Türbin çıkışının kuruluk derecesi; kontrol aralığında hep 1'in altındadır */
  x4: number;
  /** Pompa ve türbin işi, kazanda alınan ve kondenserde atılan ısı [kJ/kg] */
  wp: number;
  wt: number;
  qin: number;
  qout: number;
  efficiency: number;
  /** En yüksek ve en düşük sıcaklık arasındaki Carnot verimi */
  carnot: number;
  /** Kondenserin doyma sıcaklığı ve ısının alındığı ortalama sıcaklık, qin/(s₃ − s₂) [°C] */
  tk: number;
  tm: number;
}

export function solveRankine({ pb, t3, pk }: RankineInput): RankineResult {
  const low = saturation(pk);
  const steamIn = superheated(pb, t3);
  // Sıvının özgül hacmi basınçla neredeyse değişmez: w = ∫v dP ≈ v·ΔP (1 m³·kPa = 1 kJ).
  const wp = low.vf * (1000 * pb - pk);
  const h2 = low.hf + wp;
  const x4 = (steamIn.s - low.sf) / (low.sg - low.sf);
  if (x4 > 1) throw new RangeError(`rankine: türbin çıkışı kızgın bölgede (x₄ = ${x4})`);
  const h4 = low.hf + x4 * (low.hg - low.hf);
  const qin = steamIn.h - h2;
  const qout = h4 - low.hf;
  const wt = steamIn.h - h4;
  return {
    h1: low.hf, h2, h3: steamIn.h, h4, s1: low.sf, s3: steamIn.s, x4, wp, wt, qin, qout,
    efficiency: (wt - wp) / qin,
    carnot: 1 - (low.t + KELVIN) / (t3 + KELVIN),
    tk: low.t,
    tm: qin / (steamIn.s - low.sf) - KELVIN,
  };
}

/** T-s düzleminde bir nokta: entropi [kJ/kg·K], sıcaklık [°C] */
export type Point = readonly [s: number, t: number];

/** Doyma kubbesi: sıvı kolu soldan kritik noktaya, buhar kolu oradan sağa iner. */
export const DOME: readonly Point[] = [
  ...SATURATION.map(([, t, , , , sf]): Point => [sf, t]),
  ...SATURATION.slice(0, -1).reverse().map(([, t, , , , , sg]): Point => [sg, t]),
];

/**
 * Çevrimin T-s yolu: 1'den doymuş sıvı eğrisi boyunca kaynamaya, sabit sıcaklıkta kaynama, eşbasınç eğrisi
 * boyunca 3, dik inişle 4. Pompanın ısıtması (en çok yaklaşık 1 °C) çizimde seçilmez; 1 ile 2 aynı noktadır.
 */
export function cyclePath({ pb, t3, pk }: RankineInput): Point[] {
  const [low, high] = [saturation(pk), saturation(1000 * pb)];
  const { s } = superheated(pb, t3);
  return [
    [low.sf, low.t],
    ...SATURATION.filter(([p]) => p > pk && p < 1000 * pb).map(([, t, , , , sf]): Point => [sf, t]),
    [high.sf, high.t],
    [high.sg, high.t],
    ...TEMPERATURES.filter((t) => t > high.t && t < t3).map((t): Point => [superheated(pb, t).s, t]),
    [s, t3],
    [s, low.t],
  ];
}
