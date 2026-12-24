<script lang="ts">
  import { onMount } from 'svelte';
  import type { SimViewProps } from '@/components/learn/types';
  import { symbols } from '@/components/ui/symbols.svelte';
  import { buoyancySim, parseBuoyancyParams } from '@/lib/sim/buoyancy.sim';
  import { simParams } from '@/lib/sim/store';
  import { readTheme, type Theme } from '../shared/canvas';
  import { canvasPixelRatio, observeStageSize, watchPixelRatio } from '../shared/observe';
  import SettledStatus from '../shared/SettledStatus.svelte';
  import SimToolbar from '../shared/SimToolbar.svelte';
  import { computeLayout, sceneOf, type Layout } from './geometry';
  import { LEGEND, drawScene } from './renderer';
  import { CONSTANTS, readoutRows, sceneTexts, stageLabel, summaryText } from './text';
  import '../shared/sim-view.css';

  /**
   * Oyuncak sandaldan suya indirilen cisim: solda kap, sandal ve vinç, sağda cismin iki yerde batırdığı hacmi gösteren iki
   * ölçü kabı. Sahne durağandır; durum değişince bir kez yeniden çizilir. Kapı kilitliyken oklar, başlangıç çizgisi, taralı
   * hacimler ve ölçü kapları çizilmez.
   */
  let { locked = false, status, children }: SimViewProps = $props();

  let container = $state<HTMLDivElement>();
  let canvas = $state<HTMLCanvasElement>();
  let size = $state({ width: 0, height: 0 });
  let pixelRatio = $state(1);
  let theme = $state.raw<Theme | null>(null);

  const params = $derived(parseBuoyancyParams($simParams));
  const q = $derived(buoyancySim.solve({ ...params }));
  const scene = $derived(sceneOf(params, locked, sceneTexts(params, q)));
  const layout = $derived<Layout | null>(size.width > 0 ? computeLayout(size.width, size.height) : null);
  const label = $derived(stageLabel(params, q, locked));
  const summary = $derived(summaryText(params, q, locked));
  const rows = $derived(readoutRows(params, q, locked));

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

    <SimToolbar sim={buoyancySim} {locked} {status}>
      {#snippet hint()}
        Cismi suya indir, sonra yoğunluğunu ve hacmini değiştir.
      {/snippet}
    </SimToolbar>

    <ul class="legend small muted" data-sim-key>
      {#each LEGEND as item (item.text)}
        <li><i class="swatch swatch--{item.swatch}"></i>{@render symbols(item.text)}</li>
      {/each}
    </ul>
  </div>

  {@render children?.()}

  <div class="readout" data-sim-readout>
    <table>
      <caption class="sr-only">Cismin ağırlığı, batan hacim, kaldırma kuvveti ve suyun düzeyi</caption>
      <tbody>
        {#each rows as row (row.id)}
          <tr>
            <th scope="row">{@render symbols(`${row.label} `)}{#if row.symbol}<span class="symbol">{@render symbols(row.symbol)}</span>{/if}</th>
            <td>{row.value}</td>
          </tr>
        {/each}
      </tbody>
    </table>
    <p class="small muted">{@render symbols(CONSTANTS)}</p>
  </div>

  <SettledStatus text={summary} />
</div>

<style>
  /* Ortak kurallar `shared/sim-view.css` içindedir; burada yalnızca bu görünüme özgü olanlar. */
  .swatch--force {
    background: var(--c-static);
  }

  .swatch--weight {
    background: var(--text);
  }

  .swatch--hatch {
    background: repeating-linear-gradient(135deg, var(--c-static-pale) 0 2px, var(--c-static-deep) 2px 5px);
  }

  .swatch--start {
    background: repeating-linear-gradient(90deg, var(--warn) 0 4px, transparent 4px 6px);
  }

  .readout p {
    margin: 0.5rem 0 0;
  }

  /* Durum bir sayı değil sözdür: dar tabloda iki satıra kırılır. */
  tbody tr:last-child td {
    white-space: normal;
    font-weight: 600;
  }
</style>
