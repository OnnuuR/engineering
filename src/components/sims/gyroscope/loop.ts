import type { GyroscopeParams } from '@/lib/sim/gyroscope.sim';
import { signedRate } from '@/lib/sim/gyroscope.sim';

/** Hareketin yeri [rad]: milin dolandığı açı (üstten saat yönünün tersi artı) ve tekerin kendi dönmesi (boştaki uçtan bakınca). */
export interface Phase {
  turn: number;
  spin: number;
}

/** Durağan kare: kapı kilitliyken ve hareket azaltılmışken. Mil sağa bakar, H oku boyalı dilimin başındadır. */
export const REST: Phase = { turn: 0, spin: 0 };

/** Dolanma gerçek hızıyla çizilir. Tekerin kendi dönmesi bu kadar yavaşlatılır: gerçek hızında teller seçilmez. */
export const SPIN_SLOWDOWN = 10;

export function advance({ turn, spin }: Phase, params: GyroscopeParams, dt: number): Phase {
  const full = 2 * Math.PI;
  const sense = params.spin === 'out' ? 1 : -1;
  return { turn: (turn + signedRate(params) * dt) % full, spin: (spin + (sense * params.omega * dt) / SPIN_SLOWDOWN) % full };
}
