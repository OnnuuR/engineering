<script lang="ts">
  import { GATE_FIGURES } from './gate-figures';

  /**
   * Tahmin kapısının figürü, kaydındaki bileşenle. Şablonun JavaScript'siz kapısı da canlanan
   * `PredictGate` de bunu çizer: kutusu tek yerdedir, kapı canlanırken figür kımıldamaz.
   *
   * Kutu stili satır içidir: şablon bu bileşeni her kavram sayfasında içe aktarır, bir stil bloğu
   * figürsüz sayfaya da girerdi. `clear`: canlanan kapıda başlık (`legend`) yüzer, figür onun
   * altından başlar. En geniş hâli en dar telefondaki sütundan biraz geniştir; geniş ekranda
   * büyüyüp kapıyı uzatmaz.
   */
  interface Props {
    name: string;
  }

  let { name }: Props = $props();

  const Figure = $derived(GATE_FIGURES[name]);
</script>

{#if Figure}
  <div class="gate-figure" style="clear: both; max-width: 22rem; margin: 0 0 0.9rem; color: var(--text)">
    <Figure />
  </div>
{/if}
