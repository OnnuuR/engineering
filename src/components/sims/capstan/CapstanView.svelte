<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { cubicOut } from 'svelte/easing';
  import { Tween } from 'svelte/motion';
  import type { SimViewProps } from '@/components/learn/types';
  import { capstanSim, parseCapstanParams } from '@/lib/sim/capstan.sim';
  import { simParams } from '@/lib/sim/store';
  import { FONT, type Measure } from '../shared/canvas';
  import { observeStageSize } from '../shared/observe';
  import SettledStatus from '../shared/SettledStatus.svelte';
  import SimToolbar from '../shared/SimToolbar.svelte';
  import { drum, layoutOf, sceneOf, TILT, type Strand } from './geometry';
  import { handScale, placeLabels } from './labels';
  import { LEGEND, readoutRows, stageLabel, stageTexts } from './text';
  import { thingOf } from './things';
  import '../shared/sim-view.css';

  /**
   * Rıhtımdaki baba, sarılı halat, boştaki ucu çeken el ve kenardan asılı yük. Durum yarım tur yarım tur değişir;
   * çizim arayı kapatır: el halatla birlikte babanın çevresinde dolanır. Kapı kilitliyken turların çarpanı çizilmez.
   */
  let { locked = false, reducedMotion = false, status, children }: SimViewProps = $props();

  const uid = $props.id();
  let stage = $state<HTMLDivElement>();
  let size = $state({ width: 0, height: 0 });

  const p = $derived(parseCapstanParams($simParams));
  const q = $derived(capstanSim.solve({ ...p }));
  const l = $derived(size.width > 0 ? layoutOf(size.width, size.height) : null);

  /** Çizilen durum; hareket azaltılmışsa doğrudan durumun kendisi */
  const drawn = new Tween({ turns: 0, mu: 0, d: 0 }, { duration: 0 });
  // Tek tek değerler: depo her karede yeni bir nesne yazar, aynı değer kaymayı baştan başlatmasın.
  const turns = $derived(p.turns);
  const mu = $derived(p.mu);
  const d = $derived(p.d);
  let placed = false;
  $effect.pre(() => {
    const target = { turns, mu, d };
    const from = untrack(() => drawn.current);
    const path = 1100 * Math.abs(target.turns - from.turns) + 2500 * Math.abs(target.mu - from.mu) + 12 * Math.abs(target.d - from.d);
    const duration = !placed || locked || reducedMotion ? 0 : Math.min(1300, 120 + path);
    placed = true;
    void drawn.set(target, { duration, easing: cubicOut });
  });

  const scene = $derived(l ? sceneOf(l, drawn.current) : null);
  const thing = $derived(thingOf(q.mass as number));
  const rows = $derived(readoutRows(q, locked));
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
  const labels = $derived(l && stage ? placeLabels(l, sceneOf(l, p), stageTexts(p, q), ruler(stage), locked) : []);

  onMount(() => (stage ? observeStageSize(stage, (measured) => (size = measured)) : undefined));
</script>

