<script lang="ts">
  import { onMount } from 'svelte';
  import type { SimViewProps } from '@/components/learn/types';
  import { symbols } from '@/components/ui/symbols.svelte';
  import { parseSpringbackParams, springbackSim } from '@/lib/sim/springback.sim';
  import { simParams } from '@/lib/sim/store';
  import { SHEETS } from '@/lib/physics/springback';
  import { readTheme, type Theme } from '../shared/canvas';
  import { canvasPixelRatio, observeStageSize, watchPixelRatio } from '../shared/observe';
  import SettledStatus from '../shared/SettledStatus.svelte';
  import SimToolbar from '../shared/SimToolbar.svelte';
  import { computeLayout, type Layout } from './geometry';
  import { LEGEND, drawScene } from './renderer';
  import { SHEET_HEADS, readoutRows, sceneState, stageLabel, summaryText } from './text';
  import '../shared/sim-view.css';

  /**
   * Tek kalıp, üç açı: aynı kalıpta bükülen üç sac yük kalkınca iletkide üç ayrı açıya döner. Sahne durağandır: onu
   * etkileyen bir şey değişince bir kez yeniden çizilir. Kapı kilitliyken üç sac kalıpta, üst üste çizilir; tablo boştur.
   */
  let { locked = false, status, children }: SimViewProps = $props();

  let container = $state<HTMLDivElement>();
  let canvas = $state<HTMLCanvasElement>();
  let size = $state({ width: 0, height: 0 });
  let pixelRatio = $state(1);
  let theme = $state.raw<Theme | null>(null);

  const params = $derived(parseSpringbackParams($simParams));
  const q = $derived(springbackSim.solve({ ...params }));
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

    <SimToolbar sim={springbackSim} {locked} {status}>
      {#snippet hint()}
        Yükü bırak: üç kolun iletkide döndüğü açıyı izle.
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
      <caption class="sr-only">Üç sacın malzemesi, bükme yarıçapı, bükme açısı ve geri yaylanması</caption>
      <thead>
        <tr>
          <th scope="col"><span class="sr-only">Büyüklük</span></th>
          {#each SHEETS as sheet, i (sheet)}<th scope="col"><i class="swatch swatch--{sheet}"></i>{SHEET_HEADS[i]}</th>{/each}
        </tr>
      </thead>
      <tbody>
        {#each rows as row (row.id)}
          <tr>
            <th scope="row">{@render symbols(`${row.label} `)}<span class="symbol">{@render symbols(row.symbol)}</span></th>
            {#each row.cells as cell, i (i)}<td>{cell}</td>{/each}
          </tr>
        {/each}
      </tbody>
    </table>
  </div>

  <SettledStatus text={summary} />
</div>

<style>
  /* Ortak kurallar `shared/sim-view.css` içindedir; burada yalnızca bu görünüme özgü olanlar. */
  .swatch--steel {
    background: var(--c-static);
  }

  .swatch--strong {
    background: var(--c-mark);
  }

  .swatch--aluminium {
    background: var(--c-dynamic);
  }

  /* Üst üste duran üç sac: çizimdeki gibi üç renk sırayla */
  .legend .swatch--stack {
    width: 1.8em;
    height: 0.35em;
    border-radius: 0;
    background: linear-gradient(90deg, var(--c-static) 33.3%, var(--c-mark) 33.3% 66.6%, var(--c-dynamic) 66.6%);
    vertical-align: 0.25em;
  }

  .legend .swatch--die {
    width: 1.8em;
    height: 0;
    border-top: 2px dashed var(--text);
    border-radius: 0;
    vertical-align: 0.3em;
  }

  /* Sütunun rengi: adın üstünde, çizimdeki kol gibi kısa bir çizgi */
  .readout .swatch {
    display: block;
    width: 1.6em;
    height: 0.3em;
    margin: 0 0 0.35em auto;
  }

  /* Üç sayı sütunu dar kutuya sığsın diye başlıklar kırılır. */
  .readout th {
    white-space: normal;
  }

  .readout thead th {
    vertical-align: bottom;
    line-height: 1.25;
  }

  /* Dar telefon: sütunların en dar hâlini başlıklardaki en uzun sözcükler belirler. */
  @container (max-width: 20.375rem) {
    .readout thead th {
      font-size: 0.72rem;
    }

    .readout th,
    .readout td {
      padding-inline: 0.15rem;
    }
  }

  /* 320 px */
  @container (max-width: 17rem) {
    .readout table {
      font-size: 0.74rem;
    }
  }
</style>
