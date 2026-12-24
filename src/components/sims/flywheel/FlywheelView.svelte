<script lang="ts">
  import { onMount } from 'svelte';
  import type { SimViewProps } from '@/components/learn/types';
  import { symbols } from '@/components/ui/symbols.svelte';
  import { flywheelSim, parseFlywheelParams, wheelOf } from '@/lib/sim/flywheel.sim';
  import { simParams } from '@/lib/sim/store';
  import { readTheme, type Theme } from '../shared/canvas';
  import { canvasPixelRatio, observeStageSize, watchPixelRatio } from '../shared/observe';
  import SettledStatus from '../shared/SettledStatus.svelte';
  import SimToolbar from '../shared/SimToolbar.svelte';
  import { READY, STILL, advance, computeLayout, type Layout } from './geometry';
  import { sceneLabels } from './labels';
  import { drawScene } from './renderer';
  import { LEGEND, SLOW_NOTE, readoutRows, sceneTexts, stageLabel, summaryText } from './text';
  import '../shared/sim-view.css';

  /**
   * Volanlı pres, volanın enerjisini gösteren depo ve bir saniyelik güç grafiği. Saat vuruşun başından işler: vuruşta
   * seviye bir anda iner, kalan sürede motor depoyu yeniden doldurur. Ayar değişince saat ve volanın açısı sürer, sahne
   * sıçramaz. Hareket azaltılmışsa kare vuruşun sonundadır: kova boş, seviye en alttadır. Ekranda olmayan tuval çizilmez.
   */
  let { locked = false, reducedMotion = false, status, children }: SimViewProps = $props();

  let container = $state<HTMLDivElement>();
  let canvas = $state<HTMLCanvasElement>();
  let size = $state({ width: 0, height: 0 });
  let theme = $state.raw<Theme | null>(null);
  let paused = $state(false);

  const params = $derived(parseFlywheelParams($simParams));
  const q = $derived(flywheelSim.solve({ ...params }));
  const layout = $derived<Layout | null>(size.width > 0 ? computeLayout(size.width, size.height) : null);
  const texts = $derived(sceneTexts(q, locked));
  const labels = $derived(layout ? sceneLabels(layout, params, texts) : []);
  const rows = $derived(readoutRows(q, locked));
  const label = $derived(stageLabel(q, locked));
  const summary = $derived(summaryText(q, locked));
  const animate = $derived(!locked && !reducedMotion && !paused);
  const motion = $derived(
    locked || reducedMotion ? undefined : { paused, pauseLabel: 'Hareketi durdur', resumeLabel: 'Hareketi oynat', ontoggle: () => (paused = !paused) },
  );

  let moment = READY;
  let dirty = true;
  let visible = true;
  let wake: () => void = () => {};

  $effect(() => {
    void [labels, params, animate, theme, locked, reducedMotion];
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
      if (animate) moment = advance(wheelOf(params), moment, dt);
      if (animate || dirty) {
        const dpr = canvasPixelRatio();
        const w = Math.round(layout.width * dpr);
        const h = Math.round(layout.height * dpr);
        if (surface.width !== w || surface.height !== h) {
          surface.width = w;
          surface.height = h;
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const drawn = locked ? READY : reducedMotion ? STILL : moment;
        drawScene(ctx, layout, { labels, params, moment: drawn, cursor: !locked && !reducedMotion, strokeKw: texts.strokeKw, live: texts.live }, theme);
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

    <SimToolbar sim={flywheelSim} {locked} {status} {motion}>
      {#snippet hint()}
        Volanı, hızını ve vuruşu kaydırıcılarla değiştir.
      {/snippet}
    </SimToolbar>

    <ul class="legend small muted" data-sim-key>
      {#each LEGEND as item (item.text)}
        <li><i class="swatch swatch--{item.swatch}"></i>{@render symbols(item.text)}</li>
      {/each}
      <li>{@render symbols(SLOW_NOTE)}</li>
    </ul>
  </div>

  {@render children?.()}

  <div class="readout" data-sim-readout>
    <table>
      <caption class="sr-only">Volanın enerjisi ve hızı, vuruşun ve motorun gücü</caption>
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
  .swatch--store {
    background: var(--c-static);
  }

  .swatch--stroke {
    background: var(--c-dynamic);
  }

  .swatch--motor {
    background: var(--c-elevation);
  }
</style>
