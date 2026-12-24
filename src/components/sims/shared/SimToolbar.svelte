<script lang="ts">
  import { tick, type Snippet } from 'svelte';
  import type { StatusLine } from '@/components/learn/types';
  import { symbols } from '@/components/ui/symbols.svelte';
  import { simPinned, togglePin } from '@/lib/sim/store';
  import type { SimDefinition } from '@/lib/sim/types';
  import { symbolText } from '@/lib/symbols';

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
    /** Laboratuvarın kısa satırı; yoksa `hint` görünür */
    status: StatusLine | undefined;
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

<div class="toolbar" class:toolbar--pinned={pinned} bind:this={toolbar} data-sim-toolbar>
  {#if pinned}
    <!-- Formülde sabitlenen vurgu çizimin geri kalanını soluklaştırır; formül ekranlarca aşağıdadır.
         Nedeni ve geri alma yolu çizimin yanında durur; kullanım ipucunun yerini alır. -->
    <button type="button" class="pin-chip" onclick={unpin}>
      Vurgu: {@render symbols(pinnedLabel!)}
      <span aria-hidden="true">✕</span><span class="sr-only">(vurguyu kaldır)</span>
    </button>
  {/if}
  {#if status}
    <!-- Satır görev listesine giden bir düğmedir: liste telefonda çizimden ekranlarca aşağıdadır,
         satır da yalnızca kısa hedefi söyler. Tamamlanma duyurusu listenin canlı bölgesindedir;
         düğmenin adı odaklanınca okunur, değiştikçe duyurulmaz. Görünen ok eylemi yalnızca gören
         kullanıcıya söyler; ad, görünen metinle başlar ve eylemle biter ("…, göreve git"). -->
    <button type="button" class="small status" aria-label="{symbolText(status.text)}, {status.action}" onclick={status.show}>
      {@render symbols(status.text)}
    </button>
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
  /*
   * Satır kırılabilir: büyütülmüş yazıda duraklatma düğmesi metnin yanına sığmaz ve sayfayı yana
   * taşırıyordu; şimdi kendi satırına iner. Metin (ipucu ya da görev satırı) sıfırdan esner: satıra
   * sığıp sığmadığı en uzun sözcüğüyle ölçülür, düğme yalnızca o da sığmazsa alt satıra iner.
   * Varsayılan yazıda düğme eskisi gibi metnin yanında kalır.
   */
  .toolbar {
    display: flex;
    flex-wrap: wrap;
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

  .toolbar p,
  .toolbar .status {
    flex: 1 1 0;
  }

  /* Bağlantı gibi görünen düğme: satırın yerini ve boyunu ipucu satırıyla paylaşır. */
  .toolbar .status {
    min-height: 2.75rem;
    padding: 0;
    border: 0;
    background: none;
    font-weight: 600;
    text-align: start;
    text-decoration: underline;
    text-decoration-color: var(--muted);
    text-underline-offset: 0.2em;
    cursor: pointer;
  }

  .toolbar .status:hover {
    text-decoration-color: currentColor;
  }

  /* Ok yalnızca görünür: erişilebilir adda (boş seçenek metni) ve metin içeriğinde yer almaz. */
  .toolbar .status::after {
    content: ' ↓' / '';
    color: var(--accent);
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

  /* Kendi satırında da satırdan genişse daralır; yazısı sözcük arasından kırılır. */
  .motion-toggle {
    flex: 0 1 auto;
    min-width: 0;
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
