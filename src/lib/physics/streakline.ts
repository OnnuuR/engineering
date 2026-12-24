/**
 * Düzgün rüzgârda duman: her an haritanın her yerinde aynı rüzgâr eser. Hızı sabittir; ilk `TURN_AT` saniye doğuya
 * eser, sonra yönü bir anda `turn` kadar (saat yönünün tersine, 90° kuzey) döner ve öyle kalır. Baca başlangıç
 * noktasındadır ve t = 0'dan beri tüter. Eksenler x doğuya, y kuzeye [m]; zaman [s], açı [°].
 *
 * Tek kural vardır: bir top, bacadan çıktığı andan beri rüzgârla sürüklenir. t₀ anında çıkanın t anındaki yeri
 * r(t₀, t) = ∫ V dt'dir. t₀ sabit tutulup t değişince o topun yörüngesi, t sabit tutulup t₀ değişince iz çizgisi çıkar.
 */
export type Point = readonly [x: number, y: number];

/** Rüzgârın hızı [m/s] ve yön değiştirdiği an [s] */
export const WIND_SPEED = 2;
export const TURN_AT = 10;

/** Rüzgâr `now` anında ikinci yönüne esiyor mu? Dönüş anının kendisi ilk rüzgâra sayılır. */
export const hasTurned = (now: number): boolean => now > TURN_AT;

/** `now` anında rüzgârın yönü (birim vektör); akım çizgileri buna koşuttur. */
export function windDirection(now: number, turn: number): Point {
  const angle = hasTurned(now) ? (turn * Math.PI) / 180 : 0;
  return [Math.cos(angle), Math.sin(angle)];
}

/** `released` anında çıkan topun `now` anındaki yeri [m]: önce ilk, sonra ikinci rüzgârla aldığı yol. */
export function puffAt(released: number, now: number, turn: number): Point {
  const first = WIND_SPEED * Math.max(0, Math.min(now, TURN_AT) - released);
  const second = WIND_SPEED * Math.max(0, now - Math.max(released, TURN_AT));
  const angle = (turn * Math.PI) / 180;
  return [first + second * Math.cos(angle), second * Math.sin(angle)];
}

/** `released` anında çıkan topun o andan beri geçtiği yol, köşe noktalarıyla: bacadan topun şimdiki yerine. */
export function pathline(released: number, now: number, turn: number): Point[] {
  const stops = released < TURN_AT && hasTurned(now) ? [released, TURN_AT, now] : [released, now];
  return stops.map((time) => puffAt(released, time, turn));
}

/** Dumanın `now` anındaki çizgisi, köşe noktalarıyla: bacadan (en yeni top) uca (t = 0'da çıkan top). */
export function streakline(now: number, turn: number): Point[] {
  const releases = hasTurned(now) ? [now, TURN_AT, 0] : [now, 0];
  return releases.map((released) => puffAt(released, now, turn));
}

/** Dumanın köşesinin, yani rüzgâr dönerken çıkan topun bacadan uzaklığı [m]; dönüşe dek sıfır. */
export const cornerDistance = (now: number): number => WIND_SPEED * Math.max(0, now - TURN_AT);

/** Akım çizgisi, ilk topun yörüngesi ve duman üst üste mi? Rüzgâr dönmediyse (ya da henüz dönmediyse) evet. */
export const linesCoincide = (now: number, turn: number): boolean => now > 0 && (turn === 0 || !hasTurned(now));
