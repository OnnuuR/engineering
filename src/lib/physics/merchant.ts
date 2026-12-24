/**
 * Dik kesmede tek kayma düzlemi ve Merchant dairesi (saf). Uzunluklar mm, gerilme MPa, kuvvet N, açılar
 * radyandır. Dik kesme, keskin takım, sürekli talaş ve düzlem boyunca sabit kayma dayanımı varsayılır.
 *
 * Kuvvet düzlemi: x kesme yönü (takımın iş parçasına göre gittiği yön), y yukarı. Kayma düzlemi kesici kenardan +x ve +y
 * yönünde çıkar, x ile φ yapar; takım yüzü +y yönünden −x'e doğru α kadar yatar. R, takımın talaşa uyguladığı
 * kuvvettir: talaş dengede olduğundan onu kayma düzleminden iş parçasına aynen geçirir.
 */
export type Vec = readonly [x: number, y: number];

export interface CutInput {
  /** Talaş açısı α [rad] */
  rake: number;
  /** Takım yüzündeki sürtünme katsayısı μ = tan β */
  mu: number;
  /** Kesilmemiş talaş kalınlığı t₀ ve kesme genişliği w [mm] */
  depth: number;
  width: number;
  /** Malzemenin kayma dayanımı τ [MPa] */
  tau: number;
}

export interface Cut {
  /** Sürtünme açısı β ve Merchant bağıntısının verdiği kayma açısı φ [rad] */
  beta: number;
  phi: number;
  /** Talaş oranı r = t₀/t_c ve talaş kalınlığı t_c [mm] */
  ratio: number;
  chip: number;
  /** Kayma düzleminin boyu t₀/sin φ [mm] */
  plane: number;
  resultant: number;
  cutting: number;
  thrust: number;
  shear: number;
  planeNormal: number;
  friction: number;
  normal: number;
}

/** Merchant bağıntısı: kesme kuvvetini en küçük yapan kayma açısı. */
export const merchantAngle = (rake: number, beta: number): number => Math.PI / 4 + (rake - beta) / 2;

export function solveCut({ rake, mu, depth, width, tau }: CutInput): Cut {
  const beta = Math.atan(mu);
  const phi = merchantAngle(rake, beta);
  const plane = depth / Math.sin(phi);
  const shear = tau * plane * width;
  const resultant = shear / Math.cos(phi + beta - rake);
  const ratio = Math.sin(phi) / Math.cos(phi - rake);
  return {
    beta,
    phi,
    ratio,
    chip: depth / ratio,
    plane,
    resultant,
    cutting: resultant * Math.cos(beta - rake),
    thrust: resultant * Math.sin(beta - rake),
    shear,
    planeNormal: resultant * Math.sin(phi + beta - rake),
    friction: resultant * Math.sin(beta),
    normal: resultant * Math.cos(beta),
  };
}

/** Üç çift: kesme-itme, kayma düzlemi, takım yüzü. Her çiftte önce R'nin kuyruğundan çıkan bileşen. */
export const PAIRS = ['tool', 'plane', 'face'] as const;
export type PairKind = (typeof PAIRS)[number];

export interface ForceCircle {
  /** R'nin kuyruğu (0, 0) ve ucu: dairenin bir çapı */
  tip: Vec;
  center: Vec;
  radius: number;
  /** Her çiftin dik açılı köşesi: ilk bileşenin bittiği, ikincisinin başladığı yer */
  corners: Readonly<Record<PairKind, Vec>>;
}

/**
 * Köşeler bileşenlerin kendi yönleriyle kurulur (F_c x yönünde, F_s kayma düzlemi boyunca, F takım yüzünden aşağı);
 * daireye düştükleri varsayılmaz, sonuçtur (Thales).
 */
export function forceCircle(cut: Cut, rake: number): ForceCircle {
  const tip: Vec = [cut.cutting, -cut.thrust];
  return {
    tip,
    center: [tip[0] / 2, tip[1] / 2],
    radius: cut.resultant / 2,
    corners: {
      tool: [cut.cutting, 0],
      plane: [cut.shear * Math.cos(cut.phi), cut.shear * Math.sin(cut.phi)],
      face: [cut.friction * Math.sin(rake), -cut.friction * Math.cos(rake)],
    },
  };
}
