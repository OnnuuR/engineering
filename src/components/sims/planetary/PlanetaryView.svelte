<script lang="ts">
  import { onMount } from 'svelte';
  import type { SimViewProps } from '@/components/learn/types';
  import { symbols } from '@/components/ui/symbols.svelte';
  import { parsePlanetaryParams, planetarySim } from '@/lib/sim/planetary.sim';
  import { simParams } from '@/lib/sim/store';
  import { readTheme, type Theme } from '../shared/canvas';
  import { canvasPixelRatio, observeStageSize, watchPixelRatio } from '../shared/observe';
  import SettledStatus from '../shared/SettledStatus.svelte';
  import SimToolbar from '../shared/SimToolbar.svelte';
  import { computeLayout, type Layout } from './geometry';
  import { LEGEND, drawScene } from './renderer';
  import { READOUT_HEADS, ratioCell, ratioLine, readoutRows, stageLabel, summaryText } from './text';
  import '../shared/sim-view.css';

  /**
   * Planet dişli takımı. Sahne kendiliğinden oynamaz: hareketi girişin turu ilerletir (gösteri de onu oynatır). Durum
   * değişince bir kez yeniden çizilir; kapı kilitliyken izler, yaylar ve turlar çizilmez.
   */
  let { locked = false, status, children }: SimViewProps = $props();

  let container = $state<HTMLDivElement>();
  let canvas = $state<HTMLCanvasElement>();
  let size = $state({ width: 0, height: 0 });
  let pixelRatio = $state(1);
  let theme = $state.raw<Theme | null>(null);

  const params = $derived(parsePlanetaryParams($simParams));
  const q = $derived(planetarySim.solve({ ...params }));
  const layout = $derived<Layout | null>(size.width > 0 ? computeLayout(size.width, size.height) : null);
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

    <SimToolbar sim={planetarySim} {locked} {status}>
      {#snippet hint()}
        Girişin turunu artır, planetin okunu izle; sonra başka bir üyeyi tut.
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
      <caption class="sr-only">Üyelerin turu: kolla, kola göre ve ikisinin toplamı</caption>
      <thead>
        <tr>
          <th scope="col">Tur</th>
          {#each READOUT_HEADS as head (head)}<th scope="col">{head}</th>{/each}
        </tr>
      </thead>
      <tbody>
        {#each rows as row (row.id)}
          <tr>
            <th scope="row">{@render symbols(row.label)}</th>
            {#each row.cells as cell, i (i)}<td>{cell}</td>{/each}
          </tr>
        {/each}
        <tr>
          <th scope="row">Çevrim oranı <span class="symbol">i</span></th>
          <td colspan="3">{ratioCell(q, locked)}</td>
        </tr>
      </tbody>
    </table>
    <p class="small muted">{ratioLine(params, q, locked)}</p>
  </div>

  <SettledStatus text={summary} />
</div>

<style>
  /* Ortak kurallar `shared/sim-view.css` içindedir; burada yalnızca bu görünüme özgü olanlar. */
  .swatch--arrow {
    background: var(--text);
  }

  .swatch--arm {
    background: var(--c-elevation);
  }

  .swatch--relative {
    background: var(--c-mark);
  }

  .swatch--sun {
    background: var(--c-dynamic);
  }

  .swatch--planet {
    background: var(--c-static);
  }

  .swatch--ring {
    background: var(--muted);
  }

  .swatch--held {
    background: repeating-linear-gradient(135deg, var(--text) 0 2px, transparent 2px 5px);
  }

  .readout p {
    margin: 0.5rem 0 0;
  }

  thead th:first-child {
    text-align: left;
  }
</style>
