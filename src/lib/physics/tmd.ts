/**
 * Ayarlı kütle sönümleyici, KALICI REJİM: harmonik kuvvetle itilen tek serbestlik dereceli kule (m₁, c₁, k₁) ve
 * tepesinde yay ile sönümleyiciyle kuleye bağlı blok (m₂, c₂, k₂). Kuvvet yalnızca kuleye etkir:
 *
 *   m₁x₁″ + c₁x₁′ + k₁x₁ = F₀·cos ωt + P,   P = c₂(x₂′ − x₁′) + k₂(x₂ − x₁) = −m₂x₂″
 *
 * x₁ ve x₂ denge konumundan, zemine göre ölçülür; ikisi de sağa artıdır. Boyutsuz büyüklükler: μ = m₂/m₁,
 * ω₁ = √(k₁/m₁), ω₂ = √(k₂/m₂), r = ω/ω₁, f = ω₂/ω₁, ζ₁ = c₁/(2m₁ω₁), ζ₂ = c₂/(2m₂ω₂). Genlikler durgun yer
 * değiştirmeye (F₀/k₁) bölünür. Karmaşık yazımda C = f² + 2jζ₂fr ile
 *
 *   X₂ = X₁·C/(C − r²),   X₁·[1 − r² + 2jζ₁r + μC − μC²/(C − r²)] = 1.
 *
 * Kilitli blok kuleyle birlikte gider (X₂ = X₁, kütle 1 + μ katı); blok yoksa kule tek başınadır.
 */
export type Link = 'none' | 'locked' | 'free';

export interface Tower {
  link: Link;
  /** Ayar oranı ω₂/ω₁; yalnızca serbest blokta kullanılır */
  f: number;
  /** Kütle oranı m₂/m₁ */
  mu: number;
  /** Kulenin ve bağlantının sönüm oranı */
  zeta1: number;
  zeta2: number;
}

/** Genlik (F₀/k₁ katı) ve kuvvetin gerisinde kalan açı [rad], 0..2π. */
export interface Swing {
  ratio: number;
  lag: number;
}

export interface Response {
  tower: Swing;
  /** Blok yoksa `null` */
  block: Swing | null;
  /** Bağlantının kuleyi çekişi, F₀ katı: μr²·M₂. Her an bloğun bulunduğu yanadır, gecikmesi bloğunkidir. */
  pull: number;
}

type Complex = readonly [re: number, im: number];
const divide = ([a, b]: Complex, [c, d]: Complex): Complex => {
  const n = c * c + d * d;
  return [(a * c + b * d) / n, (b * c - a * d) / n];
};
const times = ([a, b]: Complex, [c, d]: Complex): Complex => [a * c - b * d, a * d + b * c];

const swingOf = ([re, im]: Complex): Swing => {
  const lag = Math.atan2(-im, re);
  return { ratio: Math.hypot(re, im), lag: lag < 0 ? lag + 2 * Math.PI : lag };
};

function check({ link, f, mu, zeta1, zeta2 }: Tower, r: number): void {
  const need = (ok: boolean, what: string): void => {
    if (!ok) throw new RangeError(`tmd: ${what}`);
  };
  need(Number.isFinite(r) && r >= 0, `r ≥ 0 olmalı (gelen: ${r})`);
  need(Number.isFinite(mu) && mu > 0, `μ > 0 olmalı (gelen: ${mu})`);
  need(Number.isFinite(zeta1) && zeta1 >= 0, `ζ₁ ≥ 0 olmalı (gelen: ${zeta1})`);
  if (link !== 'free') return;
  need(Number.isFinite(f) && f > 0, `f > 0 olmalı (gelen: ${f})`);
  need(Number.isFinite(zeta2) && zeta2 >= 0, `ζ₂ ≥ 0 olmalı (gelen: ${zeta2})`);
}

/** Kulenin ve bloğun kalıcı rejimdeki salınımı. */
export function responseAt(tower: Tower, r: number): Response {
  check(tower, r);
  const { link, f, mu, zeta1, zeta2 } = tower;
  if (link !== 'free') {
    const mass = link === 'locked' ? 1 + mu : 1;
    const own = swingOf(divide([1, 0], [1 - mass * r * r, 2 * zeta1 * r]));
    return { tower: own, block: link === 'locked' ? own : null, pull: link === 'locked' ? mu * r * r * own.ratio : 0 };
  }
  const c: Complex = [f * f, 2 * zeta2 * f * r];
  const gap: Complex = [c[0] - r * r, c[1]];
  // Pay ve payda C − r² ile çarpılır: sönümsüz bağlantıda f = r iken de bölme tanımlıdır (kule durur).
  const alone: Complex = [1 - r * r, 2 * zeta1 * r];
  const [re, im] = times(alone, gap);
  const whole: Complex = [re - mu * r * r * c[0], im - mu * r * r * c[1]];
  const block = swingOf(divide(c, whole));
  return { tower: swingOf(divide(gap, whole)), block, pull: mu * r * r * block.ratio };
}

/** Kuleyi en az sallayan ayar oranı: "en az", en kötü frekanstaki genliğe göredir ve ζ₁ = 0 sayılır. */
export const bestTuning = (mu: number): number => 1 / (1 + mu);
/** Aynı ölçüte göre bağlantının sönüm oranı; c₂/(2m₂ω₂) olarak, bloğun kendi frekansıyla tanımlı. */
export const bestDamping = (mu: number): number => Math.sqrt((3 * mu) / (8 * (1 + mu)));
