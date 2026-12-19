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
    /** Bırakılınca (`data-ready`) yuvanın boyu bu kadar değişir: ayrılan yükseklikten gerçek boyuna. */
    releaseGrowth: 0,
    hasAttribute: (name: string) => attributes.has(name),
    setAttribute: (name: string) => {
      if (name === 'data-ready' && !attributes.has(name)) {
        slot.height += slot.releaseGrowth;
        slot.bottom += slot.releaseGrowth;
      }
      attributes.add(name);
    },
    getBoundingClientRect: () => ({ bottom: slot.bottom, height: slot.height }),
    closest: () => slot,
    /** Yuvadaki yedek ileti (`[data-load-failed]`); yoksa `null`. */
    message: null as FakeMessage | null,
    querySelector: () => (slot.message?.failedText === undefined ? null : slot.message),
  };
  return slot;
}

/** Yedek iletinin taklidi: metni kaç kez yazıldı, inemeyince söyleyeceği cümle hâlâ duruyor mu. */
function fakeMessage(failedText: string) {
  const message = {
    failedText: failedText as string | undefined,
    writes: [] as string[],
    get dataset() {
      return { loadFailed: message.failedText };
    },
    set textContent(text: string) {
      message.writes.push(text);
    },
    removeAttribute: (name: string) => {
      if (name === 'data-load-failed') message.failedText = undefined;
    },
  };
  return message;
}
type FakeMessage = ReturnType<typeof fakeMessage>;

type Slot = ReturnType<typeof fakeSlot>;

/** Sayfanın kökü: yuvaları verir, adadan kabarcıklanan olayları dinler (`signal` tarayıcıdaki gibi işler). */
function fakeRoot(...rootSlots: Slot[]) {
  const listeners = new Map<string, (event: { target: unknown }) => void>();
  const root = {
    /** Yuvaların kaç kez sorulduğu: beklemesi biten kök artık sorulmaz. */
    queries: 0,
    querySelectorAll: () => {
      root.queries += 1;
      return rootSlots;
    },
    addEventListener: (type: string, listener: (event: { target: unknown }) => void, options?: AddEventListenerOptions) => {
      listeners.set(type, listener);
      options?.signal?.addEventListener('abort', () => listeners.delete(type));
    },
    /** Yuvanın içindeki adadan bir olay kabarcıklanır. */
    dispatchFrom: (slot: Slot, type: string) => listeners.get(type)?.({ target: { closest: () => slot } }),
    /** Kökte kalan dinleyiciler. */
    listening: () => [...listeners.keys()],
  };
  return root;
}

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
  const root = fakeRoot(slot);
  hold.releaseHoldsLater(root as unknown as Document);
  vi.advanceTimersByTime(hold.HOLD_TIMEOUT_MS);
  expect(slot.hasAttribute('data-ready')).toBe(true);
  // Geç gelen adanın parçası hâlâ inemeyebilir: hata dinleyicisi gözlem bitene dek kalır.
  expect(root.listening()).toEqual(['astro:hydration-error']);
  return { hold, root };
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
    const { hold, root } = await timedOut(slot);

    slot.height -= 140;
    slot.bottom -= 140;
    hold.releaseHoldAfterFrames(slot as unknown as Element);
    expect(scrollBy).toHaveBeenLastCalledWith({ top: -140, behavior: 'instant' });
    expect(slot.bottom).toBe(-400);

    vi.advanceTimersByTime(40);
    expect(slot.hasAttribute('data-settled')).toBe(true);
    expect(style.has('overflow-anchor')).toBe(false);
    expect(root.listening()).toEqual([]);
    mount(slot, 50);
    expect(scrollBy).toHaveBeenCalledTimes(1);
  });

  it('ada hiç gelmezse gözlem süresi bitince hata dinleyicisi de kalkar', async () => {
    const slot = fakeSlot(-400, 1000);
    const { hold, root } = await timedOut(slot);
    vi.advanceTimersByTime(hold.LATE_FOLLOW_MS);
    expect(style.has('overflow-anchor')).toBe(false);
    expect(root.listening()).toEqual([]);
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
    const root = fakeRoot(slot);
    hold.releaseHoldsLater(root as unknown as Document);
    vi.advanceTimersByTime(hold.HOLD_TIMEOUT_MS);
    expect(FakeObserver.all).toEqual([]);
    expect(style.has('overflow-anchor')).toBe(false);
    expect(root.listening()).toEqual([]);
  });

  it('yuvaların hepsi süre dolmadan yerleşince hata dinleyicisi ve süre sayacı o anda kalkar', async () => {
    const hold = await import('@/lib/layout/hold');
    const [lab, quiz] = [fakeSlot(-400, 1000), fakeSlot(-100, 300)];
    slots.push(lab, quiz);
    const root = fakeRoot(lab, quiz);
    hold.releaseHoldsLater(root as unknown as Document);
    hold.releaseHoldAfterFrames(lab as unknown as Element);
    vi.advanceTimersByTime(40);
    // Quizin adası henüz gelmedi: dinleyici kalır.
    expect(root.listening()).toEqual(['astro:hydration-error']);
    hold.releaseHoldAfterFrames(quiz as unknown as Element);
    vi.advanceTimersByTime(40);
    expect(root.listening()).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
    // Bekleme bitince kökün denetimi de bildirim listesinden çıkar: başka bir yuvanın yerleşmesi onu
    // yeniden çalıştırmaz (kalsaydı sayfa boyunca her bildirimde yuvaları sorardı).
    const queries = root.queries;
    const other = fakeSlot(-50, 100);
    slots.push(other);
    hold.releaseHoldAfterFrames(other as unknown as Element);
    vi.advanceTimersByTime(40);
    expect(other.hasAttribute('data-settled')).toBe(true);
    expect(root.queries).toBe(queries);
  });
});

