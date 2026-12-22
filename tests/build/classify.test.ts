import { describe, expect, it } from 'vitest';
import { LAYOUTS } from '@/components/learn/classify-figures/layouts';
import type { ClassifyFigureName } from '@/components/learn/classify-figures';
import { PASSES, answersOf, readAttempt, resultOf, verdictOf } from '@/lib/content/classify';
import { loadConcepts } from './support/content';

/**
 * Simülasyonsuz (Katman C) sayfaların içeriği. Tek tek alanların kuralları içerik doğrulayıcıdadır
 * (`validateClassify`); burada gerçek içeriğin bütünü sınanır, metindeki sayılar sayfanın kendi dosyasında (`pages/<slug>.test.ts`).
 */
const pages = loadConcepts().filter((concept) => concept.data.classify);

it('en az bir sınıflandırma sayfası vardır', () => expect(pages.length).toBeGreaterThan(0));

describe.each(pages.map((page) => [page.file, page.data.classify!] as const))('%s', (_file, { criteria, items }) => {
  it('üç hüküm de geçer', () => {
    expect(new Set(items.map((item) => verdictOf(criteria, item))).size).toBe(3);
  });

  it('örneğe bakmayan hiçbir seçim sırası, iki hakla bile, bütün örnekleri bilmez', () => {
    const ids = [...criteria.map((c) => c.id), PASSES];
    for (const a of ids) {
      for (const b of ids) {
        const outcomes = items.map((item) => readAttempt(criteria, item, `${a}/${b}`).outcome);
        const found = outcomes.filter((outcome) => outcome === 'first' || outcome === 'second').length;
        expect(found, `${a}/${b}`).toBeLessThan(items.length);
        expect(outcomes.filter((outcome) => outcome === 'first').length, a).toBeLessThanOrEqual(items.length / 2);
      }
    }
  });

  it('birden çok doğru sorusu olan örnekte, hangisi bulunursa bulunsun, her cevabın kendi gerekçesi yazılır', () => {
    const several = items.filter((item) => item.stops.length > 1);
    expect(several.length).toBeGreaterThan(0);
    for (const item of several) {
      expect(new Set(item.stops.map((id) => item.reasons[id])).size, item.id).toBe(item.stops.length);
      for (const picked of answersOf(criteria, item)) {
        for (const id of item.stops) expect(resultOf(criteria, item, [picked]).reason, `${item.id}: ${picked}`).toContain(item.reasons[id]);
      }
    }
  });

  it('şemanın yolu içerikteki cevabı çizer: kopuk yol yalnızca ayrı akışta, makine yalnızca enerji değişince', () => {
    for (const item of items) {
      const { mark, path, points, labels } = LAYOUTS[item.figure as ClassifyFigureName];
      expect(mark?.kind, item.id).toBe(item.stops.includes('akis') ? 'break' : item.stops.includes('enerji') ? 'machine' : undefined);
      expect(path, item.id).toMatch(/^M/);
      // Her yer adı kendi numarasının yanındadır.
      const distance = (a: readonly [number, number], b: readonly [number, number]) => Math.hypot(a[0] - b[0], a[1] - b[1]);
      for (const n of [0, 1] as const) {
        expect(distance(labels[n], points[n]), `${item.id}: ${item.places[n]}`).toBeLessThan(distance(labels[n], points[n === 0 ? 1 : 0]));
      }
      // İşaret iki yerin arasındadır.
      if (mark) {
        const xs = points.map(([x]) => x);
        expect(mark.at[0], item.id).toBeGreaterThan(Math.min(...xs));
        expect(mark.at[0], item.id).toBeLessThan(Math.max(...xs));
      }
    }
  });
});
