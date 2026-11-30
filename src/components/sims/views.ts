import type { Component } from 'svelte';
import type { SimViewProps } from '@/components/learn/types';

/**
 * Simülasyon anahtarı -> görünüm. Kayıt defterindeki (`lib/sim/registry.ts`) her anahtarın burada
 * karşılığı olmalı; bir birim testi iki listeyi karşılaştırır. Görünüm `SimViewProps` sözleşmesine
 * uyar ve çizim alanını `data-sim-stage` ile işaretler: gösteri o alan ekrana girince başlar.
 *
 * Görünümler dinamik içe aktarılır: kodu, o simülasyonu gösteren sayfa açılınca iner.
 */
export const VIEWS: Record<string, () => Promise<{ default: Component<SimViewProps> }>> = {
  hydrostatic: () => import('./hydrostatic/HydrostaticView.svelte'),
  venturi: () => import('./venturi/VenturiView.svelte'),
};
