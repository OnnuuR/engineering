import type { Component } from 'svelte';
import type { SimViewProps } from '@/components/learn/types';
import type { StageBox } from './stage';

/**
 * Simülasyon anahtarı -> görünüm. Kayıt defterindeki (`lib/sim/registry.ts`) her anahtarın burada
 * karşılığı olmalı; bir birim testi iki listeyi karşılaştırır. Görünüm `SimViewProps` sözleşmesine
 * uyar ve parçalarını sözleşme öznitelikleriyle işaretler (bkz. `SimViewProps`); laboratuvarın
 * yerleşimi (geniş ekranda iki sütun) yalnızca bu özniteliklere bakar.
 *
 * Görünümler dinamik içe aktarılır: kodu, o simülasyonu gösteren sayfa açılınca iner.
 */
export const VIEWS: Record<string, () => Promise<{ default: Component<SimViewProps> }>> = {
  continuity: () => import('./continuity/ContinuityView.svelte'),
  hydrostatic: () => import('./hydrostatic/HydrostaticView.svelte'),
  venturi: () => import('./venturi/VenturiView.svelte'),
  siphon: () => import('./siphon/SiphonView.svelte'),
  walljet: () => import('./walljet/WalljetView.svelte'),
  airfoil: () => import('./airfoil/AirfoilView.svelte'),
  mohr: () => import('./mohr/MohrView.svelte'),
  resonance: () => import('./resonance/ResonanceView.svelte'),
  freebody: () => import('./freebody/FreebodyView.svelte'),
  buckling: () => import('./buckling/BucklingView.svelte'),
};

/**
 * Görünümlerin çizim alanı kutusu (`stage.ts`). Görünüm kodundan ayrı durur: laboratuvar,
 * görünüm inmeden yer tutucuyu aynı kutuyla çizer.
 */
export const STAGES: Record<string, StageBox> = {
  // Yazı bandı, en geniş orta bölüme göre boru ve kesit numaraları; telefonda sabit yükseklik.
  continuity: { ratio: 0.45, min: 300, max: 400, compact: { ratio: 0.5, min: 300, max: 300 } },
  // Telefonda kesit sütunları ve boru sıkışmasın diye daha uzun bir oran.
  venturi: { ratio: 0.52, min: 300, max: 460, compact: { ratio: 0.8, min: 300, max: 460 } },
  // Telefonda sabit yükseklik: sıkışık düzenin etiketleri bu yükseklik için yerleştirilmiştir.
  hydrostatic: { ratio: 0.5, min: 320, max: 420, compact: { ratio: 0.5, min: 300, max: 300 } },
  // Dikey sahne: 10 m'lik tepe ile 2,8 m derin depo aynı metre ölçeğinde; telefonda uzun kutu.
  siphon: { ratio: 0.62, min: 380, max: 480, compact: { ratio: 1.25, min: 420, max: 480 } },
  // Basınç oklarının tam ölçeği yüksekliğin 0,52'sidir (walljet/geometry.ts); telefonda sahne kutuyu doldurur.
  walljet: { ratio: 0.55, min: 340, max: 460, compact: { ratio: 0.85, min: 200, max: 400 } },
  // Oran, sahne penceresininki (airfoil/geometry.ts: geniş 2,7 × 1,44 veter, telefonda 1,81 × 1,34):
  // sahne kutuyu iki eksende doldurur, telefonda veter genişliğin %55'inden büyüktür.
  airfoil: { ratio: 0.5334, min: 300, max: 460, compact: { ratio: 0.7403, min: 190, max: 420 } },
  // Telefonda eleman üstte, daire altta: uzun kutu. Geniş ekranda yan yana (mohr/geometry.ts).
  mohr: { ratio: 0.52, min: 340, max: 420, compact: { ratio: 1.36, min: 400, max: 470 } },
  // Telefonda kütle ve kadran üstte, iki eğri altta: uzun kutu; genişte yan yana.
  resonance: { ratio: 0.52, min: 340, max: 460, compact: { ratio: 1.3, min: 440, max: 460 } },
  // Telefonda gerçek sahne üstte, kolun diyagramı altta; geniş ekranda yan yana.
  freebody: { ratio: 0.6, min: 330, max: 400, compact: { ratio: 1.08, min: 342, max: 364 } },
  // Dik kolon: 2 m'lik en uzun boy kutunun yüksekliğini doldurur (buckling/geometry.ts).
  buckling: { ratio: 0.7, min: 380, max: 470, compact: { ratio: 1.45, min: 400, max: 470 } },
};
