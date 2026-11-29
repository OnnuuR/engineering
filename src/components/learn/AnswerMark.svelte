<script lang="ts">
  /**
   * Cevaplanmış bir seçeneğin doğru/yanlış işareti. Kenarlık rengi tek başına yetmez:
   * kırmızı ile yeşili ayıramayan da, ekran okuyucu kullanan da hangi seçeneğin doğru
   * olduğunu öğrenebilmeli. Simge görene, gizli metin ekran okuyucuya söyler; metin
   * düğmenin içinde durduğu için gezinirken de odaklanınca da okunur.
   */
  interface Props {
    correct: boolean;
    /** Yanlış seçimin ekran okuyucuya söylenişi */
    wrongText?: string;
  }

  let { correct, wrongText = 'senin cevabın, yanlış' }: Props = $props();
</script>

<!-- Baştaki boşluk ifadeyle yazılır: Svelte etiket başındaki boşluğu atar, metin etikete yapışırdı. -->
<span class="mark" class:correct aria-hidden="true">{correct ? '✓' : '✗'}</span><span class="sr-only"
  >{' '}({correct ? 'doğru cevap' : wrongText})</span
>

<style>
  .mark {
    margin-left: 0.4em;
    color: var(--bad);
    font-weight: 800;
  }

  .mark.correct {
    color: var(--ok);
  }
</style>
