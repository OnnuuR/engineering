import { G } from './constants';

/**
 * Milinin tek ucundan mafsala oturan, hızlı dönen teker (düzgün presesyon). Sağ elli eksenler: mafsal
 * başlangıçta, x ile y yatay düzlemde (üstten bakışta x sağa, y yukarı), z düşey yukarı. Mil yatay ve
 * hafiftir, sürtünme yoktur. Yönler elle seçilmez: momentin de dolanmanın da yönü vektörel çarpımdan çıkar.
 */
export type Vec3 = readonly [x: number, y: number, z: number];

export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];

/** Tekerin kütlesi [kg] ve kütlesinin toplandığı çemberin yarıçapı [m] (atalet yarıçapı) */
const WHEEL_MASS = 2.5;
export const WHEEL_RADIUS = 0.28;
/** Tekerin kendi ekseni çevresindeki kütle atalet momenti [kg·m²]: I = m·k² */
export const WHEEL_INERTIA = WHEEL_MASS * WHEEL_RADIUS ** 2;
/** Tekerin ağırlığı [N] */
export const WHEEL_WEIGHT = WHEEL_MASS * G;

/**
 * Açısal momentumun mil üstündeki yönü: `out` mafsaldan tekere doğru, `in` tekerin tersine. Sağ el kuralıyla tekere
 * doğru bakan okta teker, milin boştaki ucundan bakınca saat yönünün tersine döner.
 */
export type Spin = 'out' | 'in';

/** Mafsaldan tekere giden yatay birim vektör; `angle` üstten bakışta +x'ten saat yönünün tersine [rad]. */
export const axleAt = (angle: number): Vec3 => [Math.cos(angle), Math.sin(angle), 0];

/** Tekerin açısal momentumu [kg·m²/s], mil boyunca: H = I·ω */
export const angularMomentum = (axle: Vec3, omega: number, spin: Spin): Vec3 => scale(axle, (spin === 'out' ? 1 : -1) * WHEEL_INERTIA * omega);

/** Ağırlığın mafsala göre momenti [N·m]: r × F. Hep yatay ve mile diktir. */
export const weightMoment = (axle: Vec3, distance: number): Vec3 => cross(scale(axle, distance), [0, 0, -WHEEL_WEIGHT]);

/**
 * Milin düşey eksen çevresindeki dolanma (presesyon) hızı [rad/s]; üstten bakınca saat yönünün tersi artıdır.
 * Boyu değişmeden dönen okun ucu dH/dt = Ω × H ile gider ve bu M'ye eşittir. H ile M yatay ve birbirine diktir;
 * eşitliği H ile çarpınca Ω_z = (H × M)_z / H² kalır.
 */
export const precessionRate = (h: Vec3, m: Vec3): number => cross(h, m)[2] / (h[0] ** 2 + h[1] ** 2 + h[2] ** 2);
