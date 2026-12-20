import { G } from './constants';
import { FLUIDS } from './fluids';

/**
 * Eğri bir levhayı izleyen ince, düz (iki boyutlu) hava jeti (duvar jeti). Jet yassı bir ağızdan
 * levhaya teğet çıkar, önce düz bir bölümün üstünden, sonra yarıçapı R olan dışbükey bir yayın
 * üstünden akar ve levhanın ucunda teğet olarak ayrılır. Sürtünme yok, jet çevre havasını sürüklemez,
 * kalınlığı t ve hızı V sabit.
 *
 * Akım çizgisine dik yönde Newton'un ikinci yasası: ∂p/∂n = ρV²/r (n, eğrilik merkezinden dışarı).
 * Eğri yolda kalmak merkeze doğru net kuvvet ister; akışkanda bunu basınç farkı taşır. Jetin dış
 * kenarı durgun çevre havasına değer, orada p = p_çevre. İnce jet (t ≪ R) için yüzeydeki basınç
 * çevreden Δp ≈ ρV²t/R kadar düşüktür. Düz bölümde (R → ∞) fark sıfırdır.
 *
 * Sayfanın aralığı R ≥ 35 mm, yani t/R ≤ 0,143. Bu aralıkta iki uç hız profili (düzgün hızlı jet
 * ve dönmesiz jet) ince jet bağıntısını alttan ve üstten kuşatır (birim testi). Aralığın dışı için
 * uyarı bölgesi yoktur: kontrol oraya gitmez.
 *
 * Kuvvet momentumdan: jet ṁ = ρVtb debisiyle girer, aynı hızla θ = L/R kadar dönmüş çıkar (iki uçta
 * basınç çevre basıncı). Jete etkiyen net kuvvet 2ṁV·sin(θ/2), yay merkezine doğru; levhaya etkiyen
 * eşit ve ters: levha jete doğru çekilir. İnce jette yüzey basıncının levha boyunca vektörel
 * integraline eşittir (birim testi).
 *
 * Model jetin NEDEN levhayı izlediğini ve NEREDE ayrıldığını hesaplamaz: jet levhanın ucunda bırakır.
 */
const AIR = FLUIDS.air;
/** Jet kalınlığı t [m] */
export const JET_THICKNESS = 0.005;
/** Ağzın (ve jetin) genişliği b [m]: kuvvet bu genişlik için */
export const JET_WIDTH = 0.05;
/** Eğri bölümün yay uzunluğu L [m]: levha aynı kalır, yalnızca eğriliği değişir */
export const ARC_LENGTH = 0.04;

export interface WallJetInput {
  /** Jet hızı V [m/s] */
  speed: number;
  /** Eğrilik yarıçapı R [m] */
  radius: number;
}

export interface WallJetResult {
  /** t/R */
  thinRatio: number;
  /** Dönme açısı θ = L/R [rad] */
  turn: number;
  /** Yüzeyde çevreye göre basınç düşüşü ρV²t/R [Pa] (ince jet) */
  deltaP: number;
  /** Aynı düşüş, U manometrede su sütunu [m] */
  waterColumn: number;
  /** Levhaya etkiyen net kuvvetin büyüklüğü [N], jete doğru (momentumdan) */
  force: number;
}

function check({ speed, radius }: WallJetInput): void {
  if (!(speed >= 0) || !(radius > 0) || !Number.isFinite(speed) || !Number.isFinite(radius)) {
    throw new RangeError('walljet: V ≥ 0 ve R > 0 sonlu olmalı');
  }
}

export function solveWallJet(input: WallJetInput): WallJetResult {
  check(input);
  const { speed: V, radius: R } = input;
  const rho = AIR.density;
  const thinRatio = JET_THICKNESS / R;
  const turn = ARC_LENGTH / R;
  const deltaP = (rho * V * V * JET_THICKNESS) / R;
  const massFlow = rho * V * JET_THICKNESS * JET_WIDTH;
  return {
    thinRatio,
    turn,
    deltaP,
    waterColumn: deltaP / (FLUIDS.water.density * G),
    force: 2 * massFlow * V * Math.sin(turn / 2),
  };
}

/**
 * İki uç hız profili (yalnızca test ve Derinleş sayıları için). Düzgün hızlı jet: kalınlık boyunca
 * hız V, ∂p/∂n = ρV²/r integrali ρV²·ln(1 + t/R). İnce jet bağıntısının altında kalır.
 */
export function uniformProfileDrop(input: WallJetInput): number {
  check(input);
  return AIR.density * input.speed ** 2 * Math.log(1 + JET_THICKNESS / input.radius);
}

/**
 * Dönmesiz (serbest girdap) jet: V·r sabit. Dış kenar (serbest akım çizgisi) çevre basıncında olduğu
 * için hızı ağızdaki V'dir; yüzeyde hız V·(R + t)/R. Dönmesiz akışta Bernoulli akım çizgileri arasında
 * da geçerlidir: fark ½ρV²[(1 + t/R)² − 1]. İnce jet bağıntısının üstünde kalır.
 */
export function irrotationalProfileDrop(input: WallJetInput): number {
  check(input);
  return 0.5 * AIR.density * input.speed ** 2 * ((1 + JET_THICKNESS / input.radius) ** 2 - 1);
}
