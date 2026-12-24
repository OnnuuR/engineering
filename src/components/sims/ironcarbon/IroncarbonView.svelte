<script lang="ts">
  import { onMount } from 'svelte';
  import type { SimViewProps } from '@/components/learn/types';
  import { symbols } from '@/components/ui/symbols.svelte';
  import { parseIroncarbonParams, ironcarbonSim } from '@/lib/sim/ironcarbon.sim';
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
   * Demir-karbon diyagramı, tahterevalli olarak büyütülmüş bağ çizgisi ve şematik mikroyapı. Sahne durağandır: onu
   * etkileyen bir şey değişince bir kez yeniden çizilir. Kapı kilitliyken nokta, kollar, mikroyapının payları ve
   * değerler çizilmez, tabloda yazılmaz.
   */
  let { locked = false, status, children }: SimViewProps = $props();

  let container = $state<HTMLDivElement>();
  let canvas = $state<HTMLCanvasElement>();
  let size = $state({ width: 0, height: 0 });
  let pixelRatio = $state(1);
  let theme = $state.raw<Theme | null>(null);

  const params = $derived(parseIroncarbonParams($simParams));
  const q = $derived(ironcarbonSim.solve({ ...params }));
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

    <SimToolbar sim={ironcarbonSim} {locked} {status}>
      {#snippet hint()}
        Kaydırıcıları oynat, dayanağın yerini izle.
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
      <caption class="sr-only">Kararlı fazlar, bağ çizgisinin uçları, fazların ve perlitin payları</caption>
      <tbody>
        {#each rows as row (row.id)}
          <tr><th scope="row">{@render symbols(`${row.label} `)}<span class="symbol">{@render symbols(row.symbol)}</span></th><td>{row.value}</td></tr>
        {/each}
      </tbody>
    </table>
  </div>

  <SettledStatus text={summary} />
</div>

<style>
  /* Ortak kurallar `shared/sim-view.css` içindedir; burada yalnızca bu görünüme özgü olanlar. */
  .swatch--ferrite {
    background: var(--c-static);
  }

  .swatch--austenite {
    background: var(--c-dynamic);
  }

  .swatch--cementite {
    background: var(--text);
  }

  .swatch--pearlite {
    background: repeating-linear-gradient(90deg, var(--c-static) 0 3px, var(--text) 3px 4px);
  }

  .swatch--arm {
    height: 4px;
    background: linear-gradient(90deg, var(--c-dynamic) 50%, var(--c-static) 50%);
  }

  /* Sağı gösteren ok ucu */
  .swatch--arrow {
    background: conic-gradient(from 243deg at 100% 50%, var(--text) 54deg, transparent 0);
  }

  /* Taneyi saran halka: ferrit ya da sementit */
  .swatch--first {
    background:
      radial-gradient(circle closest-side, var(--surface) 50%, transparent 60%),
      linear-gradient(90deg, var(--c-static) 50%, var(--text) 50%);
  }
</style>
