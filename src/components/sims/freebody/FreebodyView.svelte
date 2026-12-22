<!-- Stil JavaScript parçasında gelir: şablonun paylaşılan CSS'ine eklenmez, öbür kavram sayfaları büyümez. -->
<svelte:options css="injected" />
<script lang="ts">
  import { onMount } from 'svelte';
  import { cubicIn } from 'svelte/easing';
  import { Tween } from 'svelte/motion';
  import type { SimViewProps } from '@/components/learn/types';
  import { ARM } from '@/lib/physics/arm';
  import { FAULTS, faultOf, freebodySim, isolated, parseFreebody, SITES, type Fault, type SiteId } from '@/lib/sim/freebody.sim';
  import { setParam, simParams } from '@/lib/sim/store';
  import { FONT, type Measure } from '../shared/canvas';
  import { observeStageSize } from '../shared/observe';
  import SettledStatus from '../shared/SettledStatus.svelte';
  import SimToolbar from '../shared/SimToolbar.svelte';
  import Arrow from '../statics/Arrow.svelte';
  import Support from '../statics/Support.svelte';
  import { bodyOf, HALF, HANGER, layoutOf, MARGIN, progress, sceneCuts, WALL } from './geometry';
  import { captions, LABEL_SIZE, placeLabels, signBox, SUB_SIZE } from './labels';
  import { newtons, readoutRows, stageLabel, verdictOf } from './text';
  import '../shared/sim-view.css';

  /** Kapı kilitliyken seçeneklerin adı yazılmaz: kapının cevabını çağrıştırırlar. */
  let { locked = false, reducedMotion = false, oninteract, status, children }: SimViewProps = $props();

  let stage = $state<HTMLDivElement>();
  let size = $state({ width: 0, height: 0 });
  /** Açık kesim; yalnızca ekranın durumudur */
  let site = $state<SiteId>('pin');
  /** Her kusurla kaçıncı bırakış: ilkinde yalnızca türü, ikincisinde hangi kesim olduğu söylenir */
  let seen = $state<Partial<Record<Fault, number>>>({});

  const p = $derived(parseFreebody($simParams));
  const free = $derived(isolated(p));
  const l = $derived(size.width > 0 ? layoutOf(size.width, size.height) : null);
  const dropped = $derived(p.release && free);
  const fault = $derived(dropped ? faultOf(p) : null);
  const named = $derived(fault !== null && (seen[fault] ?? 0) > 1);
  const verdict = $derived(dropped ? verdictOf(p, named) : null);
  const wrongSites = $derived(fault !== null && named ? [FAULTS[fault].site, FAULTS[fault].also] : []);
  const active = $derived(SITES.find((entry) => entry.id === site)!);
  const rows = $derived(readoutRows(p));
  const label = $derived(stageLabel(p, locked));

  /** Bırakılan kolun düşüşü: 0 → 1. Hareket azaltılmışsa doğrudan son kare. */
  const fall = new Tween(1, { duration: 0 });
  let wasFalling = false;
  $effect(() => {
    const falling = fault !== null;
    if (falling && !wasFalling && !reducedMotion) {
      void fall.set(0, { duration: 0 });
      void fall.set(1, { duration: 450, easing: cubicIn });
    } else if (!falling) void fall.set(1, { duration: 0 });
    wasFalling = falling;
  });

  let pen: CanvasRenderingContext2D | null = null;
  /** Yazı ölçüsü gerçek yazı tipiyle; öğrencinin açtığı harf aralığı da sayılır. */
  const measure: Measure = (text, px, weight) => {
    pen ??= document.createElement('canvas').getContext('2d');
    if (!pen) return text.length * px * 0.7;
    pen.font = `${weight} ${px}px ${FONT}`;
    const style = stage ? getComputedStyle(stage) : null;
    const extra = (value: string | undefined) => parseFloat(value ?? '') || 0;
    return pen.measureText(text).width + text.length * extra(style?.letterSpacing) + (text.match(/\s/g)?.length ?? 0) * extra(style?.wordSpacing);
  };

  const t = $derived(progress(p.pull));
  const body = $derived(l ? bodyOf(l, p, fall.current) : null);
  const labels = $derived(l && body ? [...(locked ? [] : placeLabels(l, body, newtons, measure)), ...captions(l, t.moved > 0, measure)] : []);
  const len = $derived(l ? ARM.length * l.metre : 0);
  /** Diyagramda henüz kuvvet konmamış kesimler: numaraları yerlerinde durur. */
  const open = $derived(
    body && free && !dropped
      ? [
          { id: 'pin', no: 1, at: body.a, empty: p.pin === 'none' },
          { id: 'rope', no: 2, at: body.b, empty: p.rope === 'none' },
          { id: 'hang', no: 3, at: body.h, empty: p.hang === 'none' },
        ].filter((cut) => cut.empty)
      : [],
  );

  function choose(value: string): void {
    oninteract?.();
    setParam(site, p[site] === value ? 'none' : value);
  }
  function drop(): void {
    oninteract?.();
    if (!p.release) {
      const next = faultOf(p);
      if (next) seen = { ...seen, [next]: (seen[next] ?? 0) + 1 };
    }
    setParam('release', !p.release);
  }

  onMount(() => (stage ? observeStageSize(stage, (measured) => (size = measured)) : undefined));
