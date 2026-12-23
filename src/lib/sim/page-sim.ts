import { simOf } from './sim-module';
import type { SimDefinition } from './types';

/**
 * Sayfanın simülasyon tanımı, tarayıcıda. Kavram sayfası yalnızca kendi simülasyonunun tanımını ve
 * fiziğini indirir: `import.meta.glob` burada tembeldir, her tanım kendi parçasındadır. Bütün tanımları
 * hevesle toplayan kayıt (`registry.ts`) derlemenin ve testlerindir; tarayıcıya giden kod onu içe aktarmaz.
 *
 * Tanımı eşzamanlı isteyen iki ada (laboratuvar, quiz) o inmeden kurulmaz (`afterPageSim`); o ana dek
 * şablonun durağan yedeği yerinde durur. İsteği şablonun yalnızca bu modülü içe aktaran betiği başlatır
 * (`[concept].astro`). Bu modül bu yüzden küçük kalır: içe aktardığı her şey tanımın isteğini geciktirir.
 * Ölçümler ve ön yükleme satırının neden olmadığı: ADR-0008.
 */
const LOADERS = import.meta.glob<Readonly<Record<string, unknown>>>('./*.sim.ts');

async function importSim(key: string): Promise<SimDefinition> {
  const path = `./${key}.sim.ts`;
  const load = LOADERS[path];
  if (!load) throw new Error(`Bilinmeyen simülasyon: "${key}"`);
  return simOf(path, await load());
}

/** Sayfanın simülasyon anahtarı (`data-sim`, şablon yazar); simülasyonsuz sayfada `undefined`. */
export function pageSimKey(): string | undefined {
  return document.querySelector<HTMLElement>('[data-concept-root]')?.dataset.sim;
}

let request: Promise<SimDefinition | null> | null = null;
let loaded: SimDefinition | null = null;

/**
 * Sayfanın tanımını bir kez ister; şablonun betiği, sayfa betiği ve adalar aynı isteği paylaşır.
 * Simülasyonsuz sayfada `null` ile biter.
 *
 * Düşen istek saklanmaz: Astro inemeyen adanın modülünü bir saniye sonra yeniden ister, o deneme tanımı da
 * yeniden ister. İnemeyen modülü sayfa kapanana dek hatırlayan tarayıcıda (Chromium) o deneme de düşer.
 */
export function loadPageSim(): Promise<SimDefinition | null> {
  const key = pageSimKey();
  if (!key) return Promise.resolve(null);
  request ??= importSim(key).then(
    (sim) => (loaded = sim),
    (error: unknown) => {
      request = null;
      throw error;
    },
  );
  return request;
}

/** İnmiş tanım. Adalar tanım inmeden kurulmaz (`afterPageSim`); burada bulunmaması programlama hatasıdır. */
export function loadedSim(key: string): SimDefinition {
  if (loaded?.key !== key) throw new Error(`"${key}" simülasyonunun tanımı inmeden istendi`);
  return loaded;
}

/**
 * Ada modülünün `then` dışa aktarımı: modülü isteyen, sayfanın tanımı inene dek bekler.
 *
 *   export const then = afterPageSim(() => Bileşen);
 *
 * Astro adayı `import(adres)` sözü bitince kurar. O söz modülün ad alanıyla biter; ad alanında `then`
 * varsa her söz gibi önce onu bekler (thenable). Tanım inemezse `import()` reddedilir ve Astro bunu adanın
 * kendi parçası inememiş gibi işler: bir kez daha dener, o da düşerse `astro:hydration-error` yayar
 * (`hold.ts`): yedek içerik kalır, iletisi değişir, yuva bırakılır.
 *
 * Modülün üst düzeyinde `await` yazmak aynı işi görmez: WebKit böyle bir modülü iki yer aynı anda isteyince
 * ikincisini modül bitmeden çalıştırabiliyor, paketleyici de tek bir üst düzey `await` yüzünden bütün sitede
 * parça birleştirmeyi kapatıyor ve önizleme paketini (`pnpm preview:bundle`, tek klasik betik) üretemiyor.
 * Sınayan: tests/build/sim-chunks.test.ts.
 */
export function afterPageSim(component: () => unknown) {
  return (resolve: (module: { default: unknown }) => void, reject: (reason: unknown) => void): void => {
    loadPageSim().then(() => resolve({ default: component() }), reject);
  };
}
