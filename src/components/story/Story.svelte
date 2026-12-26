<script lang="ts">
  import type { Component } from 'svelte';
  import { onMount } from 'svelte';
  import './story.css';
  import { clamp, TRANSITION_S, type SceneProps } from './engine';
  import { READING } from '@/lib/content/reading-time';
  import { SCENES } from './scenes';
  import { ICONS } from './icons';

  /**
   * Canlı anlatım: sayfanın konusu, gerçek nesnelerle ve adım adım. Ekrana gelince kendiliğinden oynar, her adım altyazısı
   * okunacak kadar durur; öğrenci durdurur, geri alır, istediği adıma atlar. Hareketi azaltmak isteyende kendiliğinden
   * oynamaz: adımlar son hâlleriyle, durağan görünür.
   */
  interface Step { html: string; text: string }
  interface Props { scene: string; steps: Step[]; next: { href: string; label: string } }
  let { scene, steps, next }: Props = $props();

  let Scene = $state.raw<Component<SceneProps>>();
  let step = $state(0);
  /** Adımın başından ve anlatımın başından beri oynatılan süre [s] */
  let s = $state(0);
  let t = $state(0);
  /** `step`: yalnızca seçilen adım oynar ve sonunda durur (anlatım durmuşken adım değiştirildi). */
  let mode = $state<'stopped' | 'step' | 'all'>('stopped');
  let visible = $state(false);
  let root: HTMLElement;
  /** Hareket azaltılmış: adım, geçişi oynamadan son hâliyle durur. Öğrenci "Oynat"a basarsa kalkar. */
  let calm = false;
  const STILL = 60;

  /** Altyazıyı rahat okuma süresi [s] */
  const holds = $derived(steps.map(({ text }) => READING.storyStep + text.split(/\s+/).length * READING.storyWord));
  const last = $derived(step === steps.length - 1);
  const done = $derived(last && s >= holds[step]!);

  function go(to: number): void {
    step = clamp(to, 0, steps.length - 1);
    s = calm ? STILL : 0;
  }

  /** Öğrencinin seçtiği adım: anlatım durmuş olsa da sonuna kadar oynar. */
  function pick(to: number): void {
    go(to);
    if (!calm && mode === 'stopped') mode = 'step';
  }

  function toggle(): void {
    if (mode !== 'stopped') {
      mode = 'stopped';
      return;
    }
    if (calm || done) {
      calm = false;
      go(done ? 0 : step);
    }
    mode = 'all';
  }

  onMount(() => {
    calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (calm) s = STILL;
    void SCENES[scene]?.().then((module) => (Scene = module.default));
    let started = calm;
    const observer = new IntersectionObserver(
      ([entry]) => {
        visible = (entry?.intersectionRatio ?? 0) > 0.55;
        if (visible && !started) {
          started = true;
          mode = 'all';
        }
      },
      { threshold: [0, 0.55, 0.6] },
    );
    observer.observe(root);
    root.querySelector('.story-say')?.dispatchEvent(new CustomEvent('atlas:explain', { bubbles: true }));
    return () => observer.disconnect();
  });

  // Saat yalnızca ekrandayken ve bir şey oynarken işler.
  $effect(() => {
    if (!visible || !Scene || mode === 'stopped') return;
    let frame = 0;
    let before = performance.now();
    const tick = (now: number) => {
      const passed = Math.min(0.05, (now - before) / 1000);
      before = now;
      s += passed;
      t += passed;
      if (s >= holds[step]!) {
        if (mode === 'all' && !last) go(step + 1);
        else mode = 'stopped';
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  });
</script>

<div class="story" bind:this={root} role="group" aria-label="Canlı anlatım">
  <div class="story-scene">
    <svg viewBox="0 0 400 300" role="img" aria-label={steps[step]!.text}>
      {#if Scene}<Scene {step} {t} {s} k={clamp(s / TRANSITION_S)} />{/if}
    </svg>
  </div>
  <div class="story-side">
    <div class="story-bars">
      {#each steps as _, i (i)}
        <button type="button" onclick={() => pick(i)} aria-label="Adım {i + 1}" aria-current={i === step ? 'step' : undefined}>
          <i><b style:width="{i < step ? 100 : i > step ? 0 : 100 * clamp(s / holds[i]!)}%"></b></i>
        </button>
      {/each}
    </div>
    <div class="story-say" aria-live="polite">
      {#each steps as { html }, i (i)}<p class:on={i === step} aria-hidden={i !== step}>{@html html}</p>{/each}
    </div>
    <div class="story-actions">
      <button type="button" class="button" onclick={() => pick(step - 1)} disabled={step === 0} aria-label="Önceki adım">‹</button>
      <button type="button" class="button story-toggle" onclick={toggle} aria-label={mode !== 'stopped' ? 'Durdur' : done ? 'Baştan' : 'Oynat'}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d={mode !== 'stopped' ? ICONS.pause : done ? ICONS.again : ICONS.play} /></svg>
      </button>
      {#if last}
        <a class="button button--primary story-next" href={next.href}>{next.label}</a>
      {:else}
        <button type="button" class="button button--primary story-next" onclick={() => pick(step + 1)}>Devam ›</button>
      {/if}
    </div>
  </div>
</div>
