<script lang="ts">
  import { onMount } from 'svelte';
  import type { SimViewProps } from '@/components/learn/types';
  import { actualMobility, countOf, poseAt, restPhase, traceOf } from '@/lib/physics/mobility';
  import { mobilitySim, parseChain } from '@/lib/sim/mobility.sim';
  import { simParams } from '@/lib/sim/store';
  import { readTheme, type Theme } from '../shared/canvas';
  import { canvasPixelRatio, observeStageSize, watchPixelRatio } from '../shared/observe';
  import SettledStatus from '../shared/SettledStatus.svelte';
  import SimToolbar from '../shared/SimToolbar.svelte';
  import { computeLayout, type Layout } from './geometry';
  import { sceneLabels } from './labels';
  import { LEGEND, drawScene } from './renderer';
  import { SPECIAL_TEXT, readoutRows, sceneText, stageLabel, summaryText } from './text';
  import '../shared/sim-view.css';

  /**
   * Serbestlik derecesi: motorlar döner, kalem izinin üstünde gezer. İz hesaptan gelir ve hazır çizilir; duran kare de
   * okunur. Zincir değişince hareket durağan karenin konumundan başlar. Kilitli mekanizma, hareket azaltılmış sayfa ve
   * kapalı kapı durağandır. Ekranda olmayan tuval çizilmez.
   */
  let { locked = false, reducedMotion = false, status, children }: SimViewProps = $props();

  /** Bir çevrimin süresi [s]: tek motor ve iki motor */
  const SECONDS_PER_TURN = [6, 6, 9] as const;

  let container = $state<HTMLDivElement>();
  let canvas = $state<HTMLCanvasElement>();
  let size = $state({ width: 0, height: 0 });
  let theme = $state.raw<Theme | null>(null);
  let paused = $state(false);

  const chain = $derived(parseChain($simParams));
  const q = $derived(mobilitySim.solve({ ...chain }));
  const motors = $derived(actualMobility(chain));
  const layout = $derived<Layout | null>(size.width > 0 ? computeLayout(size.width, size.height) : null);
  const labels = $derived(layout && !locked ? sceneLabels(layout, sceneText(q)) : []);
  const rows = $derived(readoutRows(q, locked));
  const label = $derived(stageLabel($simParams, q, locked));
  const summary = $derived(summaryText($simParams, q, locked));
  const still = $derived(locked || reducedMotion || motors === 0);
  const animate = $derived(!still && !paused);
  const motion = $derived(
    still ? undefined : { paused, pauseLabel: 'Hareketi durdur', resumeLabel: 'Hareketi sürdür', ontoggle: () => (paused = !paused) },
  );

  /** Hareketin yeri ve ait olduğu zincir */
  let run: { chain: typeof chain; phase: number } | null = null;
  let dirty = true;
  let visible = true;
  let wake: () => void = () => {};

  $effect(() => {
    void [layout, chain, labels, animate, theme, still];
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
      if (!run || run.chain !== chain || still) run = { chain, phase: restPhase(chain) };
      else if (animate) run.phase += (2 * Math.PI * dt) / SECONDS_PER_TURN[motors]!;
      if (animate || dirty) {
        const dpr = canvasPixelRatio();
        const w = Math.round(layout.width * dpr);
        const h = Math.round(layout.height * dpr);
        if (surface.width !== w || surface.height !== h) {
          surface.width = w;
          surface.height = h;
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        drawScene(ctx, layout, { pose: poseAt(chain, run.phase), trace: traceOf(chain), count: countOf(chain), motors, labels, locked }, theme);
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
    // Lekenin çevresi gösterinin ortasında gerekir; sayfa boştayken, öğrenci soruyu okurken hesaplanır (`traceOf` saklar).
    const prepare = () => void traceOf({ ring: 5, brace: false, parallel: false });
    const hasIdle = typeof window.requestIdleCallback === 'function';
    const idle = hasIdle ? window.requestIdleCallback(prepare, { timeout: 2000 }) : window.setTimeout(prepare, 500);
    wake();
    return () => {
      wake = () => {};
      if (hasIdle) window.cancelIdleCallback(idle);
      else window.clearTimeout(idle);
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

    <SimToolbar sim={mobilitySim} {locked} {status} {motion}>
      {#snippet hint()}
        Çubuk ekle, sonra kalemin izine bak.
      {/snippet}
    </SimToolbar>

    <ul class="legend small muted" data-sim-key>
      {#each LEGEND as item (item.text)}
        <li><i class="swatch swatch--{item.swatch}"></i>{item.text}</li>
      {/each}
    </ul>

    {#if q.special && !locked}
      <div class="alerts" data-sim-key="alerts">
        <p class="alert alert--warn">{SPECIAL_TEXT}</p>
      </div>
    {/if}
  </div>

  {@render children?.()}

  <div class="readout" data-sim-readout>
    <table>
      <caption class="sr-only">Sayım ve kalemin izi</caption>
      <tbody>
        {#each rows as row (row.id)}
          <tr>
            <th scope="row">{row.label} {#if row.symbol}<span class="symbol">{row.symbol}</span>{/if}</th><td>{row.value}</td>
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

  .swatch--added {
    background: var(--warn);
  }

  .swatch--ground {
    background: var(--c-loss);
  }

  .legend .swatch--pen {
    background: var(--c-mark);
    border-radius: 50%;
  }

  .legend .swatch--bead,
  .legend .swatch--motor {
    background: var(--text);
    border-radius: 50%;
  }

  .legend .swatch--joint {
    box-sizing: border-box;
    background: transparent;
    border: 2px solid var(--text);
    border-radius: 50%;
  }

  /* Çizimdeki motor simgesi: açık daire içinde M */
  .legend .swatch--motor {
    display: inline-grid;
    place-items: center;
    width: 1.15em;
    height: 1.15em;
    vertical-align: baseline;
  }

  .swatch--motor::after {
    content: 'M' / '';
    color: #0c1324;
    font-size: 0.75em;
    font-style: normal;
    font-weight: 700;
    line-height: 1;
  }
</style>
