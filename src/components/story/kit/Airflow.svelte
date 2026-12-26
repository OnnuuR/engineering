<script lang="ts">
  import { clamp, lerp, loop, ramp } from '../engine';
  import { LINE_STEP, pointAt, type Airflow, type Point } from './airflow';

  /**
   * Kanadın çevresinden akan hava: duman çizgileri, içlerinde akışın hızıyla giden zerreler ve hava koptuysa arkada dönen
   * girdaplar. `x`, `y` kanadın dönme noktası, `chord` veterin boyu [çizim birimi]; `run` havanın başından beri aldığı yol
   * [veter]: hız değişirse sahne yolu kendisi toplar ve izleri `stretch` ile uzatır.
   */
  interface Props { flow: Airflow; x: number; y: number; chord: number; run: number; stretch?: number; opacity?: number }
  let { flow, x, y, chord, run, stretch = 1, opacity = 1 }: Props = $props();
  const uid = $props.id();
  const at = ([px, py]: Point) => `${(x + px * chord).toFixed(1)} ${(y + py * chord).toFixed(1)}`;
  const lines = $derived([...flow.over, ...flow.under]);
  const paths = $derived(lines.map((line) => `M${line.map(at).join('L')}`).join(''));

  /** Zerrelerin aralığı [veter/hız], izinin boyu [nokta] ve baştan kuyruğa incelmesi: uzaklık payı, yarı kalınlık */
  const GAP = 1.15;
  const LENGTH = 11;
  const TAPER = [[0, 2.2], [0.1, 2.15], [0.3, 1.7], [0.6, 1], [1, 0.25]] as const;
  const drops = $derived(
    lines
      .flatMap((line, lane) => {
        const count = Math.max(1, Math.round((line.length * LINE_STEP) / GAP));
        return Array.from({ length: count }, (_, i) => {
          const head = (run / LINE_STEP + ((i + ((lane * 0.618) % 1)) * line.length) / count) % line.length;
          const spine = TAPER.map(([part]) => pointAt(line, Math.max(0, head - LENGTH * stretch * part)));
          const edge = (side: 1 | -1) =>
            spine.map(([px, py], j) => {
              const [[ax, ay], [bx, by]] = [spine[Math.max(0, j - 1)]!, spine[Math.min(spine.length - 1, j + 1)]!];
              const size = Math.hypot(bx - ax, by - ay) || 1;
              const w = side * TAPER[j]![1];
              return `${(x + px * chord - ((by - ay) / size) * w).toFixed(1)} ${(y + py * chord + ((bx - ax) / size) * w).toFixed(1)}`;
            });
          return `M${edge(1).join('L')}L${edge(-1).reverse().join('L')}A2.2 2.2 0 0 0 ${edge(1)[0]}Z`;
        });
      })
      .join(''),
  );

  /** Kopuk bölgenin üst ve alt sınırı: kanada en yakın iki çizginin, kopma noktasından ve firar kenarından sonrası */
  const torn = $derived(ramp(flow.tail[0] - flow.leave[0], 0.12, 0.4));
  const roof = $derived(flow.over[0]!.filter(([px]) => px > flow.leave[0]));
  const floor = $derived(flow.under[0]!.filter(([px]) => px > flow.tail[0]));
  const heightAt = (line: readonly Point[], px: number) => (line.find(([qx]) => qx >= px) ?? line.at(-1)!)[1];
  const SWIRLS = 5;
  const swirls = $derived(
    Array.from({ length: torn > 0 ? SWIRLS : 0 }, (_, i) => {
      const u = loop(run, 4, i / SWIRLS);
      const px = lerp(flow.leave[0] + 0.14, flow.tail[0] + 1.4, u);
      const top = heightAt(roof, px);
      // Firar kenarına dek alt sınır kanadın üst yüzüdür.
      const bottom = px < flow.tail[0] ? lerp(flow.leave[1], flow.tail[1], (px - flow.leave[0]) / (flow.tail[0] - flow.leave[0])) : heightAt(floor, px);
      const room = Math.max(0, bottom - top) / 2;
      return { px, py: (top + bottom) / 2 + (i % 2 ? 0.2 : -0.2) * room, r: clamp(room * 0.8, 0.02, 0.19) * chord, turn: i % 2 ? -1 : 1, seen: ramp(u, 0, 0.12) * (1 - ramp(u, 0.7, 1)) };
    }),
  );
  /** Girdap: içe doğru dönen sarmal, birim yarıçap */
  const SPIRAL = `M${Array.from({ length: 56 }, (_, i) => {
    const [angle, r] = [i * 0.2, 1 - i / 62];
    return `${(r * Math.cos(angle)).toFixed(2)} ${(r * Math.sin(angle)).toFixed(2)}`;
  }).join('L')}`;
</script>

{#if opacity > 0.01}
  <g {opacity} fill="none" stroke-linecap="round" stroke-linejoin="round">
    {#if torn > 0.01}
      <defs>
        <linearGradient id="{uid}-wake" gradientUnits="userSpaceOnUse" x1={x + flow.leave[0] * chord} x2={x + (flow.tail[0] + 1.5) * chord}>
          <stop stop-color="#ff5140" stop-opacity="0.62" /><stop offset="0.5" stop-color="#ff5140" stop-opacity="0.36" /><stop offset="1" stop-color="#ff5140" stop-opacity="0" />
        </linearGradient>
      </defs>
      <path d="M{at(flow.leave)}L{roof.map(at).join('L')}L{[...floor].reverse().map(at).join('L')}L{at(flow.tail)}Z" fill="url(#{uid}-wake)" opacity={torn} />
      {#each swirls as { px, py, r, turn, seen }, i (i)}
        <g transform="translate({at([px, py])}) scale({turn} 1) rotate({(run * 420) % 360})" opacity={seen * torn}>
          <path d={SPIRAL} transform="scale({r})" stroke="#a81f2b" stroke-width={5 / r} opacity="0.22" />
          <path d={SPIRAL} transform="scale({r})" stroke="#fff" stroke-width={2.8 / r} />
        </g>
      {/each}
    {/if}
    <defs><path id="{uid}-lines" d={paths} /></defs>
    <use href="#{uid}-lines" stroke="#1d5fd6" stroke-width="5" opacity="0.12" /><use href="#{uid}-lines" stroke="#fff" stroke-width="1.8" opacity="0.6" />
    <path d={drops} fill="#fff" stroke="#1d5fd6" stroke-opacity="0.2" stroke-width="3" paint-order="stroke" />
  </g>
{/if}
