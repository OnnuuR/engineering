<script lang="ts">
  import { onMount } from 'svelte';
  import type { SimViewProps } from '@/components/learn/types';
  import { symbols } from '@/components/ui/symbols.svelte';
  import { arcsOf, balanceOf, poseAt, resume, transmission, type Linkage, type Motion } from '@/lib/physics/fourbar';
  import { formatById } from '@/lib/sim/display';
  import { fourbarSim, parseLinkage } from '@/lib/sim/fourbar.sim';
  import { simParams } from '@/lib/sim/store';
  import { readTheme, type Theme } from '../shared/canvas';
  import { canvasPixelRatio, observeStageSize, watchPixelRatio } from '../shared/observe';
  import SettledStatus from '../shared/SettledStatus.svelte';
  import SimToolbar from '../shared/SimToolbar.svelte';
  import { SECONDS_PER_TURN, computeLayout, restMotion, type Layout } from './geometry';
  import { sceneLabels } from './labels';
  import { LEGEND, drawScene } from './renderer';
  import { CHANGE_POINT_TEXT, readoutRows, stageLabel, summaryText } from './text';
  import '../shared/sim-view.css';

  /**
   * Dört çubuk mekanizması: giriş döner ya da sınırları arasında salınır. Çubuk boyu değişince hareket en yakın
   * konumdan sürer. Hareket azaltılmışsa ya da kapı kilitliyse kare durağandır. Ekranda olmayan tuval çizilmez.
   */
  let { locked = false, reducedMotion = false, status, children }: SimViewProps = $props();

  let container = $state<HTMLDivElement>();
  let canvas = $state<HTMLCanvasElement>();
  let size = $state({ width: 0, height: 0 });
  let theme = $state.raw<Theme | null>(null);
  let paused = $state(false);

  const link = $derived(parseLinkage($simParams));
  const q = $derived(fourbarSim.solve({ ...link }));
  const layout = $derived<Layout | null>(size.width > 0 ? computeLayout(size.width, size.height) : null);
  const rows = $derived(readoutRows(q, locked));
  const label = $derived(stageLabel(q, locked));
  const summary = $derived(summaryText(q, locked));
  const still = $derived(locked || reducedMotion);
  const animate = $derived(!still && !paused);
  const motion = $derived(
    still ? undefined : { paused, pauseLabel: 'Hareketi durdur', resumeLabel: 'Hareketi sürdür', ontoggle: () => (paused = !paused) },
  );
  const live = $derived(
    locked
      ? null
      : { kind: rows[0]!.value, extremes: formatById(fourbarSim, q, 'extremes'), middles: formatById(fourbarSim, q, 'middles'), excess: balanceOf(link).excess },
  );

  /** Hareketin yeri ve ait olduğu zincir */
  let run: { link: Linkage; motion: Motion } | null = null;
  let dirty = true;
  let visible = true;
  let wake: () => void = () => {};

  $effect(() => {
    void [layout, link, live, animate, theme, still];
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
      if (!run || still) run = { link, motion: restMotion(link) };
      else if (run.link !== link) run = { link, motion: resume(link, poseAt(run.link, run.motion)) };
      if (animate) run = { link, motion: { ...run.motion, phase: run.motion.phase + (2 * Math.PI * dt) / SECONDS_PER_TURN } };
      if (animate || dirty) {
        const dpr = canvasPixelRatio();
        const w = Math.round(layout.width * dpr);
        const h = Math.round(layout.height * dpr);
        if (surface.width !== w || surface.height !== h) {
          surface.width = w;
          surface.height = h;
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const pose = poseAt(link, run.motion);
        const mu = Math.round((transmission(pose.mu) * 180) / Math.PI);
        const labels = sceneLabels(layout, link.d, live && { ...live, mu });
        drawScene(ctx, layout, { labels, link, pose, arcs: arcsOf(link, run.motion, 360), locked }, theme);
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

    <SimToolbar sim={fourbarSim} {locked} {status} {motion}>
      {#snippet hint()}
        Boyları değiştir. Salınan girişi, sınırda yön değiştiren bir motor sürer.
      {/snippet}
    </SimToolbar>

    <ul class="legend small muted" data-sim-key>
      {#each LEGEND as item (item.text)}
        <li><i class="swatch swatch--{item.swatch}"></i>{@render symbols(item.text)}</li>
      {/each}
    </ul>

    {#if q.changePoint && !locked}
      <div class="alerts" data-sim-key="alerts">
        <p class="alert alert--warn">{@render symbols(CHANGE_POINT_TEXT)}</p>
      </div>
    {/if}
  </div>

  {@render children?.()}

  <div class="readout" data-sim-readout>
    <table>
      <caption class="sr-only">Mekanizmanın değerleri</caption>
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
  .swatch--input {
    background: var(--c-static);
  }

  .swatch--coupler {
    background: var(--c-dynamic);
  }

  .swatch--output {
    background: var(--c-elevation);
  }

  .swatch--ground {
    background: var(--c-loss);
  }

  .legend .swatch--path {
    background: transparent;
    border: 2px solid var(--c-static);
    border-radius: 50%;
  }
</style>
