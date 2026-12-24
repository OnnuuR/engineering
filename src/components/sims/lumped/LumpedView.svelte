<script lang="ts">
  import { onMount } from 'svelte';
  import type { SimViewProps } from '@/components/learn/types';
  import { symbols } from '@/components/ui/symbols.svelte';
  import { SPHERES, lumpedSim, parseLumpedParams } from '@/lib/sim/lumped.sim';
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
   * Yan yana soğuyan üç küre kesiti. Sahne durağandır: onu etkileyen bir şey değişince bir kez yeniden çizilir. Kapı
   * kilitliyken küreler başlangıçtaki hâlleriyle çizilir; halka ve değer yoktur, tabloda yalnızca verilen k'ler yazar.
   */
  let { locked = false, status, children }: SimViewProps = $props();

  let container = $state<HTMLDivElement>();
  let canvas = $state<HTMLCanvasElement>();
  let size = $state({ width: 0, height: 0 });
  let pixelRatio = $state(1);
  let theme = $state.raw<Theme | null>(null);

  const params = $derived(parseLumpedParams($simParams));
  const q = $derived(lumpedSim.solve({ ...params }));
  const layout = $derived<Layout | null>(size.width > 0 ? computeLayout(size.width, size.height) : null);
  const scene = $derived(sceneState(params, q, locked));
  const label = $derived(stageLabel(params, q, locked));
  const summary = $derived(summaryText(params, q, locked));
  const rows = $derived(readoutRows(q, locked));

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
    drawScene(ctx, layout, scene, theme);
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
<div class="view" data-sim-view>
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

    <SimToolbar sim={lumpedSim} {locked} {status}>
      {#snippet hint()}
        Süreyi ilerlet, ortamı ve çapı değiştir; halkaları say.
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
      <caption class="sr-only">Üç kürenin iletim katsayısı, Biot sayısı, sıcaklıkları ve soğuma süresi</caption>
      <thead>
        <tr><td></td>{#each SPHERES as { id, name } (id)}<th scope="col">{name}</th>{/each}</tr>
      </thead>
      <tbody>
        {#each rows as row (row.id)}
          <tr><th scope="row">{@render symbols(row.label)}</th>{#each row.cells as cell, i (i)}<td>{cell}</td>{/each}</tr>
        {/each}
      </tbody>
    </table>
  </div>

  <SettledStatus text={summary} />
</div>

<style>
  /* Ortak kurallar `shared/sim-view.css` içindedir; burada yalnızca bu görünüme özgü olanlar. */

  /* Renk ölçeğinin iki ucu tuvaldekilerle aynıdır (`renderer.ts`, HEAT_SCALE; birim testi eşler). */
  .legend .swatch--heat {
    width: 2.4em;
    background: linear-gradient(90deg, #4a6fa5, #c2410c);
  }

  .swatch--ring {
    border: 2px solid var(--text);
    border-radius: 50%;
  }

  /* Satır başlığı uzundur: geniş sütunda da kırılır, sayılar sığar. */
  .readout tbody th {
    white-space: normal;
  }
</style>
