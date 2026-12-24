<script lang="ts">
  import { onMount } from 'svelte';
  import type { SimViewProps } from '@/components/learn/types';
  import { symbols } from '@/components/ui/symbols.svelte';
  import { bodeSim, parseBodeParams } from '@/lib/sim/bode.sim';
  import { formatById } from '@/lib/sim/display';
  import { simParams } from '@/lib/sim/store';
  import { readTheme, type Theme } from '../shared/canvas';
  import { canvasPixelRatio, observeStageSize, watchPixelRatio } from '../shared/observe';
  import SettledStatus from '../shared/SettledStatus.svelte';
  import SimToolbar from '../shared/SimToolbar.svelte';
  import { computeLayout, type Layout } from './geometry';
  import { LEGEND, drawScene } from './renderer';
  import { readoutRows, sceneState, stageLabel, summaryText } from './text';
  import '../shared/sim-view.css';

  /**
   * Bode diyagramı: üstte merdiven biçiminde bir ölçekte genlik eğrisi, altında duvara gelen ve duvardan çıkan dalga
   * ile iki genlik çubuğu. Sahne durağandır: onu etkileyen bir şey değişince bir kez yeniden çizilir.
   */
  let { locked = false, status, children }: SimViewProps = $props();

  let container = $state<HTMLDivElement>();
  let canvas = $state<HTMLCanvasElement>();
  let size = $state({ width: 0, height: 0 });
  let pixelRatio = $state(1);
  let theme = $state.raw<Theme | null>(null);

  const params = $derived(parseBodeParams($simParams));
  const q = $derived(bodeSim.solve({ ...params }));
  const layout = $derived<Layout | null>(size.width > 0 ? computeLayout(size.width, size.height) : null);
  const rows = $derived(readoutRows(q, locked));
  const label = $derived(stageLabel(params, q, locked));
  const summary = $derived(summaryText(params, q, locked));
  /** Büyüklüğün metni, CSS dizgesi olarak (stil bloğundaki kaydırıcı değerleri) */
  const shown = (id: 'omega' | 'corner'): string => JSON.stringify(formatById(bodeSim, q, id));

  // Tek çizim yolu: bağımlılıklardan biri değişince kare eşzamanlı olarak yeniden çizilir.
  $effect(() => {
    if (!canvas || !layout || !theme) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const width = Math.round(layout.width * pixelRatio);
    const height = Math.round(layout.height * pixelRatio);
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    drawScene(ctx, layout, sceneState(params, q, locked), theme);
  });

  onMount(() => {
    const root = container;
    if (!root) return;
    theme = readTheme(document.documentElement);
    const stopResize = observeStageSize(root, (measured) => (size = measured));
    const listeners = new AbortController();
    const readPixelRatio = () => (pixelRatio = canvasPixelRatio());
    readPixelRatio();
    watchPixelRatio(readPixelRatio, listeners.signal);
    return () => {
      stopResize();
      listeners.abort();
    };
  });
</script>

<!-- Yerleşim sözleşmesinin öznitelikleri (`data-sim-*`): `SimViewProps` belgesinde. -->
<div class="view" data-sim-view style:--omega-text={shown('omega')} style:--corner-text={shown('corner')}>
  <div data-sim-pane>
    <div class="stage" data-sim-stage bind:this={container}>
      <!-- Tuval etkileşimli değildir; Svelte'in uyarısı burada yanlış alarmdır. -->
      <!-- svelte-ignore a11y_no_interactive_element_to_noninteractive_role -->
      <canvas
        bind:this={canvas}
        role="img"
        aria-label={label}
        style:width={size.width > 0 ? `${size.width}px` : undefined}
        style:height={size.height > 0 ? `${size.height}px` : undefined}
      ></canvas>
    </div>

    <SimToolbar sim={bodeSim} {locked} {status}>
      {#snippet hint()}
        Kaydırıcıları oynat; topu ve çıkış çubuğunu izle.
      {/snippet}
    </SimToolbar>

    <!-- Liste: ekran okuyucu girdileri tek cümle gibi art arda okumasın. -->
    <ul class="legend small muted" data-sim-key>
      {#each LEGEND as item (item.text)}
        <li><i class="swatch swatch--{item.swatch}"></i>{@render symbols(item.text)}</li>
      {/each}
    </ul>
  </div>

  {@render children?.()}

  <div class="readout" data-sim-readout>
    <table>
      <caption class="sr-only">Girişin frekansında çıkışın genliği, fazı ve duvarın zaman sabiti</caption>
      <tbody>
        {#each rows as row (row.id)}
          <tr><th scope="row">{@render symbols(`${row.label} `)}{#if row.symbol}<span class="symbol">{@render symbols(row.symbol)}</span>{/if}</th><td>{row.value}</td></tr>
        {/each}
      </tbody>
    </table>
  </div>

  <SettledStatus text={summary} />
</div>

<style>
  /* Ortak kurallar `shared/sim-view.css` içindedir; burada yalnızca bu görünüme özgü olanlar. */
  .swatch--output {
    background: var(--text);
  }

  .swatch--input {
    background: var(--c-mark);
  }

  .swatch--corner {
    background: var(--c-dynamic);
  }

  .swatch--wall {
    background: var(--c-loss);
  }

  /*
   * İki frekans kaydırıcısı logaritmiktir: parametre log₁₀ω'dır, kontroller de yanına onu yazar ("1,0"). Öğrenci
   * frekansın kendisini okumalı: o değer sıfır boyda kalır, yerinde ω ya da ωₖ görünür. Değer ekran okuyucuya zaten
   * gizlidir; ona frekansı tanımdaki `valueText` söyler.
   */
  .view :global(label[for$='-logOmega'] .value),
  .view :global(label[for$='-logCorner'] .value) {
    font-size: 0;
  }

  .view :global(label[for$='-logOmega'] .value)::after {
    content: var(--omega-text);
    font-size: 0.95rem;
  }

  .view :global(label[for$='-logCorner'] .value)::after {
    content: var(--corner-text);
    font-size: 0.95rem;
  }
</style>