describe('adanın parçası inemedi', () => {
  it('yuva hata anında bırakılır; süre dolunca geç gelen ada beklenmez, kaydırma sabitlemesi açık kalır', async () => {
    const hold = await import('@/lib/layout/hold');
    const slot = fakeSlot(-400, 1000);
    slots.push(slot);
    const root = fakeRoot(slot);
    hold.releaseHoldsLater(root as unknown as Document);
    vi.advanceTimersByTime(1000);
    root.dispatchFrom(slot, 'astro:hydration-error');
    expect(slot.hasAttribute('data-ready')).toBe(true);
    expect(root.listening()).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);

    vi.advanceTimersByTime(hold.HOLD_TIMEOUT_MS);
    expect(FakeObserver.all).toEqual([]);
    expect(style.has('overflow-anchor')).toBe(false);
  });

  it('hata süre dolduktan sonra gelirse gözlem o anda biter ve kaydırma sabitlemesi geri gelir', async () => {
    const slot = fakeSlot(-400, 1000);
    const root = fakeRoot(slot);
    const hold = await import('@/lib/layout/hold');
    slots.push(slot);
    hold.releaseHoldsLater(root as unknown as Document);
    vi.advanceTimersByTime(hold.HOLD_TIMEOUT_MS);
    expect(style.get('overflow-anchor')).toBe('none');

    root.dispatchFrom(slot, 'astro:hydration-error');
    expect(style.has('overflow-anchor')).toBe(false);
    expect(FakeObserver.all.every((observer) => observer.targets.length === 0)).toBe(true);
    expect(root.listening()).toEqual([]);
    mount(slot, 300);
    expect(scrollBy).not.toHaveBeenCalled();
  });
});

describe('adası inemeyen yuvanın iletisi', () => {
  it('"yükleniyor" yerine inemediğini bir kez söyler; ikinci hata iletiyi yeniden yazmaz', async () => {
    const hold = await import('@/lib/layout/hold');
    const [lab, quiz] = [fakeSlot(-400, 1000), fakeSlot(300, 200)];
    lab.message = fakeMessage('Simülasyon yüklenemedi.');
    quiz.message = fakeMessage('Quiz yüklenemedi.');
    slots.push(lab, quiz);
    const root = fakeRoot(lab, quiz);
    hold.releaseHoldsLater(root as unknown as Document);

    root.dispatchFrom(lab, 'astro:hydration-error');
    root.dispatchFrom(lab, 'astro:hydration-error');
    expect(lab.message.writes).toEqual(['Simülasyon yüklenemedi.']);
    // Öteki yuvanın adası henüz gelebilir: iletisine dokunulmaz.
    expect(quiz.message.writes).toEqual([]);
  });
});

describe('ada hazır olunca yuvanın bırakılması', () => {
  it('okurun üstündeki yuva kısalınca sayfa boy farkı kadar kaydırılır (kaydırma sabitlemesi olmayan tarayıcı)', async () => {
    // Chrome'da sabitleme farkı zaten kapatır, ölçülen fark sıfırdır; bu kaydırma Safari içindir ve
    // bir Chromium testinde görünmez.
    const hold = await import('@/lib/layout/hold');
    const slot = fakeSlot(-400, 1000);
    slot.releaseGrowth = -140;
    slots.push(slot);
    hold.releaseHold(slot as unknown as Element);
    expect(scrollBy).toHaveBeenCalledTimes(1);
    expect(scrollBy).toHaveBeenLastCalledWith({ top: -140, behavior: 'instant' });
    expect(slot.bottom).toBe(-400);

    // Bir kez: ikinci çağrı bir şey yapmaz.
    hold.releaseHold(slot as unknown as Element);
    expect(scrollBy).toHaveBeenCalledTimes(1);
  });

  it('yuva okurun gördüğü alanda bitiyorsa bırakmada kaydırılmaz', async () => {
    const hold = await import('@/lib/layout/hold');
    const slot = fakeSlot(READER_TOP + 300, 1000);
    slot.releaseGrowth = -140;
    hold.releaseHold(slot as unknown as Element);
    expect(slot.hasAttribute('data-ready')).toBe(true);
    expect(scrollBy).not.toHaveBeenCalled();
  });
});
