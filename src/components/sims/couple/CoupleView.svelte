<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { cubicOut } from 'svelte/easing';
  import { Tween } from 'svelte/motion';
  import type { SimViewProps } from '@/components/learn/types';
  import { coupleSim, parseCoupleParams } from '@/lib/sim/couple.sim';
  import { setParam, simParams } from '@/lib/sim/store';
  import { FONT, type Measure } from '../shared/canvas';
  import DragHandle from '../shared/DragHandle.svelte';
  import { observeStageSize } from '../shared/observe';
  import SettledStatus from '../shared/SettledStatus.svelte';
  import SimToolbar from '../shared/SimToolbar.svelte';
  import Arrow from '../statics/Arrow.svelte';
  import { BOLT, hexagon, layoutOf, PLATE_INSET, pointsOf, REACTION_ARC, sceneOf, turnArc } from './geometry';
  import { GLYPH, lockedLabels, placeLabels } from './labels';
  import { LEGEND, readoutRows, rowTexts, stageLabel } from './text';
  import '../shared/sim-view.css';

  /**
   * Tek cıvatayla tutturulmuş levha, iki kuvvet ve alanı moment olan şeritler. Cıvata çizimde sürüklenir.
   * Durum adım adım değişir, çizim arayı kayarak kapatır: cıvata gezerken toplam çubuğunun kıpırdamadığı görülür.
   * Kapı kilitliyken yalnızca levha, kuvvetler ve cıvata çizilir.
   */
  let { locked = false, reducedMotion = false, oninteract, status, children }: SimViewProps = $props();

  const uid = $props.id();
  /** Eksi momentin taraması: renk göremeyen de ayırır */
  const hatch = `url(#${uid}-minus)`;
  let stage = $state<HTMLDivElement>();
  let size = $state({ width: 0, height: 0 });
  /** Süren sürükleme: yakalandığı an işaretçinin yeri ve cıvatanınki */
  let grab = $state.raw<{ from: number; x: number } | null>(null);

  const p = $derived(parseCoupleParams($simParams));
  const q = $derived(coupleSim.solve({ ...p }));
  const l = $derived(size.width > 0 ? layoutOf(size.width, size.height) : null);

  /** Çizilen yer ve kol; hareket azaltılmışsa doğrudan durumun kendisi */
  const drawn = new Tween({ x: 0, d: 0 }, { duration: 0 });
  // Tek tek değerler: depo her karede yeni bir nesne yazar, aynı değer kaymayı baştan başlatmasın.
  const x = $derived(p.x);
  const d = $derived(p.d);
  let placed = false;
  $effect.pre(() => {
    const target = { x, d };
    const from = untrack(() => drawn.current);
    const path = Math.abs(target.x - from.x) + Math.abs(target.d - from.d);
    const duration = !placed || locked || reducedMotion ? 0 : Math.min(900, 90 + 1400 * path);
    placed = true;
    void drawn.set(target, { duration, easing: cubicOut });
  });

  const scene = $derived(l ? sceneOf(l, { ...drawn.current, pair: p.pair }) : null);
  const rows = $derived(readoutRows(p, q, locked));
  const label = $derived(stageLabel(p, q, locked));

  let pen: CanvasRenderingContext2D | null = null;
  /** Yazı ölçüsü gerçek yazı tipiyle; öğrencinin açtığı harf aralığı da sayılır. */
  function ruler(root: Element): Measure {
    pen ??= document.createElement('canvas').getContext('2d');
    const { letterSpacing, wordSpacing } = getComputedStyle(root);
    const [letter, word] = [letterSpacing, wordSpacing].map((value) => parseFloat(value) || 0) as [number, number];
    return (text, px, weight) => {
      if (!pen) return text.length * px * 0.7;
      pen.font = `${weight} ${px}px ${FONT}`;
      return pen.measureText(text).width + text.length * letter + (text.match(/\s/g)?.length ?? 0) * word;
    };
  }
  const labels = $derived.by(() => {
    if (!l || !scene || !stage) return [];
    const all = placeLabels(l, scene, rowTexts(q), ruler(stage));
    return locked ? lockedLabels(all) : all;
  });

  onMount(() => (stage ? observeStageSize(stage, (measured) => (size = measured)) : undefined));

  function down(event: PointerEvent): void {
    if (locked) return;
    event.preventDefault();
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    grab = { from: event.clientX, x: p.x };
    // Değer yazılmadan önce: laboratuvar süren gösteriyi durdurur, yoksa gösteri yazılanı ezerdi.
    oninteract?.();
  }
  function move(event: PointerEvent): void {
    if (!grab || !l) return;
    const next = coupleSim.normalize({ x: grab.x + (event.clientX - grab.from) / l.metre }, { ...p }).x!;
    // Adıma oturan değer değişmediyse depoya yazılmaz.
    if (next !== p.x) setParam('x', next);
  }
  function up(event: PointerEvent): void {
    grab = null;
    const target = event.currentTarget as HTMLElement;
    if (target.hasPointerCapture(event.pointerId)) target.releasePointerCapture(event.pointerId);
  }
