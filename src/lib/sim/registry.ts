import type { SimDefinition } from './types';

/**
 * Bir `<anahtar>.sim.ts` dosyasının tanımı: adı `Sim` ile biten tek dışa aktarım. Anahtarı dosya
 * adıyla aynıdır; aynı anahtarı iki dosya bu yüzden taşıyamaz.
 */
function simOf(path: string, exports: Readonly<Record<string, unknown>>): SimDefinition {
  const names = Object.keys(exports).filter((name) => name.endsWith('Sim'));
  if (names.length !== 1) {
    throw new Error(`${path}: adı "Sim" ile biten tek bir dışa aktarım olmalı; bulunan: ${names.join(', ') || 'yok'}`);
  }
  const sim = exports[names[0]!] as SimDefinition;
  if (path !== `./${sim.key}.sim.ts`) throw new Error(`${path}: simülasyonun anahtarı "${sim.key}" dosya adıyla aynı olmalı`);
  return sim;
}

/** Dosya yolu -> modül eşlemesinden kayıt; anahtarlar alfabetik sıradadır. */
export function collectSims(modules: Readonly<Record<string, Readonly<Record<string, unknown>>>>): Record<string, SimDefinition> {
  const sims = Object.entries(modules).map(([path, exports]) => simOf(path, exports));
  return Object.fromEntries(sims.map((sim) => [sim.key, sim] as const).sort(([a], [b]) => (a < b ? -1 : 1)));
}

/**
 * Simülasyon kayıt defteri. İçerik dosyaları `sim.component` alanıyla buradaki
 * anahtarlara başvurur. Burada Svelte/DOM bağımlılığı yoktur: derleme anında
 * (içerik doğrulama, varsayılan değerlerin hesaplanması) ve testlerde de kullanılır.
 *
 * Kayıt satırı yoktur: bu klasöre konan her `<anahtar>.sim.ts` kayıtlıdır. `import.meta.glob`
 * Vite'ındır; düz Node betikleri ve Playwright testleri bu modülü içe aktaramaz, tanımın dosyasını okur.
 */
const SIMS: Readonly<Record<string, SimDefinition>> = collectSims(import.meta.glob('./*.sim.ts', { eager: true }));

export const SIM_KEYS = Object.keys(SIMS);

export function hasSim(key: string): boolean {
  return Object.hasOwn(SIMS, key);
}

/**
 * Kayıtlı simülasyon. `view` sayfanın çizim seçenekleridir (`sim.view`): verilirse sayfanın kendi
 * tanımı döner (`SimDefinition.forView`). Sayfa şablonu, adalar, sayfa betiği ve içerik doğrulayıcı
 * aynı seçeneklerle çağırır; böylece hepsi aynı aralıkları görür.
 */
export function getSim(key: string, view?: Readonly<Record<string, boolean | undefined>>): SimDefinition {
  const sim = SIMS[key];
  if (!sim) throw new Error(`Bilinmeyen simülasyon: "${key}". Kayıtlı olanlar: ${SIM_KEYS.join(', ')}`);
  return view && sim.forView ? sim.forView(view) : sim;
}