{#snippet rope(part: Strand, name: string)}
  <path d={part.outline} class="rope" data-rope={name} />
  <path d={part.centre} class="twist" stroke-width={part.width} />
  <path d={part.edges} class="edges" />
{/snippet}

{#snippet tail()}
  {#if scene && l}
    {@const { to, side } = scene.tail}
    {@render rope(scene.tail, 'tail')}
    <g transform="translate({to.x} {to.y}) scale({side * handScale(l)} {handScale(l)})" data-hand>
      <path d="M8 -7H15V7H8Z" class="cuff" />
      <path d="M-6 -9H5Q9 -9 9 -5V5Q9 9 5 9H-6Q-10 9 -10 5V-5Q-10 -9 -6 -9Z" class="hand" />
      <path d="M-5 -9V5M0 -9V5M5 -9V5" class="fingers" />
    </g>
  {/if}
{/snippet}

<!-- Yerleşim sözleşmesinin öznitelikleri (`data-sim-*`): `SimViewProps` belgesinde. -->
<div class="view" data-sim-view>
  <div data-sim-pane>
    <div class="stage" data-sim-stage bind:this={stage}>
      {#if l && scene}
        <svg width={l.width} height={l.height} role="img" aria-label={label}>
          <defs>
            <linearGradient id="{uid}-steel">
              <stop offset="0" stop-color="#2c3856" /><stop offset="0.35" stop-color="#7d8bab" /><stop offset="1" stop-color="#26304a" />
            </linearGradient>
          </defs>
          <path d="M0 {l.quay.back}H{l.edge}V{l.quay.front}H0Z" class="deck" />
          <path d="M0 {l.quay.front}H{l.edge}V{l.height}H0Z" class="wall" />
          <path d="M0 {l.quay.front}H{l.edge}V{l.height}M{l.edge} {l.quay.front}V{l.quay.back}" class="ledge" />

          {#if scene.tail.behind}{@render tail()}{/if}
          {#each scene.back as part, i (i)}{@render rope(part, 'back')}{/each}
          <path d={drum(l.axis, scene.radius, l.rim, l.quay.foot)} fill="url(#{uid}-steel)" class="drum" data-drum />
          <path d={drum(l.axis, scene.radius + l.cap * 0.45, l.rim - l.cap, l.rim)} fill="url(#{uid}-steel)" class="drum" />
          <ellipse
            cx={l.axis} cy={l.rim - l.cap - TILT * (scene.radius + l.cap * 0.45)}
            rx={scene.radius + l.cap * 0.45} ry={TILT * (scene.radius + l.cap * 0.45)} class="top"
          />
          {#each scene.front as part, i (i)}{@render rope(part, 'front')}{/each}

          <path d="M{l.edge - 8} {l.base + l.wheel}H{l.hang - l.wheel}" class="arm" stroke-width={l.wheel * 0.5} />
          <circle cx={l.hang - l.wheel} cy={l.base + l.wheel} r={l.wheel * 0.85} class="wheel" />
          <circle cx={l.hang - l.wheel} cy={l.base + l.wheel} r={l.wheel * 0.2} class="hub" />
          <g transform="translate({l.hang} {l.hook}) scale({l.icon})" data-thing={thing.id}>
            {#each thing.parts as part, i (i)}<path d={part.d} class={part.tone} />{/each}
          </g>
          {#each scene.lead as part, i (i)}{@render rope(part, 'lead')}{/each}
          {#if !scene.tail.behind}{@render tail()}{/if}

          {#each labels as entry (entry.id)}
            <text x={entry.x} y={entry.y} font-size={entry.size} font-weight={entry.weight} class={entry.tone} data-label={entry.id}>{entry.text}</text>
          {/each}
        </svg>
      {/if}
    </div>

    <SimToolbar sim={capstanSim} {locked} {status}>
      {#snippet hint()}Turu, sürtünmeyi ya da çapı değiştir; halatın kalınlığını ve asılı yükü izle.{/snippet}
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
      <caption class="sr-only">Sarım açısı, çekmeler ve yük</caption>
      <tbody>
        {#each rows as row (row.id)}
          <tr><th scope="row">{row.name}{#if row.symbol}{' '}<span class="symbol">{row.symbol}</span>{/if}</th><td>{row.value}</td></tr>
        {/each}
      </tbody>
    </table>
  </div>

  <SettledStatus text={label} />
</div>

<style>
  /* Ortak kurallar `shared/sim-view.css` içindedir; burada yalnızca bu görünüme özgü olanlar. */
  svg { display: block; font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; }
  .deck { fill: #24304f; }
  .wall { fill: #141d33; }
  .ledge { fill: none; stroke: #3a4a72; stroke-width: 1.5; }
  .drum { stroke: #0c1324; stroke-width: 1; }
  .top { fill: #8e9bb5; }
  .rope { fill: var(--c-dynamic); }
  .edges { fill: none; stroke: #0c1324; stroke-width: 1; }
  .twist { fill: none; stroke: #7a3f10; stroke-dasharray: 1.4 5; opacity: 0.6; }
  .arm { stroke: #5b6a8c; }
  .wheel { fill: #26304a; stroke: #8e9bb5; stroke-width: 2; }
  .hub { fill: #8e9bb5; }
  .cuff { fill: var(--c-loss); }
  .hand { fill: #f0cfae; stroke: #0c1324; stroke-width: 1; }
  .fingers { fill: none; stroke: #9c7350; stroke-width: 1.4; }

  .body { fill: #cfd8ea; }
  .far { fill: #7f8dab; }
  .cut { fill: #0c1324; }
  .limb { fill: none; stroke: #cfd8ea; stroke-width: 4.5; stroke-linecap: round; stroke-linejoin: round; }
  .line { fill: none; stroke: #7f8dab; stroke-width: 1.8; stroke-linejoin: round; }

  text { fill: var(--text); paint-order: stroke; stroke: #0c1324; stroke-width: 4; stroke-linejoin: round; }
  text.pull { fill: var(--c-dynamic); }
  text.soft { fill: var(--muted); }

  .swatch--rope { background: var(--c-dynamic); }
  /* Renk değil işaret: çizimde de beyaz bir sayıdır, yükün renginden ayrılmazdı. */
  .swatch--factor { background: none; }
  .swatch--factor::before { content: '×'; display: block; font: 700 1.3em/0.62 system-ui, sans-serif; text-align: center; color: var(--text); }
  .swatch--load { background: #cfd8ea; }
</style>
