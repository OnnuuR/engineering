import water from '@/data/boiling-water.json' with { type: 'json' };
import { G } from './constants';

/**
 * Suyun 1 atm'de, büyük ve yatay bir yüzeyde havuz kaynaması. Kollar yayımlanmış bağıntılardır: doğal taşınım
 * (Nu = 0,15·Ra^⅓), çekirdekli kaynama (Rohsenow), kritik ve en düşük akı (Zuber), film kaynaması (Berenson, üstüne
 * ışınım). Geçiş bölgesi için güvenilir bir bağıntı yoktur: iki ucun arası log-log düz çizgidir. Akılar W/m², farklar °C.
 */
export type Regime = 'convection' | 'nucleate' | 'transition' | 'film';

/** 1 atm'de kaynayan suyun sıcaklığı [°C] */
export const T_SAT = 100;
/** Rohsenow'un yüzey katsayısı: su ile bakır */
export const C_SF = 0.013;
/** Yüzeyin ışınım yayma oranı */
export const EMISSIVITY = 0.8;
/** Bakırın erime sıcaklığı [°C] */
export const T_MELT = 1085;
const STEFAN_BOLTZMANN = 5.670374e-8;
const KELVIN = 273.15;

const { rho: rhoL, cp: cpL, mu: muL, k: kL, pr, sigma, beta, hfg } = water.liquid;
const STEAM = water.steam as unknown as ReadonlyArray<readonly [t: number, rho: number, cp: number, mu: number, k: number]>;
const rhoV = STEAM[0]![1];
const buoyancy = G * (rhoL - rhoV);

/** Verilen sıcaklıkta 1 atm'lik buhar; tablonun üstünde son satır. */
function steamAt(celsius: number): { rho: number; cp: number; mu: number; k: number } {
  const last = STEAM.length - 1;
  const at = Math.min(last, Math.max(0, (celsius - STEAM[0]![0]) / (STEAM[1]![0] - STEAM[0]![0])));
  const i = Math.min(last - 1, Math.floor(at));
  const [a, b] = [STEAM[i]!, STEAM[i + 1]!];
  const mid = (column: 1 | 2 | 3 | 4) => a[column] + (at - i) * (b[column] - a[column]);
  return { rho: mid(1), cp: mid(2), mu: mid(3), k: mid(4) };
}

const nuL = muL / rhoL;
const alphaL = kL / (rhoL * cpL);
const CONVECTION = 0.15 * kL * Math.cbrt((G * beta) / (nuL * alphaL));
export const convectionFlux = (excess: number): number => CONVECTION * excess ** (4 / 3);

/** Rohsenow'un sabitleri tek katsayıda: q = NUCLEATE · ΔTe³ */
export const NUCLEATE = muL * hfg * Math.sqrt(buoyancy / sigma) * (cpL / (C_SF * hfg * pr)) ** 3;
export const nucleateFlux = (excess: number): number => NUCLEATE * excess ** 3;

export const Q_MAX = 0.149 * hfg * rhoV * ((sigma * buoyancy) / rhoV ** 2) ** 0.25;
export const Q_MIN = 0.09 * hfg * rhoV * ((sigma * buoyancy) / (rhoL + rhoV) ** 2) ** 0.25;

export function filmFlux(excess: number): number {
  const v = steamAt(T_SAT + excess / 2);
  const latent = hfg + 0.5 * v.cp * excess;
  const length = Math.sqrt(sigma / buoyancy);
  const conduction = 0.425 * ((v.k ** 3 * v.rho * G * (rhoL - v.rho) * latent) / (v.mu * excess * length)) ** 0.25;
  const radiation = (EMISSIVITY * STEFAN_BOLTZMANN * ((T_SAT + excess + KELVIN) ** 4 - (T_SAT + KELVIN) ** 4)) / excess;
  return (conduction + 0.75 * radiation) * excess;
}

/** Artan bir kolun ters işlevi (ikiye bölme) */
function inverse(flux: (excess: number) => number, q: number, low: number, high: number): number {
  let [a, b] = [low, high];
  for (let i = 0; i < 60; i++) {
    const mid = (a + b) / 2;
    if (flux(mid) < q) a = mid;
    else b = mid;
  }
  return (a + b) / 2;
}

/** Taşınım kolunun Rohsenow koluyla kesiştiği, tepedeki ve en düşük akıdaki sıcaklık fazlası [°C] */
export const ONSET = (CONVECTION / NUCLEATE) ** (3 / 5);
export const PEAK = Math.cbrt(Q_MAX / NUCLEATE);
export const LEIDENFROST = inverse(filmFlux, Q_MIN, 20, 400);
const SLOPE = Math.log(Q_MIN / Q_MAX) / Math.log(LEIDENFROST / PEAK);

export interface Point {
  excess: number;
  flux: number;
  regime: Regime;
}

/** Yüzey sıcaklığı ayarlanırsa: nokta eğriyi izler. */
export function atExcess(excess: number): Point {
  if (!(excess > 0)) throw new RangeError(`kaynama: sıcaklık fazlası pozitif olmalı (gelen: ${excess})`);
  if (excess <= ONSET) return { excess, flux: convectionFlux(excess), regime: 'convection' };
  if (excess <= PEAK) return { excess, flux: nucleateFlux(excess), regime: 'nucleate' };
  if (excess < LEIDENFROST) return { excess, flux: Q_MAX * (excess / PEAK) ** SLOPE, regime: 'transition' };
  return { excess, flux: filmFlux(excess), regime: 'film' };
}

/** Güç sabitken yüzey film kolunda mı: tepeyi aşınca oraya sıçrar, en düşük akının altına inene dek orada kalır. */
export const staysOnFilm = (flux: number, film: boolean): boolean => flux > Q_MAX || (film && flux >= Q_MIN);

/** Güç ayarlanırsa: aynı akıda iki kararlı nokta olabilir, hangisi olduğunu geçmiş (`film`) söyler. */
export function atFlux(flux: number, film: boolean): Point {
  if (!(flux > 0)) throw new RangeError(`kaynama: ısı akısı pozitif olmalı (gelen: ${flux})`);
  if (staysOnFilm(flux, film)) return { excess: inverse(filmFlux, flux, LEIDENFROST, 5000), flux, regime: 'film' };
  const excess = Math.cbrt(flux / NUCLEATE);
  if (excess > ONSET) return { excess, flux, regime: 'nucleate' };
  return { excess: (flux / CONVECTION) ** (3 / 4), flux, regime: 'convection' };
}
