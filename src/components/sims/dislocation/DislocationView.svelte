<script lang="ts">
  import { onMount } from 'svelte';
  import type { SimViewProps } from '@/components/learn/types';
  import { symbols } from '@/components/ui/symbols.svelte';
  import { dislocationSim, parseDislocationParams } from '@/lib/sim/dislocation.sim';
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
   * Kayma düzlemi tepeden: orman, ip ve iki çubuk. Parametreleri yalnızca kaydırıcılar değiştirir. Sahne durağandır; yalnızca
   * duran ip kurtulduğu anda pencereyi bir kez baştan başa geçer. Hareket azaltılmışsa kare doğrudan son hâline geçer. Kapı
   * kilitliyken açılışın ormanı ve ipi çizilir; çubuklar ve değerler çizilmez.
   */
  let { locked = false, reducedMotion = false, status, children }: SimViewProps = $props();

  /** İpin pencereyi geçme süresi [ms] */
  const SWEEP_MS = 1300;

  let container = $state<HTMLDivElement>();
  let canvas = $state<HTMLCanvasElement>();
  let size = $state({ width: 0, height: 0 });
  let pixelRatio = $state(1);
  let theme = $state.raw<Theme | null>(null);
  /** Geçen ipin yolu: 0 alt kenar, 1 üst kenar */
  let sweep = $state(1);

  const params = $derived(parseDislocationParams($simParams));
  const q = $derived(dislocationSim.solve({ ...params }));
  const passes = $derived(q.passes === true);
  const layout = $derived<Layout | null>(size.width > 0 ? computeLayout(size.width, size.height) : null);
  const label = $derived(stageLabel(params, q, locked));
  const summary = $derived(summaryText(params, q, locked));
  const rows = $derived(readoutRows(q, locked));

  // Yalnızca ipin durup geçmesine bakılır: geçerken kaydırıcı oynamayı sürdürürse yol baştan başlamaz.
  let before: boolean | undefined;
  $effect(() => {
    const freed = passes && before === false;
    before = passes;
    sweep = 1;
    if (!freed || locked || reducedMotion) return;
    const start = performance.now();
    let frame = 0;
    const step = (now: number): void => {
      // Durum burada yalnızca yazılır: okunsaydı etki ona bağlanır ve ilk karede kendini iptal ederdi.
      const progress = Math.min(1, Math.max(0, (now - start) / SWEEP_MS));
      sweep = progress;
      if (progress < 1) frame = requestAnimationFrame(step);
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
    drawScene(ctx, layout, sceneState(params, q, locked, sweep), theme);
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

    <SimToolbar sim={dislocationSim} {locked} {status}>
      {#snippet hint()}
        Ormanı seyrelt ya da gerilmeyi artır: ip ne zaman kurtulur?
      {/snippet}
    </SimToolbar>

    <!-- Liste: ekran okuyucu girdileri tek cümle gibi art arda okumasın. -->
    <ul class="legend small muted" data-sim-key>
      {#each LEGEND as item (item.swatch)}
        <li><i class="swatch swatch--{item.swatch}"></i>{@render symbols(item.text)}</li>
      {/each}
    </ul>
  </div>

  {@render children?.()}

  <div class="readout" data-sim-readout>
    <table>
      <caption class="sr-only">Akma dayanımı, ipin durumu, ağaç aralığı ve kusursuz kristale oran</caption>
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
  .swatch--rope,
  .swatch--trace {
    width: 1.4em;
    height: 0.25em;
    vertical-align: 0.25em;
    background: var(--c-mark);
  }

  .swatch--trace {
    height: 1.5px;
    background: color-mix(in srgb, var(--c-mark) 40%, transparent);
  }

  .swatch--slip {
    background: color-mix(in srgb, var(--c-mark) 24%, transparent);
  }

  .swatch--tree {
    border-radius: 50%;
    background: var(--c-loss);
  }

  .swatch--stress {
    background: var(--c-dynamic);
  }

  .swatch--strength {
    background: var(--c-elevation);
  }
</style>
