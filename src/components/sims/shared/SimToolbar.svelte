<script lang="ts">
  import { tick, type Snippet } from 'svelte';
  import { simPinned, togglePin } from '@/lib/sim/store';
  import type { SimDefinition } from '@/lib/sim/types';

  /**
   * Çizimin hemen altındaki satır: sabitlenen vurgunun düğmesi, laboratuvarın kısa görev satırı
   * ya da görünümün kullanım ipucu ve (sürekli hareketi olan görünümde) duraklatma düğmesi.
   * Sayfanın ortak katmanı görünümle burada buluşur: vurgunun adı formül bölümündeki düğmelerle
   * aynı tanımdan gelir, görev satırını laboratuvar verir, vurgu kalkınca odak laboratuvarın
   * tezgâhına döner. Her görünüm aynı parçayı kullanır ki bu davranış görünümden görünüme değişmesin.
   */
  interface Props {
    sim: SimDefinition;
    locked: boolean;
    /** Laboratuvarın kısa satırı; boşsa `hint` görünür */
    status: string;
    /** Görünümün kendi kullanım ipucu (sürükleme tutamacını anlatan cümle) */
    hint: Snippet;
    /** Yalnızca sürekli hareketi olan görünüm verir; verilmezse duraklatma düğmesi çıkmaz */
    motion?: { paused: boolean; pauseLabel: string; resumeLabel: string; ontoggle: () => void };
  }

  let { sim, locked, status, hint, motion }: Props = $props();

  let toolbar = $state<HTMLDivElement>();

  /** Sabitlenen terimin adı; formül bölümündeki vurgu düğmeleri de aynı tanımdan yazılır. */
  const pinnedLabel = $derived(sim.highlights.find((term) => term.kind === $simPinned)?.label);
  /** Vurgu düğmesi çizimin yanında: bir terim sabit ve simülasyon açık. */
  const pinned = $derived(pinnedLabel !== undefined && !locked);

  /** Sabit vurguyu tuvalin yanından kaldırır. */
  async function unpin(): Promise<void> {
    togglePin(null);
    // Düğme kendini kaldırır ve odak <body>'ye düşer; laboratuvarın tezgâhına (`data-sim-bench`,
    // ConceptLab) taşınır ki klavye kullanıcısı simülasyonun başında kalsın.
    await tick();
    if (document.activeElement === document.body) {
      toolbar?.closest<HTMLElement>('[data-sim-bench]')?.focus({ preventScroll: true });
    }
  }
</script>

<div class="toolbar" class:toolbar--pinned={pinned} bind:this={toolbar}>
  {#if pinned}
    <!-- Formülde sabitlenen vurgu çizimin geri kalanını soluklaştırır; formül ekranlarca aşağıdadır.
         Nedeni ve geri alma yolu çizimin yanında durur; kullanım ipucunun yerini alır. -->
    <button type="button" class="pin-chip" onclick={unpin}>
      Vurgu: {pinnedLabel}
      <span aria-hidden="true">✕</span><span class="sr-only">(vurguyu kaldır)</span>
    </button>
  {/if}
  {#if status}
    <!-- Görevin tam metni ve tamamlanma duyurusu görev listesindedir (orada canlı bölge de var);
         bu satır onların görünen kısa kopyasıdır, ekran okuyucuya ikinci kez okunmaz. -->
    <p class="small status" aria-hidden="true">{status}</p>
  {:else if !pinned}
    <p class="small muted">{@render hint()}</p>
  {/if}
  {#if motion}
    <button type="button" class="motion-toggle" onclick={motion.ontoggle}>
      {motion.paused ? motion.resumeLabel : motion.pauseLabel}
    </button>
  {/if}
</div>

<style>
  .toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem 1rem;
    /* Düğme boyu: vurgu düğmesi ipucunun yerini alırken satır büyüyüp altındaki içeriği yerinden
       oynatmasın. Görev satırı da varken düğme bir satır ekler; formül bölümünde terime dokunan
       parmağın altındaki yeri sayfa betiği korur (`pinFrom`, concept-page.ts). */
    min-height: 2.75rem;
  }

  .toolbar p {
    margin: 0;
  }

  .toolbar .status {
    font-weight: 600;
  }

  /* Vurgu düğmesi varken görev satırı kendi satırına iner: vurguyu açık bırakan öğrenci de
     hedefi ve "tamamlandı" iletisini çizimin yanında görür. Düğme, satır ve duraklatma düğmesi
     dar telefonda yan yana sığmaz; alt alta ise çizim ile iki kaydırıcı yine aynı ekrandadır.
     Izgara, satır kıran esnek kutu değil: orada vurgu düğmesi daralmaz, duraklatma düğmesini
     üçüncü bir satıra iterdi. */
  .toolbar--pinned {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
  }

  .toolbar--pinned .pin-chip {
    justify-self: start;
  }

  .toolbar--pinned .status {
    grid-row: 2;
    grid-column: 1 / -1;
  }

  .motion-toggle {
    flex: none;
    min-height: 2.75rem;
    padding: 0.35rem 0.9rem;
    border: 1px solid var(--border);
    border-radius: 999px;
    background: var(--surface-2);
    font-size: 0.92rem;
    font-weight: 600;
    cursor: pointer;
  }

  .motion-toggle:hover {
    border-color: var(--accent);
  }

  /* Duraklatma düğmesiyle aynı görünüm; ama daralabilir: dar ekranda yazısı kendi içinde kırılır. */
  .pin-chip {
    min-width: 0;
    min-height: 2.75rem;
    padding: 0.35rem 0.9rem;
    border: 1px solid var(--border);
    border-radius: 1.375rem;
    background: var(--surface-2);
    font-size: 0.92rem;
    font-weight: 600;
    /* İki satıra kırıldığında da yerini aldığı iki satırlık ipucuyla aynı boyda kalsın. */
    line-height: 1.25;
    text-align: start;
    cursor: pointer;
  }

  .pin-chip:hover {
    border-color: var(--accent);
  }
</style>
