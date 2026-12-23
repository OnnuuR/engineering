/**
 * Tek basamaklı planet dişli dizisi (saf). Dönmeler TUR cinsindendir, saat yönünün tersi artıdır; aynı bağıntılar
 * hızlarda da geçerlidir (d/dk, rad/s).
 *
 * Diş oranı yalnızca kola göre geçerlidir: (ω_g − ω_k)/(ω_ç − ω_k) = −z_ç/z_g ve planet için
 * (ω_p − ω_k)/(ω_g − ω_k) = −z_g/z_p. Dışarıdan görülen tur, kolun turu ile kola göre turun toplamıdır.
 */
export const MEMBERS = ['ring', 'arm', 'sun'] as const;
/** Dışarıya bağlanan üç üye: çember, kol, güneş */
export type Member = (typeof MEMBERS)[number];

export interface Teeth {
  sun: number;
  planet: number;
  ring: number;
}

export type Turns = Record<Member | 'planet', number>;

/** Güneş ile çember ortak merkezli ve modül ortaksa planetin dişi, ikisinin farkının yarısıdır. */
export const trainTeeth = (sun: number, ring: number): Teeth => ({ sun, planet: (ring - sun) / 2, ring });

/** İki üyenin turu verilir; üçüncüsü ve planet bulunur (dizinin iki serbestliği vardır). */
export function solveTrain({ sun: zs, planet: zp, ring: zr }: Teeth, known: Partial<Record<Member, number>>): Turns {
  const { sun, arm, ring } = known;
  if ([sun, arm, ring].filter((turns) => turns !== undefined).length !== 2) {
    throw new TypeError('planetary: üç üyeden tam ikisinin turu verilmeli');
  }
  const k = arm ?? (zs * sun! + zr * ring!) / (zs + zr);
  const s = sun ?? k - ((ring! - k) * zr) / zs;
  const r = ring ?? k - ((s - k) * zs) / zr;
  // `+ 0`: duran üye "−0,00" yazılmasın.
  return { sun: s + 0, arm: k + 0, ring: r + 0, planet: k - ((s - k) * zs) / zp + 0 };
}

/** Giriş güneştir; güneş tutuluyken koldur. */
export const inputOf = (held: Member): Member => (held === 'sun' ? 'arm' : 'sun');
/** Çıkış koldur; kol ya da güneş tutuluyken çemberdir. */
export const outputOf = (held: Member): Member => (held === 'ring' ? 'arm' : 'ring');

/** Bir üye tutulur, giriş `input` tur döndürülür. */
export const heldTrain = (teeth: Teeth, held: Member, input: number): Turns =>
  solveTrain(teeth, { [held]: 0, [inputOf(held)]: input });

/** i = ω_giriş/ω_çıkış; eksiyse çıkış ters döner, büyüklüğü 1'den küçükse hızlanır. */
export function speedRatio(teeth: Teeth, held: Member): number {
  const turns = heldTrain(teeth, held, 1);
  return turns[inputOf(held)] / turns[outputOf(held)];
}
