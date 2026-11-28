import { formatById } from '@/lib/sim/display';
import { initSim, setParams, simHighlight, simPinned, simQuantities, simUnlocked } from '@/lib/sim/store';
import type { SimParams } from '@/lib/sim/types';

/**
 * Kavram sayfasının ada dışı (statik HTML) kısımlarını simülasyona bağlar:
 * - metindeki canlı değerler (`[data-live]`)
 * - gerçek dünya kartlarındaki "simülasyonda göster" düğmeleri (`[data-preset]`)
 * - formül terimleri (`[data-hl]`): dokununca çizimde aynı renkli öğe vurgulanır
 * - görevlerle açılan kartlar (`[data-application]`)
 *
 * Sayfa JavaScript'siz de okunur: değerler derleme anında varsayılanlarla yazılmıştır.
 */
function parseJson<T>(raw: string | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function start(root: HTMLElement): void {
  const simKey = root.dataset.sim;
  if (!simKey) return;
  const sim = initSim(simKey, parseJson<SimParams>(root.dataset.simDefaults, {}));

  // --- canlı değerler
  const liveNodes = [...document.querySelectorAll<HTMLElement>('[data-live]')];
  simQuantities.subscribe((quantities) => {
    for (const node of liveNodes) {
      const id = node.dataset.live;
      if (!id || !Object.hasOwn(sim.quantities, id)) continue;
      const text = formatById(sim, quantities, id);
      if (node.textContent !== text) node.textContent = text;
    }
  });

  // --- hazır ayar düğmeleri
  const stage = document.getElementById('simulasyon');
  for (const button of document.querySelectorAll<HTMLButtonElement>('button[data-preset]')) {
    button.hidden = false;
    button.addEventListener('click', () => {
      setParams(parseJson<SimParams>(button.dataset.preset, {}));
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      stage?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
    });
  }

  // --- formül terimleri <-> çizim vurgusu
  const terms = [...document.querySelectorAll<HTMLElement>('[data-hl]')];
  for (const term of terms) {
    const kind = term.dataset.hl ?? null;
    // Üzerine gelme yalnızca farede; dokunmatikte terime dokunmak vurguyu sabitler/kaldırır.
    // Sabitlenen terim depodadır: simülasyondaki tablo satırları da geçici vurgudan ona döner.
    term.addEventListener('pointerenter', (event) => {
      if (event.pointerType === 'mouse') simHighlight.set(kind);
    });
    term.addEventListener('pointerleave', (event) => {
      if (event.pointerType === 'mouse') simHighlight.set(simPinned.get());
    });
    term.addEventListener('click', () => {
      simPinned.set(simPinned.get() === kind ? null : kind);
      simHighlight.set(simPinned.get());
    });
  }
  simHighlight.subscribe((active) => {
    for (const term of terms) term.classList.toggle('is-active', active !== null && term.dataset.hl === active);
  });

  // --- görevlerle açılan gerçek dünya kartları
  simUnlocked.subscribe((ids) => {
    for (const id of ids) {
      document.querySelector<HTMLElement>(`[data-application="${CSS.escape(id)}"]`)?.classList.add('is-unlocked');
    }
  });
}

const root = document.querySelector<HTMLElement>('[data-concept-root]');
if (root) start(root);
