<script lang="ts">
  import { onMount } from 'svelte';
  import type { SimViewProps } from '@/components/learn/types';
  import { symbols } from '@/components/ui/symbols.svelte';
  import { respond } from '@/lib/physics/pid';
  import { parsePidParams, pidSim } from '@/lib/sim/pid.sim';
  import { simParams } from '@/lib/sim/store';
  import { readTheme, type Theme } from '../shared/canvas';
  import { canvasPixelRatio, observeStageSize, watchPixelRatio } from '../shared/observe';
  import SettledStatus from '../shared/SettledStatus.svelte';
  import SimToolbar from '../shared/SimToolbar.svelte';
  import { computeLayout, curvesOf, momentAt, type Layout } from './geometry';
  import { sceneLabels } from './labels';
  import { afterChange, timeAt } from './loop';
  import { LEGEND, drawScene } from './renderer';
  import { UNSTABLE_TEXT, minutes, readoutRows, stageLabel, summaryText } from './text';
  import '../shared/sim-view.css';

  /**
   * PID: fırının basamak cevabı ve üç katkı. Eğriler kazanç değişince hemen yeniden çizilir; oynatma çizgisi
   * (`loop.ts`) yalnızca o andaki katkıları çubuklarla gösterir. Hareket azaltılmışsa çizgi son andadır.
   * Ekranda olmayan tuval çizilmez.
   */
  let { locked = false, reducedMotion = false, status, children }: SimViewProps = $props();

  let container = $state<HTMLDivElement>();
  let canvas = $state<HTMLCanvasElement>();
  let size = $state({ width: 0, height: 0 });
  let theme = $state.raw<Theme | null>(null);
  let paused = $state(false);

  const params = $derived(parsePidParams($simParams));
  const q = $derived(pidSim.solve({ ...params }));
  const response = $derived(respond(params));
  const layout = $derived<Layout | null>(size.width > 0 ? computeLayout(size.width, size.height) : null);
  const curves = $derived(layout ? curvesOf(layout, response) : null);
  const rows = $derived(readoutRows(q, locked));
  const label = $derived(stageLabel(q, locked));
  const summary = $derived(summaryText(q, locked));
  const animate = $derived(!locked && !reducedMotion && !paused);
  const motion = $derived(
    locked || reducedMotion ? undefined : { paused, pauseLabel: 'Oynatmayı durdur', resumeLabel: 'Oynat', ontoggle: () => (paused = !paused) },
  );

  /** Oynatma döngüsünün başından beri geçen süre [s] */
  let elapsed = 0;
  let dirty = true;
  let visible = true;
  let wake: () => void = () => {};

  $effect(() => {
    void response;
    elapsed = afterChange(elapsed);
  });
  $effect(() => {
    void [curves, animate, theme, locked, reducedMotion];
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
      if (!layout || !curves || !theme || !visible || document.hidden) return;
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
        const moment = momentAt(response, timeAt(reducedMotion ? 0 : elapsed));
        const labels = sceneLabels(layout, locked ? null : minutes(moment.time));
        drawScene(ctx, layout, { labels, live: locked ? null : { curves, moment } }, theme);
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

    <SimToolbar sim={pidSim} {locked} {status} {motion}>
      {#snippet hint()}
        Üç kazancı kaydırıcılarla değiştir.
      {/snippet}
    </SimToolbar>

    <ul class="legend small muted" data-sim-key>
      {#each LEGEND as item (item.text)}
        <li><i class="swatch swatch--{item.swatch}"></i>{@render symbols(item.text)}</li>
      {/each}
    </ul>

    {#if q.unstable && !locked}
      <div class="alerts" data-sim-key="alerts">
        <p class="alert alert--bad">{@render symbols(UNSTABLE_TEXT)}</p>
      </div>
    {/if}
  </div>

  {@render children?.()}

  <div class="readout" data-sim-readout>
    <table>
      <caption class="sr-only">Basamak cevabının değerleri</caption>
      <tbody>
        {#each rows as row (row.id)}
          <tr>
            <th scope="row">{@render symbols(`${row.label} `)}{#if row.symbol}<span class="symbol">{@render symbols(row.symbol)}</span>{/if}</th><td>{row.value}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>

  <SettledStatus text={summary} />
</div>

<style>
  /* Ortak kurallar `shared/sim-view.css` içindedir; burada yalnızca bu görünüme özgü olanlar. */
  .swatch--temp {
    background: var(--text);
  }

  .swatch--target {
    background: var(--c-mark);
  }

  .swatch--p {
    background: var(--c-static);
  }

  .swatch--i {
    background: var(--c-dynamic);
  }

  .swatch--d {
    background: var(--c-elevation);
  }
</style>
