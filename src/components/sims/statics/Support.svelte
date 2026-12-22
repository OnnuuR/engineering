<script lang="ts">
  /** Mesnet simgeleri. Bu sayfa yalnızca duvardaki sabit mafsalı kullanır; kayar mesnet ve ankastre kiriş sayfasıyla gelir. */
  let { x, y, wall }: { x: number; y: number; wall: { top: number; bottom: number } } = $props();
  const uid = $props.id();
</script>

<defs>
  <pattern id="{uid}-h" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
    <line x1="0" y1="0" x2="0" y2="7" stroke="var(--muted)" stroke-width="2" />
  </pattern>
</defs>
<rect x={x - 26} y={wall.top} width="12" height={wall.bottom - wall.top} fill="url(#{uid}-h)" />
<line x1={x - 14} y1={wall.top} x2={x - 14} y2={wall.bottom} stroke="var(--muted)" stroke-width="2.5" />
<path d="M{x - 14} {y - 13}L{x + 3} {y - 5}V{y + 5}L{x - 14} {y + 13}Z" fill="var(--surface-2)" stroke="var(--muted)" stroke-width="2" />
