/**
 * Ön yüklü cıvatalı bağlantı: cıvata ile sıktığı parçalar iki doğrusal yaydır. Sıkınca cıvata uzar, parçalar ezilir; dış
 * yük yokken cıvatadaki çekme de parçalardaki basma da ön yüktür. Dış yük eksenlidir ve cıvata başı ile somunun oturduğu
 * yüzeylerden biner: ikisinin boyunu aynı Δ kadar uzatır, çekme k_c·Δ artar, basma k_p·Δ azalır. Basma bitince parçalar
 * ayrılır ve dış yükün tamamı cıvatada kalır. Kuvvetler hangi birimde verilirse o birimde çıkar (sitede kN).
 */
export interface Joint {
  /** Sıkmanın verdiği ön yük */
  preload: number;
  /** Parçaları ayırmaya çalışan dış yük */
  load: number;
  /** Cıvatanın ve parçaların rijitliği; kuvvetleri yalnızca oranları belirler */
  boltStiffness: number;
  partStiffness: number;
}

export interface JointState {
  /** Cıvatanın yük payı: Φ = k_c/(k_c + k_p) */
  share: number;
  /** Cıvatadaki çekme */
  bolt: number;
  /** Parçalardaki basma; ayrılmış parçalarda 0 */
  clamp: number;
  /** Parçaları ayıran dış yük */
  separation: number;
  /** Ayrılan parçaların arası (kuvvet/rijitlik); ayrılmadıysa 0 */
  gap: number;
}

export function solveJoint({ preload, load, boltStiffness, partStiffness }: Joint): JointState {
  const inputs = [preload, load, boltStiffness, partStiffness];
  if (!inputs.every(Number.isFinite) || preload < 0 || load < 0 || boltStiffness <= 0 || partStiffness <= 0) {
    throw new RangeError(`boltpreload: kuvvetler sıfır ya da artı, rijitlikler artı olmalı (gelen: ${inputs.join(', ')})`);
  }
  const both = boltStiffness + partStiffness;
  // Çarpma önce yapılır: tam sayılarda ayrılma sınırı ve sıfırlanan basma yuvarlama artığı taşımaz.
  const separation = (preload * both) / partStiffness;
  const open = load > separation;
  return {
    share: boltStiffness / both,
    bolt: open ? load : preload + (load * boltStiffness) / both,
    clamp: open ? 0 : preload - (load * partStiffness) / both,
    separation,
    gap: open ? (load - separation) / boltStiffness : 0,
  };
}

/** M12, 8.8 kalite cıvata: gerilme alanı [mm²] ve kalıcı uzamanın başladığı gerilme [MPa] */
export const M12 = { area: 84.3, proof: 580 } as const;
/** Aynı cıvatanın kalıcı uzama sınırı [kN] */
export const PROOF_LOAD = (M12.area * M12.proof) / 1000;
