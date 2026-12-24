<script lang="ts">
  import { onMount } from 'svelte';
  import type { SimViewProps } from '@/components/learn/types';
  import { symbols } from '@/components/ui/symbols.svelte';
  import { freevibSim, parseFreevibParams } from '@/lib/sim/freevib.sim';
  import { simParams } from '@/lib/sim/store';
  import { readTheme, type Theme } from '../shared/canvas';
  import { canvasPixelRatio, observeStageSize, watchPixelRatio } from '../shared/observe';
  import SettledStatus from '../shared/SettledStatus.svelte';
  import SimToolbar from '../shared/SimToolbar.svelte';
  import { computeLayout, momentAt, sceneOf, type Layout } from './geometry';
  import { sceneLabels } from './labels';
  import { timeAt } from './loop';
  import { LEGEND, drawScene } from './renderer';
  import { readoutRows, sceneTexts, stageLabel, summaryText } from './text';
  import '../shared/sim-view.css';

  /**
   * Serbest titreşim: aynı tavana asılı iki özdeş kütle-yay ve ortak zaman eksenindeki eğrileri. Eğriler ayar
   * değişince hemen yeniden çizilir; kütleler çekildikleri yere döner, bir süre tutulur ve birlikte bırakılır
   * (`loop.ts`). Hareket azaltılmışsa kütleler çekili durur (t = 0). Ekranda olmayan tuval çizilmez.
   */
  let { locked = false, reducedMotion = false, status, children }: SimViewProps = $props();

  let container = $state<HTMLDivElement>();
  let canvas = $state<HTMLCanvasElement>();
  let size = $state({ width: 0, height: 0 });
  let theme = $state.raw<Theme | null>(null);
  let paused = $state(false);

  const params = $derived(parseFreevibParams($simParams));
  const q = $derived(freevibSim.solve({ ...params }));
  const layout = $derived<Layout | null>(size.width > 0 ? computeLayout(size.width, size.height) : null);
  const scene = $derived(layout ? sceneOf(layout, params) : null);
  const rows = $derived(readoutRows(q, locked));
  const label = $derived(stageLabel(q, locked));
  const summary = $derived(summaryText(q, locked));
  const animate = $derived(!locked && !reducedMotion && !paused);
  const motion = $derived(
    locked || reducedMotion ? undefined : { paused, pauseLabel: 'Hareketi durdur', resumeLabel: 'Hareketi oynat', ontoggle: () => (paused = !paused) },
  );

  /** Döngünün başından beri geçen süre [s] */
  let elapsed = 0;
  let dirty = true;
  let visible = true;
  let wake: () => void = () => {};

  $effect(() => {
    void params;
    elapsed = 0;
  });
  $effect(() => {
    void [scene, animate, theme, locked, reducedMotion];
    dirty = true;
    wake();
  });

  onMount(() => {
    const root = container;
    const surface = canvas;
    const ctx = surface?.getContext('2d');
    if (!root || !surface || !ctx) return;
    theme = readTheme(document.documentElement);

    let frame = 0;
    let last = 0;
    const tick = (now: number) => {
      frame = 0;
      const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
      last = now;
      if (!layout || !scene || !theme || !visible || document.hidden) return;
      if (animate) elapsed += dt;
      if (animate || dirty) {
        const dpr = canvasPixelRatio();
        const w = Math.round(layout.width * dpr);
        const h = Math.round(layout.height * dpr);
        if (surface.width !== w || surface.height !== h) {
          surface.width = w;
          surface.height = h;
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const moment = momentAt(params, locked || reducedMotion ? 0 : timeAt(elapsed));
        const labels = sceneLabels(layout, scene, moment, sceneTexts(q, locked, !reducedMotion));
        drawScene(ctx, layout, { labels, scene, moment, locked }, theme);
        dirty = false;
      }
      if (animate) frame = requestAnimationFrame(tick);
    };
    wake = () => {
      if (frame !== 0) return;
      last = performance.now();
      frame = requestAnimationFrame(tick);
    };

    const stopResize = observeStageSize(root, (measured) => (size = measured));
    const intersection = new IntersectionObserver((entries) => {
      visible = entries.at(-1)?.isIntersecting ?? true;
      if (visible) wake();
    });
    intersection.observe(root);
    const listeners = new AbortController();
    document.addEventListener('visibilitychange', () => !document.hidden && wake(), { signal: listeners.signal });
    watchPixelRatio(() => {
      dirty = true;
      wake();
    }, listeners.signal);
    wake();
    return () => {
      wake = () => {};
      cancelAnimationFrame(frame);
      stopResize();
      intersection.disconnect();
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

    <SimToolbar sim={freevibSim} {locked} {status} {motion}>
      {#snippet hint()}
        Genliği, kütleyi ve yayı kaydırıcılarla değiştir.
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
      <caption class="sr-only">İki kütlenin salınımı</caption>
      <thead>
        <tr>
          <th scope="col"><span class="sr-only">Büyüklük</span></th>
          <th scope="col">1. kütle</th>
          <th scope="col">2. kütle</th>
        </tr>
      </thead>
      <tbody>
        {#each rows as row (row.id)}
          <tr>
            <th scope="row">{@render symbols(`${row.label} `)}{#if row.symbol}<span class="symbol">{@render symbols(row.symbol)}</span>{/if}</th>
            {#each row.values as value, i (i)}
              <td colspan={row.values.length === 1 ? 2 : undefined}>{value}</td>
            {/each}
          </tr>
        {/each}
      </tbody>
    </table>
  </div>

  <SettledStatus text={summary} />
</div>

<style>
  /* Ortak kurallar `shared/sim-view.css` içindedir; burada yalnızca bu görünüme özgü olanlar. */
  .swatch--first {
    background: var(--c-static);
  }

  .swatch--second {
    background: var(--c-dynamic);
  }

  .swatch--node {
    border-radius: 50%;
    background: var(--text);
  }

  .swatch--ruler {
    background: var(--c-elevation);
  }

  /* İki kütlenin ortak değeri iki sütunun ortasında durur. */
  td[colspan] {
    text-align: center;
  }
</style>
