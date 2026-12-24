<script lang="ts">
  import { onMount } from 'svelte';
  import type { SimViewProps } from '@/components/learn/types';
  import { symbols } from '@/components/ui/symbols.svelte';
  import { REFERENCE_ZETA, isolationSim, parseIsolationParams } from '@/lib/sim/isolation.sim';
  import { simParams } from '@/lib/sim/store';
  import { readTheme, type Theme } from '../shared/canvas';
  import { canvasPixelRatio, observeStageSize, watchPixelRatio } from '../shared/observe';
  import SettledStatus from '../shared/SettledStatus.svelte';
  import SimToolbar from '../shared/SimToolbar.svelte';
  import { SCREEN_NATURAL, START_ANGLE, STILL, computeLayout, curveOf, motionAt, type Layout } from './geometry';
  import { sceneLabels } from './labels';
  import { LEGEND, drawScene } from './renderer';
  import { readoutRows, stageLabel, summaryText, transText } from './text';
  import '../shared/sim-view.css';

  /**
   * Titreşim yalıtımı: sarsılan zemin, yaylı ayaklar üstündeki cihaz, iki genlik çubuğu ve iletilebilirlik eğrisi.
   * Zeminin açısı zamanla r ile orantılı ilerler; cihaz her karede kalıcı rejimin o andaki yerindedir. Frekans
   * değişince açı sıfırlanmaz, zemin sıçramaz. Hareket azaltılmışsa ikisi de denge konumunda durur, genlikleri
   * çubuklar söyler. Ekranda olmayan tuval çizilmez.
   */
  let { locked = false, reducedMotion = false, status, children }: SimViewProps = $props();

  let container = $state<HTMLDivElement>();
  let canvas = $state<HTMLCanvasElement>();
  let size = $state({ width: 0, height: 0 });
  let theme = $state.raw<Theme | null>(null);
  let paused = $state(false);

  const params = $derived(parseIsolationParams($simParams));
  const q = $derived(isolationSim.solve({ ...params }));
  const layout = $derived<Layout | null>(size.width > 0 ? computeLayout(size.width, size.height) : null);
  const curve = $derived(layout ? curveOf(layout, params.zeta) : []);
  const reference = $derived(layout ? curveOf(layout, REFERENCE_ZETA) : []);
  const labels = $derived(layout ? sceneLabels(layout, locked ? null : { trans: q.trans as number, text: transText(q) }) : []);
  const rows = $derived(readoutRows(q, locked));
  const label = $derived(stageLabel(q, locked));
  const summary = $derived(summaryText(q, locked));
  const animate = $derived(!locked && !reducedMotion && !paused);
  const motion = $derived(
    locked || reducedMotion ? undefined : { paused, pauseLabel: 'Hareketi durdur', resumeLabel: 'Hareketi oynat', ontoggle: () => (paused = !paused) },
  );

  /** Zeminin açısı [rad] */
  let angle = START_ANGLE;
  let dirty = true;
  let visible = true;
  let wake: () => void = () => {};

  $effect(() => {
    void [layout, curve, reference, labels, q, animate, theme, locked, reducedMotion];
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
      if (animate) angle = (angle + params.r * SCREEN_NATURAL * dt) % (2 * Math.PI);
      if (animate || dirty) {
        const dpr = canvasPixelRatio();
        const w = Math.round(layout.width * dpr);
        const h = Math.round(layout.height * dpr);
        if (surface.width !== w || surface.height !== h) {
          surface.width = w;
          surface.height = h;
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const at = reducedMotion ? STILL : motionAt(layout, params, angle);
        const live = locked ? null : { r: params.r, trans: q.trans as number, motion: at, curve, reference };
        drawScene(ctx, layout, { labels, zeta: params.zeta, live }, theme);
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

    <SimToolbar sim={isolationSim} {locked} {status} {motion}>
      {#snippet hint()}
        Frekans oranını ve sönümü kaydırıcılarla değiştir.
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
      <caption class="sr-only">İletilebilirlik ve eğrinin tepesi</caption>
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
  .swatch--floor {
    background: var(--c-static);
  }

  .swatch--device {
    background: var(--c-dynamic);
  }

  .swatch--reference {
    background: color-mix(in srgb, var(--c-dynamic) 50%, transparent);
  }

  .swatch--screw {
    border: 2px solid var(--text);
    border-radius: 50%;
  }
</style>
