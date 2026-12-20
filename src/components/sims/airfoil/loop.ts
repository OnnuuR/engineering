/**
 * Duman döngüsünün saf durum makinesi. Darbe yukarı akımdan kahraman karesine yürür, orada en az
 * `HOLD` saniye durur, `FADE` saniyede solar ve baştan başlar. Hücum açısı ya da kanat değişince (ve
 * gösteri bitince) döngü kahraman karesinden ve sayacı sıfırdan başlar: öğrenci her ayarın sonucunu
 * en az `HOLD` saniye görür. Sayaç bu durumun içindedir; görünüm onu bileşen düzeyinde tutar.
 */
export type Phase = 'travel' | 'hold' | 'fade';

export interface LoopState {
  phase: Phase;
  /** Yürüyüşte darbenin yaşı (c/V); beklemede ve solmada o evrede geçen süre [s] */
  t: number;
}

/** Kahraman karesinde bekleme [s] */
export const HOLD = 2.5;
/** Solma [s] */
export const FADE = 0.5;
/** Yürüyüş hızı: saniyede kaç c/V */
export const TRAVEL_RATE = 1;

/** Kahraman karesi, sayaç sıfırda (parametre değişince ve açılışta). */
export const heroLoop = (): LoopState => ({ phase: 'hold', t: 0 });

/**
 * Döngüyü `dt` saniye ilerletir. `hero`: kahraman karesinin yaşı, `start`: yürüyüşün başladığı yaş
 * (c/V). Uzun bir kare (sekme arka planda kaldı) evreleri atlatmaz: her çağrı en çok bir evre geçer.
 */
export function tickLoop(s: LoopState, dt: number, hero: number, start: number): LoopState {
  switch (s.phase) {
    case 'hold':
      return s.t + dt >= HOLD ? { phase: 'fade', t: 0 } : { phase: 'hold', t: s.t + dt };
    case 'fade':
      return s.t + dt >= FADE ? { phase: 'travel', t: Math.min(start, hero) } : { phase: 'fade', t: s.t + dt };
    case 'travel': {
      const age = s.t + dt * TRAVEL_RATE;
      return age >= hero ? heroLoop() : { phase: 'travel', t: age };
    }
  }
}

/** Döngü durumunun çizime karşılığı: darbenin yaşı (`null`: kahraman karesi) ve saydamlığı. */
export function loopFrame(s: LoopState): { age: number | null; opacity: number } {
  if (s.phase === 'travel') return { age: s.t, opacity: 1 };
  if (s.phase === 'fade') return { age: null, opacity: Math.max(0, 1 - s.t / FADE) };
  return { age: null, opacity: 1 };
}
