<script lang="ts">
  import { onMount } from 'svelte';
  import type { SimViewProps } from '@/components/learn/types';
  import { symbols } from '@/components/ui/symbols.svelte';
  import { balancingSim, parseBalancingParams } from '@/lib/sim/balancing.sim';
  import { simParams } from '@/lib/sim/store';
  import { readTheme, type Theme } from '../shared/canvas';
  import { canvasPixelRatio, observeStageSize, watchPixelRatio } from '../shared/observe';
  import SettledStatus from '../shared/SettledStatus.svelte';
  import SimToolbar from '../shared/SimToolbar.svelte';
  import { UPRIGHT, advance, computeLayout, isMoving, settled, type Layout } from './geometry';
  import { sceneLabels } from './labels';
  import { drawScene } from './renderer';
  import { LEGEND, SLOW_NOTE, readoutRows, sceneTexts, stageLabel, summaryText } from './text';
  import '../shared/sim-view.css';

  /**
   * Aynı rotorun uçtan ve yandan görünüşü. Rotor modeldeki hızının yüzde biriyle döner; yandan bakışta yatak okları her
   * turda bir kez yukarı, bir kez aşağı gider. Hız sıfırsa ağır yan alta iner, statik dengedeki rotor olduğu yerde
   * kalır ve çizim döngüsü durur. Görüntü durdurulunca kare donar, rotorun hızı değişmez. Hareket azaltılmışsa sol
   * fazlalık yukarıdadır. Ekranda olmayan tuval çizilmez.
   */
  let { locked = false, reducedMotion = false, status, children }: SimViewProps = $props();

  let container = $state<HTMLDivElement>();
  let canvas = $state<HTMLCanvasElement>();
  let size = $state({ width: 0, height: 0 });
  let theme = $state.raw<Theme | null>(null);
  let paused = $state(false);

  const params = $derived(parseBalancingParams($simParams));
  const q = $derived(balancingSim.solve({ ...params }));
  const layout = $derived<Layout | null>(size.width > 0 ? computeLayout(size.width, size.height) : null);
  const labels = $derived(layout ? sceneLabels(layout, sceneTexts(q, params, locked)) : []);
  const rows = $derived(readoutRows(q, params, locked));
  const label = $derived(stageLabel(q, params, locked));
  const summary = $derived(summaryText(q, params, locked));
  const animate = $derived(!locked && !reducedMotion && !paused);
  const motion = $derived(
    locked || reducedMotion ? undefined : { paused, pauseLabel: 'Görüntüyü durdur', resumeLabel: 'Görüntüyü oynat', ontoggle: () => (paused = !paused) },
  );

  let turn = UPRIGHT;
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
      const moving = animate && isMoving(params, turn);
      if (moving) turn = advance(params, turn, dt);
      else if (paused) turn = settled(params, turn);
      if (moving || dirty) {
        const dpr = canvasPixelRatio();
        const w = Math.round(layout.width * dpr);
        const h = Math.round(layout.height * dpr);
        if (surface.width !== w || surface.height !== h) {
          surface.width = w;
          surface.height = h;
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        drawScene(ctx, layout, { labels, params, turn: locked ? UPRIGHT : reducedMotion ? settled(params, UPRIGHT) : turn, locked }, theme);
        dirty = false;
      }
      if (moving) frame = requestAnimationFrame(tick);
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

    <SimToolbar sim={balancingSim} {locked} {status} {motion}>
      {#snippet hint()}
        Hızı, fazlalıkların açısını ve takılan ağırlığı kontrollerle değiştir.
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
      <caption class="sr-only">Takılan ağırlık, rotorun dengesi ve yatakların çekişi</caption>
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
  .swatch--excess {
    border-radius: 50%;
    background: var(--bad);
  }

  .swatch--weight {
    background: var(--c-elevation);
  }

  .swatch--pull {
    background: var(--c-static);
  }

  .swatch--mass {
    border-radius: 50%;
    background: var(--text);
  }
</style>
