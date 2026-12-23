import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FrameClock } from '@/lib/sim/demo';
import { getSim } from '@/lib/sim/registry';

/**
 * Açılış gösterisinin sürücüsü, elle ilerletilen bir kare saatiyle. Depo modül düzeyinde durum
 * tuttuğu için her test temiz bir kopyayla başlar.
 */
type Store = typeof import('@/lib/sim/store');
type Demo = typeof import('@/lib/sim/demo');

let store: Store;
let demo: Demo;

beforeEach(async () => {
  vi.resetModules();
  store = await import('@/lib/sim/store');
  demo = await import('@/lib/sim/demo');
});

/** Elle ilerletilen kare saati: `advance` bekleyen kareyi verilen zamanda çalıştırır. */
function manualClock(): FrameClock & { advance(to: number): void; pending(): boolean } {
  let time = 0;
  let queued: ((now: number) => void) | null = null;
  return {
    now: () => time,
    request(callback) {
      queued = callback;
      return 1;
    },
    cancel() {
      queued = null;
    },
    advance(to) {
      time = to;
      const callback = queued;
      queued = null;
      callback?.(to);
    },
    pending: () => queued !== null,
  };
}

describe('startDemo', () => {
  it('kendiliğinden bittiğinde parametre tam hedeftedir: son karenin kayan nokta artığı kalmaz', () => {
    // Hidrostatik sayfanın gösterisi: 2 m²'den 0,2 m²'ye. 2 + (0,2 − 2) × 1 = 0,19999999999999996.
    store.initSim(getSim('hydrostatic'), { fluid: 'water', h: 6, a2: 2 });
    expect(2 + (0.2 - 2) * 1).not.toBe(0.2);
    const clock = manualClock();
    const ended = vi.fn();
    demo.startDemo({ param: 'a2', to: 0.2, durationMs: 3000 }, clock, ended);

    clock.advance(1500);
    expect(store.simParams.get().a2).toBeCloseTo(1.1, 10);
    expect(ended).not.toHaveBeenCalled();

    clock.advance(3000);
    expect(store.simParams.get().a2).toBe(0.2);
    expect(ended).toHaveBeenCalledExactlyOnceWith(true);
    expect(clock.pending()).toBe(false);
  });

  it("Bernoulli sayfasının gösterisi bugünkü değerinde biter (50 cm²'den 20 cm²'ye)", () => {
    store.initSim(getSim('venturi'), { fluid: 'water', v1: 2, a2: 50, p1: 50_000, loss: false });
    const clock = manualClock();
    demo.startDemo({ param: 'a2', to: 20, durationMs: 2600 }, clock, () => {});
    clock.advance(2600);
    expect(store.simParams.get().a2).toBe(20);
  });

  it('yarıda durdurulunca ara değer kaydırıcı adımına oturur ve kare saati durur', () => {
    store.initSim(getSim('hydrostatic'), { fluid: 'water', h: 6, a2: 2 });
    const clock = manualClock();
    const ended = vi.fn();
    const run = demo.startDemo({ param: 'a2', to: 0.2, durationMs: 3000 }, clock, ended);
    clock.advance(1000);
    const between = store.simParams.get().a2 as number;
    run?.stop();
    expect(store.simParams.get().a2).toBe(Number(between.toFixed(1)));
    // Durdurulan gösteri hedefine varmış sayılmaz.
    expect(ended).toHaveBeenCalledExactlyOnceWith(false);
    expect(clock.pending()).toBe(false);
    // İkinci durdurma bir şey yapmaz.
    run?.stop();
    expect(ended).toHaveBeenCalledOnce();
  });

  it('başlangıç değeri sayı değilse başlamaz', () => {
    store.initSim(getSim('hydrostatic'), { fluid: 'water', h: 6, a2: 2 });
    const clock = manualClock();
    expect(demo.startDemo({ param: 'fluid', to: 1, durationMs: 1000 }, clock, () => {})).toBeNull();
    expect(clock.pending()).toBe(false);
  });
});
