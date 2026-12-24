<script lang="ts">
  import { onMount } from 'svelte';
  import type { SimViewProps } from '@/components/learn/types';
  import { symbols } from '@/components/ui/symbols.svelte';
  import { cycleAt } from '@/lib/physics/carnot';
  import { carnotSim, parseCarnotParams } from '@/lib/sim/carnot.sim';
  import { simParams } from '@/lib/sim/store';
  import { readTheme, type Theme } from '../shared/canvas';
  import { canvasPixelRatio, observeStageSize, watchPixelRatio } from '../shared/observe';
  import SettledStatus from '../shared/SettledStatus.svelte';
  import SimToolbar from '../shared/SimToolbar.svelte';
  import { STEP_SECONDS, STILL_PROGRESS, computeLayout, type Layout } from './geometry';
  import { LEGEND, drawScene } from './renderer';
  import { readoutRows, sceneState, stageLabel, summaryText } from './text';
  import '../shared/sim-view.css';

  /**
   * Carnot çevrimi: piston-silindir ve T-S diyagramı aynı anda, aynı durumdan çizilir. Çevrimin yeri zamanla
   * ilerler; kaydırıcı onu sıfırlamaz. Hareket azaltılmışsa ya da kapı kilitliyse durağan kare
   * (`STILL_PROGRESS`) çizilir; ekranda olmayan tuval çizilmez.
   */
  let { locked = false, reducedMotion = false, status, children }: SimViewProps = $props();

  let container = $state<HTMLDivElement>();
  let canvas = $state<HTMLCanvasElement>();
  let size = $state({ width: 0, height: 0 });
  let theme = $state.raw<Theme | null>(null);
  let paused = $state(false);

  const params = $derived(parseCarnotParams($simParams));
  const q = $derived(carnotSim.solve({ ...params }));
  const layout = $derived<Layout | null>(size.width > 0 ? computeLayout(size.width, size.height) : null);
  const rows = $derived(readoutRows(q, locked));
  const label = $derived(stageLabel(q, locked));
  const summary = $derived(summaryText(q, locked));
  const animate = $derived(!locked && !reducedMotion && !paused);
  const motion = $derived(
    locked || reducedMotion ? undefined : { paused, pauseLabel: 'Hareketi durdur', resumeLabel: 'Hareketi oynat', ontoggle: () => (paused = !paused) },
  );

  let progress = STILL_PROGRESS;
  let dirty = true;
  let visible = true;
  let wake: () => void = () => {};

  $effect(() => {
    void [layout, params, q, animate, theme, locked, reducedMotion];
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
      if (!layout || !theme || !visible || document.hidden) return;
      if (animate) progress = (progress + dt / STEP_SECONDS) % 4;
      if (animate || dirty) {
        const dpr = canvasPixelRatio();
        const w = Math.round(layout.width * dpr);
        const h = Math.round(layout.height * dpr);
        if (surface.width !== w || surface.height !== h) {
          surface.width = w;
          surface.height = h;
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const state = cycleAt(params, locked || reducedMotion ? STILL_PROGRESS : progress);
        drawScene(ctx, layout, sceneState(params, q, state.step, locked, layout.compact), state, theme);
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

    <SimToolbar sim={carnotSim} {locked} {status} {motion}>
      {#snippet hint()}
        Soğuk kaynağı kaydır, alttaki şeridi izle.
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
      <caption class="sr-only">Çevrimin enerjileri, sıcaklıkları ve entropi değişimi</caption>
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
  .swatch--in {
    background: var(--c-dynamic);
  }

  .swatch--work {
    background: var(--c-elevation);
  }

  .swatch--out {
    background: var(--c-static);
  }
</style>
