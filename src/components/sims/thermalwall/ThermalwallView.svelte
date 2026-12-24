<script lang="ts">
  import { onMount } from 'svelte';
  import type { SimViewProps } from '@/components/learn/types';
  import { symbols } from '@/components/ui/symbols.svelte';
  import { thermalwallSim } from '@/lib/sim/thermalwall.sim';
  import { simParams } from '@/lib/sim/store';
  import { readTheme, type Theme } from '../shared/canvas';
  import { canvasPixelRatio, observeStageSize, watchPixelRatio } from '../shared/observe';
  import SettledStatus from '../shared/SettledStatus.svelte';
  import SimToolbar from '../shared/SimToolbar.svelte';
  import { computeLayout, type Layout } from './geometry';
  import { LEGEND, drawScene } from './renderer';
  import { layerRows, readoutRows, stageLabel, summaryText } from './text';
  import '../shared/sim-view.css';

  /**
   * Duvar kesiti ve direnç zinciri. Durumu paylaşılan depodan okur; parametreyi yalnızca kontroller
   * değiştirir. Sahne durağandır: onu etkileyen bir şey değişince bir kez yeniden çizilir.
   */
  let { locked = false, status, children }: SimViewProps = $props();

  let container = $state<HTMLDivElement>();
  let canvas = $state<HTMLCanvasElement>();
  let size = $state({ width: 0, height: 0 });
  let pixelRatio = $state(1);
  let theme = $state.raw<Theme | null>(null);

  const q = $derived(thermalwallSim.solve($simParams));
  const layout = $derived<Layout | null>(size.width > 0 ? computeLayout(size.width, size.height) : null);
  const label = $derived(stageLabel(q, locked));
  const summary = $derived(summaryText(q, locked));
  const rows = $derived(readoutRows(q, locked));
  const layers = $derived(layerRows(q, locked));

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
    drawScene(ctx, layout, q, locked, theme);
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

    <SimToolbar sim={thermalwallSim} {locked} {status}>
      {#snippet hint()}
        Kalınlıkları kaydırıcılarla değiştir; kesiti ve zinciri karşılaştır.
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
      <caption class="sr-only">Isı akısı ve iç yüzey sıcaklığı</caption>
      <tbody>
        {#each rows as row (row.id)}
          <tr><th scope="row">{@render symbols(`${row.label} `)}{#if row.symbol}<span class="symbol">{@render symbols(row.symbol)}</span>{/if}</th><td>{row.value}</td></tr>
        {/each}
      </tbody>
    </table>
    <table class="layers">
      <caption class="sr-only">Katmanların direnci ve sıcaklık düşüşü</caption>
      <thead>
        <tr><th scope="col">Katman</th><th scope="col">R (m²·K/W)</th><th scope="col">Düşüş (°C)</th></tr>
      </thead>
      <tbody>
        {#each layers as row (row.id)}
          <tr><th scope="row">{@render symbols(row.label)}</th><td>{row.resistance}</td><td>{row.drop}</td></tr>
        {/each}
      </tbody>
    </table>
  </div>

  <SettledStatus text={summary} />
</div>

<style>
  /* Ortak kurallar `shared/sim-view.css` içindedir; burada yalnızca bu görünüme özgü olanlar. */
  .swatch--temperature {
    background: var(--c-mark);
  }

  .swatch--heat {
    background: var(--c-dynamic);
  }

  .swatch--brick {
    background: var(--c-loss);
  }

  .swatch--ins {
    background: var(--c-elevation);
  }

  .swatch--film {
    background: var(--c-static);
  }

  .layers {
    margin-top: 0.6rem;
  }

  .layers thead th:first-child {
    text-align: left;
  }

  .layers tr:last-child :is(th, td) {
    font-weight: 700;
  }
</style>
