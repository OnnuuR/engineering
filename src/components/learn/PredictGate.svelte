<script lang="ts">
  import AnswerMark from './AnswerMark.svelte';
  import GateFigure from './GateFigure.svelte';
  import type { PredictConfig } from './types';

  /**
   * Tahmin kapısı: öğrenci bir tahmine bağlanmadan simülasyon açılmaz.
   * Tahmin-gözlem farkı merak boşluğu açar; yanlış tahmin, ardından gelen
   * gösterimi daha akılda kalıcı yapar.
   */
  interface Props {
    predict: PredictConfig;
    chosen: string | undefined;
    onchoose: (id: string) => void;
  }

  let { predict, chosen, onchoose }: Props = $props();

  /**
   * Yan yana duran seçeneklerin sütunu telefonda 8rem'e iner: bir iki sözcüklük cevap ("Azalır")
   * oraya sığar, cümle uzunluğundaki seçenek ise beş altı satıra bölünür ve seçenekler satır satır
   * karşılaştırılamaz. Bu uzunluğu aşan bir seçenek varsa hepsi alt alta, tam genişlikte dizilir.
   */
  const SIDE_BY_SIDE_MAX_CHARS = 24;

  const chosenOption = $derived(predict.options.find((o) => o.id === chosen));
  const answered = $derived(chosenOption !== undefined);
  const stacked = $derived(predict.options.some((o) => o.label.length > SIDE_BY_SIDE_MAX_CHARS));
</script>

<fieldset class="gate" class:answered>
  <legend>
    <!-- İki blok görsel olarak alt alta durur; grubun erişilebilir adında ise art arda okunur
         ("Tahminin Su, ortası daralan…"). Gizli iki nokta ikisini ayırır. -->
    <span class="eyebrow">{answered ? 'Tahminin' : 'Önce tahmin et'}</span><span class="sr-only">:</span>
    <span class="prompt">{predict.prompt}</span>
  </legend>

  {#if predict.figure}
    <GateFigure name={predict.figure} />
  {/if}

  <div class="options" class:stacked>
    {#each predict.options as option (option.id)}
      {@const isChosen = option.id === chosen}
      <!-- `disabled` değil `aria-disabled`: kapanan düğme odağı <body>'ye düşürür, ekran okuyucu
           kullanıcısı yerini kaybeder. Cevaplanmış kapıda tıklamayı `onchoose` zaten yok sayar. -->
      <button
        type="button"
        class="option"
        class:chosen={isChosen}
        class:correct={answered && option.correct}
        class:wrong={isChosen && !option.correct}
        aria-pressed={isChosen}
        aria-disabled={answered}
        onclick={() => onchoose(option.id)}
      >
        {option.label}
        {#if answered && option.correct}
          <AnswerMark correct />
        {:else if isChosen}
          <AnswerMark correct={false} wrongText="senin tahminin, yanlış" />
        {/if}
      </button>
    {/each}
  </div>

  <div class="feedback" aria-live="polite">
    {#if chosenOption}
      <p>
        <strong>{chosenOption.correct ? 'Doğru tahmin.' : 'Yaygın bir tahmin, ama yanlış.'}</strong>
        {chosenOption.feedback}
      </p>
    {:else}
      <p class="muted small">Cevabını seçince simülasyon açılır ve sonucu kendi gözünle görürsün.</p>
    {/if}
  </div>
</fieldset>

<style>
  .gate {
    /* `fieldset` varsayılan olarak içeriğinin en dar hâlinden dar olamaz; büyütülmüş yazıda sütunu taşırır. */
    min-width: 0;
    margin: 0;
    padding: 1.1rem 1.2rem;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--surface);
  }

  legend {
    padding: 0;
    float: left;
    width: 100%;
    margin-bottom: 0.9rem;
  }

  .prompt {
    display: block;
    font-size: 1.15rem;
    font-weight: 650;
    line-height: 1.4;
  }

  .options {
    clear: both;
    display: flex;
    flex-wrap: wrap;
    gap: 0.6rem;
  }

  .option {
    flex: 1 1 8rem;
    /* Satırda tek başına kalan seçenek kutudan genişse (iki kat yazıda "Değişmez") daralır ve sözcük bölünür. */
    min-width: 0;
    min-height: 3rem;
    padding: 0.6rem 1rem;
    border: 2px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--surface-2);
    font-weight: 650;
    cursor: pointer;
  }

  /* Tek sütunlu ızgara, esnek sütun değil: Chromium esnek sütundaki düğmeyi sütunun değil kendi
     içeriğinin genişliğine göre boyutlandırır; iki kat yazıda seçenekler kapıdan, onunla birlikte
     sayfadan taşıyordu. Izgaranın `minmax(0, …)` sütunu düğmeyi kapının genişliğinde tutar. */
  .options.stacked {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
  }

  .option:hover:not([aria-disabled='true']) {
    border-color: var(--accent);
  }

  .option[aria-disabled='true'] {
    cursor: default;
    opacity: 0.6;
  }

  .option.correct {
    border-color: var(--ok);
    opacity: 1;
  }

  .option.wrong {
    border-color: var(--bad);
    opacity: 1;
  }

  /*
   * Büyütülmüş yazıda kapının ve seçeneklerin yan payı yazıya kalır: seçeneğin uzun sözcüğü
   * ("ağırlığının") bölünmez. JavaScript'siz kapı aynı payı alır (şablon, `.lab-fallback`):
   * soru satırları canlanırken yerinden oynamaz. Eşik: global.css, `body`.
   */
  @container page (max-width: 16em) {
    .gate,
    .option {
      padding-inline: 0.25rem;
    }
  }

  .feedback {
    margin-top: 0.9rem;
  }

  .feedback p {
    margin: 0;
  }
</style>
