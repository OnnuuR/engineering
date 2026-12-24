<script lang="ts">
  import { onMount } from 'svelte';
  import type { SimViewProps } from '@/components/learn/types';
  import { symbols } from '@/components/ui/symbols.svelte';
  import { simParams } from '@/lib/sim/store';
  import { parseWorkParams, workenergySim } from '@/lib/sim/workenergy.sim';
  import { readTheme, type Theme } from '../shared/canvas';
  import { canvasPixelRatio, observeStageSize, watchPixelRatio } from '../shared/observe';
  import SettledStatus from '../shared/SettledStatus.svelte';
  import SimToolbar from '../shared/SimToolbar.svelte';
  import { computeLayout, type Layout } from './geometry';
  import { drawScene } from './renderer';
  import { LEGEND, SAME_POINT, forceLine, readoutHeads, readoutRows, stageLabel, summaryText } from './text';
  import '../shared/sim-view.css';

  /**
   * Aynı çizgide frene basan iki araba ve metre metre azalan enerjileri. Sahne kendiliğinden oynamaz: hareketi yol
   * kaydırıcısı (ve gösteri) ilerletir. Onu etkileyen bir şey değişince bir kez yeniden çizilir; kapı kilitliyken
   * enerji çubukları, sürat işaretleri ve değerler çizilmez.
   */
  let { locked = false, status, children }: SimViewProps = $props();

  let container = $state<HTMLDivElement>();
  let canvas = $state<HTMLCanvasElement>();
  let size = $state({ width: 0, height: 0 });
  let pixelRatio = $state(1);
  let theme = $state.raw<Theme | null>(null);

  const params = $derived(parseWorkParams($simParams));
  const q = $derived(workenergySim.solve({ ...params }));
  const layout = $derived<Layout | null>(size.width > 0 ? computeLayout(size.width, size.height) : null);
  const label = $derived(stageLabel(q, locked));
  const summary = $derived(summaryText(q, locked));
  const heads = $derived(readoutHeads(q));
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
    drawScene(ctx, layout, { params, q, locked }, theme);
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

    <SimToolbar sim={workenergySim} {locked} {status}>
      {#snippet hint()}
        Yolu (x) artır: iki araba aynı noktalardan geçer.
      {/snippet}
    </SimToolbar>

    <!-- Liste: ekran okuyucu girdileri tek cümle gibi art arda okumasın. -->
    <ul class="legend small muted" data-sim-key>
      {#each LEGEND as item (item.text)}
        <li><i class="swatch swatch--{item.swatch}"></i>{@render symbols(item.text)}</li>
      {/each}
      <li>{@render symbols(SAME_POINT)}</li>
    </ul>
  </div>

  {@render children?.()}

  <div class="readout" data-sim-readout>
    <table>
      <caption class="sr-only">İki arabanın sürati, enerjisi ve durma yolu</caption>
      <thead>
        <tr>
          <th scope="col"><span class="sr-only">Büyüklük</span></th>
          {#each heads as head, i (i)}<th scope="col">{head}</th>{/each}
        </tr>
      </thead>
      <tbody>
        {#each rows as row (row.id)}
          <tr>
            <th scope="row">{@render symbols(`${row.label} `)}{#if row.symbol}<span class="symbol">{@render symbols(row.symbol)}</span>{/if}</th>
            <td>{row.upper}</td>
            <td>{row.lower}</td>
          </tr>
        {/each}
      </tbody>
    </table>
    <p class="small muted">{forceLine(q)}</p>
  </div>

  <SettledStatus text={summary} />
</div>

<style>
  /* Ortak kurallar `shared/sim-view.css` içindedir; burada yalnızca bu görünüme özgü olanlar. */
  .swatch--energy {
    background: var(--c-dynamic);
  }

  .swatch--taken {
    background: var(--c-loss);
  }

  .swatch--speed {
    background: var(--text);
  }

  .swatch--obstacle {
    background: var(--bad);
  }

  .readout p {
    margin: 0.6rem 0 0;
  }

  /* Sütun adı ("Alttaki: 70 ile gelen") dar tabloda iki satıra iner. */
  thead th {
    white-space: normal;
    vertical-align: bottom;
  }
</style>
