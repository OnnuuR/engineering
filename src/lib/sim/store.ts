import { atom, computed, map } from 'nanostores';
import { getSim } from './registry';
import type { ParamValue, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * Sayfadaki tek simülasyonun paylaşılan durumu. Astro adaları (simülasyon,
 * quiz) ve sayfa betiği (canlı metin) ayrı ayrı yüklenir; hepsi bu modülü içe
 * aktararak aynı duruma bakar. Depolar çerçeveden bağımsızdır (nanostores):
 * Svelte bileşenleri `$simParams` ile, düz betikler `.subscribe()` ile okur.
 *
 * Kural: bu depolara yalnızca tarayıcıda yazılır. Derleme anında (SSR) modül
 * durumu sayfalar arasında paylaşıldığı için sunucu tarafında yazmak sızıntı
 * olur; sunucu tarafı değerler doğrudan `sim.solve(defaults)` ile hesaplanır.
 */
const currentSim = atom<SimDefinition | null>(null);
const paramsInternal = map<SimParams>({});

/** Salt-okunur parametre görünümü */
export const simParams = computed(paramsInternal, (p) => p);

export const simQuantities = computed([currentSim, paramsInternal], (sim, params): SimQuantities => {
  return sim ? sim.solve(params) : {};
});

/** Koşul değerlendirme ve quiz için: parametreler + türetilmiş büyüklükler tek kayıtta. */
export const simContext = computed([paramsInternal, simQuantities], (params, quantities) => ({
  ...params,
  ...quantities,
}));

/** Vurgulanan enerji terimi (formül ↔ çizim eşleşmesi): 'static' | 'dynamic' | 'elevation' | null */
export const simHighlight = atom<string | null>(null);

/**
 * Formülde dokunularak sabitlenen terim. Geçici vurgular (fareyle bir terimin ya da
 * tablo satırının üzerine gelmek) bittiğinde `simHighlight` buna döner. Depoda durur
 * çünkü sabitleyen (sayfa betiği) ile geçici vurgulayan (simülasyon adası) ayrı
 * modüllerdir; her biri kendi kopyasını tutsaydı sabitleme sessizce kaybolurdu.
 */
export const simPinned = atom<string | null>(null);

/** Tahmin kapısı açıldı mı? Simülasyon cevap verilene dek kilitlidir. */
export const simGateOpen = atom<boolean>(false);

/** Görevlerle açılan gerçek dünya kartlarının kimlikleri */
export const simUnlocked = atom<ReadonlyArray<string>>([]);

let initialDefaults: SimParams = {};

/**
 * Simülasyonu başlatır. Aynı anahtarla tekrar çağrılırsa hiçbir şey yapmaz;
 * böylece hangi ada ya da betik önce yüklenirse yüklensin sonuç aynıdır.
 */
export function initSim(key: string, overrides: SimParams = {}): SimDefinition {
  const current = currentSim.get();
  if (current?.key === key) return current;

  const sim = getSim(key);
  initialDefaults = sim.normalize(overrides);
  paramsInternal.set(initialDefaults);
  currentSim.set(sim);
  return sim;
}

function requireSim(): SimDefinition {
  const sim = currentSim.get();
  if (!sim) throw new Error('Simülasyon başlatılmadan parametre değiştirilemez (initSim çağrılmalı).');
  return sim;
}

export function setParams(patch: SimParams): void {
  const sim = requireSim();
  paramsInternal.set(sim.normalize(patch, paramsInternal.get()));
}

export function setParam(id: string, value: ParamValue): void {
  setParams({ [id]: value });
}

export function resetParams(): void {
  requireSim();
  paramsInternal.set(initialDefaults);
}

export function unlock(id: string): void {
  const current = simUnlocked.get();
  if (!current.includes(id)) simUnlocked.set([...current, id]);
}
