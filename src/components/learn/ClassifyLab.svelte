<!-- Stil bileşenle birlikte JavaScript parçasında gelir (`css="injected"`). Şablon bu adayı her kavram sayfası için içe
     aktarır; Astro ada stillerini şablonun bütün sayfalarına yazar, simülasyonlu sayfalar da kullanmadıkları stili indirirdi. -->
<svelte:options css="injected" />

<script lang="ts">
  import { onMount, tick } from 'svelte';
  import {
    PASSES,
    VERDICTS,
    answersOf,
    feedbackOf,
    pick,
    readAttempt,
    replyOf,
    resultOf,
    serialize,
    tally,
    verdictOf,
    type ClassifyData,
    type Outcome,
  } from '@/lib/content/classify';
  import { releaseHoldAfterFrames } from '@/lib/layout/hold';
  import { addAskAnswer, addCompletedChallenge, getProgress, updateProgress } from '@/lib/progress';
  import ClassifyFigure from './classify-figures/ClassifyFigure.svelte';
  import PredictGate from './PredictGate.svelte';
  import type { PredictConfig } from './types';

  /**
   * Simülasyonsuz sayfanın etkileşimi (Katman C): öğrenci her örnekte iddianın ölçütün hangi sorusunda
   * takıldığını (ilk "hayır") seçer. Kurallar (hak sayısı, birden çok doğru soru, sayaç, kaydın biçimi) saf
   * modüldedir (`lib/content/classify.ts`); bileşen durumu çizer, odağı ve kaydı yönetir.
   *
   * Kayıt görevlerin alanlarını kullanır: `asks[örnek]` verilen seçimler ("ilk/ikinci"), `challenges`
   * yalnızca ilk seçimde bilinen örnekler.
   */
  interface Props {
    conceptId: string;
    predict: PredictConfig;
    classify: Omit<ClassifyData, 'items'> & {
      items: ReadonlyArray<Omit<ClassifyData['items'][number], 'see'> & { see?: { url: string; title: string } }>;
    };
  }
  let { conceptId, predict, classify }: Props = $props();

  // Sayfanın verisi ömrü boyunca değişmez: başlangıç değerleri bir kez okunur.
  // svelte-ignore state_referenced_locally
  const { criteria, items, before, after } = classify;
  // svelte-ignore state_referenced_locally
  const stored = getProgress(conceptId);
  // svelte-ignore state_referenced_locally
  let prediction = $state(predict.options.some((o) => o.id === stored.prediction) ? stored.prediction : undefined);
  let attempts = $state.raw(items.map((i) => readAttempt(criteria, i, stored.asks[i.id])));
  // svelte-ignore state_referenced_locally
  let index = $state(Math.max(0, attempts.findIndex((a) => a.outcome === 'open')));
  let root: HTMLElement | undefined = $state();
  let caseEl: HTMLElement | undefined = $state();
  let heading: HTMLElement | undefined = $state();
  let resultEl: HTMLElement | undefined = $state();

  const open = $derived(prediction !== undefined);
  const item = $derived(items[index]!);
  const attempt = $derived(attempts[index]!);
  const done = $derived(attempt.outcome !== 'open');
  const answers = $derived(answersOf(criteria, item));
  const verdict = $derived(VERDICTS[verdictOf(criteria, item)]);
  const result = $derived(resultOf(criteria, item, attempt.picks));
  const counts = $derived(tally(attempts));
  const nextIndex = $derived(attempts.findIndex((a) => a.outcome === 'open'));

  const choices = [
    ...criteria.map((c, n) => ({ id: c.id, no: `${n + 1}`, title: c.title, detail: c.question })),
    { id: PASSES, no: '', title: 'Hiçbirinde takılmıyor', detail: 'Üç sorunun da cevabı evet.' },
  ];
  const STATUS: Record<Exclude<Outcome, 'open'>, { mark: string; text: string }> = {
    first: { mark: '✓', text: 'ilk seçimde bildin' },
    second: { mark: '', text: 'ikinci seçimde buldun' },
    missed: { mark: '✗', text: 'bilemedin' },
  };

  const pickText = (chosen: boolean, right: boolean) => (!chosen ? 'doğru seçenek' : right ? 'seçimin doğru' : 'seçimin yanlış');

  function predictAnswer(id: string): void {
    if (open) return;
    prediction = id;
    updateProgress(conceptId, { prediction: id });
  }

  /**
   * Seçimden sonra sonucu ekrana getirir. Klavyeyle seçildiyse (`keyboard`) odak düğmededir ve düğme yapışkan
   * çubukların ya da üstte kalan şemanın altına girmez (WCAG 2.4.11): kaydırma, düğmenin payı bitince durur. Payı
   * odaklanmanın kullandığı CSS söyler (`scroll-margin-top`, `scroll-padding-top`). Dokunarak seçende sonuç önceliklidir.
   */
  function reveal(button: HTMLElement, keyboard: boolean): void {
    if (!resultEl) return;
    if (!keyboard) return resultEl.scrollIntoView({ block: 'nearest' });
    const px = (value: string) => parseFloat(value) || 0;
    const missing = resultEl.getBoundingClientRect().bottom + px(getComputedStyle(resultEl).scrollMarginBottom) - window.innerHeight;
    const covered = px(getComputedStyle(button).scrollMarginTop) + px(getComputedStyle(document.documentElement).scrollPaddingTop);
    const top = Math.min(Math.max(0, missing), button.getBoundingClientRect().top - covered);
    if (top !== 0) window.scrollBy({ top });
  }

  async function choose(id: string, event: MouseEvent & { currentTarget: HTMLElement }): Promise<void> {
    const button = event.currentTarget;
    // Klavyeyle basılan düğmenin tıklamasında basış sayısı sıfırdır.
    const keyboard = event.detail === 0;
    const next = pick(criteria, item, attempt, id);
    if (next === attempt) return;
    attempts = attempts.with(index, next);
    addAskAnswer(conceptId, item.id, serialize(next));
    if (next.outcome === 'first') addCompletedChallenge(conceptId, item.id);
    // Odak düğmede kalır (ekran okuyucu sonucu canlı bölgeden duyar).
    await tick();
    reveal(button, keyboard);
  }

  async function show(to: number): Promise<void> {
    index = to;
    await tick();
    heading?.focus({ preventScroll: true });
    caseEl?.scrollIntoView({ block: 'start' });
  }

  onMount(() => releaseHoldAfterFrames(root));
