import { setParams, simParams, snapParam } from './store';

/**
 * Açılış gösterisinin sürücüsü: bir sayısal parametreyi yumuşakça hedefine kaydırır. Laboratuvardan
 * ayrıdır ki kare saati verilerek (tarayıcıda `requestAnimationFrame`, testte elle) sınanabilsin.
 */
export interface DemoTarget {
  param: string;
  to: number;
  durationMs: number;
}

/** Kare saati: şimdiki zaman [ms] ve bir sonraki kareyi isteyip iptal etmek. */
export interface FrameClock {
  now(): number;
  request(callback: (now: number) => void): number;
  cancel(handle: number): void;
}

export interface DemoRun {
  /** Gösteriyi durdurur; sürüyorsa parametreyi kaydırıcı adımına oturtur. */
  stop(): void;
}

/** Yavaş başlayıp yavaş biten geçiş (kübik): t = 0'da 0, t = 1'de 1. */
function ease(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
}

/**
 * Gösteriyi başlatır; bitince ya da durdurulunca `onEnd` bir kez çağrılır. Başlangıç değeri sayı
 * değilse hiçbir şey yapmaz ve `null` döner.
 *
 * Gösteri kendiliğinden bittiğinde de parametre adıma oturtulur, yarıda kesildiğindeki gibi: ara
 * değer formülü son karede hedefi kayan nokta artığıyla verir (2 + (0,2 − 2) × 1 =
 * 0,19999999999999996). Oturtulmasa ilk ziyaretteki durum, gösteriyi yeniden oynatmayan dönüş
 * ziyaretindekinden (tam 0,2) ayrılır ve parametreye eşitlik koşulu koyan bir görev tutmazdı.
 */
export function startDemo(target: DemoTarget, clock: FrameClock, onEnd: () => void): DemoRun | null {
  const from = Number(simParams.get()[target.param]);
  if (!Number.isFinite(from)) return null;
  const start = clock.now();
  let running = true;
  let frame = 0;

  const finish = () => {
    running = false;
    snapParam(target.param);
    onEnd();
  };

  const step = (now: number) => {
    if (!running) return;
    const t = Math.min(1, (now - start) / target.durationMs);
    setParams({ [target.param]: from + (target.to - from) * ease(t) });
    if (t < 1) frame = clock.request(step);
    else finish();
  };
  frame = clock.request(step);

  return {
    stop() {
      if (!running) return;
      clock.cancel(frame);
      finish();
    },
  };
}
