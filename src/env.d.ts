/// <reference types="astro/client" />

interface ImportMetaEnv {
  /** Yayın alan adı (ör. https://ornek.com). Kanonik bağlantılar için kullanılır. */
  readonly SITE_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare namespace App {
  interface Locals {
    /**
     * Kavram sayfası, MDX gövdesini çizmeden önce statik metinde gösterilecek durumun
     * (gösterinin bittiği durum) değerlerini buraya koyar; `<Canli id="..." />` bileşeni buradan okur.
     */
    liveContext?: {
      sim: import('./lib/sim/types').SimDefinition;
      quantities: import('./lib/sim/types').SimQuantities;
    };
  }
}
