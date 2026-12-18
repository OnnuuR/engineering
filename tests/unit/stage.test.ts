import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { computeLayout as hydrostaticLayout } from '@/components/sims/hydrostatic/geometry';
import { COMPACT_STAGE_BELOW, stageBoxHeight, stageVars, type StageBox } from '@/components/sims/stage';
import { STAGES, VIEWS } from '@/components/sims/views';
import { computeLayout as venturiLayout } from '@/components/sims/venturi/renderer';

function box(key: string): StageBox {
  const found = STAGES[key];
  if (!found) throw new Error(`"${key}" için çizim alanı kutusu yok`);
  return found;
}

/** Görünümlerin bu değişiklikten önce genişlikten hesapladığı yükseklik: CSS aynısını vermeli. */
const BEFORE: Record<string, (width: number) => number> = {
  venturi: (width) => Math.round(Math.min(460, Math.max(300, width * (width < 520 ? 0.8 : 0.52)))),
  hydrostatic: (width) => (width < 520 ? 300 : Math.min(420, Math.max(320, Math.round(width * 0.5)))),
};

describe('çizim alanı kutusu', () => {
  it('her görünümün kutusu kayıtlıdır; fazlası yoktur', () => {
    expect(Object.keys(STAGES).sort()).toEqual(Object.keys(VIEWS).sort());
  });

  it('CSS yüksekliği, görünümlerin eskiden hesapladığı yüksekliği her genişlikte yarım piksel içinde verir', () => {
    for (const key of Object.keys(BEFORE)) {
      for (let width = 240; width <= 1400; width += 1) {
        const height = stageBoxHeight(box(key), width);
        expect(Math.abs(height - (BEFORE[key]?.(width) ?? NaN)), `${key} ${width}px`).toBeLessThanOrEqual(0.5);
      }
    }
  });

  it('telefon genişliklerinde yükseklik tam pikseldir', () => {
    // 390 ve 360 px'lik telefonda çizim alanı 330 ve 300 px genişliğindedir.
    for (const width of [262, 300, 330, 358]) {
      expect(stageBoxHeight(box('venturi'), width)).toBe(300);
      expect(stageBoxHeight(box('hydrostatic'), width)).toBe(300);
    }
  });

  it('dar sahne eşiği iki görünümün çiziminin sıkışık düzene geçtiği genişliktir', () => {
    expect(COMPACT_STAGE_BELOW).toBe(520);
    expect(stageBoxHeight(box('venturi'), 519)).toBeCloseTo(415.2, 6);
    expect(stageBoxHeight(box('venturi'), 520)).toBe(300);
  });

  it('iki çizim de sıkışık düzene tam bu eşikte geçer', () => {
    for (const layout of [venturiLayout, hydrostaticLayout]) {
      expect(layout(COMPACT_STAGE_BELOW - 1, 300).compact).toBe(true);
      expect(layout(COMPACT_STAGE_BELOW, 300).compact).toBe(false);
    }
  });

  it('laboratuvarın kap sorgusu aynı eşiği kullanır (kap, çizim alanından iki kenarlık geniştir)', async () => {
    const lab = await readFile(new URL('../../src/components/learn/ConceptLab.svelte', import.meta.url), 'utf8');
    const queries = [...lab.matchAll(/@container \(width < (\d+)px\)/g)].map((m) => Number(m[1]));
    expect(queries).toEqual([COMPACT_STAGE_BELOW + 2]);
  });

  it('CSS değişkenleri oranı yükseklik/genişlik olarak değil CSS `aspect-ratio` biçiminde yazar', () => {
    expect(stageVars(box('venturi'))).toBe(
      '--stage-ratio: 1 / 0.52; --stage-min: 300px; --stage-max: 460px; ' +
        '--stage-compact-ratio: 1 / 0.8; --stage-compact-min: 300px; --stage-compact-max: 460px',
    );
    const plain: StageBox = { ratio: 0.5, min: 200, max: 400 };
    expect(stageVars(plain)).toContain('--stage-compact-ratio: 1 / 0.5; --stage-compact-min: 200px');
  });
});
