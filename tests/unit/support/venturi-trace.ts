import { vi } from 'vitest';
import { ParticleField, chartDrop, computeLayout, drawScene, type Highlight, type Scene, type Theme } from '@/components/sims/venturi/renderer';
import { chartScale, requiredZoom, scaleFromRange } from '@/components/sims/venturi/scale';
import { solveVenturi } from '@/lib/physics/venturi';
import { toVenturiInput, type VenturiParams } from '@/lib/sim/venturi.sim';
import { callTrace } from './call-trace';

/**
 * Venturi sahnesinin, sayfa düzeyinde seçenek verilmeden çizilen hâlinin döküm özetleri.
 * Bernoulli sayfası bu yoldan çizilir; özetler `venturi-closed-path.json` dosyasında,
 * seçenek eklenmeden önceki çizimden (2b0813c) alınmış olarak durur.
 */
const THEME: Theme = {
  text: '#e8edf7',
  muted: '#a3b0cb',
  border: '#2a3757',
  surface: '#121a2e',
  staticColor: '#6aa8ff',
  staticDeep: '#1d4ed8',
  staticPale: '#cfe1ff',
  dynamic: '#ff9d4d',
  elevation: '#5fd38d',
  loss: '#8e9bb5',
  mark: '#f472b6',
  warn: '#fbbf24',
  bad: '#ff7b7b',
};

const BASE: VenturiParams = { fluid: 'water', v1: 2, a2: 50, p1: 50_000, loss: false };

/** Bernoulli sayfasının ulaşabildiği durumlar ve uçları. */
const STATES: Record<string, VenturiParams> = {
  varsayılan: BASE,
  'gösteri sonu': { ...BASE, a2: 20 },
  venturimetre: { ...BASE, a2: 12.5 },
  vakum: { ...BASE, a2: 6 },
  'kavitasyon sınırı': { ...BASE, a2: 5.5 },
  kavitasyon: { ...BASE, v1: 6, a2: 2 },
  'kavitasyon, p1 0': { ...BASE, v1: 6, a2: 2, p1: 0 },
  'kavitasyon + kayıp': { ...BASE, v1: 6, a2: 2, loss: true },
  'venturimetre + kayıp': { ...BASE, a2: 12.5, loss: true },
  'en yavaş': { ...BASE, v1: 0.2 },
  karbüratör: { fluid: 'air', v1: 4, a2: 5, p1: 0, loss: false },
  'hızlı hava': { fluid: 'air', v1: 6, a2: 2, p1: 200, loss: false },
  'hızlı hava + kayıp': { fluid: 'air', v1: 6, a2: 2, p1: 2000, loss: true },
  'yağ, mutlak sıfırın altı': { fluid: 'oil', v1: 6, a2: 2, p1: 50_000, loss: false },
};

const WIDTHS = [260, 352, 640, 988];

/**
 * Her durum, genişlik ve çizim biçimi için döküm özeti: `ad → sha256`. `extra` sahneye eklenen
 * alanlardır (ör. sayfa düzeyindeki seçenek kapalıyken açıkça verilmiş hâli).
 */
export function closedPathDigests(extra: Partial<Scene> = {}): Record<string, string> {
  const digests: Record<string, string> = {};
  for (const [name, params] of Object.entries(STATES)) {
    for (const width of WIDTHS) {
      const height = Math.round(Math.min(460, Math.max(300, width * (width < 520 ? 0.8 : 0.52))));
      const input = toVenturiInput(params);
      const result = solveVenturi(input);
      const zoom = requiredZoom(result.total1, chartDrop(input, result));
      const settled = chartScale(result.total1, zoom);
      const variants: Array<[string, Highlight, boolean, number]> = [
        ['durağan', null, true, settled.range],
        ['akan', null, false, settled.range],
        ['statik vurgulu', 'static', true, settled.range],
        ['dinamik vurgulu', 'dynamic', true, settled.range],
        ['yükseklik vurgulu', 'elevation', true, settled.range],
        // Ölçek kademesi değişirken çizilen ara kare
        ['ölçek geçişi', null, true, settled.range * 1.37],
      ];
      for (const [variant, highlight, still, range] of variants) {
        const trace = callTrace();
        vi.stubGlobal('Path2D', trace.Path2D);
        try {
          drawScene(trace.ctx, {
            layout: computeLayout(width, height),
            input,
            result,
            theme: THEME,
            highlight,
            particles: new ParticleField(still ? 0 : 24, 3),
            still,
            timeSeconds: 1.25,
            scale: scaleFromRange(result.total1, range),
            zoom,
            ...extra,
          });
        } finally {
          vi.unstubAllGlobals();
        }
        digests[`${name}, ${width} px, ${variant}`] = trace.digest();
      }
    }
  }
  return digests;
}
