import r134a from '@/data/r134a-table.json' with { type: 'json' };

/**
 * Buhar sıkıştırmalı soğutma çevrimi, akışkan R-134a. Köşeler: 1 buharlaştırıcıdan çıkan doymuş buhar, 2 kompresörün
 * çıkışı, 3 kondenserden çıkan doymuş sıvı, 4 kısılma vanasının çıkışı (h₄ = h₃). Özellikler
 * `scripts/generate-r134a-table.py` betiğinin yazdığı tablodan gelir; burada yalnızca ara değer bulunur.
 *
 * Birimler: sıcaklık °C, basınç kPa, entalpi, ısı ve iş kJ/kg, entropi kJ/kg·K. Oran alınan yerde sıcaklık kelvindir.
 * İş, akışkana yapılan işin büyüklüğüdür.
 */
type Row = readonly [t: number, p: number, hf: number, hg: number, sg: number];
const SATURATION = r134a.saturation as unknown as readonly Row[];
const SUPERHEAT: readonly number[] = r134a.superheat;
const SUPERHEATED: ReadonlyArray<{ t: number; h: readonly number[]; s: readonly number[] }> = r134a.superheated;

const KELVIN = 273.15;
const lerp = (a: number, b: number, f: number): number => a + (b - a) * f;

/** `x`'i içeren aralık ve içindeki yeri; tablonun dışı hata verir. */
function bracket(nodes: readonly number[], x: number, what: string): { i: number; f: number } {
  const last = nodes.length - 1;
  if (!(x >= nodes[0]!) || !(x <= nodes[last]!)) throw new RangeError(`refrigeration: ${what} tablonun dışında (${x})`);
  const i = Math.max(0, nodes.findIndex((node) => node >= x) - 1);
  return { i, f: (x - nodes[i]!) / (nodes[i + 1]! - nodes[i]!) };
}

interface Saturation {
  p: number;
  hf: number;
  hg: number;
  sg: number;
}

const SATURATION_T = SATURATION.map(([t]) => t);

/** Doymuş sıvı ve buhar. Basıncın logaritması 1/T ile (Clausius-Clapeyron), öbürleri sıcaklıkla doğrusal değişir. */
export function saturation(t: number): Saturation {
  const { i, f } = bracket(SATURATION_T, t, 'doyma sıcaklığı');
  const [a, b] = [SATURATION[i]!, SATURATION[i + 1]!];
  const inverse = (celsius: number) => 1 / (celsius + KELVIN);
  const g = (inverse(a[0]) - inverse(t)) / (inverse(a[0]) - inverse(b[0]));
  return { p: Math.exp(lerp(Math.log(a[1]), Math.log(b[1]), g)), hf: lerp(a[2], b[2], f), hg: lerp(a[3], b[3], f), sg: lerp(a[4], b[4], f) };
}

/** Kondenser basıncındaki kızgın buhar: yoğuşma sıcaklığının üstündeki her düğümün entalpisi ve entropisi. */
function condenserIsobar(ty: number): { h: number[]; s: number[] } {
  const { i, f } = bracket(SUPERHEATED.map((row) => row.t), ty, 'yoğuşma sıcaklığı');
  const [a, b] = [SUPERHEATED[i]!, SUPERHEATED[i + 1]!];
  return { h: a.h.map((h, j) => lerp(h, b.h[j]!, f)), s: a.s.map((s, j) => lerp(s, b.s[j]!, f)) };
}

export interface RefrigerationInput {
  /** Buharlaşma ve yoğuşma sıcaklığı [°C] */
  tb: number;
  ty: number;
  /** Kompresörün izentropik verimi, 0-1 */
  eta: number;
}

interface RefrigerationResult {
  h1: number;
  /** Kondenser basıncına izentropik sıkıştırmanın vardığı entalpi */
  h2s: number;
  h2: number;
  /** h₄ = h₃ */
  h3: number;
  /** 1 kg akışkan için: dolaptan alınan ısı, kompresörün işi, mutfağa verilen ısı */
  absorbed: number;
  work: number;
  rejected: number;
  cop: number;
  /** Aynı iki sıcaklık arasındaki tersinir makinenin COP'si */
  carnot: number;
  /** Kompresör çıkışının sıcaklığı [°C] */
  t2: number;
  /** Vana çıkışında buharın kütlece payı */
  x4: number;
  /** Buharlaştırıcının ve kondenserin basıncı [kPa] */
  low: number;
  high: number;
}

export function solveRefrigeration({ tb, ty, eta }: RefrigerationInput): RefrigerationResult {
  if (!(eta > 0) || !(eta <= 1)) throw new RangeError(`refrigeration: kompresör verimi 0 ile 1 arasında olmalı (${eta})`);
  if (!(tb < ty)) throw new RangeError(`refrigeration: buharlaşma yoğuşmadan soğuk olmalı (tb=${tb}, ty=${ty})`);
  const [cold, hot] = [saturation(tb), saturation(ty)];
  const isobar = condenserIsobar(ty);
  // Sabit basınçta dh = T ds: düğümden sonraki entalpi artışı, ortalama sıcaklık × entropi farkıdır.
  const { i, f } = bracket(isobar.s, cold.sg, 'kompresör çıkışının entropisi');
  const step = SUPERHEAT[i + 1]! - SUPERHEAT[i]!;
  const h2s = isobar.h[i]! + (ty + KELVIN + SUPERHEAT[i]! + (step * f) / 2) * (cold.sg - isobar.s[i]!);
  const work = (h2s - cold.hg) / eta;
  const h2 = cold.hg + work;
  const outlet = bracket(isobar.h, h2, 'kompresör çıkışının entalpisi');
  const absorbed = cold.hg - hot.hf;
  return {
    h1: cold.hg, h2s, h2, h3: hot.hf, absorbed, work, rejected: h2 - hot.hf,
    cop: absorbed / work,
    carnot: (tb + KELVIN) / (ty - tb),
    t2: ty + lerp(SUPERHEAT[outlet.i]!, SUPERHEAT[outlet.i + 1]!, outlet.f),
    x4: (hot.hf - cold.hf) / (cold.hg - cold.hf),
    low: cold.p,
    high: hot.p,
  };
}
