import { describe, expect, it } from 'vitest';
import { atM, computeLayout, faceArrow } from '@/components/sims/beam/geometry';
import { beamOf, type BeamParams } from '@/lib/sim/beam.sim';
import { evaluateConditions } from '@/lib/sim/conditions';
import { formatById } from '@/lib/sim/display';
import type { SimParams } from '@/lib/sim/types';
import { stringsIn } from '../support/content';
import { bodyProse, comma, conceptOf, gridOf, simOf, squash } from '../support/page';

const KIRIS = 'me.statics.internal-forces.shear-and-moment-diagrams';

/**
 * Kesme Kuvveti ve Eğilme Momenti Diyagramları sayfasına özgü iddialar: kapı, çekirdek cümleleri, görevler, hazır
 * ayarlar, quiz ve çözümlü örnek, ulaşılabilen bütün durumların modeline karşı.
 */
describe('Kesme kuvveti ve eğilme momenti diyagramları', () => {
  const concept = conceptOf(KIRIS);
  const sim = simOf(concept);
  const config = concept.data.sim!;
  const defaults = sim.normalize(config.defaults) as unknown as BeamParams;
  const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, { ...defaults }) as unknown as BeamParams;
  type Solved = Record<'x' | 'a' | 'shear' | 'shearAfter' | 'moment' | 'area' | 'peak' | 'peakAt' | 'ra' | 'rb' | 'point' | 'spread', number> & Record<'atPeak' | 'peakAway', boolean>;
  const solve = (p: BeamParams | SimParams) => sim.solve({ ...p }) as unknown as Solved;
  const places = gridOf(sim.range('a', {}));
  const cuts = gridOf(sim.range('x', {}));
  const states: BeamParams[] = (['spread', 'point', 'both'] as const).flatMap((load) => places.flatMap((a) => cuts.map((x) => ({ x, load, a }))));
  type Challenge = (typeof config.challenges)[number];
  const holds = (p: BeamParams | SimParams, challenge: Challenge) => evaluateConditions(challenge.conditions, { ...p, ...sim.solve({ ...p }) });
  const [twenty, apart] = config.challenges as [Challenge, Challenge];
  const near = (a: number, b: number, slack = 1e-6) => Math.abs(a - b) <= slack;

  /** Ürünün fiziğinden bağımsız ikinci yol: denge burada elle yazılır. */
  const beam = (L: number, P: number, a: number, w: number) => {
    const ra = (P * (L - a)) / L + (w * L) / 2;
    const V = (x: number) => ra - w * x - (x > a ? P : 0);
    const M = (x: number) => ra * x - (w * x * x) / 2 - P * Math.max(0, x - a);
    const line = Array.from({ length: L * 1000 + 1 }, (_, i) => i / 1000);
    const top = line.reduce((best, x) => (M(x) > M(best) + 1e-9 ? x : best), 0);
    return { ra, V, M, top, max: M(top) };
  };
  const cache = new Map<string, ReturnType<typeof beam>>();
  const own = ({ load, a }: BeamParams) => {
    const key = `${load} ${a}`;
    if (!cache.has(key)) cache.set(key, beam(6, load === 'spread' ? 0 : 12, a, load === 'point' ? 0 : 2));
    return cache.get(key)!;
  };
  const sentencesOf = (text: string) => squash(text.replaceAll('**', '')).split(/(?<=[.!?])\s+/u).filter(Boolean);
  const paragraphs = concept.body.trim().split(/\n\s*\n/u).map((entry) => entry.replace(/<Canli id="(\w+)" \/>/gu, '{$1}'));

  it('çekirdek süresi en çok 420 s; kapının tek doğru seçeneği modelden: V sıfırken M en büyüktür', () => {
    expect(concept.time.core.seconds).toBeLessThanOrEqual(420);
    // Kapının kirişi açılıştakidir: yalnızca yayılı yük. Kesme kuvvetinin sıfır olduğu kesit kaydırıcıdan bulunur.
    expect(defaults).toEqual({ x: 0, load: 'spread', a: 2 });
    const zero = cuts.filter((x) => solve({ ...defaults, x }).shear === 0);
    expect(zero).toEqual([3]);
    const [there, all] = [solve({ ...defaults, x: 3 }).moment, cuts.map((x) => solve({ ...defaults, x }).moment)];
    const share = there / Math.max(...all);
    expect([there, share]).toEqual([9, 1]);
    const { options } = concept.data.predict;
    expect(options.map(({ id, label }) => [id, label])).toEqual([['sifir', 'O da sıfırdır'], ['yari', 'En büyük değerinin yarısı kadardır'], ['tepe', 'En büyük değerindedir']]);
    const right = share === 0 ? 'sifir' : share === 0.5 ? 'yari' : share === 1 ? 'tepe' : 'yok';
    expect(options.filter((option) => option.correct).map(({ id }) => id)).toEqual([right]);
    for (const option of options) expect(squash(option.feedback), option.id).toContain(`${there} kN·m`);
  });

  it('kilitli kapının altındaki metin cevabı vermez', () => {
    // V'nin sıfırı ile M'nin tepesi hiçbir kilitli cümlede yan yana gelmez; M'nin yükselip indiği de yazmaz.
    const locked = [
      concept.data.hook, bodyProse(concept.body), concept.cards.selfExplainPrompt,
      ...concept.data.formulas.filter((entry) => !entry.depth).map((entry) => entry.note ?? ''), ...concept.cards.sticky.map((entry) => entry.text),
    ].map(squash);
    for (const text of locked) expect(text).not.toMatch(/tepe|dönüm|yükselir|iner(?!\p{L})|artıdan eksiye|sıfırdan geç|V (?:= 0|sıfır)/u);
    // "En büyük" yalnızca yükün dağılımını karşılaştıran cümlede geçer.
    expect(locked.join(' ').match(/en büyük[^.]*/gu)).toEqual(['en büyük momenti iki katına çıkarır: wL²/8 yerine PL/4']);
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['x']);
    const gate = new Set(concept.data.predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : [])));
    expect([...gate]).toEqual(['moment-follows-shear']);
    expect(gate.has(concept.data.misconceptions[0]!.id)).toBe(false);
    for (const { text } of stringsIn(concept.misconceptions.map((entry) => entry.data))) expect(text).not.toMatch(/sıfır|artıdan eksiye|işaret değiştir/u);
  });

  it('çekirdeğin her cümlesi, kapının açıklamaları ve görev cümleleri ulaşılabilen her durumda doğrudur', () => {
    type Check = (q: Solved, p: BeamParams) => boolean;
    const sabit: Check = () => true;
    const layout = computeLayout(330, 429);
    const h = 1e-4;
    const uniform = own({ ...defaults });
    const gate: Check = () => uniform.V(3) === 0 && uniform.M(3) === 9 && uniform.max === 9;
    const climbs: Check = () => gate(solve(defaults), defaults) && cuts.every((x) => x >= 3 || uniform.M(x + 0.1) > uniform.M(x)) && uniform.M(3.1) < 9;
    const balance: Check = (q, p) => near(q.shear, own(p).V(p.x)) && near(q.moment, own(p).M(p.x));
    /** Sol parçanın üstündeki yük [kN], elle: kesime kadarki yayılı yük ile kesimin solunda kalan tekil yük. */
    const above = ({ x, load, a }: BeamParams) => (load === 'point' ? 0 : 2 * x) + (load !== 'spread' && a < x ? 12 : 0);
    /** V, sol tepkiden üstteki yük kadar küçüktür. Sol parçada yük olmayan durumlar da vardır: cümle "varsa" demezse orada yanlıştır. */
    const pressed = (sentence: string): [string, Check] => [sentence, (q, p) => q.ra > 0 && near(q.ra - q.shear, above(p)) && (above(p) > 0 || sentence.includes('varsa'))];
    /** M'nin kesimin iki yanındaki eğimi, tabloda yazan iki V'dir. */
    const slope: Check = (q, p) =>
      (p.x === 0 || near((own(p).M(p.x) - own(p).M(p.x - h)) / h, q.shear, 1e-3)) && (p.x === 6 || near((own(p).M(p.x + h) - own(p).M(p.x)) / h, q.shearAfter, 1e-3));
    const area: Check = (q, p) => near(q.area, q.moment) && near(own(p).M(0), 0) && balance(q, p);
    const jumps: Check = (q, p) => near(q.shear - q.shearAfter, p.load !== 'spread' && p.x === p.a ? 12 : 0) && slope(q, p) && near(own(p).M(p.x + 1e-9), own(p).M(p.x));
    const loses: Check = (q, p) => jumps(q, p) && (p.load === 'point' || p.x > 5 || (p.load === 'both' && p.a >= p.x && p.a <= p.x + 1) || near(q.shearAfter - solve({ ...p, x: Math.round((p.x + 1) * 10) / 10 }).shear, 2));
    const turning: Check = (_q, p) => near(own(p).top, solve(p).peakAt, 2e-3) && own(p).V(own(p).top - 0.01) > 0 && own(p).V(own(p).top + 0.01) < 0;
    const follows: Check = (q, p) => p.x === 6 || q.shearAfter === 0 || Math.sign(own(p).M(p.x + h) - own(p).M(p.x)) === Math.sign(q.shearAfter);
    const downward: Check = (q, p) => {
      const arrow = faceArrow(layout, beamOf(p), p.x);
      return q.shear === 0 ? arrow === null || near(arrow.tip[1], arrow.tail[1]) : arrow === null || arrow.tip[1] > arrow.tail[1] === q.shear > 0;
    };
    const twice: Check = () => own({ x: 0, load: 'point', a: 3 }).max === 2 * uniform.max && 12 * 6 / 4 === 18 && 2 * 36 / 8 === 9;
    const done1 = (check: Check): Check => (q, p) => !holds(p, twenty) || check(q, p);
    const done2 = (check: Check): Check => (q, p) => !holds(p, apart) || check(q, p);
    /** Yükün iki yanında V aynı işaretteyse tepe yükün altında değildir. */
    const elsewhere: Check = (_q, p) => p.load === 'spread' || own(p).V(p.a) * own(p).V(p.a + 1e-9) <= 1e-6 || !near(own(p).top, p.a, 2e-3);

    const table: ReadonlyArray<[string, Check]> = [
      ['Kitap dizili raf eğilir ama kopmaz: içinde onu bir arada tutan kuvvetler vardır.', sabit],
      ['Raf en çok neresinden zorlanır, kesmeden nasıl bilirsin?', sabit],
      ['Basit mesnetli bir kirişe yalnızca düzgün yayılı yük bastırıyor.', () => defaults.load === 'spread'],
      ['Kesme kuvveti bir kesitin iki yanını birbirine göre kaydırmaya, eğilme momenti kirişi bükmeye çalışır.', sabit],
      ['Kesme kuvvetinin sıfır olduğu kesitte eğilme momenti ne kadardır?', sabit],
      ['Kesim oraya gelene dek moment hep birikti.', climbs],
      ['Simülasyonda V = 0 iken M = 9 kN·m: kirişteki en büyük değer.', gate],
      ['Yarısı değil, bütünü: V sıfıra inene dek M artar.', climbs],
      ["Simülasyonda orada 9 kN·m'ye varır, sonra iner.", climbs],
      ["V artıyken M yükselir, eksiyken iner; dönüm yeri V'nin sıfırdan geçtiği kesittir.", (q, p) => follows(q, p) && turning(q, p)],
      ['Simülasyonda orada 9 kN·m.', gate],
      // "Ne oluyor?"
      ['Kirişi sol mesnetten x kadar uzakta kes (şu an {x}) ve yalnızca sol parçaya bak.', (q, p) => q.x === p.x],
      pressed('Mesnet onu yukarı iter, varsa üstündeki yük aşağı bastırır.'),
      ['Parça yine de dengededir, çünkü sağ parça ona kesitte bir düşey kuvvet ve bir moment uygular: kesme kuvveti (V) ve eğilme momenti (M).', balance],
      ['İç kuvvetler, kesince sol parçanın serbest cisim diyagramına girer.', balance],
      ["Kesimi kaydırıp her x'te ikisini yazarsan iki diyagram çıkar.", sabit],
      ['V, sol tepkiyle başlar.', (q, p) => near(q.ra, own(p).ra) && near(solve({ ...p, x: 0 }).shearAfter, q.ra)],
      ['Yayılı yük onu her metrede 2 kN azaltır, tekil yük bir anda 12 kN düşürür.', loses],
      ["Kesim biraz sağa gidince M, V ile gidilen yolun çarpımı kadar değişir: V, M'nin eğimidir.", slope],
      ['Uçlardaki mafsal ve kayar mesnet dönmeye karşı koymaz: orada M sıfırdır.', (_q, p) => near(own(p).M(0), 0) && near(own(p).M(6), 0)],
      ["Bu yüzden mesnetten kesime kadar V'nin altında biriken alan M'nin kendisidir.", area],
      ['Sıfırın altındaki alan eksi sayılır.', area],
      ['Tek bir kesitte alan birikmez.', sabit],
      ["Tekil yük bu yüzden V'yi sıçratır, M'yi yalnızca kırar.", jumps],
      ['İşaretler: V, sol parçanın yüzünde aşağı doğruysa artıdır.', downward],
      ['M, kirişin altını çekiyorsa artıdır ve yukarı çizilir.', (q) => q.moment >= 0 && atM(layout, 1) < atM(layout, 0)],
      ['Alan biçimi, mesnedinde moment olmayan kirişte geçerlidir.', area],
      // "Akılda kalsın"
      ["Kirişi kes: sol parçayı dengede tutan düşey iç kuvvet V, iç moment M'dir.", balance],
      ['Diyagram bunu her kesitte yineler.', sabit],
      ["V, M'nin eğimidir; basit mesnetten kesime kadar V'nin altında biriken alan M'yi verir.", (q, p) => slope(q, p) && area(q, p)],
      ["Tekil yük V'yi sıçratır, M'yi yalnızca kırar.", jumps],
      ['Aynı toplam yükü ortada tek noktaya toplamak en büyük momenti iki katına çıkarır: wL²/8 yerine PL/4.', twice],
      ["Yalnızca V diyagramı verilse M'yi nasıl çizersin?", sabit],
      ['Kendi kelimelerinle yaz.', sabit],
      // Görevler
      ['İki yükü birlikte uygula.', done1((_q, p) => p.load === 'both')],
      ["Kesimi, M'nin en az 20 kN·m olduğu bir yere götür.", sabit],
      ['İki yük, M ≥ 20 kN·m', done1((_q, p) => p.load === 'both')],
      ['Kesimi soldan sağa kaydır, boyanın renk değiştirdiği yere bak.', turning],
      ['Tekil yükün yeri de sonucu değiştirir.', () => own({ x: 0, load: 'both', a: 1 }).max < 20 && own({ x: 0, load: 'both', a: 3 }).max > 20],
      ["Moment, V'nin artıdan eksiye geçtiği kesitte en büyüktür: eğilme kirişi en çok orada zorlar.", turning],
      ['İki yük birlikteyken en büyük momenti tekil yükün altından uzaklaştır ve kesimi ona götür.', done2((_q, p) => p.load === 'both' && !near(own(p).top, p.a, 0.5))],
      ['Tepeyi yükün altından ayır', sabit],
      ['Tekil yükü bir mesnede yaklaştır.', done2((_q, p) => p.a === 1 || p.a === 5)],
      ['Yükün altında boya renk değiştirmiyorsa tepe başka yerdedir.', elsewhere],
      ["Tekil yük V'yi sıçrattı ama işaretini değiştirmedi.", done2((_q, p) => own(p).V(p.a) * own(p).V(p.a + 1e-9) > 0)],
      ['V sıfırdan yayılı yükün altında geçti, tepe de orada.', done2((q, p) => near(own(p).V(q.peakAt), 0) && near(own(p).top, q.peakAt, 2e-3))],
    ];
    const { predict } = concept.data;
    const core = [
      ...sentencesOf(concept.data.hook), ...sentencesOf(predict.prompt), ...predict.options.flatMap((option) => sentencesOf(option.feedback)),
      ...paragraphs.flatMap(sentencesOf),
      ...concept.data.formulas.filter((entry) => !entry.depth).flatMap((entry) => sentencesOf(entry.note ?? '')),
      ...concept.cards.sticky.flatMap((entry) => sentencesOf(entry.text)), ...sentencesOf(concept.cards.selfExplainPrompt),
      ...config.challenges.flatMap((challenge) => [challenge.goal, challenge.short ?? '', challenge.hint, challenge.success].flatMap(sentencesOf)),
    ];
    const checks = new Map(table);
    expect(core.filter((sentence) => !checks.has(sentence))).toEqual([]);
    expect([...checks.keys()].filter((sentence) => !core.includes(sentence))).toEqual([]);
    expect(states).toHaveLength(3 * 9 * 61);
    const wrong = states.flatMap((p) => {
      const q = solve(p);
      return table.filter(([, check]) => check !== sabit && !check(q, p)).map(([sentence]) => `${sentence} ${JSON.stringify(p)}`);
    });
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  it('görevler: çok çözüm var, koşul tabloyla aynı; açılış, gösteri sonu, tek dokunuş ve hazır ayar tamamlamaz', () => {
    const printed = (p: BeamParams, id: string) => Number(formatById(sim, sim.solve({ ...p }), id).replace(/[^\d,−]/gu, '').replace(',', '.').replace('−', '-'));
    const mismatched = states.filter(
      (p) => holds(p, twenty) !== printed(p, 'moment') >= 20 || holds(p, apart) !== (p.load === 'both' && [1, 5].includes(p.a) && printed(p, 'moment') === printed(p, 'peak')),
    );
    expect(mismatched).toEqual([]);
    const at = (challenge: Challenge, a: number) => cuts.filter((x) => holds({ x, load: 'both', a }, challenge));
    // Birinci görev: açılıştaki tekil yük yerinde (2 m) 16 kesim; 1 ve 5 m'de tepe 16 kN·m'de kalır.
    expect([at(twenty, 2)[0], at(twenty, 2).at(-1), at(twenty, 2).length]).toEqual([1.7, 3.2, 16]);
    expect(places.filter((a) => at(twenty, a).length > 0)).toEqual([1.5, 2, 2.5, 3, 3.5, 4, 4.5]);
    expect([at(apart, 1), at(apart, 5)]).toEqual([[1.8, 1.9, 2, 2.1, 2.2], [3.8, 3.9, 4, 4.1, 4.2]]);
    const touches: SimParams[] = [{}, ...cuts.map((x) => ({ x })), ...places.map((a) => ({ a })), { load: 'point' }, { load: 'both' }];
    for (const start of [defaults, shown])
      for (const patch of touches)
        for (const challenge of config.challenges) expect(holds(sim.normalize(patch, { ...start }), challenge), JSON.stringify({ start, patch })).toBe(false);
    const done = states.flatMap((start) => config.presets.flatMap((preset) => config.challenges.filter((challenge) => holds(sim.normalize(preset.values, { ...start }), challenge)).map(() => `${preset.id} ${JSON.stringify(start)}`)));
    expect(done).toEqual([]);
  });

  it('hazır ayarlar: durum ve açıklamadaki sayılar modelden; ilk ikisi kesimi oynatmaz', () => {
    const of = (id: string) => config.presets.find((preset) => preset.id === id)!;
    const landed = (id: string, start: BeamParams) => sim.normalize(of(id).values, { ...start }) as unknown as BeamParams;
    expect(config.presets.map(({ id }) => id)).toEqual(['yayili', 'ortada', 'kenarda']);
    for (const start of [defaults, shown, { x: 2.3, load: 'both', a: 4 } as const]) {
      expect(landed('yayili', start)).toEqual({ ...start, load: 'spread' });
      expect(landed('ortada', start)).toEqual({ x: start.x, load: 'point', a: 3 });
      expect(landed('kenarda', start)).toEqual({ x: 1, load: 'both', a: 1 });
    }
    expect(squash(of('yayili').description!)).toBe(`Yük boydan boya yayılmış: en büyük moment ${own({ x: 0, load: 'spread', a: 2 }).max} kN·m.`);
    expect(squash(of('ortada').description!)).toBe(`Aynı toplam yük tek noktada: en büyük moment ${own({ x: 0, load: 'point', a: 3 }).max} kN·m.`);
    const edge = own({ x: 1, load: 'both', a: 1 });
    expect(squash(of('kenarda').description!)).toBe(`Kesim tekil yükün altında: V ${edge.V(1)} kN'dan ${edge.V(1 + 1e-12).toFixed(0)} kN'a iner.`);
    // Aynı toplam yük: metrede 2 kN, 6 m boyunca.
    expect([solve({ ...defaults, load: 'point' }).point, solve(defaults).spread * 6]).toEqual([12, 12]);
  });

  it('quiz: doğru seçenek ve açıklamadaki sayılar elle hesaptan; seçenekler benzer uzunlukta, doğru harf değişir', () => {
    const quiz = concept.cards.quiz.map((item) => {
      if (item.type !== 'choice') throw new Error(`${item.id} seçmeli olmalı`);
      return { ...item, right: squash(item.options.find((option) => option.id === item.correct)!.label), why: squash(item.explanation), ask: squash(item.prompt) };
    });
    const [q1, q2, q3] = quiz as [(typeof quiz)[0], (typeof quiz)[0], (typeof quiz)[0]];
    // q1: 8 m, metrede 3 kN, 2 m'de 12 kN. Yanılgının cevabı (yükün altı) seçeneklerdedir.
    const b = beam(8, 12, 2, 3);
    expect(q1.ask).toBe(`8 m'lik basit mesnetli kirişte yayılı yük ve soldan 2 m'de bir tekil yük var. V, onun altında ${b.V(2)} kN'dan ${b.V(2 + 1e-12).toFixed(0)} kN'a iniyor, soldan ${b.top} m'de sıfırdan geçiyor. En büyük moment nerededir?`);
    expect(q1.right).toBe(`Soldan ${b.top} m'de`);
    expect(q1.options.map(({ label }) => squash(label))).toEqual(["Soldan 2 m'de", "Soldan 3 m'de", "Soldan 4 m'de"]);
    expect(q1.why).toContain(`${b.M(2)} kN·m'den ${comma(b.max, 1)} kN·m'ye`);
    // q2: mesnedin 10 cm yanında V en büyüğünün %95'inden çok, M ise %10'undan az.
    const uniform = own({ ...defaults });
    expect(uniform.V(0.1) / uniform.ra).toBeGreaterThan(0.95);
    expect(uniform.M(0.1) / uniform.max).toBeLessThan(0.1);
    expect(q2.right).toMatch(/^Sıfıra yakındır/u);
    // q3: M sıçramaz; çeldiriciler yükü M'den çıkarır ya da ekler.
    expect(q3.ask).toBe("8 kN'luk tekil yükün hemen solunda M = 20 kN·m. Hemen sağında M kaçtır?");
    expect([q3.right, ...q3.options.map(({ label }) => squash(label))]).toEqual(['20 kN·m', '12 kN·m', '28 kN·m', '20 kN·m']);
    expect(quiz.map(({ correct }) => correct)).toEqual(['b', 'a', 'c']);
    for (const item of quiz) {
      const longest = Math.max(...item.options.filter((option) => option.id !== item.correct).map((option) => option.label.length));
      expect(item.right.length, item.id).toBeLessThanOrEqual(longest + 2);
      for (const text of [...paragraphs, ...concept.cards.sticky.map((entry) => entry.text)]) expect(squash(text)).not.toContain(item.right);
    }
    expect(quiz.map((item) => item.misconception?.id).sort()).toEqual(concept.data.misconceptions.map((entry) => entry.id).sort());
  });

  it('çözümlü örneğin sayıları elle hesaptan, "Sıra sende"nin cevapları modelden', () => {
    const { worked } = concept.data;
    const b = beam(4, 8, 1, 4);
    const text = (i: number) => squash(worked.steps[i]!.text);
    expect(squash(worked.intro)).toContain("4 m'lik basit mesnetli kirişte metrede 4 kN yayılı yük ve sol mesnetten 1 m uzakta 8 kN'luk tekil yük");
    expect(worked.steps[0]!.latex).toContain(`= ${b.ra}\\ \\text{kN}`);
    expect(text(0)).toContain(`Toplam yük ${8 + 4 * 4} kN olduğundan sağ tepki ${24 - b.ra} kN'dur.`);
    expect(text(1)).toBe(`V, ${b.ra} kN ile başlar ve metrede 4 kN azalır. Tekil yükün solunda ${b.V(1)} kN, sağında ${b.V(1 + 1e-12).toFixed(0)} kN'dur. Yayılı yük kalan 2 kN'u yarım metrede bitirir: V, ${comma(b.top, 1)} m'de sıfırdır.`);
    expect(worked.steps[2]!.latex).toContain(`= ${comma(b.max, 1).replace(',', '{,}')}\\ \\text{kN·m}`);
    expect(text(2)).toContain(`bir yamuk (${b.M(1)} kN·m), sonra bir üçgen (${comma(b.max - b.M(1), 1)} kN·m)`);
    expect(text(3)).toContain(`−${-b.V(4)} kN'a iner: üçgenin alanı 10 kN × ${comma(4 - b.top, 1)} m / 2 = ${comma(b.max, 1)} kN·m`);
    expect((10 * 2.5) / 2).toBe(b.max);
    expect(b.M(4)).toBeCloseTo(0, 9);
    const faded = own(worked.faded.given as unknown as BeamParams);
    expect([solve(worked.faded.given).ra, solve(worked.faded.given).peak]).toEqual([faded.ra, faded.max]);
    expect([faded.ra, faded.max]).toEqual([4, 16]);
  });
});
