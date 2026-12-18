import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Geç gelen ada (`hold.ts`): yuva süre dolunca bırakılır, ada sonra bağlanır ve yuvanın boyu o zaman
 * değişir. Okurun üstündeki yuvanın boy farkı, ada bağlandığı görevde (bir sonraki kareyi beklemeden)
 * kaydırmayla kapatılmalıdır. Tarayıcıda bunu ölçmek parçaları geciktiren ve kare kare örnekleyen bir
 * koşu ister; burada DOM'un gereken birkaç parçası taklit edilir ve gözlemciler elle tetiklenir.
 */

const READER_TOP = 120;

/** Gözlemcilerin taklidi: neyi, hangi seçeneklerle gözlediklerini kaydeder; tetikleme elle yapılır. */
class FakeObserver {
  static all: FakeObserver[] = [];
  targets: { node: unknown; options: unknown }[] = [];
  constructor(readonly callback: () => void) {
    FakeObserver.all.push(this);
  }
  observe(node: unknown, options?: unknown): void {
    this.targets.push({ node, options });
  }
  disconnect(): void {
    this.targets = [];
  }
}
class FakeResizeObserver extends FakeObserver {}
class FakeMutationObserver extends FakeObserver {}

/** Yuvanın taklidi: alt kenarı ve boyu testin elindedir; sayfa kaydırılınca ekrandaki yeri de kayar. */
function fakeSlot(bottom: number, height: number) {
  const attributes = new Set<string>();
  const slot = {
    bottom,
    height,
    hasAttribute: (name: string) => attributes.has(name),
    setAttribute: (name: string) => void attributes.add(name),
    getBoundingClientRect: () => ({ bottom: slot.bottom, height: slot.height }),
    closest: () => slot,
  };
  return slot;
}

type Slot = ReturnType<typeof fakeSlot>;

const style = new Map<string, string>();
const scrollBy = vi.fn((options: { top: number }) => {
  for (const slot of slots) slot.bottom -= options.top;
});
let slots: Slot[] = [];

/** Ada yuvaya bağlandı: yuva `grow` px uzar (alt kenar aşağı iner), DOM değişti. */
function mount(slot: Slot, grow: number): void {
  slot.height += grow;
  slot.bottom += grow;
  for (const observer of FakeObserver.all) {
    if (observer instanceof FakeMutationObserver && observer.targets.some((target) => target.node === slot)) {
      observer.callback();
    }
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetModules();
  FakeObserver.all = [];
  style.clear();
  scrollBy.mockClear();
  slots = [];
  vi.stubGlobal('ResizeObserver', FakeResizeObserver);
  vi.stubGlobal('MutationObserver', FakeMutationObserver);
  vi.stubGlobal('window', { scrollBy });
  vi.stubGlobal('getComputedStyle', () => ({ scrollPaddingTop: `${READER_TOP}px` }));
  vi.stubGlobal('requestAnimationFrame', (callback: () => void) => setTimeout(callback, 16));
  vi.stubGlobal('document', {
    documentElement: {
      style: {
        setProperty: (name: string, value: string) => void style.set(name, value),
        removeProperty: (name: string) => void style.delete(name),
      },
    },
    querySelector: () => null,
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function timedOut(slot: Slot) {
  const hold = await import('@/lib/layout/hold');
  slots.push(slot);
  hold.releaseHoldsLater({ querySelectorAll: () => [slot] } as unknown as ParentNode);
  vi.advanceTimersByTime(hold.HOLD_TIMEOUT_MS);
  expect(slot.hasAttribute('data-ready')).toBe(true);
  return hold;
}

describe('süre dolduktan sonra gelen ada', () => {
  it('okurun üstündeki yuva uzayınca sayfa aynı görevde boy farkı kadar kaydırılır', async () => {
    const slot = fakeSlot(-400, 1000);
    await timedOut(slot);
    // Kaydırma sabitlemesi bu sürede kapalıdır: farkı bir de tarayıcı kapatırsa iki kez kaydırılırdı.
    expect(style.get('overflow-anchor')).toBe('none');

    mount(slot, 300);
    // Kare beklenmeden: gözlemci DOM değişikliğinin görevinde düzeltti.
    expect(scrollBy).toHaveBeenCalledTimes(1);
    expect(scrollBy).toHaveBeenLastCalledWith({ top: 300, behavior: 'instant' });
    expect(slot.bottom).toBe(-400);
  });

  it('görünüm yerleşince ölçüm hemen yapılır, gözlem iki kare sonra biter ve sabitleme geri gelir', async () => {
    const slot = fakeSlot(-400, 1000);
    const hold = await timedOut(slot);

    slot.height -= 140;
    slot.bottom -= 140;
    hold.releaseHoldAfterFrames(slot as unknown as Element);
    expect(scrollBy).toHaveBeenLastCalledWith({ top: -140, behavior: 'instant' });
    expect(slot.bottom).toBe(-400);

    vi.advanceTimersByTime(40);
    expect(slot.hasAttribute('data-settled')).toBe(true);
    expect(style.has('overflow-anchor')).toBe(false);
    mount(slot, 50);
    expect(scrollBy).toHaveBeenCalledTimes(1);
  });

  it('yuva okurun gördüğü alanda bitiyorsa kaydırılmaz: okur yuvanın içine bakıyor', async () => {
    const slot = fakeSlot(READER_TOP + 200, 1000);
    await timedOut(slot);
    mount(slot, 300);
    expect(scrollBy).not.toHaveBeenCalled();
  });

  it('ada süre dolmadan yerleştiyse geç gelen ada gözlenmez', async () => {
    const hold = await import('@/lib/layout/hold');
    const slot = fakeSlot(-400, 1000);
    slots.push(slot);
    hold.releaseHoldAfterFrames(slot as unknown as Element);
    vi.advanceTimersByTime(40);
    hold.releaseHoldsLater({ querySelectorAll: () => [slot] } as unknown as ParentNode);
    vi.advanceTimersByTime(hold.HOLD_TIMEOUT_MS);
    expect(FakeObserver.all).toEqual([]);
    expect(style.has('overflow-anchor')).toBe(false);
  });
});
