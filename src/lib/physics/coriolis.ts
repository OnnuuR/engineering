/**
 * Düzlemde, sabit açısal hızla (ω > 0, saat yönünün tersi) dönen tabla. Cisim merkez doğrusu üstünde, sabit v
 * hızıyla yer değiştirir: v > 0 dışa, v < 0 içe. Kutupsal bileşenler a_r = r̈ − rθ̇², a_θ = rθ̈ + 2ṙθ̇;
 * burada r̈ = θ̈ = 0. İki hareket çözülür:
 * - kılavuzlu blok: tablaya göre düz gider (oluk), sabit eksenlere göre sarmal çizer;
 * - serbest disk: sabit eksenlere göre düz gider, tablaya göre eğri çizer.
 */

/** Teğet doğrultudaki ivme [m/s²], dönme yönünde artı: 2ṙθ̇. Merkezden uzaklığa bağlı değildir. */
export const coriolisAcceleration = (omega: number, v: number): number => 2 * omega * v;

/** Coriolis ivmesinin iki yarısı [m/s²]: bağıl hızın yönünün dönmesi ve çevresel hızın (ωr) büyümesi. */
export function coriolisHalves(omega: number, v: number): { turning: number; growing: number } {
  // Bağıl hız vektörü ω ile döner: ucunun hızı ω·v. Çevresel hızın artışı d(ωr)/dt = ω·ṙ.
  return { turning: omega * v, growing: omega * v };
}

/** Merkeze doğru ivme [m/s²]: ω²r */
export const centripetalAcceleration = (omega: number, r: number): number => omega * omega * r;

/** Bloğun yan yüzüne duvarın uyguladığı kuvvet [N]: m·2ωv, dönme yönünde artı. */
export const wallForce = (mass: number, omega: number, v: number): number => mass * coriolisAcceleration(omega, v);

export type Point = readonly [x: number, y: number];

export const polar = (r: number, angle: number): Point => [r * Math.cos(angle), r * Math.sin(angle)];

/** Noktanın, merkez çevresinde `angle` kadar döndürülmüşü. Tablanın gördüğü konum için −ωt verilir. */
export const rotate = ([x, y]: Point, angle: number): Point => [
  x * Math.cos(angle) - y * Math.sin(angle),
  x * Math.sin(angle) + y * Math.cos(angle),
];

export interface Launch {
  /** t = 0'daki uzaklık [m] ve merkez doğrusunun açısı [rad] */
  r0: number;
  angle: number;
  omega: number;
  v: number;
}

/** Oluktaki bloğun sabit eksenlerdeki yeri. */
export const guidedPosition = ({ r0, angle, omega, v }: Launch, t: number): Point => polar(r0 + v * t, angle + omega * t);

/** Serbest diskin sabit eksenlerdeki yeri: üstünde yatay kuvvet yok, düz çizgi. */
export const freePosition = ({ r0, angle, v }: Launch, t: number): Point => polar(r0 + v * t, angle);

/** Merkezden r uzaktaki serbest diskin tablaya göre hızının büyüklüğü [m/s]. */
export const freeRelativeSpeed = (omega: number, v: number, r: number): number => Math.hypot(v, omega * r);
