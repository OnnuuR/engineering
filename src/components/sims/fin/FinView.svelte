<script lang="ts">
  import { onMount } from 'svelte';
  import type { SimViewProps } from '@/components/learn/types';
  import { symbols } from '@/components/ui/symbols.svelte';
  import { finSim, parseFinParams, type FinParams } from '@/lib/sim/fin.sim';
  import { simParams } from '@/lib/sim/store';
  import { readTheme, type Theme } from '../shared/canvas';
  import { canvasPixelRatio, observeStageSize, watchPixelRatio } from '../shared/observe';
  import SettledStatus from '../shared/SettledStatus.svelte';
  import SimToolbar from '../shared/SimToolbar.svelte';
  import { computeLayout, type Layout } from './geometry';
  import { MOTION_MS, momentOf, type Recut } from './motion';
  import { drawScene } from './renderer';
  import { FIXED, LEGEND, readoutRows, stageLabel, summaryText } from './text';
  import '../shared/sim-view.css';

  /**
   * Sıcak duvardan uzanan kanatçıklar. Sahne durağandır; yalnızca parça sayısı değişince kesilen parçalar yeni yerlerine
   * kayar ve ısınır (`motion.ts`). Hareket azaltılmışsa kare doğrudan son hâline geçer. Kapı kilitliyken sıcaklık, ok,
   * cetvel, çubuk ve değer çizilmez.
   */
  let { locked = false, reducedMotion = false, status, children }: SimViewProps = $props();

  let container = $state<HTMLDivElement>();
  let canvas = $state<HTMLCanvasElement>();
  let size = $state({ width: 0, height: 0 });
  let pixelRatio = $state(1);
  let theme = $state.raw<Theme | null>(null);
  /** Süren kesme; durağan karede yok */
  let recut = $state.raw<Recut | null>(null);

  const params = $derived(parseFinParams($simParams));
  const q = $derived(finSim.solve({ ...params }));
  const layout = $derived<Layout | null>(size.width > 0 ? computeLayout(size.width, size.height) : null);
  const label = $derived(stageLabel(params, q, locked));
  const summary = $derived(summaryText(params, q, locked));
  const rows = $derived(readoutRows(q, locked));

  // Yalnızca değerlere bakılır: gösteri aynı parça sayısını her karede yeniden yazar, kayma bununla kesilmez.
  const pieces = $derived(params.pieces);
  const rest = $derived([params.length, params.material, params.h].join());
  let last: { pieces: FinParams['pieces']; rest: string } | undefined;
  $effect(() => {
    const previous = last;
    last = { pieces, rest };
    recut = null;
    if (!previous || previous.pieces === pieces || previous.rest !== rest || locked || reducedMotion) return;
    const start = performance.now();
    let frame = 0;
    const step = (now: number): void => {
      // Durum burada yalnızca yazılır: okunsaydı etki ona bağlanır ve ilk karede kendini iptal ederdi.
      const progress = Math.max(0, (now - start) / MOTION_MS);
      const running = progress < 1;
      recut = running ? { before: previous.pieces, progress } : null;
      if (running) frame = requestAnimationFrame(step);
    };
    step(start);
    return () => cancelAnimationFrame(frame);
  });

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
    drawScene(ctx, layout, { params, q, locked, moment: momentOf(layout, params, recut) }, theme);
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

    <SimToolbar sim={finSim} {locked} {status}>
      {#snippet hint()}
        Parça sayısını ve boyu değiştir; uçların rengini ve oklarını izle.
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
      <caption class="sr-only">Atılan ısı, uç sıcaklığı, verim ve boylar</caption>
      <tbody>
        {#each rows as row (row.id)}
          <tr><th scope="row">{@render symbols(`${row.label} `)}{#if row.symbol}<span class="symbol">{@render symbols(row.symbol)}</span>{/if}</th><td>{row.value}</td></tr>
        {/each}
      </tbody>
    </table>
    <p class="small muted">{@render symbols(FIXED)}</p>
  </div>

  <SettledStatus text={summary} />
</div>

<style>
  /* Ortak kurallar `shared/sim-view.css` içindedir; burada yalnızca bu görünüme özgü olanlar. */
  .swatch--temperature {
    width: 1.8em;
    background: linear-gradient(90deg, var(--c-mark), var(--border));
  }

  .swatch--heat {
    background: var(--c-dynamic);
  }

  .swatch--frame {
    border: 1.5px solid var(--text);
  }

  .swatch--ruler {
    height: 0.35em;
    vertical-align: 0.2em;
    background: var(--text);
  }

  .swatch--ghost {
    width: 1.4em;
    border: 1px dashed var(--muted);
  }

  .readout p {
    margin: 0.6rem 0 0;
  }
</style>
