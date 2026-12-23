/**
 * Rijit rotorun dengesi. Rotor iki yatakta sabit hızla döner. Gövdesi kusursuz dengeli sayılır; üstünde eksenden uzakta
 * duran küçük kütleler (fazlalıklar ve takılan ağırlıklar) vardır. Mil her kütleyi çemberde tutmak için içe çeker, kütle
 * de mili aynı büyüklükte, kendi bulunduğu yana, dışa çeker: m·r·ω².
 *
 * Vektörler rotorla birlikte dönen eksenlerde yazılır: bileşenleri mile dik düzlemdedir, açılar uçtan bakışta saat
 * yönünün tersine artıdır. Uzaklıklar mil boyunca sol yataktan ölçülür. Rotorun kendi ağırlığı hesapta yoktur.
 */
export interface RotorMass {
  /** Kütle [kg] */
  mass: number;
  /** Eksenden uzaklık [m] */
  radius: number;
  /** Mil boyunca sol yataktan uzaklık [m] */
  station: number;
  /** Rotordaki açısı [rad] */
  angle: number;
}

export type Vector = readonly [number, number];

/** Dengesizlik vektörü m·r [kg·m]: kütlenin ağırlığı ile eksenden uzaklığının çarpımı, kütlenin bulunduğu yana */
const momentArm = ({ mass, radius, angle }: RotorMass): Vector => [mass * radius * Math.cos(angle), mass * radius * Math.sin(angle)];

const sumOf = (masses: readonly RotorMass[], share: (item: RotorMass) => number): Vector =>
  masses.reduce<Vector>(([x, y], item) => {
    const [u, v] = momentArm(item);
    return [x + u * share(item), y + v * share(item)];
  }, [0, 0]);

/** Dönen kütlenin mili dışa çekişi [N]: m·r·ω² */
export const spinPull = (mass: number, radius: number, omega: number): number => mass * radius * omega ** 2;

/** Σ m·r [kg·m]: sıfırsa kütle merkezi eksendedir (statik denge). Hıza bağlı değildir. */
export const unbalance = (masses: readonly RotorMass[]): Vector => sumOf(masses, () => 1);

/** Σ m·r·(x − about) [kg·m²]: `unbalance` ile birlikte sıfırsa rotor dinamik dengededir. */
export const unbalanceMoment = (masses: readonly RotorMass[], about: number): Vector => sumOf(masses, ({ station }) => station - about);

/**
 * Milin iki yatağı çekişi [N]. Kaldıraç kuralı: her kütlenin çekişi iki yatağa, öbür yatağa uzaklığıyla orantılı
 * paylaşılır. Yatağın mile uyguladığı tepki bunun tersidir.
 */
export function bearingPulls(masses: readonly RotorMass[], span: number, omega: number): { left: Vector; right: Vector } {
  const pull = (share: (item: RotorMass) => number): Vector => {
    const [x, y] = sumOf(masses, share);
    return [x * omega ** 2, y * omega ** 2];
  };
  return { left: pull(({ station }) => 1 - station / span), right: pull(({ station }) => station / span) };
}

export const lengthOf = ([x, y]: Vector): number => Math.hypot(x, y);

/** Verilen dengesizlik vektörünü tek başına veren kütle */
const massFor = ([x, y]: Vector, station: number, radius: number): RotorMass => ({ mass: Math.hypot(x, y) / radius, radius, station, angle: Math.atan2(y, x) });

/** Kütle merkezini eksene getiren tek ağırlık: bileşkenin tam karşısına, verilen yere takılır. */
export function singleWeight(masses: readonly RotorMass[], station: number, radius: number): RotorMass {
  const [x, y] = unbalance(masses);
  return massFor([-x, -y], station, radius);
}

/**
 * Rotoru bütünüyle dengeleyen iki ağırlık: seçilen iki düzleme birer tane. İki koşul (Σ m·r = 0 ve Σ m·r·x = 0) iki
 * bilinmeyen vektörü tek anlamlı belirler; düzlemler çakışırsa çözüm yoktur.
 */
export function twoPlaneWeights(masses: readonly RotorMass[], planes: readonly [number, number], radius: number): [RotorMass, RotorMass] {
  const [near, far] = planes;
  if (near === far) throw new RangeError('balancing: iki düzeltme düzlemi ayrı olmalı');
  const [sx, sy] = unbalance(masses);
  const [mx, my] = unbalanceMoment(masses, near);
  const second: Vector = [-mx / (far - near), -my / (far - near)];
  return [massFor([-sx - second[0], -sy - second[1]], near, radius), massFor(second, far, radius)];
}
