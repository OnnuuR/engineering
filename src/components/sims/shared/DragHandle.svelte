<script lang="ts">
  /**
   * Çizimin üstündeki düşey sürükleme tutamacı. Dokunmatik kısayoldur: aynı parametre klavye ve
   * ekran okuyucu için görünümün altındaki kaydırıcıdadır; tutamaç bu yüzden sekme sırasında
   * değildir ve erişilebilirlik ağacından gizlidir.
   *
   * Yalnızca görünüştür: neyin sürüklendiğini ve yolun değere nasıl çevrildiğini görünüm bilir.
   * Sahnenin (`position: relative`) doğrudan çocuğu olarak yerleştirilir.
   */
  interface Props {
    /** Tutamacın merkezi, sahnenin sol üst köşesine göre [px] */
    x: number;
    y: number;
    dragging: boolean;
    /** Çizimin geri kalanıyla birlikte solması gerektiğinde saydamlığı (0-1); verilmezse tam görünür */
    opacity?: number;
    onpointerdown: (event: PointerEvent) => void;
    onpointermove: (event: PointerEvent) => void;
    /** Bırakma ve tarayıcının hareketi iptal etmesi (`pointercancel`) aynı yoldan biter. */
    onpointerup: (event: PointerEvent) => void;
  }

  let { x, y, dragging, opacity, onpointerdown, onpointermove, onpointerup }: Props = $props();
</script>

<button
  type="button"
  class="handle"
  class:dragging
  tabindex="-1"
  aria-hidden="true"
  style:left="{x}px"
  style:top="{y}px"
  style:opacity
  {onpointerdown}
  {onpointermove}
  {onpointerup}
  onpointercancel={onpointerup}
>
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
    <path d="M12 3l4 5H8zM12 21l-4-5h8z" fill="currentColor" />
  </svg>
</button>

<style>
  .handle {
    position: absolute;
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: transparent;
    color: var(--accent-ink);
    transform: translate(-50%, -50%);
    cursor: ns-resize;
    touch-action: none;
  }

  .handle::before {
    content: '';
    position: absolute;
    inset: 9px;
    border: 2px solid var(--accent-ink);
    border-radius: 50%;
    background: var(--accent);
    box-shadow: 0 0 0 0 rgb(92 200 255 / 0.5);
    animation: pulse 2.2s ease-out 3;
  }

  .handle.dragging::before {
    inset: 6px;
    animation: none;
  }

  .handle svg {
    position: relative;
  }

  @keyframes pulse {
    0% {
      box-shadow: 0 0 0 0 rgb(92 200 255 / 0.55);
    }
    100% {
      box-shadow: 0 0 0 16px rgb(92 200 255 / 0);
    }
  }
</style>
