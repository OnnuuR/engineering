<script lang="ts" module>
  import { symbolParts, symbolText } from '@/lib/symbols';
  import { BACKDROP, measureIn, type Measure } from './canvas';

  /**
   * SVG ile çizen görünümlerin yazısı: `svgText` alt simgeli metni `<text>` içine yazar, `svgHalo` onun halesini çizer,
   * `svgMeasure` genişliğini ölçer.
   *
   *   {@render svgHalo(m.id)}<text id={m.id} x={m.x} y={m.y}>{@render svgText(m.text)}</text>
   *
   * Hale yazıdan önce ve ayrı çizilir; yazının kendi `stroke`u yoktur. Olsaydı her parça halesini bir öncekinin üstüne
   * çizer, alt simgeninki tabanın kenarını örterdi (`writeLabel` ile aynı sıra).
   *
   * `y` taban çizgisidir (`dominant-baseline` verilmez): orta hizada her parça kendi ortasına oturur, iniş kaybolurdu.
   * Tuvale çizenler bunu indirmesin diye `canvas.ts`ten ayrıdır. Alt simge oradakiyle aynı boyda ve aynı iniştedir (12 px ve
   * üstündeki yazıda: tuvaldeki alt sınır burada yoktur).
   */
  export { svgHalo, svgMeasure, svgText };

  let pen: CanvasRenderingContext2D | null = null;

  /** SVG yazısının genişliği [px], `root` içinde: tuvalin ölçüsü, artı öğrencinin açtığı harf ve sözcük aralığı. */
  function svgMeasure(root: Element): Measure {
    pen ??= document.createElement('canvas').getContext('2d');
    if (!pen) return (text, size) => symbolText(text).length * size * 0.7;
    const measure = measureIn(pen);
    const { letterSpacing, wordSpacing } = getComputedStyle(root);
    const [letter, word] = [letterSpacing, wordSpacing].map((value) => parseFloat(value) || 0) as [number, number];
    return (text, size, weight) =>
      measure(text, size, weight) + symbolText(text).length * letter + (text.match(/\s/g)?.length ?? 0) * word;
  }
</script>

<!-- `dy` parçanın kendi boyuyla ölçülür: 0,2 × 0,75 = 0,15 em iner, sonraki parça o kadar çıkar. -->
{#snippet svgText(text: string)}
  {#each symbolParts(text) as part, i}<tspan dy={i ? (i % 2 ? '0.2em' : '-0.15em') : undefined} font-size={i % 2 ? '75%' : undefined}>{part}</tspan>{/each}
{/snippet}

<!-- Yazının kopyası: çizgisi olmayan yazı, çizgiyi `<use>`tan alır. -->
{#snippet svgHalo(id: string)}
  <use href="#{id}" stroke={BACKDROP} stroke-width="4" stroke-linejoin="round" />
{/snippet}
