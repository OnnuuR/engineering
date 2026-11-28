<script lang="ts">
  import { onDestroy } from 'svelte';
  import { getProgress, updateProgress } from '@/lib/progress';
  import { evaluateConditions } from '@/lib/sim/conditions';
  import { simContext, unlock } from '@/lib/sim/store';
  import type { ChallengeConfig } from './types';

  /**
   * Hedefli görevler. Serbest keşif tek başına zayıf öğretir; her görev
   * simülasyonda ulaşılacak somut bir durum tanımlar. Koşul bir süre kesintisiz
   * sağlanınca görev tamamlanır (kaydırıcıyı hedefin üzerinden geçirmek yetmez).
   */
  interface Props {
    conceptId: string;
    challenges: ChallengeConfig[];
    /** Görevler yalnızca öğrenci simülasyonu kendisi oynatırken değerlendirilir. */
    active: boolean;
  }

  let { conceptId, challenges, active }: Props = $props();

  const DWELL_MS = 700;
  // İçerikten gelen prop'lar adanın ömrü boyunca sabittir; ilk değeri yakalamak bilinçlidir.
  // svelte-ignore state_referenced_locally
  const stored = getProgress(conceptId);

  let completed = $state<string[]>(stored.challenges);
  let asks = $state<Record<string, string>>(stored.asks);
  let hintsOpen = $state<Record<string, boolean>>({});
  let announcement = $state('');

  const timers = new Map<string, ReturnType<typeof setTimeout>>();

  // Önceki ziyarette tamamlanan görevlerin açtığı kartlar yine açık gelsin.
  // svelte-ignore state_referenced_locally
  for (const challenge of challenges) {
    if (challenge.unlocks && stored.challenges.includes(challenge.id)) unlock(challenge.unlocks);
  }

  function isReady(challenge: ChallengeConfig): boolean {
    return !challenge.ask || asks[challenge.id] !== undefined;
  }

  function clearTimer(id: string): void {
    const timer = timers.get(id);
    if (timer !== undefined) {
      clearTimeout(timer);
      timers.delete(id);
    }
  }

  function complete(challenge: ChallengeConfig): void {
    timers.delete(challenge.id);
    if (completed.includes(challenge.id)) return;
    completed = [...completed, challenge.id];
    updateProgress(conceptId, { challenges: completed });
    if (challenge.unlocks) unlock(challenge.unlocks);
    announcement = `Görev tamamlandı: ${challenge.goal}`;
  }

  $effect(() => {
    const context = $simContext;
    for (const challenge of challenges) {
      const eligible = active && !completed.includes(challenge.id) && isReady(challenge);
      if (eligible && evaluateConditions(challenge.conditions, context)) {
        if (!timers.has(challenge.id)) {
          timers.set(
            challenge.id,
            setTimeout(() => complete(challenge), DWELL_MS),
          );
        }
      } else {
        clearTimer(challenge.id);
      }
    }
  });

  onDestroy(() => {
    for (const id of [...timers.keys()]) clearTimer(id);
  });

  function answerAsk(challenge: ChallengeConfig, optionId: string): void {
    if (asks[challenge.id] !== undefined) return;
    asks = { ...asks, [challenge.id]: optionId };
    updateProgress(conceptId, { asks });
  }
</script>