</script>

{#snippet armShape(x: number, y: number, turn: number)}
  <g transform="rotate({turn} {x} {y})">
    <rect x={x - HALF} y={y - HALF} width={len + 2 * HALF} height={2 * HALF} rx={HALF} class="arm" />
    <circle cx={x} cy={y} r="3.5" class="hole" />
    <circle cx={x + len} cy={y} r="3.5" class="hole" />
  </g>
{/snippet}
{#snippet cutMark(at: { x: number; y: number }, no: number, current: boolean)}
  {#if current}<circle cx={at.x} cy={at.y} r="13" class="halo" />{/if}
  <circle cx={at.x} cy={at.y} r="9" class="cut" />
  <text x={at.x} y={at.y + 4.4} class="cut-no">{no}</text>
{/snippet}

<div class="view" data-sim-view>
  <div data-sim-pane>
    <div class="stage" data-sim-stage bind:this={stage}>
      {#if l && body}
        {@const s = l.scene}
        {@const top = s.y - ARM.rise * l.metre}
        {@const hx = s.x + p.d * l.metre}
        {@const sign = signBox(hx, s.y + HANGER)}
        {@const w = len + 2 * (HALF + MARGIN)}
        <svg width={l.width} height={l.height} role="img" aria-label={label}>
          <!-- Gerçek sahne hep durur; kol çekilince yeri kesik çizgiyle kalır. Halat mafsalın tam üstünden çıkar: eğimi T okununkidir. -->
          <Support x={s.x} y={s.y} wall={{ top: top - 10, bottom: s.y + 36 }} />
          <path d="M{s.x - WALL} {top - 5}L{s.x} {top}L{s.x - WALL} {top + 5}Z" class="lug" />
          <line x1={s.x} y1={top} x2={s.x + len} y2={s.y} class="rope" />
          <line x1={hx} y1={s.y} x2={hx} y2={sign.top} class="rope" />
          <rect x={sign.left} y={sign.top} width={sign.right - sign.left} height={sign.bottom - sign.top} rx="3" class="sign" />
          <text x={hx} y={sign.top + 16.5} class="sign-text">KAFE</text>
          {#if t.moved > 0}<rect x={s.x - HALF} y={s.y - HALF} width={len + 2 * HALF} height={2 * HALF} rx={HALF} class="ghost" />{/if}

          {@render armShape(body.a.x, body.a.y, body.turn)}
          {#if t.traced > 0}
            <!-- Ayırma sınırı: kesim kesim çizilir, sonra kolla birlikte gider. -->
            <rect
              x={body.a.x - HALF - MARGIN} y={body.a.y - HALF - MARGIN + 4} width={w} height={2 * (HALF + MARGIN) - 8} rx="13"
              transform="rotate({body.turn} {body.a.x} {body.a.y})" class="border" class:faint={t.moved > 0} opacity={t.moved > 0 ? 0.55 : t.traced}
            />
            {#each sceneCuts(l, p.d) as at, i (i)}
              {#if p.pull >= i + 1}{@render cutMark(at, i + 1, free && !locked && SITES[i]!.id === site)}{/if}
            {/each}
          {/if}

          {#if free && !locked}
            {#each body.marks as m (m.id)}
              {@const bad = wrongSites.includes(m.site) && FAULTS[fault!].kind === 'wrong' && !(m.id === 'p' && fault === 'hangBoth') && !(fault === 'pinMoment' && m.id !== 'm')}
              {#if m.id === 'm'}
                <g class:bad class="moment">
                  <path d="M{m.at.x + 25} {m.at.y - 9}A26 26 0 0 0 {m.at.x - 9} {m.at.y - 25}" class="arc" />
                  <path d="M{m.at.x - 18} {m.at.y - 20}l8 -10l3 11Z" class="arc-head" />
                  {#if bad}<path d="M{m.at.x + 9} {m.at.y - 32}l12 12m0 -12l-12 12" class="cross" />{/if}
                </g>
              {:else}
                <Arrow at={m.at} ux={m.ux} uy={m.uy} anchor={m.anchor} length={m.length} tone={bad ? 'wrong' : m.tone} dashed={m.value === null} />
              {/if}
            {/each}
            {#each open as cut (cut.id)}{@render cutMark(cut.at, cut.no, cut.id === site)}{/each}
          {/if}
          <text x={s.x + 5} y={s.y - 19} class="point">A</text>
          {#each labels as m (m.id)}
            {#if m.id === 'scene' || m.id === 'diagram'}
              <text x={m.x} y={m.y} class="cap" data-label>{m.text}</text>
            {:else}
              <text x={m.x} y={m.y} class="label" font-size={LABEL_SIZE} data-label>{m.text}{#if m.sub}<tspan dy="3" font-size={SUB_SIZE}>{m.sub}</tspan>{/if}{#if m.value}<tspan dy={m.sub ? -3 : 0}>{` ${m.value}`}</tspan>{/if}</text>
            {/if}
          {/each}
        </svg>
      {/if}
    </div>

    <SimToolbar sim={freebodySim} {locked} {status}>
      {#snippet hint()}Her kesime bir kuvvet koy, sonra kolu bırak.{/snippet}
    </SimToolbar>
    <p class="key small muted" data-sim-key>Turuncu ok yük, mavi ok mesnet tepkisidir. Kesik okun büyüklüğü daha bilinmiyor.</p>
  </div>

  <!-- Kurma paneli: sözleşmenin kontrol parçası. Telefonda çizimin hemen altında, geniş ekranda sağ sütunun başında. -->
  <div class="build" data-sim-controls>
    <div class="sites" role="group" aria-label="Kolun kuvvetleri">
      {#each SITES as entry, i (entry.id)}
        <button
          type="button" class="site" class:filled={!locked && p[entry.id] !== 'none'} class:wrong={wrongSites.includes(entry.id)}
          aria-pressed={site === entry.id} disabled={locked} onclick={() => (site = entry.id)}
        >
          <span class="no" aria-hidden="true">{wrongSites.includes(entry.id) ? '✗' : i < 3 ? i + 1 : '+'}</span>
          <span>{entry.name}</span>
          {#if !locked && p[entry.id] !== 'none'}<span class="sr-only">(seçildi)</span>{/if}
        </button>
      {/each}
    </div>
    <fieldset>
      <legend>{locked ? 'Kestiğin bağın yerine ne koyarsın?' : active.ask}</legend>
      <div class="options">
        {#each active.options as option (option.value)}
          <button type="button" class="pick" aria-pressed={p[site] === option.value} disabled={locked} onclick={() => choose(option.value)}>
            {locked ? 'Seçenek' : option.label}
          </button>
        {/each}
      </div>
    </fieldset>
    <button type="button" class="button button--primary" disabled={locked} onclick={drop}>{dropped ? 'Kolu yeniden tut' : 'Kolu bırak'}</button>
    <div class="verdict {verdict?.tone ?? ''}" aria-live="polite">
      {#if verdict}<p><strong>{verdict.title}</strong> {verdict.why}</p>
      {:else}<p class="muted">Bıraktığında kolu yalnızca koyduğun kuvvetler tutar.</p>{/if}
    </div>
  </div>

  {@render children?.()}

  <div class="readout" data-sim-readout>
    <table>
      <caption class="sr-only">Mesnet tepkileri ve denge denklemleri</caption>
      <tbody>
        {#each rows as row (row.id)}
          <tr>
            <th scope="row">{row.name} <span class="symbol">{row.symbol}{#if row.sub}<sub>{row.sub}</sub>{/if}</span></th>
            <td>{row.value ?? '—'}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>

  <SettledStatus text={label} />
</div>

<style>
  svg { display: block; font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; }
  .arm { fill: #c9a26b; stroke: #6d5230; stroke-width: 1.5; }
  .hole { fill: #0c1324; }
  .ghost { fill: none; stroke: var(--muted); stroke-width: 1.5; stroke-dasharray: 4 4; }
  .border { fill: none; stroke: var(--warn); stroke-width: 2; stroke-dasharray: 7 5; }
  .border.faint { stroke-width: 1.5; }
  .cut { fill: var(--warn); stroke: #0c1324; stroke-width: 1.5; }
  .halo { fill: none; stroke: var(--warn); stroke-width: 2; }
  .cut-no { fill: #0c1324; font-size: 12px; font-weight: 800; text-anchor: middle; letter-spacing: 0; }
  .lug { fill: var(--muted); }
  .rope { stroke: #d9dfec; stroke-width: 2.5; }
  .sign { fill: var(--surface-2); stroke: #d9dfec; stroke-width: 1.5; }
  .sign-text { fill: var(--text); font-size: 12px; font-weight: 700; text-anchor: middle; }
  .point { fill: var(--text); font-size: 14px; font-weight: 700; }
  .cap { fill: var(--muted); font-size: 13px; }
  .label { fill: var(--text); font-weight: 700; paint-order: stroke; stroke: #0c1324; stroke-width: 4; stroke-linejoin: round; }
  .arc { fill: none; stroke: var(--accent); stroke-width: 3.5; stroke-dasharray: 6 4; }
  .arc-head { fill: var(--accent); }
  .bad .arc { stroke: var(--bad); }
  .bad .arc-head { fill: var(--bad); }
  .cross { fill: none; stroke: var(--text); stroke-width: 2.5; }
  .key { margin: 0; }

  .build { display: grid; grid-template-columns: minmax(0, 1fr); gap: 0.55rem; }
  .sites { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 3.4rem), 1fr)); gap: 0.35rem; }
  .site, .pick { min-width: 0; border: 2px solid var(--border); border-radius: var(--radius-sm); background: var(--surface-2); color: var(--text); font: inherit; font-size: 0.85rem; line-height: 1.2; cursor: pointer; overflow-wrap: anywhere; }
  .site { display: grid; justify-items: center; gap: 0.15rem; min-height: 2.9rem; padding: 0.2rem; font-weight: 600; }
  .no { display: grid; place-items: center; width: 1.25rem; height: 1.25rem; border: 1.5px solid var(--field-border); border-radius: 50%; font-size: 0.8rem; font-weight: 800; }
  .filled .no { border-color: var(--warn); background: var(--warn); color: #0c1324; }
  .site[aria-pressed='true'], .pick[aria-pressed='true'] { border-color: var(--accent); }
  .pick[aria-pressed='true'] { background: color-mix(in srgb, var(--accent) 22%, var(--surface-2)); font-weight: 700; }
  .site.wrong { border-color: var(--bad); }
  .site.wrong .no { border-color: var(--bad); background: none; color: var(--text); }
  fieldset { min-width: 0; margin: 0; padding: 0; border: 0; }
  legend { padding: 0; margin-bottom: 0.3rem; font-size: 0.92rem; font-weight: 600; line-height: 1.3; }
  .options { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 7.5rem), 1fr)); gap: 0.35rem; min-height: 6.15rem; align-content: start; }
  .pick { min-height: 2.9rem; padding: 0.25rem 0.55rem; text-align: start; }
  .build .button { justify-self: start; min-width: min(100%, 11rem); }
  .verdict { padding: 0.45rem 0.7rem; border-left: 4px solid var(--border); border-radius: var(--radius-sm); background: var(--surface-2); font-size: 0.9rem; line-height: 1.4; min-height: 5rem; }
  .verdict p { margin: 0; }
  .verdict.ok { border-left-color: var(--ok); }
  .verdict.bad { border-left-color: var(--bad); }
  .verdict.warn { border-left-color: var(--warn); }
</style>
