import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Sayfanın kendi tanımını indiren yükleyici. Modül düzeyinde durum tutar (süren istek, inmiş tanım);
 * her test temiz bir kopyayla başlar. Sayfanın kökü taklit edilir: yükleyici ondan yalnızca `data-sim`i okur.
 */
type PageSim = typeof import('@/lib/sim/page-sim');

let pageSim: PageSim;

/** Kavram sayfasının kökü; `sim` verilmezse sayfa simülasyonsuzdur. */
const onPage = (sim?: string) =>
  vi.stubGlobal('document', {
    querySelector: (selector: string) => (selector === '[data-concept-root]' ? { dataset: { sim } } : null),
  });

beforeEach(async () => {
  vi.resetModules();
  pageSim = await import('@/lib/sim/page-sim');
});

afterEach(() => {
  vi.doUnmock('@/lib/sim/mohr.sim');
  vi.unstubAllGlobals();
});

describe('loadPageSim: sayfanın tanımı', () => {
  it('sayfanın kendi tanımını verir; aynı anda isteyenler tek isteği paylaşır', async () => {
    onPage('mohr');
    const request = pageSim.loadPageSim();
    expect(pageSim.loadPageSim()).toBe(request);
    const sim = await request;
    expect(sim?.key).toBe('mohr');
    expect(pageSim.loadedSim('mohr')).toBe(sim);
  });

  it('simülasyonsuz sayfada tanım yoktur', async () => {
    onPage();
    expect(await pageSim.loadPageSim()).toBeNull();
  });

  it('düşen istek saklanmaz: adanın yeniden denemesi tanımı yeniden ister', async () => {
    onPage('mohr');
    vi.doMock('@/lib/sim/mohr.sim', () => {
      throw new Error('ağ yok');
    });
    await expect(pageSim.loadPageSim()).rejects.toThrow();
    expect(() => pageSim.loadedSim('mohr')).toThrow('"mohr" simülasyonunun tanımı inmeden istendi');

    vi.doUnmock('@/lib/sim/mohr.sim');
    expect((await pageSim.loadPageSim())?.key).toBe('mohr');
  });

  it('başka bir simülasyonun tanımı sayfanınki sanılmaz', async () => {
    onPage('mohr');
    await pageSim.loadPageSim();
    expect(() => pageSim.loadedSim('siphon')).toThrow('"siphon" simülasyonunun tanımı inmeden istendi');
  });
});

describe('afterPageSim: ada modülünün `then` dışa aktarımı', () => {
  const Island = () => 'ada';
  /** `import(adres)` sözü modülün ad alanıyla biter: tarayıcı da tam bunu yapar. */
  const importIsland = () => new Promise((resolve) => resolve({ default: Island, then: pageSim.afterPageSim(() => Island) }));

  it('ada modülünü isteyen, tanım inene dek bekler; bileşen kurulurken tanım hazırdır', async () => {
    onPage('mohr');
    const island = importIsland();
    expect(() => pageSim.loadedSim('mohr')).toThrow();
    expect(await island).toEqual({ default: Island });
    expect(pageSim.loadedSim('mohr').key).toBe('mohr');
  });

  it('simülasyonsuz sayfada (sınıflandırma sayfasının quizi) ada beklemez', async () => {
    onPage();
    expect(await importIsland()).toEqual({ default: Island });
  });

  it('tanım inemezse modülün isteği düşer: Astro adanın parçası inememiş gibi davranır', async () => {
    onPage('yok');
    await expect(importIsland()).rejects.toThrow('Bilinmeyen simülasyon: "yok"');
  });
});
