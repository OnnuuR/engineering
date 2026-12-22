import { describe, expect, it } from 'vitest';
import { LAYOUTS } from '@/components/learn/classify-figures/layouts';
import type { ClassifyFigureName } from '@/components/learn/classify-figures';
import { PASSES, answersOf, readAttempt, replyOf, resultOf, verdictOf } from '@/lib/content/classify';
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

describe('Günlük hayatta Bernoulli: sayılar ve cevaplar', () => {
  const page = pages.find((concept) => concept.data.canonical_id.endsWith('everyday-gallery'))!;
  const why = (id: string) => squash(page.data.classify!.items.find((item) => item.id === id)!.why);
  const half = (rho: number, v: number) => 0.5 * rho * v * v;
  const water = FLUIDS.water.density;

  it('her sorunun her örnekteki cevabı ve gerekçenin o cevabı savunması', () => {
    // Cevaplar elle yazılmıştır: içerikteki `stops` ya da `laterNo` değişirse hem bu tablo hem gerekçe yeniden okunur.
    const { criteria, items } = page.data.classify!;
    expect(Object.fromEntries(items.map((item) => [item.id, criteria.map((c) => replyOf(item, c.id)).join(' ')]))).toEqual({
      vantilator: 'Evet Hayır Hayır',
      'donen-top': 'Evet Evet Hayır',
      kapak: 'Evet Evet Evet',
      kurutma: 'Hayır Hayır Hayır',
      meme: 'Evet Evet Evet',
    });
    // Hızın nedeni sorusunda "evet" dar geçidi gösterir; "hayır" ya geçidi yok sayar ya iki yanda aynı bulur.
    for (const item of items) {
      const cause = squash(item.reasons['neden']!);
      if (replyOf(item, 'neden') === 'Evet') expect(cause, item.id).toMatch(/^(Dar açıklık var|Meme daralıyor): aynı debi küçük kesitten ancak hızlanarak geçer/);
      else expect(cause, item.id).toMatch(/dar geçit yok|dar bir geçit değil|geçit aynı/);
    }
  });

  it('şemalarda 1 ve 2, adlarının söylediği yerdedir', () => {
    const at = (id: string) => {
      const item = page.data.classify!.items.find((entry) => entry.id === id)!;
      const layout = LAYOUTS[item.figure as ClassifyFigureName];
      return { places: item.places, mark: layout.mark?.at, one: layout.points[0], two: layout.points[1] };
    };
    // Hava, kan ve su soldan sağa akar (oklar): "arkada", "önce" ve "hortumda" soldadır.
    const fan = at('vantilator');
    expect(fan.places).toEqual(['arkada', 'önde']);
    expect(fan.one[0]).toBeLessThan(fan.mark![0]);
    expect(fan.mark![0]).toBeLessThan(fan.two[0]);
    expect(at('kapak').places).toEqual(['kapaktan önce', 'jetin en dar yeri']);
    expect(at('kapak').one[0]).toBeLessThan(at('kapak').two[0]);
    expect(at('meme').places).toEqual(['hortumda', 'ağızda']);
    expect(at('meme').one[0]).toBeLessThan(at('meme').two[0]);
    // Saat yönünde dönen topun üst yüzü havayla birlikte gider: hızlı yan üsttedir (SVG'de küçük y).
    expect(at('donen-top').places).toEqual(['yavaş yan', 'hızlı yan']);
    expect(at('donen-top').two[1]).toBeLessThan(at('donen-top').one[1]);
    // Jet x = 103-117 arasındadır; yandaki hava onun dışında.
    expect(at('kurutma').places).toEqual(['yandaki hava', 'jetin içi']);
    expect(at('kurutma').two[0]).toBe(110);
    expect(at('kurutma').one[0]).toBeGreaterThan(200);
  });

  it('tahmin kapısı: hızın götürdüğü, yüksekliğin getirdiği ve doğru seçenek', () => {
    const { prompt, options } = page.data.predict;
    const [v1, h, v2] = [...squash(prompt).matchAll(/(\d+) m(?:\/s)?(?!\p{L})/gu)].map((m) => Number(m[1])) as [number, number, number];
    expect([v1, h, v2]).toEqual([2, 3, 4]);
    // "3 m" sorudaki "aşağıda"dan satır sonunda ayrılmaz: 4 m/s'nin yeri odur.
    expect(page.data.predict.prompt).toContain('3\u202fm\u00a0aşağıda 4\u202fm/s');
    // Suyu ağırlığın hızlandırdığı ancak boru yol boyunca daralıyorsa her yerde doğrudur: çapı düzgün küçülen boruda
    // ivme (v·dv/dz) hiçbir yerde g'yi aşmaz, basınç kesintisiz artar.
    expect(squash(prompt)).toContain('boyu boyunca giderek daralan dik bir borudan iniyor');
    const steps = Array.from({ length: 301 }, (_, i) => i / 300);
    const speedAt = (z: number) => v1 / (1 - z * (1 - Math.sqrt(v1 / v2))) ** 2;
    const accelerations = steps.slice(1).map((z, i) => (speedAt(z) ** 2 - speedAt(steps[i]!) ** 2) / 2 / (h / 300));
    expect(Math.max(...accelerations)).toBeLessThan(G / 2);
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
    // "Akılda kalsın" farkın iki yerini ve birimleri söyler; sayısı alıştırmadadır.
    expect(squash(page.cards.sticky[2]!.text)).toMatch(/kapağının öncesi ile jetin en dar yeri arasındaki .* yaklaşık 4v² mmHg'dir \(v m\/s\)\.$/);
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
    // Isıtma: sıcak bacanın çekişi hız farkından değil yoğunluk farkındandır; ölçüt onu "gerçekten bu ilke" sayamaz.
    for (const word of ['fan', 'pompa', 'türbin', 'ısıtma', 'vana', 'karışma', 'uzun', 'ince']) expect(energy).toContain(word);
    expect(energy).toMatch(/^Yolda enerjiyi değiştiren bir şey \(.*\) yoksa evet\.$/);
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

  it('jet yavaşlarken basınç geri gelir: kapaktan uzaktaki kalıcı fark 4v²\'den küçüktür', () => {
    const text = squash(page.data.breaks.find((entry) => entry.condition.includes('karışıyorsa'))!.why);
    expect(text).toContain("bir bölümü geri gelir");
    expect(text).toContain("4v²'den küçüktür");
    // Ani genişleme (momentum dengesi, Borda-Carnot): geri gelen basınç ρ·v₃·(v₂ − v₃), jet yavaşlıyorsa artı.
    for (const v3 of [0.5, 1, 2, 3.9]) {
      const recovered = 1060 * v3 * (4 - v3);
      expect(recovered).toBeGreaterThan(0);
      expect(half(1060, 4) - recovered).toBeLessThan(half(1060, 4));
    }
  });

  it('tekrar kartı: inen boruda basınç farkı, kapının sayılarını veren denklemdir', () => {
    const back = squash(page.cards.flashcards.find((card) => card.id === 'f4')!.back);
    expect(back).toContain('p₂ − p₁ = ρgh − ½ρ(v₂² − v₁²)');
    expect(back).toMatch(/İniş payı .* büyükse basınç artar\.$/);
  });

  it('nedensellik koşulu: basınç farkının hızlandırdığını söyleyen genel cümleler yatay akışa bağlıdır', () => {
    // Bu sayfanın kapısında suyu ağırlığı hızlandırır; koşulsuz cümle onunla çelişirdi.
    const card = page.misconceptions.find((entry) => entry.id === 'velocity-causes-low-pressure')!.data;
    expect(squash(card.whyWrong)).toContain('Yatay akışta bu kuvveti basınç farkı sağlar; akış inip çıkıyorsa ağırlık da katılır.');
    expect(squash(card.correct)).toMatch(/^Yatay bir akım çizgisi boyunca /);
    const bernoulli = loadConcepts().find((concept) => concept.data.canonical_id.endsWith('bernoulli-equation'))!.cards;
    expect(squash(bernoulli.sticky.find((entry) => entry.id === 's3')!.text)).toMatch(/^Yatay akışta /);
    expect(squash(bernoulli.flashcards.find((entry) => entry.id === 'f8')!.back)).toContain('yatay akışta basınç, akışkan hızlanırken düşer');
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
