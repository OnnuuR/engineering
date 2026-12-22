import type { Component } from 'svelte';
import type { SimViewProps } from '@/components/learn/types';
import type { StageBox } from './stage';

type ViewLoader = () => Promise<{ default: Component<SimViewProps> }>;

/** `./<klasör>/<dosya>` yolunun klasörü: simülasyonun anahtarı. */
const folderOf = (path: string): string => path.split('/')[1] ?? '';

/**
 * Dosya yolu -> yükleyici eşlemesinden görünüm kaydı. Klasörün tek görünümü vardır ve adı klasörden
 * gelir (`mohr/MohrView.svelte`); `View.svelte` ile biten başka bir dosya hatadır.
 */
export function collectViews<T>(modules: Readonly<Record<string, T>>): Record<string, T> {
  return Object.fromEntries(
    Object.entries(modules).map(([path, load]) => {
      const key = folderOf(path);
      const expected = `./${key}/${key.charAt(0).toUpperCase()}${key.slice(1)}View.svelte`;
      if (path !== expected) throw new Error(`${path}: klasörün görünümü ${expected} adını taşımalı`);
      return [key, load];
    }),
  );
}

/** Dosya yolu -> kutu eşlemesinden kutu kaydı; her görünümün bir kutusu olmalı, fazlası olmamalı. */
export function collectStages(modules: Readonly<Record<string, StageBox | undefined>>, viewKeys: readonly string[]): Record<string, StageBox> {
  const stages: Record<string, StageBox> = {};
  for (const [path, stage] of Object.entries(modules)) {
    const key = folderOf(path);
    if (!stage) throw new Error(`${path}: "stage" adlı dışa aktarım yok`);
    if (!viewKeys.includes(key)) throw new Error(`${path}: "${key}" klasöründe görünüm yok`);
    stages[key] = stage;
  }
  for (const key of viewKeys) if (!stages[key]) throw new Error(`./${key}/stage.ts yok: görünümün çizim alanı kutusu tanımlı değil`);
  return stages;
}

/**
 * Simülasyon anahtarı -> görünüm. Kayıt satırı yoktur: `<anahtar>/<Anahtar>View.svelte` dosyası
 * kendiliğinden kayıtlıdır (`statics/` gibi ortak parça klasörlerinde görünüm yoktur). Kayıt
 * defterindeki (`lib/sim/registry.ts`) her anahtarın burada karşılığı olmalı; bir birim testi iki
 * listeyi karşılaştırır. Görünüm `SimViewProps` sözleşmesine uyar ve parçalarını sözleşme
 * öznitelikleriyle işaretler (bkz. `SimViewProps`); laboratuvarın yerleşimi (geniş ekranda iki
 * sütun) yalnızca bu özniteliklere bakar.
 *
 * Görünümler dinamik içe aktarılır: kodu, o simülasyonu gösteren sayfa açılınca iner.
 */
export const VIEWS: Record<string, ViewLoader> = collectViews(
  import.meta.glob<{ default: Component<SimViewProps> }>('./*/*View.svelte'),
);

/**
 * Görünümlerin çizim alanı kutusu; her görünüm kendi klasöründeki `stage.ts` dosyasında yazar.
 * Görünüm kodundan ayrı durur ve onu içe aktarmaz: laboratuvar, görünüm inmeden yer tutucuyu aynı
 * kutuyla çizer.
 */
export const STAGES: Record<string, StageBox> = collectStages(
  import.meta.glob<StageBox>('./*/stage.ts', { eager: true, import: 'stage' }),
  Object.keys(VIEWS),
);