</script>

<div class="lab" bind:this={root}>
  <PredictGate {predict} chosen={prediction} onchoose={predictAnswer} invite="Cevabını seçince üç soru ve örnekler açılır." />

  <div class="bench" class:locked={!open} role="group" aria-label="Alıştırma">
    <div class="inner" inert={!open} aria-hidden={!open}>
      <div class="rules">
        <p>{before}</p>
        <p>{after}</p>
      </div>

      <div class="case" class:done data-case={item.id} data-outcome={attempt.outcome} bind:this={caseEl}>
        <div class="title">
          <p class="eyebrow">Örnek {index + 1} / {items.length}</p>
          <h3 tabindex="-1" bind:this={heading}>{item.title}</h3>
          <p class="claim">“{item.claim}”</p>
        </div>
        <div class="figure">
          <ClassifyFigure
            name={item.figure}
            alt={item.alt}
            places={item.places}
            between={item.between}
            revealed={done}
            verdict={verdictOf(criteria, item)}
          />
        </div>
        <div class="work">
          <fieldset>
            <legend>İlk “hayır” hangi soruda?</legend>
            <!-- `aria-disabled` (`disabled` değil): kapanan düğme odağı <body>'ye düşürürdü (PredictGate). -->
            {#each choices as choice (choice.id)}
              {@const chosen = attempt.picks.includes(choice.id)}
              {@const right = answers.includes(choice.id)}
              {@const marked = chosen || (done && right)}
              <!-- Sorunun cevabı ile seçimin doğruluğu ayrı ayrı ve sözle yazılır: yalnız ✓, "Aynı akış mı?"nın yanında
                   "evet" diye okunurdu, oysa doğru seçim cevabı "hayır" olan sorudur. -->
              {@const reply = choice.no && (done || chosen) ? replyOf(item, choice.id) : ''}
              <button
                type="button"
                class="option"
                class:correct={marked && right}
                class:wrong={marked && !right}
                aria-pressed={chosen}
                aria-disabled={done || chosen}
                onclick={(event) => choose(choice.id, event)}
              >
                <span class="name">
                  {#if choice.no}<span class="no">{choice.no}</span>{/if}
                  <span>{choice.title}{#if reply}{' '}<span class="reply">{reply}</span>{/if}</span>
                  {#if marked}
                    <span class="pick"><span aria-hidden="true">{right ? '✓' : '✗'}</span>{' '}{pickText(chosen, right)}</span>
                  {/if}
                </span>
                <span class="detail">{choice.detail}</span>
              </button>
            {/each}
          </fieldset>

          <div class="result" aria-live="polite" bind:this={resultEl}>
            {#if done}
              <!-- İkinci seçim de yanlışsa onun nedeni de yazılır; birincininki ilk yanlıştan sonra okunmuştu. -->
              {#if attempt.outcome === 'missed'}<p>{feedbackOf(criteria, item, attempt.picks.at(-1)!)}</p>{/if}
              <p><span class="tag {verdict.tone}">{verdict.label}</span> <strong>{result.headline}</strong></p>
              <p>{result.reason} {item.why}</p>
            {:else if attempt.picks.length > 0}
              <p>{feedbackOf(criteria, item, attempt.picks[0]!)} <strong>Bir hakkın daha var.</strong></p>
            {/if}
          </div>
          {#if done && item.see}
            <p class="small"><a href={item.see.url}>Ayrıntısı: {item.see.title}</a></p>
          {/if}
          {#if done && nextIndex >= 0}
            <button type="button" class="button button--primary" onclick={() => show(nextIndex)}>Sıradaki örnek</button>
          {/if}
        </div>
      </div>

      {#if counts.done > 0}
        <div class="results">
          <p class="small" data-tally>İlk seçimde bildiğin: <strong>{counts.first} / {items.length}</strong>. Biten örnek: {counts.done}.</p>
          <ul aria-label="Biten örnekler">
            {#each items as it, n (it.id)}
              {@const { outcome } = attempts[n]!}
              {#if outcome !== 'open'}
                {@const hukum = VERDICTS[verdictOf(criteria, it)]}
                {@const status = STATUS[outcome]}
                <li>
                  <button type="button" class="row" aria-current={n === index ? 'true' : undefined} onclick={() => show(n)}>
                    <span>{it.title}</span>
                    <span class="status {outcome}">{#if status.mark}<span aria-hidden="true">{status.mark}</span>{' '}{/if}{status.text}</span>
                    <span class="tag {hukum.tone}">{hukum.label}</span>
                  </button>
                </li>
              {/if}
            {/each}
          </ul>
        </div>
      {/if}
    </div>
    {#if !open}<p class="lock"><span>Örnekleri açmak için yukarıdan tahminini seç.</span></p>{/if}
  </div>
</div>

<style>
  .lab,
  .inner,
  .case,
  .work,
  .rules,
  .result,
  fieldset {
    display: grid;
    /* Tek sütun, içeriğinin en dar hâli kadar genişlemez (ConceptLab). */
    grid-template-columns: minmax(0, 1fr);
  }

  .lab {
    gap: 1.25rem;
    /* Kapının (PredictGate) geniş yerleşimi de bu kaba bakar. */
    container: lab / inline-size;
  }

  .bench {
    position: relative;
  }

  .inner {
    gap: 1.25rem;
    padding: 1rem;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--surface);
  }

  /* Kilit, simülasyonlu laboratuvarınkiyle aynı görünür (ConceptLab). */
  .locked .inner {
    filter: blur(5px) saturate(0.6);
    opacity: 0.45;
    pointer-events: none;
    user-select: none;
  }

  .lock {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: start center;
    margin: 0;
    padding: 4rem 1rem 1rem;
    text-align: center;
  }

  .lock span {
    min-width: 0;
    max-width: 100%;
    padding: 0.7rem 1.1rem;
    border: 1px solid var(--border);
    border-radius: 999px;
    background: var(--surface-2);
    box-shadow: var(--shadow);
    font-weight: 650;
  }

  .rules {
    gap: 0.4rem;
    max-width: 46rem;
  }

  .rules p,
  .title > *,
  .work p,
  .results p,
  .results li {
    margin: 0;
  }

  .case {
    gap: 0.75rem;
    scroll-margin-top: 1rem;
  }

  .title .claim {
    margin-top: 0.35rem;
    font-size: 1.1rem;
    line-height: 1.45;
  }

  .figure {
    max-width: 34rem;
    border-radius: var(--radius-sm);
    background: var(--surface-2);
  }

  .work {
    gap: 0.75rem;
    align-content: start;
  }

  fieldset {
    gap: 0.5rem;
    min-width: 0;
    margin: 0;
    padding: 0;
    border: 0;
  }

  legend {
    margin-bottom: 0.4rem;
    padding: 0;
    font-weight: 650;
  }

  .option {
    display: grid;
    gap: 0.1rem;
    min-width: 0;
    min-height: 3rem;
    padding: 0.5rem 0.7rem;
    border: 2px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--surface-2);
    color: var(--text);
    font: inherit;
    line-height: 1.35;
    text-align: start;
    cursor: pointer;
  }

  .option[aria-disabled='true'] {
    cursor: default;
  }

  .option:hover:not([aria-disabled='true']) {
    border-color: var(--accent);
  }

  .option.correct {
    border-color: var(--ok);
  }

  .option.wrong {
    border-color: var(--bad);
  }

  .name {
    display: flex;
    flex-wrap: wrap;
    gap: 0 0.5rem;
    font-weight: 650;
  }

  .name > :not(.no) {
    min-width: 0;
  }

  /* Dar düğmede başlık numaranın yanında kalır; sığmayan işaret alt satıra iner. */
  .name > .no + span {
    max-width: calc(100% - 1.5rem);
  }

  .reply {
    color: var(--accent);
  }

  .pick {
    margin-inline-start: auto;
    font-size: 0.92rem;
  }

  .correct .pick {
    color: var(--ok);
  }

  .wrong .pick {
    color: var(--bad);
  }

  .no {
    flex: none;
    color: var(--accent);
    font-weight: 800;
  }

  /* Koşul her örnekte düğmenin üstündedir: öğrenci soruyu hatırladığıyla değil, sözüyle uygular. */
  .detail {
    color: var(--muted);
    font-size: 0.92rem;
  }

  .result {
    gap: 0.5rem;
    scroll-margin-block: 1rem;
  }

  .button {
    justify-self: start;
  }

  .results ul {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 0.4rem;
    margin: 0.4rem 0 0;
    padding: 0;
    list-style: none;
  }

  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.2rem 0.8rem;
    width: 100%;
    min-height: 2.75rem;
    padding: 0.4rem 0.7rem;
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: none;
    color: var(--text);
    font: inherit;
    font-size: 0.95rem;
    text-align: start;
    cursor: pointer;
  }

  .row > :first-child {
    flex: 1 1 12rem;
    min-width: 0;
    font-weight: 650;
  }

  .row[aria-current] {
    border-color: var(--accent);
  }

  .status {
    color: var(--muted);
  }

  .status.first {
    color: var(--ok);
  }

  .status.missed {
    color: var(--bad);
  }

  .tag {
    white-space: normal;
  }

  /*
   * Dar ekran: seçim yaparken şema akıştadır ve düğmeleri örtmez. Örnek bitince üstte kalır: hükümle
   * birlikte çizilen yol, altındaki açıklama okunurken görünür. Düğmeler o anda işini bitirmiştir;
   * odaklanan bağlantı ve düğme şemanın altında kalmaz (kaydırma payı).
   */
  @media (max-width: 59.99rem) and (min-height: 36rem) {
    @container page (min-width: 18em) {
      .done .figure {
        position: sticky;
        top: calc(var(--sticky-height, var(--header-sticky)) + 0.5rem);
        z-index: 1;
        box-shadow:
          0 0 0 1px var(--border),
          0 0 0 0.6rem var(--surface);
      }

      .done .work :is(button, a),
      .done .result {
        scroll-margin-top: min(64vw, 23rem);
      }
    }
  }

  /* Büyütülmüş yazıda yan pay yazıya kalır (eşik: global.css, `body`). */
  @container page (max-width: 16em) {
    .inner,
    .option,
    .row {
      padding-inline: 0.25rem;
    }
  }

  /* Geniş ekran: solda şema, sağda seçim ve sonuç; koşullar laboratuvarınkiyle aynıdır (ConceptLab). */
  @media (min-width: 60rem) {
    @container lab (min-width: 56rem) {
      .case {
        grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr);
        gap: 0.9rem 1.5rem;
        align-items: start;
        scroll-margin-top: calc(var(--sticky-height, var(--header-sticky)) + 0.5rem);
      }

      .title {
        grid-column: 1 / -1;
      }

      /* Uzun açıklama okunurken ve klavyeyle aşağıdaki düğmelere inilirken şema yanında kalır. */
      .figure {
        position: sticky;
        top: calc(var(--sticky-height, var(--header-sticky)) + 0.5rem);
        max-width: none;
      }

      .results {
        max-width: 52rem;
      }
    }
  }
</style>