</script>

{#snippet turn(at: { x: number; y: number }, r: number, sign: 1 | -1, head: number, tone: string)}
  {@const shape = turnArc(at, r, sign, head)}
  <g class="turn {tone}" data-turn={sign}>
    <path d={shape.arc} />
    <polygon points={pointsOf(shape.head)} />
  </g>
{/snippet}

<!-- Yerleşim sözleşmesinin öznitelikleri (`data-sim-*`): `SimViewProps` belgesinde. -->
<div class="view" data-sim-view>
  <div data-sim-pane>
    <div class="stage" data-sim-stage bind:this={stage}>
      {#if l && scene}
        <svg width={l.width} height={l.height} role="img" aria-label={label}>
          <defs>
            <pattern id="{uid}-minus" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <line x1="0" y1="0" x2="0" y2="7" />
            </pattern>
          </defs>
          {#if !locked}
            {#each scene.strips as strip (strip.id)}
              <rect
                x={strip.left} y={strip.top} width={strip.right - strip.left} height={strip.bottom - strip.top}
                class="area" class:minus={strip.sign < 0} style:fill={strip.sign < 0 ? hatch : null} data-strip={strip.id} data-sign={strip.sign}
              />
            {/each}
            {#if scene.cancelled}
              {@const box = scene.cancelled}
              <rect
                x={box.left} y={box.top} width={box.right - box.left} height={box.bottom - box.top}
                class="area minus cancelled" style:fill={hatch} data-strip="cancelled"
              />
            {/if}
            <rect
              x={scene.total.left} y={scene.total.top} width={scene.total.right - scene.total.left} height={scene.total.bottom - scene.total.top}
              class="area total" class:minus={scene.total.sign < 0} style:fill={scene.total.sign < 0 ? hatch : null} data-strip="total" data-sign={scene.total.sign}
            />
            {#if scene.total.seam !== null}
              <path d="M{scene.total.seam} {scene.total.top}v9M{scene.total.seam} {scene.total.bottom}v-9" class="seam" />
            {/if}
          {/if}

          <rect x={PLATE_INSET} y={l.plate.top} width={l.width - 2 * PLATE_INSET} height={l.plate.bottom - l.plate.top} rx="7" class="plate" />
          <!-- Çizgi yazı satırında kesilir ve toplam çubuğunun kenarına değer; toplam sıfırken çubuğun yerinde yalnızca o kalır. -->
          {#each [scene.lines.right, scene.lines.left] as x, i (i)}
            {#if x !== null}
              <path d="M{x} {l.right.top}V{l.left.bottom}{locked ? '' : `M${x} ${l.total.top - 8}V${scene.total.sign === 0 ? l.total.bottom : l.total.top}`}" class="line" />
            {/if}
          {/each}
          {#each scene.marks as mark (mark.id)}
            {#if mark.id !== 'reaction' || !locked}
              <Arrow at={mark.at} ux={0} uy={mark.uy} length={mark.length} tone={mark.id === 'reaction' ? 'reaction' : 'load'} />
            {/if}
          {/each}
          <polygon points={pointsOf(hexagon(scene.bolt, BOLT))} class="bolt" />
          <circle cx={scene.bolt.x} cy={scene.bolt.y} r="4" class="socket" />
          {#if !locked && scene.reaction !== 0}{@render turn(scene.bolt, REACTION_ARC, scene.reaction, 10, 'reaction')}{/if}

          {#each labels as entry (entry.id)}
            {#if entry.turn}{@render turn(entry.turn.at, GLYPH, entry.turn.sign, 6, entry.turn.sign > 0 ? 'plus' : 'minus')}{/if}
            <text x={entry.x} y={entry.y} font-size={entry.size} font-weight={entry.weight} class={entry.tone} data-label={entry.id}>{entry.text}</text>
          {/each}
        </svg>
        {#if !locked}
          <!-- Ortak tutamacın okları düşeydir; cıvata yatay kaydığı için çeyrek tur çevrilir. -->
          <div class="grip" style:left="{scene.bolt.x}px" style:top="{scene.bolt.y}px">
            <DragHandle x={0} y={0} dragging={grab !== null} onpointerdown={down} onpointermove={move} onpointerup={up} />
          </div>
        {/if}
      {/if}
    </div>

    <SimToolbar sim={coupleSim} {locked} {status}>
      {#snippet hint()}
        Cıvatayı sürükle<span class="sr-only">{' '}ya da kaydırıcıyı kullan</span>, şeritleri ve toplamı izle.
      {/snippet}
    </SimToolbar>

    <!-- Liste: ekran okuyucu girdileri tek cümle gibi art arda okumasın. -->
    <ul class="legend small muted" data-sim-key>
      {#each LEGEND as item (item.text)}
        <li><i class="swatch swatch--{item.swatch}"></i>{item.text}</li>
      {/each}
    </ul>
  </div>

  {@render children?.()}

  <div class="readout" data-sim-readout>
    <table>
      <caption class="sr-only">Kuvvetler, cıvataya göre moment kolları ve momentler</caption>
      <thead>
        <tr><th scope="col">Kuvvet</th><th scope="col">F</th><th scope="col">Kol</th><th scope="col">Moment</th></tr>
      </thead>
      <tbody>
        {#each rows as row (row.id)}
          <tr>
            <th scope="row">{row.name}</th>
            <td>{row.force}{#if row.way}<span class="sr-only">{' '}{row.way}</span><span aria-hidden="true">{row.way === 'yukarı' ? ' ↑' : ' ↓'}</span>{/if}</td>
            <td>{row.arm}</td>
            <td>{row.moment}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>

  <SettledStatus text={label} />
</div>

<style>
  /* Ortak kurallar `shared/sim-view.css` içindedir; burada yalnızca bu görünüme özgü olanlar. */
  svg { display: block; font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; }
  .area { fill: var(--c-elevation); fill-opacity: 0.32; stroke: var(--c-elevation); stroke-width: 1.5; }
  .area.minus { fill-opacity: 1; stroke: var(--c-mark); }
  .area.total { fill-opacity: 0.6; }
  .area.total.minus { fill-opacity: 1; }
  .area.cancelled { opacity: 0.45; stroke-dasharray: 4 4; }
  pattern line { stroke: var(--c-mark); stroke-width: 3; }
  .seam { fill: none; stroke: var(--text); stroke-width: 2; }
  .plate { fill: var(--surface-2); stroke: var(--muted); stroke-width: 1.5; }
  .line { fill: none; stroke: var(--c-dynamic); stroke-width: 1.5; stroke-dasharray: 5 5; opacity: 0.75; }
  .bolt { fill: #8e9bb5; stroke: #0c1324; stroke-width: 1.5; }
  .socket { fill: #0c1324; }
  .turn path { fill: none; stroke: currentColor; stroke-width: 2; }
  .turn polygon { fill: currentColor; }
  .turn.reaction { color: var(--accent); }
  .turn.reaction path { stroke-width: 3; }
  .turn.plus { color: var(--c-elevation); }
  .turn.minus { color: var(--c-mark); }
  text { fill: var(--text); paint-order: stroke; stroke: #0c1324; stroke-width: 4; stroke-linejoin: round; }
  text.plus { fill: var(--c-elevation); }
  text.minus { fill: var(--c-mark); }
  text.reaction { fill: var(--accent); }

  .grip { position: absolute; width: 0; height: 0; transform: rotate(90deg); }
  .grip :global(.handle) { cursor: ew-resize; }

  .swatch--strip { border: 2px solid var(--text); }
  .swatch--load { background: var(--c-dynamic); }
  .swatch--plus { background: var(--c-elevation); }
  .swatch--minus { background: repeating-linear-gradient(135deg, var(--c-mark) 0 3px, transparent 3px 5px); }
  .swatch--reaction { background: var(--accent); }

  .readout tr:last-child :is(th, td) { font-weight: 700; }
  .readout thead th:first-child { text-align: left; }
</style>
