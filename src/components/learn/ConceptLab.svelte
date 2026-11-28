<script lang="ts">
  import { onDestroy } from 'svelte';
  import { getProgress, updateProgress } from '@/lib/progress';
  import { initSim, setParams, simGateOpen, simParams } from '@/lib/sim/store';
  import type { SimParams } from '@/lib/sim/types';
  import Challenges from './Challenges.svelte';
  import ParamControls from './ParamControls.svelte';
  import PredictGate from './PredictGate.svelte';
  import type { ChallengeConfig, DemoConfig, PredictConfig, PresetConfig } from './types';

  /**
   * Kavram laboratuvarı: tahmin kapısı -> simülasyon -> kontroller -> görevler.
   * Simülasyondan bağımsızdır; hangi görünümün çizileceğini `simKey` belirler ve
   * görünüm kodu ancak gerektiğinde indirilir.
   *
   * Kontroller görünüme `children` olarak verilir; görünüm onları çiziminin hemen
   * altına, açıklama ve tablodan önce yerleştirir. Böylece telefonda kaydırıcı ile
   * çizim aynı anda ekranda kalır.
   */
  interface Props {
    conceptId: string;
    simKey: string;
    defaults: SimParams;
    primary: string[];
    secondary: string[];
    presets: PresetConfig[];
    demo?: DemoConfig;
    predict: PredictConfig;
    challenges: ChallengeConfig[];
  }

  let { conceptId, simKey, defaults, primary, secondary, presets, demo, predict, challenges }: Props = $props();

  /** Simülasyon görünümleri. Yeni bir simülasyon eklemek: kayıt defterine tanım + buraya bir satır. */
  const VIEWS: Record<string, () => Promise<{ default: typeof import('@/components/sims/venturi/VenturiView.svelte').default }>> = {
    venturi: () => import('@/components/sims/venturi/VenturiView.svelte'),
  };

  const DEMO_DELAY_MS = 500;

  // İçerikten gelen prop'lar adanın ömrü boyunca sabittir; ilk değeri yakalamak bilinçlidir.
  // svelte-ignore state_referenced_locally
  const sim = initSim(simKey, defaults);
  // svelte-ignore state_referenced_locally
  const loadView = VIEWS[simKey];
  // svelte-ignore state_referenced_locally
  const viewPromise = loadView ? loadView() : Promise.reject(new Error(`"${simKey}" için görünüm tanımlı değil`));

  const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  let reducedMotion = $state(motionQuery.matches);
  const onMotionChange = (event: MediaQueryListEvent) => (reducedMotion = event.matches);
  motionQuery.addEventListener('change', onMotionChange);

  // svelte-ignore state_referenced_locally
  let prediction = $state(getProgress(conceptId).prediction);
  /** Öğrenci gösteriden sonra simülasyona kendisi dokundu mu? Görevler ancak o zaman sayılır. */
  let touched = $state(false);
  let demoRunning = $state(false);
  let demoFrame = 0;
  let demoTimer: ReturnType<typeof setTimeout> | undefined;

  const open = $derived(prediction !== undefined);

  $effect(() => {
    simGateOpen.set(open);
  });

  function stopDemo(): void {
    demoRunning = false;
    cancelAnimationFrame(demoFrame);
    clearTimeout(demoTimer);
  }

  /** Kapı açılınca oynayan kısa gösteri: parametre hedefe yumuşakça kayar. */
  function playDemo(config: DemoConfig): void {
    const from = Number(simParams.get()[config.param]);
    if (!Number.isFinite(from)) return;
    if (reducedMotion) {
      setParams({ [config.param]: config.to });
      return;
    }
    const start = performance.now();
    demoRunning = true;
    const step = (now: number) => {
      if (!demoRunning) return;
      const t = Math.min(1, (now - start) / config.durationMs);
      const eased = t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
      setParams({ [config.param]: from + (config.to - from) * eased });
      if (t < 1) demoFrame = requestAnimationFrame(step);
      else demoRunning = false;
    };
    demoFrame = requestAnimationFrame(step);
  }

  function choose(id: string): void {
    if (prediction !== undefined) return;
    prediction = id;
    updateProgress(conceptId, { prediction: id });
    if (demo) demoTimer = setTimeout(() => playDemo(demo), DEMO_DELAY_MS);
  }

  function onInteract(): void {
    stopDemo();
    touched = true;
  }

  onDestroy(() => {
    stopDemo();
    motionQuery.removeEventListener('change', onMotionChange);
  });
</script>

{#snippet controls()}
  <ParamControls {sim} {primary} {secondary} {presets} disabled={!open} oninteract={onInteract} />
{/snippet}

<div class="lab">
  <PredictGate {predict} chosen={prediction} onchoose={choose} />

  <div class="bench" class:locked={!open}>
    <div class="bench-inner" inert={!open} aria-hidden={!open}>
      {#await viewPromise}
        <div class="placeholder" aria-hidden="true"></div>
        {@render controls()}
      {:then view}
        {@const View = view.default}
        <View locked={!open} {reducedMotion} oninteract={onInteract} children={controls} />
      {:catch}
        <!-- Çizim yoksa da kontroller kalır: sayfadaki canlı değerler ve çözümlü örnek onlara bağlıdır. -->
        <p class="notice">Simülasyon yüklenemedi. Bağlantını kontrol edip sayfayı yenile.</p>
        {@render controls()}
      {/await}
    </div>
    {#if !open}
      <p class="lock"><span>Simülasyonu açmak için yukarıdan tahminini seç.</span></p>
    {/if}
  </div>

  {#if open && challenges.length > 0}
    <Challenges {conceptId} {challenges} active={touched && !demoRunning} />
  {/if}
</div>

<style>
  .lab {
    display: grid;
    gap: 1.25rem;
  }

  .bench {
    position: relative;
  }

  .bench-inner {
    display: grid;
    gap: 1.25rem;
    padding: 1rem;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--surface);
    transition:
      filter 0.4s ease,
      opacity 0.4s ease;
  }

  .locked .bench-inner {
    filter: blur(5px) saturate(0.6);
    opacity: 0.45;
    pointer-events: none;
    user-select: none;
  }

  .lock {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    margin: 0;
    padding: 1rem;
    text-align: center;
  }

  .lock span {
    padding: 0.7rem 1.1rem;
    border: 1px solid var(--border);
    border-radius: 999px;
    background: var(--surface-2);
    box-shadow: var(--shadow);
    font-weight: 650;
  }

  .placeholder {
    height: 320px;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--surface-2);
  }

  @media (max-width: 30rem) {
    .bench-inner {
      padding: 0.75rem;
    }
  }
</style>
