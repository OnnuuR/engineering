/**
 * Düzlem gerilme dönüşümü ve Mohr dairesi. Saf işlevler; gerilme birimi çağıranındır (sayfa MPa verir).
 *
 * İşaret kuralı (sayfanın tek kuralı): normal gerilme çekmede artıdır; kayma, elemanın +x yüzünde +y
 * yönündeyken artıdır; açı saat yönünün tersine artıdır. Dairede τ ekseninin artı ucu AŞAĞI çizilir:
 * eleman θ dönünce nokta ekranda aynı yöne 2θ döner.
 */
export interface PlaneStress {
  sx: number;
  sy: number;
  txy: number;
}

export interface RotatedStress {
  /** x′ yüzündeki normal gerilme */
  sigmaN: number;
  /** y′ yüzündeki normal gerilme */
  sigmaT: number;
  /** x′ yüzündeki kayma gerilmesi (+y′ yönünde artı) */
  tau: number;
}

export interface MohrCircle {
  /** Merkez: ortalama gerilme */
  center: number;
  /** Yarıçap: düzlem içi en büyük kayma */
  radius: number;
  s1: number;
  s2: number;
  /** σ₁ düzleminin normalinin x ekseniyle açısı [°], 0 ≤ θ_p < 180; daire noktaysa tanımsız (`null`) */
  thetaP: number | null;
}

const RAD = Math.PI / 180;

/** Dönüşüm denklemleri; `theta` derece. */
export function rotateStress({ sx, sy, txy }: PlaneStress, theta: number): RotatedStress {
  const center = (sx + sy) / 2;
  const half = (sx - sy) / 2;
  const c = Math.cos(2 * theta * RAD);
  const s = Math.sin(2 * theta * RAD);
  const part = half * c + txy * s;
  return { sigmaN: center + part, sigmaT: center - part, tau: -half * s + txy * c };
}

export function mohrCircle({ sx, sy, txy }: PlaneStress): MohrCircle {
  const center = (sx + sy) / 2;
  const half = (sx - sy) / 2;
  const radius = Math.hypot(half, txy);
  const angle = Math.atan2(txy, half) / 2 / RAD;
  return {
    center,
    radius,
    s1: center + radius,
    s2: center - radius,
    thetaP: radius === 0 ? null : angle < 0 ? angle + 180 : angle,
  };
}
