import { clamp, lerp } from '../engine';

/**
 * Burnu akışa bakan cisimlerin (tüp, balık, uçağın burnu) çevresinden geçen su ya da hava. Akış soldan sağa gider; burnun
 * önünde yavaşlar, tam ucunda durur, yandan dolanıp yine kendi hızına çıkar. Yol ve hız, düzgün akışa konan bir kaynakla
 * (burun) bir kuyunun (arka) eksenel simetrik çözümünden gelir. Kare kare toplanmaz: yer, akışın aldığı yoldan okunur.
 */

/**
 * `nose` ucunun, `tail` arkasının x'i; `r` yarıçapı [çizim birimi]. Arkası sahnede bitmeyen cismin `tail`i verilmez.
 * `backdrop`: uzaktaki büyük gövde yalnızca yolu büker, önündeki akışı yavaşlatmaz (ölçü delikleri onun etkisinin dışındadır).
 */
export interface Body {
  nose: number;
  tail?: number;
  r: number;
  backdrop?: boolean;
}

export interface Around {
  x0: number;
  x1: number;
  bodies?: readonly Body[] | undefined;
  /** Akışın içinde kaldığı borunun yarıçapı */
  wall?: number | undefined;
}

export interface Spot {
  x: number;
  /** Eksenden uzaklığı; aşağısı artı */
  y: number;
}

/** Bir çizgi: akışa eksenden `offset` kadar uzakta giren tanenin yolu. */
export interface Lane {
  /** Tane sahneyi geçene dek serbest akışın aldığı yol */
  length: number;
  /** Serbest akış `travel` kadar yol aldığında tanenin yeri */
  at(travel: number): Spot;
}

const STEP = 4;

export function laneOf(offset: number, { x0, x1, bodies = [], wall }: Around): Lane {
  const side = offset < 0 ? -1 : 1;
  const start = Math.max(0.2, Math.abs(offset));
  const count = Math.max(2, Math.round((x1 - x0) / STEP));
  const poles = bodies.flatMap(({ nose, tail, r, backdrop = false }) => [
    { at: nose + r / 2, strength: (r * r) / 4, backdrop },
    ...(tail === undefined ? [] : [{ at: tail - r / 2, strength: (-r * r) / 4, backdrop }]),
  ]);
  const slowing = poles.filter(({ backdrop }) => !backdrop);
  // Arkası olmayan cisim akışın içinde yer kaplamayı sürdürür
  const open = bodies.reduce((sum, { tail, r }) => sum + (tail === undefined ? (r * r) / 2 : 0), 0);
  const spots: Spot[] = [];
  const times = [0];
  let y = start;
  for (let i = 0; i <= count; i++) {
    const x = lerp(x0, x1, i / count);
    // Akım çizgisi: y² = y₀² + Σ (r²/2)(cos θ₁ − cos θ₂). Boruda duvara değmeden sıkışır.
    for (let pass = 0; pass < 6; pass++) {
      const blocked = Math.max(0, open + poles.reduce((sum, { at, strength }) => sum + (2 * strength * (x - at)) / Math.hypot(x - at, y), 0));
      y = Math.sqrt(blocked + start * start * (wall ? Math.max(0, 1 - blocked / (wall * wall)) : 1));
    }
    const speed = clamp(1 + slowing.reduce((sum, { at, strength }) => sum + (strength * (x - at)) / Math.hypot(x - at, y) ** 3, 0), 0.05, 2);
    spots.push({ x, y: side * y });
    if (i > 0) times.push(times[i - 1]! + (x1 - x0) / count / speed);
  }
  return {
    length: times[count]!,
    at(travel) {
      let low = 0;
      let high = count;
      while (high - low > 1) {
        const middle = (low + high) >> 1;
        if (times[middle]! <= travel) low = middle;
        else high = middle;
      }
      const k = clamp((travel - times[low]!) / (times[high]! - times[low]!));
      const [a, b] = [spots[low]!, spots[high]!];
      return { x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k) };
    },
  };
}
