import type { SimDefinition } from './types';

/** Sayfanın çizim seçenekleri (`sim.view`), genel bir kayıt olarak. */
export type SimView = Readonly<Record<string, boolean | undefined>>;

/**
 * Bir `<anahtar>.sim.ts` dosyasının tanımı: adı `Sim` ile biten tek dışa aktarım. Anahtarı dosya
 * adıyla aynıdır; aynı anahtarı iki dosya bu yüzden taşıyamaz. Kural burada, tek yerdedir: hevesli
 * kayıt (`registry.ts`) ve tarayıcıdaki yükleyici (`page-sim.ts`) dosyayı aynı işlevle okur.
 */
export function simOf(path: string, exports: Readonly<Record<string, unknown>>): SimDefinition {
  const names = Object.keys(exports).filter((name) => name.endsWith('Sim'));
  if (names.length !== 1) {
    throw new Error(`${path}: adı "Sim" ile biten tek bir dışa aktarım olmalı; bulunan: ${names.join(', ') || 'yok'}`);
  }
  const sim = exports[names[0]!] as SimDefinition;
  if (path !== `./${sim.key}.sim.ts`) throw new Error(`${path}: simülasyonun anahtarı "${sim.key}" dosya adıyla aynı olmalı`);
  return sim;
}

/** Sayfanın çizim seçenekleriyle kullanılacak tanım (`SimDefinition.forView`); seçeneksiz sayfada tanımın kendisi. */
export function simForView(sim: SimDefinition, view?: SimView): SimDefinition {
  return view && sim.forView ? sim.forView(view) : sim;
}
