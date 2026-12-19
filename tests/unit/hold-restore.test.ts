import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Yenilemede Chrome'un ikinci geri yüklemesi (`skipLateRestore`, `hold.ts`): yuvalar tutulurken
 * yalnızca bu yükleme için `history.scrollRestoration = 'manual'` yazılır, yükleme bitince ayar
 * `auto`ya döner. Dönmezse sonraki yenileme ve geri/ileri gezinme sayfanın başında açılır; bunu
 * tarayıcıda görmek ikinci bir yenileme ister, burada sayfanın gereken parçaları taklit edilir.
 */

/** Pencerenin dinleyicileri; `once` ve `signal` seçenekleri tarayıcıdaki gibi işler. */
type Entry = { listener: () => void; once: boolean };
const listeners = new Map<string, Entry[]>();
const history = { scrollRestoration: 'auto' as 'auto' | 'manual' };
let navigationType = 'reload';
let scrollY = 2500;
let held = true;
let readyState = 'interactive';

function removeListener(type: string, entry: Entry): void {
  const rest = (listeners.get(type) ?? []).filter((other) => other !== entry);
  if (rest.length > 0) listeners.set(type, rest);
  else listeners.delete(type);
}

function fire(type: string): void {
  for (const entry of listeners.get(type) ?? []) {
    if (entry.once) removeListener(type, entry);
    entry.listener();
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetModules();
  listeners.clear();
  history.scrollRestoration = 'auto';
  [navigationType, scrollY, held, readyState] = ['reload', 2500, true, 'interactive'];
  vi.stubGlobal('performance', { now: () => 0, getEntriesByType: () => [{ type: navigationType }] });
  vi.stubGlobal('window', {
    get scrollY() {
      return scrollY;
    },
  });
  vi.stubGlobal('history', history);
  vi.stubGlobal('document', {
    get readyState() {
      return readyState;
    },
    querySelector: () => (held ? {} : null),
  });
  vi.stubGlobal('addEventListener', (type: string, listener: () => void, options?: AddEventListenerOptions) => {
    const entry = { listener, once: options?.once === true };
    listeners.set(type, [...(listeners.get(type) ?? []), entry]);
    options?.signal?.addEventListener('abort', () => removeListener(type, entry));
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('yenilemede tarayıcının ikinci geri yüklemesi', () => {
  it('yuva tutulurken bu yükleme için kapanır, yükleme bitince yeniden açılır', async () => {
    const { skipLateRestore } = await import('@/lib/layout/hold');
    skipLateRestore();
    expect(history.scrollRestoration).toBe('manual');

    // Chrome'un yükleme sonundaki geri yüklemesi `load` olayının görevindedir; ayar ondan sonra döner.
    readyState = 'complete';
    fire('load');
    expect(history.scrollRestoration).toBe('manual');
    vi.advanceTimersByTime(0);
    expect(history.scrollRestoration).toBe('auto');
    // Sayfa bırakılınca ayarı döndürecek dinleyici de kalkmıştır.
    expect([...listeners.keys()]).toEqual([]);
  });

  it('sayfa yükleme bitmeden bırakılırsa ayar yine döner', async () => {
    const { skipLateRestore } = await import('@/lib/layout/hold');
    skipLateRestore();
    fire('pagehide');
    expect(history.scrollRestoration).toBe('auto');
    // Yükleme sonunu bekleyen dinleyici de kalkmıştır.
    expect([...listeners.keys()]).toEqual([]);
  });

  it('yükleme bittikten sonra, ayar dönmeden sayfa bırakılırsa bekleyen sayaç da durur', async () => {
    const { skipLateRestore } = await import('@/lib/layout/hold');
    skipLateRestore();
    readyState = 'complete';
    fire('load');
    fire('pagehide');
    expect(history.scrollRestoration).toBe('auto');
    expect([...listeners.keys()]).toEqual([]);
    // Ayarı ikinci kez döndürecek bir sayaç kalmaz.
    expect(vi.getTimerCount()).toBe(0);
  });

  it('sayfa zaten yüklendiyse ayar bir görev sonra döner', async () => {
    readyState = 'complete';
    const { skipLateRestore } = await import('@/lib/layout/hold');
    skipLateRestore();
    expect(history.scrollRestoration).toBe('manual');
    vi.advanceTimersByTime(0);
    expect(history.scrollRestoration).toBe('auto');
    expect([...listeners.keys()]).toEqual([]);
  });

  it('yeni gezinmede, sayfanın başında ya da tutulan yuva yokken ayara dokunulmaz', async () => {
    const { skipLateRestore } = await import('@/lib/layout/hold');
    for (const [type, y, isHeld] of [
      ['navigate', 2500, true],
      ['reload', 0, true],
      ['back_forward', 2500, false],
    ] as const) {
      [navigationType, scrollY, held] = [type, y, isHeld];
      skipLateRestore();
      expect(history.scrollRestoration, `${type}, ${y} px, tutulan yuva: ${isHeld}`).toBe('auto');
    }
    expect(listeners.size).toBe(0);
  });
});