<section class="challenges" aria-labelledby="gorevler-baslik">
  <header>
    <h3 id="gorevler-baslik">Görevler</h3>
    <span class="tag" class:tag--ok={completed.length === challenges.length}>
      {completed.length} / {challenges.length}
    </span>
  </header>

  <ol>
    {#each challenges as challenge, index (challenge.id)}
      {@const done = completed.includes(challenge.id)}
      {@const answer = asks[challenge.id]}
      <li class:done>
        <span class="state" aria-hidden="true">{done ? '✓' : index + 1}</span>
        <div class="body">
          <p class="goal">
            {challenge.goal}
            {#if done}<span class="sr-only">(tamamlandı)</span>{/if}
          </p>

          {#if challenge.ask && !done}
            {@const ask = challenge.ask}
            <div class="ask">
              <p class="small">{ask.prompt}</p>
              <div class="ask-options">
                {#each ask.options as option (option.id)}
                  <button
                    type="button"
                    class="chip"
                    class:correct={answer !== undefined && option.id === ask.correct}
                    class:wrong={answer === option.id && option.id !== ask.correct}
                    aria-pressed={answer === option.id}
                    disabled={answer !== undefined}
                    onclick={() => answerAsk(challenge, option.id)}
                  >
                    {option.label}
                  </button>
                {/each}
              </div>
              {#if answer !== undefined}
                <p class="small" aria-live="polite">
                  <strong>{answer === ask.correct ? 'Doğru.' : 'Değil.'}</strong>
                  {ask.explanation} Şimdi simülasyonda dene.
                </p>
              {/if}
            </div>
          {/if}

          {#if done}
            <p class="success small">{challenge.success}</p>
          {:else if isReady(challenge)}
            <button
              type="button"
              class="hint-toggle"
              aria-expanded={hintsOpen[challenge.id] === true}
              onclick={() => (hintsOpen = { ...hintsOpen, [challenge.id]: !hintsOpen[challenge.id] })}
            >
              {hintsOpen[challenge.id] ? 'İpucunu gizle' : 'İpucu'}
            </button>
            {#if hintsOpen[challenge.id]}
              <p class="hint small muted">{challenge.hint}</p>
            {/if}
          {/if}
        </div>
      </li>
    {/each}
  </ol>

  <p class="sr-only" role="status">{announcement}</p>
</section>

<style>
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    margin-bottom: 0.75rem;
  }

  h3 {
    margin: 0;
  }

  ol {
    display: grid;
    gap: 0.6rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    display: flex;
    gap: 0.8rem;
    margin: 0;
    padding: 0.85rem 1rem;
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--surface-2);
  }

  li.done {
    border-color: color-mix(in srgb, var(--ok) 55%, transparent);
    background: color-mix(in srgb, var(--ok) 7%, var(--surface-2));
  }

  .state {
    flex: none;
    display: grid;
    place-items: center;
    width: 1.75rem;
    height: 1.75rem;
    border-radius: 50%;
    background: var(--surface);
    color: var(--muted);
    font-size: 0.85rem;
    font-weight: 800;
  }

  .done .state {
    background: var(--ok);
    color: var(--accent-ink);
  }

  .body {
    flex: 1;
    min-width: 0;
  }

  p {
    margin: 0;
  }

  .goal {
    font-weight: 650;
  }

  .ask {
    display: grid;
    gap: 0.5rem;
    margin-top: 0.6rem;
  }

  .ask-options {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }

  .chip {
    min-height: 2.5rem;
    padding: 0.3rem 0.85rem;
    border: 1.5px solid var(--border);
    border-radius: 999px;
    background: var(--surface);
    font-size: 0.92rem;
    font-weight: 600;
    cursor: pointer;
  }

  .chip:hover:not(:disabled) {
    border-color: var(--accent);
  }

  .chip:disabled {
    cursor: default;
    opacity: 0.6;
  }

  .chip.correct {
    border-color: var(--ok);
    opacity: 1;
  }

  .chip.wrong {
    border-color: var(--bad);
    opacity: 1;
  }

  .success {
    margin-top: 0.4rem;
  }

  .hint-toggle {
    margin-top: 0.4rem;
    padding: 0.35rem 0;
    min-height: 2rem;
    border: 0;
    background: none;
    color: var(--accent);
    font-size: 0.9rem;
    font-weight: 600;
    text-decoration: underline;
    text-underline-offset: 0.2em;
    cursor: pointer;
  }

  .hint {
    margin-top: 0.2rem;
  }
</style>
