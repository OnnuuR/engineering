<script lang="ts">
  import { onMount } from 'svelte';
  import type { SimViewProps } from '@/components/learn/types';
  import { symbols } from '@/components/ui/symbols.svelte';
  import { simParams } from '@/lib/sim/store';
  import { parseWhirlParams, whirlSim } from '@/lib/sim/whirl.sim';
  import { readTheme, type Theme } from '../shared/canvas';
  import { canvasPixelRatio, observeStageSize, watchPixelRatio } from '../shared/observe';
  import SettledStatus from '../shared/SettledStatus.svelte';
  import SimToolbar from '../shared/SimToolbar.svelte';
  import { computeLayout, type Layout } from './geometry';
  import { REST_ANGLE, advance } from './loop';
  import { LEGEND, drawScene } from './renderer';
  import { NEAR_TEXT, readoutRows, sceneState, stageLabel, summaryText } from './text';
  import '../shared/sim-view.css';

  /**
   * Esnek milin yandan ve uçtan görünüşü. Mil yavaşlatılmış olarak döner; devir değişince açı sıfırlanmaz. Dönüş
   * durdurulunca, hareket azaltılmışsa ya da kapı kilitliyse kare durağandır ve kavis hep yukarıdadır. Ekranda olmayan
   * tuval çizilmez.
   */
  let { locked = false, reducedMotion = false, status, children }: SimViewProps = $props();

  let container = $state<HTMLDivElement>();
  let canvas = $state<HTMLCanvasElement>();
  let size = $state({ width: 0, height: 0 });
  let theme = $state.raw<Theme | null>(null);
  let paused = $state(false);

  const params = $derived(parseWhirlParams($simParams));
  const q = $derived(whirlSim.solve({ ...params }));
  const layout = $derived<Layout | null>(size.width > 0 ? computeLayout(size.width, size.height) : null);
  const scene = $derived(sceneState(params, q, locked));
  const rows = $derived(readoutRows(q, locked));
  const label = $derived(stageLabel(q, locked));
  const summary = $derived(summaryText(q, locked));
  const turning = $derived(!locked && !reducedMotion && !paused);
  /** Devir sıfırken dönecek bir şey yoktur: döngü durur, düğme kalkar, mil olduğu açıda kalır. */
  const animate = $derived(turning && params.speed > 0);
  const motion = $derived(
    locked || reducedMotion || params.speed === 0
      ? undefined
      : { paused, pauseLabel: 'Dönüşü durdur', resumeLabel: 'Mili döndür', ontoggle: () => (paused = !paused) },
  );

  let angle = REST_ANGLE;
  let dirty = true;
  let visible = true;
  let wake: () => void = () => {};

  $effect(() => {
    void [layout, scene, turning, theme];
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
      angle = turning ? advance(angle, params.speed, dt) : REST_ANGLE;
      if (animate || dirty) {
        const dpr = canvasPixelRatio();
        const w = Math.round(layout.width * dpr);
        const h = Math.round(layout.height * dpr);
        if (surface.width !== w || surface.height !== h) {
          surface.width = w;
          surface.height = h;
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        drawScene(ctx, layout, scene, angle, theme);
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

    <SimToolbar sim={whirlSim} {locked} {status} {motion}>
      {#snippet hint()}
        Devri artır, turuncu noktayı izle.
      {/snippet}
    </SimToolbar>

    <ul class="legend small muted" data-sim-key>
      {#each LEGEND as item (item.swatch)}
        <li><i class="swatch swatch--{item.swatch}"></i>{@render symbols(item.text)}</li>
      {/each}
    </ul>

    {#if q.near && !locked}
      <div class="alerts" data-sim-key="alerts">
        <p class="alert alert--warn">{@render symbols(NEAR_TEXT)}</p>
      </div>
    {/if}
  </div>

  {@render children?.()}

  <div class="readout" data-sim-readout>
    <table>
      <caption class="sr-only">Milin rijitliği, kritik hızı ve kavisi</caption>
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
  .swatch--shaft {
    background: var(--c-static);
  }

  .swatch--heavy {
    background: var(--c-dynamic);
  }

  .swatch--whirl {
    background: color-mix(in srgb, var(--c-static) 35%, transparent);
  }

  .swatch--axis {
    background: var(--text);
  }

  .swatch--critical {
    background: var(--c-mark);
  }
</style>
