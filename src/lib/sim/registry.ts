import { simForView, simOf, type SimView } from './sim-module';
import type { SimDefinition } from './types';

/** Dosya yolu -> modül eşlemesinden kayıt; anahtarlar alfabetik sıradadır. */
export function collectSims(modules: Readonly<Record<string, Readonly<Record<string, unknown>>>>): Record<string, SimDefinition> {
  const sims = Object.entries(modules).map(([path, exports]) => simOf(path, exports));
  return Object.fromEntries(sims.map((sim) => [sim.key, sim] as const).sort(([a], [b]) => (a < b ? -1 : 1)));
}

/**
 * Simülasyon kayıt defteri. İçerik dosyaları `sim.component` alanıyla buradaki
 * anahtarlara başvurur. Burada Svelte/DOM bağımlılığı yoktur: derleme anında
 * (içerik doğrulama, varsayılan değerlerin hesaplanması) ve testlerde kullanılır.
 *
 * Tarayıcıya giden kod bu modülü içe aktarmaz, `await import()` ile de: bütün tanımları hevesle yüklediği
 * için her sayfa bütün simülasyonların tanımını ve fiziğini indirirdi. Orada sayfanın kendi tanımını
 * `page-sim.ts` yükler. Sınayan: tests/build/sim-chunks.test.ts (durağan ve dinamik içe aktarmalar).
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
 * tanımı döner (`SimDefinition.forView`). Sayfa şablonu ve içerik doğrulayıcı burayı, adalar ve sayfa
 * betiği `initSim`i aynı seçeneklerle çağırır; böylece hepsi aynı aralıkları görür.
 */
export function getSim(key: string, view?: SimView): SimDefinition {
  const sim = SIMS[key];
  if (!sim) throw new Error(`Bilinmeyen simülasyon: "${key}". Kayıtlı olanlar: ${SIM_KEYS.join(', ')}`);
  return simForView(sim, view);
}
