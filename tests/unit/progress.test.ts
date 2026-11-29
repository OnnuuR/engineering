import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Kavram ilerlemesinin kalıcılığı. `localStorage` düğüm ortamında yoktur; küçük bir
 * sahtesi kullanılır. Modül, depolama bozulunca belleğe düşer ve bunu modül düzeyinde
 * hatırlar; her test temiz bir kopyayla başlar.
 */
const KEY = 'atlas.progress.v1';
const CONCEPT = 'me.ornek.kavram';

type Progress = typeof import('@/lib/progress');

function fakeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
}

let progress: Progress;

beforeEach(async () => {
  vi.resetModules();
  progress = await import('@/lib/progress');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('ilerleme kaydı', () => {
  it('yazılan değer depolamaya gider ve geri okunur', () => {
    const storage = fakeStorage();
    vi.stubGlobal('localStorage', storage);

    progress.updateProgress(CONCEPT, { prediction: 'azalir' });
    expect(JSON.parse(storage.data.get(KEY) ?? '')).toEqual({ [CONCEPT]: { challenges: [], asks: {}, prediction: 'azalir' } });
    expect(progress.getProgress(CONCEPT).prediction).toBe('azalir');
  });

  it('bozuk JSON boş kayıt sayılır ve ilk yazmada üzerine yazılır', () => {
    const storage = fakeStorage({ [KEY]: '{bozuk' });
    vi.stubGlobal('localStorage', storage);

    expect(progress.getProgress(CONCEPT)).toEqual({ challenges: [], asks: {} });
    progress.updateProgress(CONCEPT, { prediction: 'azalir', challenges: ['vakum'] });

    // Bozuk değer depolamada kalsaydı hiçbir ziyarette ilerleme kaydedilmezdi.
    const stored = JSON.parse(storage.data.get(KEY) ?? '') as Record<string, unknown>;
    expect(stored[CONCEPT]).toMatchObject({ prediction: 'azalir', challenges: ['vakum'] });
    expect(progress.getProgress(CONCEPT).challenges).toEqual(['vakum']);
  });

  it('nesne olmayan JSON (dizi, sayı) da boş kayıt sayılır', () => {
    for (const raw of ['[1,2]', '42', 'null']) {
      const storage = fakeStorage({ [KEY]: raw });
      vi.stubGlobal('localStorage', storage);
      expect(progress.getProgress(CONCEPT)).toEqual({ challenges: [], asks: {} });
      progress.updateProgress(CONCEPT, { prediction: 'artar' });
      expect(JSON.parse(storage.data.get(KEY) ?? '')).toHaveProperty(CONCEPT);
    }
  });

  it('kavram kaydındaki bozuk alanlar güvenli varsayılana iner', () => {
    const raw = JSON.stringify({ [CONCEPT]: { prediction: 7, challenges: ['vakum', 3], asks: { a: 'b', c: 1 }, quiz: 'yok' } });
    vi.stubGlobal('localStorage', fakeStorage({ [KEY]: raw }));
    expect(progress.getProgress(CONCEPT)).toEqual({ challenges: ['vakum'], asks: { a: 'b' } });
  });

  it('depolama okunamıyorsa oturum boyunca bellekte tutulur', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('erişim yok');
      },
      setItem: () => {
        throw new Error('erişim yok');
      },
    });
    progress.updateProgress(CONCEPT, { prediction: 'azalir' });
    expect(progress.getProgress(CONCEPT).prediction).toBe('azalir');
  });

  it('depolama yazılamıyorsa (kota) değer yine oturum boyunca korunur', () => {
    const storage = fakeStorage();
    vi.stubGlobal('localStorage', {
      ...storage,
      setItem: () => {
        throw new Error('kota doldu');
      },
    });
    progress.updateProgress(CONCEPT, { challenges: ['vakum'] });
    expect(progress.getProgress(CONCEPT).challenges).toEqual(['vakum']);
  });
});

describe('iki sekme: ekleme, depodaki güncel kaydın üstüne yapılır', () => {
  /** Öbür sekmenin yazdığı kayıt: bu modülün haberi olmadan depolamaya düşer. */
  function writtenElsewhere(storage: ReturnType<typeof fakeStorage>, record: Record<string, unknown>): void {
    storage.data.set(KEY, JSON.stringify({ [CONCEPT]: record }));
  }

  it('tamamlanan görev, öbür sekmede tamamlananları ezmez', () => {
    const storage = fakeStorage();
    vi.stubGlobal('localStorage', storage);
    progress.addCompletedChallenge(CONCEPT, 'cap-yari');
    writtenElsewhere(storage, { challenges: ['cap-yari', 'vakum'], asks: {} });

    // Bu sekmenin açılışta okuduğu liste ['cap-yari'] idi; onu yazsaydı 'vakum' kaybolurdu.
    expect(progress.addCompletedChallenge(CONCEPT, 'kavitasyon').challenges).toEqual(['cap-yari', 'vakum', 'kavitasyon']);
    expect(progress.getProgress(CONCEPT).challenges).toEqual(['cap-yari', 'vakum', 'kavitasyon']);
  });

  it('aynı görev iki kez eklenmez; kaydın öbür alanları yerinde kalır', () => {
    const storage = fakeStorage();
    vi.stubGlobal('localStorage', storage);
    progress.updateProgress(CONCEPT, { prediction: 'azalir', selfExplain: 'Kendi cümlem.' });
    progress.addCompletedChallenge(CONCEPT, 'vakum');
    progress.addCompletedChallenge(CONCEPT, 'vakum');
    expect(progress.getProgress(CONCEPT)).toEqual({
      prediction: 'azalir',
      selfExplain: 'Kendi cümlem.',
      challenges: ['vakum'],
      asks: {},
    });
  });

  it('görev sorusunun cevabı, öbür sekmede verilen cevapları ezmez', () => {
    const storage = fakeStorage();
    vi.stubGlobal('localStorage', storage);
    progress.addAskAnswer(CONCEPT, 'cap-yari', 'dort');
    writtenElsewhere(storage, { challenges: ['vakum'], asks: { 'cap-yari': 'dort', 'baska-gorev': 'iki' } });

    expect(progress.addAskAnswer(CONCEPT, 'ucuncu-gorev', 'sekiz')).toMatchObject({
      challenges: ['vakum'],
      asks: { 'cap-yari': 'dort', 'baska-gorev': 'iki', 'ucuncu-gorev': 'sekiz' },
    });
  });
});
