/**
 * Carnot çevrimi: iki sıcaklık arasında çalışan tersinir ısı makinesi. Sıcaklıklar yalnızca mutlaktır [K]; °C ile
 * hesap yapan bir işlev bilerek yoktur. Enerji kJ, entropi kJ/K'dir.
 */
export interface CarnotInput {
  /** Sıcak ve soğuk kaynağın mutlak sıcaklığı [K]; th ≥ tl > 0 */
  th: number;
  tl: number;
  /** Bir çevrimde sıcak kaynaktan alınan ısı [kJ] */
  qh: number;
}

export interface CarnotResult {
  /** Isı alınırken entropideki artış, ısı atılırken aynı büyüklükte azalış [kJ/K] */
  ds: number;
  /** Soğuk kaynağa atılan ısı ve çevrimin net işi [kJ] */
  ql: number;
  w: number;
  /** Isıl verim, 0-1 */
  efficiency: number;
}

export function solveCarnot({ th, tl, qh }: CarnotInput): CarnotResult {
  if (!(tl > 0) || !(th >= tl) || !(qh > 0) || !Number.isFinite(th + qh)) {
    throw new RangeError(`carnot: th ≥ tl > 0 ve qh > 0 olmalı (th=${th}, tl=${tl}, qh=${qh})`);
  }
  const ds = qh / th;
  const ql = tl * ds;
  const w = qh - ql;
  return { ds, ql, w, efficiency: w / qh };
}

/**
 * Piston canlandırmasının gazı: miktarı sabit, tek atomlu ideal gaz (γ = 5/3). nR = 2,4 kJ/K yaklaşık 1,2 kg
 * helyumdur; yalnızca hacim oranlarını belirler, ısıyı, işi ve verimi değiştirmez.
 */
export const GAS = { nR: 2.4, gamma: 5 / 3 } as const;

/** Adımlar sırasıyla: eşsıcaklıklı genişleme, adyabatik genişleme, eşsıcaklıklı sıkışma, adyabatik sıkışma. */
export type Step = 0 | 1 | 2 | 3;

export interface CycleState {
  step: Step;
  /** Gazın sıcaklığı [K] ve 1. köşeye göre entropisi [kJ/K] */
  t: number;
  s: number;
  /** Hacmin çevrimdeki en büyük hacme (3. köşe) oranı */
  v: number;
}

/**
 * Çevrimin `progress` anındaki durumu; her adım bir birim sürer (0 ve 4 aynı köşedir). Entropi eşsıcaklıklı
 * adımlarda, sıcaklık adyabatik adımlarda zamanla doğrusal değişir: durum noktası T-S düzleminde düz gider.
 * Hacim ideal gazdan gelir: ΔS = nR·ln(V₂/V₁) ve T·V^(γ−1) sabit.
 */
export function cycleAt(input: CarnotInput, progress: number): CycleState {
  const { th, tl } = input;
  const { ds } = solveCarnot(input);
  const turn = ((progress % 4) + 4) % 4;
  const step = Math.floor(turn) as Step;
  const f = turn - step;
  const s = step === 0 ? f * ds : step === 1 ? ds : step === 2 ? (1 - f) * ds : 0;
  const t = step === 0 ? th : step === 1 ? th + (tl - th) * f : step === 2 ? tl : tl + (th - tl) * f;
  // Genel ideal gaz bağıntısı, 3. köşeye (tl, ds) göre: S − S₃ = nR·ln(V/V₃) + nR/(γ−1)·ln(T/T₃).
  const v = Math.exp((s - ds) / GAS.nR) * (tl / t) ** (1 / (GAS.gamma - 1));
  return { step, t, s, v };
}
