import { atom, computed, map } from 'nanostores';
import { simForView, type SimView } from './sim-module';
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

/** Başlatılmış simülasyonun tanımı, sayfanın çizim seçenekleriyle; `initSim` çağrılana dek `null`. */
export const simDefinition = computed(currentSim, (sim) => sim);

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

/** Vurgulanan terim türü (formül ↔ çizim eşleşmesi); türlerin sözlüğü `terms.ts` içindedir. */
export const simHighlight = atom<string | null>(null);

/**
 * Formülde dokunularak sabitlenen terim. Geçici vurgular (fareyle bir terimin ya da
 * tablo satırının üzerine gelmek) bittiğinde `simHighlight` buna döner. Depoda durur
 * çünkü sabitleyen (sayfa betiği) ile geçici vurgulayan (simülasyon adası) ayrı
 * modüllerdir; her biri kendi kopyasını tutsaydı sabitleme sessizce kaybolurdu.
 */
export const simPinned = atom<string | null>(null);

/**
 * Terimi sabitler; aynı terim yeniden seçilirse sabitleme kalkar, `null` her durumda kaldırır.
 * Sabitleyen iki yer vardır (formüldeki terimler ve çizimin yanındaki "Vurgu" düğmesi);
 * ikisi de buradan geçer ki geçici vurgu ile sabitleme birbirinden kopmasın.
 */
export function togglePin(kind: string | null): void {
  simPinned.set(kind === null || simPinned.get() === kind ? null : kind);
  simHighlight.set(simPinned.get());
}

/** Tahmin kapısı açıldı mı? Simülasyon cevap verilene dek kilitlidir. */
export const simGateOpen = atom<boolean>(false);

/**
 * Tahmin yapıldı ama gösteri henüz oynamadı (çizimin ekrana girmesi bekleniyor). Bu arada
 * simülasyon hâlâ açılış durumundadır; sayfa metni ve canlı quiz maddesi onu değil,
 * derleme anında yazılan örnek durumu göstermeyi sürdürür.
 */
export const simDemoPending = atom<boolean>(false);

/**
 * Ada dışından gelen kullanıcı eylemlerinin sayacı (ör. kartlardaki "Simülasyonda
 * göster"). Laboratuvar bunu dinler: gösteriyi durdurur ve görevleri etkinleştirir.
 * Ada içindeki kontroller aynı işi doğrudan `oninteract` ile yapar.
 */
export const simUserAction = atom(0);

/** Görevlerle açılan gerçek dünya kartlarının kimlikleri */
export const simUnlocked = atom<ReadonlyArray<string>>([]);

let initialDefaults: SimParams = {};

/**
 * Simülasyonu başlatır. Aynı simülasyonla tekrar çağrılırsa hiçbir şey yapmaz;
 * böylece hangi ada ya da betik önce yüklenirse yüklensin sonuç aynıdır.
 *
 * Tanımı çağıran verir: depo hiçbir tanımı içe aktarmaz, yoksa ortak parçası bütün simülasyonları her
 * sayfaya taşırdı. Tarayıcıda tanımı `page-sim.ts` indirir.
 */
export function initSim(definition: SimDefinition, overrides: SimParams = {}, view?: SimView): SimDefinition {
  const current = currentSim.get();
  if (current?.key === definition.key) return current;

  const sim = simForView(definition, view);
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

/** Sayfanın açılış durumu: içeriğin varsayılanları ("Sıfırla" buna döner). */
export function startParams(): SimParams {
  requireSim();
  return initialDefaults;
}

export function resetParams(): void {
  requireSim();
  paramsInternal.set(initialDefaults);
}

/**
 * Ada dışındaki bir betikten gelen kullanıcı değişikliği. Tahmin kapısı kapalıyken
 * hiçbir şey yapmaz ve `false` döner: kilitli simülasyon arkadan değiştirilemez.
 */
export function userSetParams(patch: SimParams): boolean {
  if (!simGateOpen.get()) return false;
  // Dinleyiciler değişiklikten önce çalışmalı: süren gösteri durmazsa yeni değeri ezer.
  simUserAction.set(simUserAction.get() + 1);
  setParams(patch);
  return true;
}

/**
 * Sayısal parametreyi kaydırıcının adımına oturtur. Gösteri animasyonu ara değerler
 * yazar; yarıda kesilince depo adım dışı bir değerde kalırsa, değerini kendisi adıma
 * yuvarlayan kaydırıcı ile okumalar birbirini tutmaz.
 */
export function snapParam(id: string): void {
  const sim = requireSim();
  const params = paramsInternal.get();
  const value = params[id];
  if (typeof value !== 'number' || !Number.isFinite(value)) return;
  const { min, step } = sim.range(id, params);
  // toPrecision: 0,1 gibi adımlarda kayan nokta artığını (3,0000000000000004) temizler.
  const snapped = Number((min + Math.round((value - min) / step) * step).toPrecision(12));
  if (snapped !== value) setParam(id, snapped);
}

export function unlock(id: string): void {
  const current = simUnlocked.get();
  if (!current.includes(id)) simUnlocked.set([...current, id]);
}
