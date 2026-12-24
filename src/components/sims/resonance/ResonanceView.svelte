<script lang="ts">
  import { onMount } from 'svelte';
  import type { SimViewProps } from '@/components/learn/types';
  import { symbols } from '@/components/ui/symbols.svelte';
  import { parseResonanceParams, resonanceSim } from '@/lib/sim/resonance.sim';
  import { simParams } from '@/lib/sim/store';
  import { readTheme, type Theme } from '../shared/canvas';
  import { canvasPixelRatio, observeStageSize, watchPixelRatio } from '../shared/observe';
  import SettledStatus from '../shared/SettledStatus.svelte';
  import SimToolbar from '../shared/SimToolbar.svelte';
  import { SCREEN_NATURAL, computeLayout, curvesOf, motionAt, stillAngle, type Layout } from './geometry';
  import { sceneLabels } from './labels';
  import { LEGEND, drawScene } from './renderer';
  import { readoutRows, sceneTexts, stageLabel, summaryText } from './text';
  import '../shared/sim-view.css';

  /**
   * Rezonans: harmonik kuvvetle zorlanan kütle-yay-sönümleyici, faz kadranı ve iki frekans eğrisi. Kuvvetin
   * açısı zamanla r ile orantılı ilerler; kütle her karede kalıcı rejimin o andaki yerindedir. Frekans
   * değişince açı sıfırlanmaz, kuvvet sıçramaz. Hareket azaltılmışsa durağan kare (`stillAngle`) çizilir;
   * ekranda olmayan tuval çizilmez.
   */
  let { locked = false, reducedMotion = false, status, children }: SimViewProps = $props();

  let container = $state<HTMLDivElement>();
  let canvas = $state<HTMLCanvasElement>();
  let size = $state({ width: 0, height: 0 });
  let theme = $state.raw<Theme | null>(null);
  let paused = $state(false);

  const params = $derived(parseResonanceParams($simParams));
  const q = $derived(resonanceSim.solve({ ...params }));
  const layout = $derived<Layout | null>(size.width > 0 ? computeLayout(size.width, size.height) : null);
  const curves = $derived(layout ? curvesOf(layout, params.zeta) : null);
  const labels = $derived(layout ? sceneLabels(layout, locked ? null : sceneTexts(q)) : []);
  const rows = $derived(readoutRows(q, locked));
  const label = $derived(stageLabel(q, locked));
  const summary = $derived(summaryText(q, locked));
  const animate = $derived(!locked && !reducedMotion && !paused);
  const motion = $derived(
    locked || reducedMotion ? undefined : { paused, pauseLabel: 'Hareketi durdur', resumeLabel: 'Hareketi oynat', ontoggle: () => (paused = !paused) },
  );

  /** Kuvvetin açısı [rad]; `null`: henüz hareket başlamadı, durağan kareden başlar. */
  let angle: number | null = null;
  let dirty = true;
  let visible = true;
  let wake: () => void = () => {};

  $effect(() => {
    void [layout, curves, labels, q, animate, theme, locked, reducedMotion];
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
      const phase = ((q.phase as number) * Math.PI) / 180;
      if (animate) angle = ((angle ?? stillAngle(phase)) + params.r * SCREEN_NATURAL * dt) % (2 * Math.PI);
      if (animate || dirty) {
        const dpr = canvasPixelRatio();
        const w = Math.round(layout.width * dpr);
        const h = Math.round(layout.height * dpr);
        if (surface.width !== w || surface.height !== h) {
          surface.width = w;
          surface.height = h;
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const at = reducedMotion || angle === null ? stillAngle(phase) : angle;
        const ratio = q.ratio as number;
        const live = locked ? null : { r: params.r, ratio, phase: q.phase as number, motion: motionAt(layout, ratio, phase, at), curves };
        drawScene(ctx, layout, { labels, live, zeta: params.zeta }, theme);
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

    <SimToolbar sim={resonanceSim} {locked} {status} {motion}>
      {#snippet hint()}
        Frekansı ve sönümü kaydırıcılarla değiştir.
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
      <caption class="sr-only">Genlik oranı ve faz açısı</caption>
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
  .swatch--force {
    background: var(--c-static);
  }

  .swatch--mass {
    background: var(--c-dynamic);
  }

  .swatch--natural {
    background: repeating-linear-gradient(180deg, var(--text) 0 0.25em, transparent 0.25em 0.4em) center / 2px 100% no-repeat;
  }

  .swatch--phase {
    background: var(--c-mark);
  }
</style>
