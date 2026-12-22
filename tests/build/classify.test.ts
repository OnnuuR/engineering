import { describe, expect, it } from 'vitest';
import { PASSES, readAttempt, resultOf, answersOf, verdictOf } from '@/lib/content/classify';
import { formatNumber } from '@/lib/format';
import { G } from '@/lib/physics/constants';
import { jetPressureDrop } from '@/lib/physics/doppler';
import { FLUIDS } from '@/lib/physics/fluids';
import { loadConcepts } from './support/content';

/**
 * Simülasyonsuz (Katman C) sayfaların içeriği. Tek tek alanların kuralları içerik doğrulayıcıdadır
 * (`validateClassify`); burada gerçek içeriğin bütünü ve metindeki sayıların modelden gelişi sınanır.
 */
const pages = loadConcepts().filter((concept) => concept.data.classify);
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();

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

  it('birden çok doğru sorusu olan örnekte her cevabın kendi gerekçesi yazılır', () => {
    const several = items.filter((item) => item.stops.length > 1);
    for (const item of several) {
      const reasons = answersOf(criteria, item).map((id) => resultOf(criteria, item, [id]).reason);
      expect(new Set(reasons).size, item.id).toBe(item.stops.length);
    }
  });
});

describe('Günlük hayatta Bernoulli: sayılar modelden', () => {
  const page = pages.find((concept) => concept.data.canonical_id.endsWith('everyday-gallery'))!;
  const why = (id: string) => squash(page.data.classify!.items.find((item) => item.id === id)!.why);
  const half = (rho: number, v: number) => 0.5 * rho * v * v;
  const water = FLUIDS.water.density;

  it('tahmin kapısı: hızın götürdüğü, yüksekliğin getirdiği ve doğru seçenek', () => {
    const { prompt, options } = page.data.predict;
    const [v1, h, v2] = [...squash(prompt).matchAll(/(\d+) m(?:\/s)?(?!\p{L})/gu)].map((m) => Number(m[1])) as [number, number, number];
    expect([v1, h, v2]).toEqual([2, 3, 4]);
    // "3 m" sorudaki "aşağıda"dan satır sonunda ayrılmaz: 4 m/s'nin yeri odur.
    expect(page.data.predict.prompt).toContain('3\u202fm\u00a0aşağıda 4\u202fm/s');
    const speed = (half(water, v2) - half(water, v1)) / 1000;
    const height = (water * G * h) / 1000;
    expect(height).toBeGreaterThan(speed);
    expect(options.find((o) => o.correct)!.label).toBe('Daha yüksek');
    for (const option of options) {
      expect(squash(option.feedback)).toContain('artışının payı −');
      expect([...squash(option.feedback).matchAll(/(\d+) kPa/g)].map((m) => m[1]), option.id).toEqual(
        [speed, height, height - speed].map((kpa) => formatNumber(kpa, 0)),
      );
      expect(squash(option.feedback)).toMatch(/art(ar|tı)/);
    }
  });

  it('örneklerin sayıları', () => {
    expect(why('vantilator')).toContain(`10 m/s için denklem ${formatNumber(half(FLUIDS.air.density, 10), 0)} Pa`);
    expect(why('kapak')).toContain(`4 m/s ise fark yaklaşık ${formatNumber(jetPressureDrop(4), 0)} mmHg`);
    expect(squash(page.cards.sticky[2]!.text)).toContain(`4 m/s ise ${formatNumber(jetPressureDrop(4), 0)} mmHg`);
    expect(why('meme')).toContain(`2 m/s'den 20 m/s'ye çıkıyorsa hortumdaki basınç dışarıdan ${formatNumber((half(water, 20) - half(water, 2)) / 1000, 0)} kPa`);
  });

  it('quiz: 40 kPa düşüşün Bernoulli hızı; o düşüş 10 cm çaplı bir boruda olağandır', () => {
    const prompt = squash(page.cards.quiz[0]!.prompt);
    expect(prompt).toContain(`${formatNumber(Math.sqrt(2 ** 2 + (2 * 40_000) / water), 1)} m/s veriyor`);
    // f = Δp·D / (L·½ρv²), D = 0,1 m: pürüzsüz çelik boru için olağan aralıkta.
    const f = (40_000 * 0.1) / (100 * half(water, 2));
    expect(f).toBeGreaterThan(0.015);
    expect(f).toBeLessThan(0.03);
  });

  it('şırınga iğnesinde sürtünme kaybı, dinamik basıncın kaç katı', () => {
    const text = squash(page.data.breaks.find((entry) => entry.condition.includes('ince'))!.why);
    const [diameter, length, speed] = [/([\d,]+) mm çap/, /(\d+) mm boy/, /suda (\d+) m\/s/].map((pattern) => Number(pattern.exec(text)![1]!.replace(',', '.')));
    const reynolds = (speed! * diameter! * 1e-3) / 1e-6; // su, 20 °C: ν ≈ 10⁻⁶ m²/s
    expect(reynolds).toBeLessThan(2000); // laminer: f = 64/Re
    expect(text).toContain(`${formatNumber(((64 / reynolds) * length!) / diameter!, 0)} katıdır`);
  });

  it('ölçüt, hız farkını kuran nedeni sorar; enerji alan ve harcayan şeyleri de sayar', () => {
    // "Varsa evet" yazılsaydı kanadın ve topun önündeki durma noktası "kısmen" hükmünü "gerçekten bu ilke"ye çevirirdi.
    const [flow, energy, cause] = page.data.classify!.criteria.map((c) => squash(c.question));
    expect(flow).toMatch(/varıyorsa .* iki koluysa evet\.$/);
    for (const word of ['fan', 'pompa', 'türbin', 'vana', 'karışma', 'uzun', 'ince']) expect(energy).toContain(word);
    expect(energy).toMatch(/yoksa evet\.$/);
    expect(cause).toMatch(/^Hız farkını .* iki yerden birinde .* kuruyorsa evet\.$/);
  });

  it('kilitli kapının altındaki metin kapının cevabını, çekirdek de quizin doğru seçeneklerini taşımaz', () => {
    const { predict, misconceptions } = page.data;
    const open = [page.body, ...page.cards.sticky.map((entry) => entry.text)].map(squash);
    // Gövde ve "Akılda kalsın" boruyu, inişi ya da yükseklik terimini anmaz.
    for (const text of open) expect(text).not.toMatch(/boru|iniş|aşağı|yüksek|ρgh/iu);
    const gate = predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : []));
    expect(gate).toEqual(['velocity-causes-low-pressure']);
    expect(gate).not.toContain(misconceptions[0]!.id);
    const { criteria, items } = page.data.classify!;
    const core = [...open, ...criteria.map((c) => c.question), ...items.flatMap((item) => [item.claim, item.why, ...Object.values(item.reasons)])];
    for (const item of page.cards.quiz) {
      if (item.type !== 'choice') continue;
      const lengths = item.options.map((option) => squash(option.label).length);
      const right = item.options.findIndex((option) => option.id === item.correct);
      expect(Math.max(...lengths.filter((_, i) => i !== right)), item.id).toBeGreaterThanOrEqual(lengths[right]!);
      const answer = squash(item.options[right]!.label).toLocaleLowerCase('tr');
      // Yalnızca sayı olan cevap ("2 m/s") başka bir örneğin sayısı olarak geçebilir.
      if (/^\d+\sm\/s$/.test(answer)) continue;
      for (const text of core) expect(squash(text).toLocaleLowerCase('tr'), item.id).not.toContain(answer);
    }
    expect(page.cards.quiz.map((item) => item.misconception?.id)).toEqual(['always-valid', 'bernoulli-vs-newton', 'velocity-causes-low-pressure']);
  });

  it('nedensellik: hız basıncın nedeni diye yazılmaz (iddialar ve quiz çeldiricileri dışında)', () => {
    const { classify, predict, breaks, derivation, worked } = page.data;
    const own = [
      page.body,
      ...predict.options.map((option) => option.feedback),
      ...classify!.items.flatMap((item) => [item.why, ...Object.values(item.reasons)]),
      ...[...breaks.map((entry) => entry.why), ...derivation.map((step) => step.text), ...worked.steps.map((step) => step.text)],
      ...page.cards.sticky.map((entry) => entry.text),
      ...page.cards.flashcards.map((entry) => entry.back),
      ...page.cards.quiz.map((entry) => entry.explanation ?? ''),
    ].map(squash);
    for (const text of own) expect(text).not.toMatch(/hızlanma basıncı|hız basıncı düşür|basınçtan .* götür|hızlı olduğu için/iu);
  });

  it('4v² kısaltması, türetim, çözümlü örnek ve "Sıra sende"', () => {
    expect(Math.abs(4 / jetPressureDrop(1) - 1)).toBeLessThan(0.01);
    const steps = page.data.worked.steps.map((step) => squash(step.text)).join(' ');
    expect(steps).toContain(`= ${half(1060, 3)} Pa`);
    expect(steps).toContain(`= ${formatNumber(jetPressureDrop(3), 1)}; yaklaşık ${formatNumber(jetPressureDrop(3), 0)} mmHg`);
    expect(squash(page.data.derivation[1]!.text)).toContain(`fark ${formatNumber(jetPressureDrop(3), 0)} mmHg değil, ${formatNumber(jetPressureDrop(3, 1), 0)} mmHg'dir`);
    const field = page.data.worked.faded.fields[0]!;
    expect(field.value).toBe(Number(jetPressureDrop(5).toFixed(1)));
  });

  it('çekirdek süresi 420 s altında', () => {
    expect(page.time.core.seconds).toBeLessThanOrEqual(420);
  });
});
