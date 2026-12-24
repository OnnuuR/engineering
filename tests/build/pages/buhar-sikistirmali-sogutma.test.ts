import { describe, expect, it } from 'vitest';
import { solveRefrigeration } from '@/lib/physics/refrigeration';
import { evaluateConditions } from '@/lib/sim/conditions';
import { formatById } from '@/lib/sim/display';
import type { SimParams } from '@/lib/sim/types';
import { comma, conceptOf, gridOf, presetStates, quantityOf, simOf, squash } from '../support/page';

/**
 * Buhar Sıkıştırmalı Soğutma sayfasına özgü iddialar: kapı, çekirdek cümleleri, görevler, hazır ayarlar, kartlar ve
 * çözümlü örnek, ulaşılabilen bütün durumların modeline ve tablosuz hesaba karşı. Ortak kurallar `content.test.ts`tedir.
 */
const concept = conceptOf('me.thermodynamics.refrigeration-cycles.vapor-compression');
const sim = simOf(concept);
const config = concept.data.sim!;
type State = Record<'ty' | 'tb' | 'eta', number>;
type Solved = State & Record<'cop' | 'carnot' | 'ql' | 'w' | 'qh' | 'lift' | 't2' | 'low' | 'high', number>;
const solve = (params: SimParams) => sim.solve(params) as unknown as Solved;
const at = (tb: number, ty: number, eta = 70) => solve({ tb, ty, eta });
const perKilogram = ({ ty, tb, eta }: State) => solveRefrigeration({ ty, tb, eta: eta / 100 });
const defaults = sim.normalize(config.defaults) as State;
const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, defaults) as State;

/** Ulaşılabilen bütün durumlar: üç kaydırıcının her adımı; kontrol olmayan parametre açılış değerinde kalır. */
const controls = new Set([...config.primary, ...config.secondary]);
const values = (id: keyof State) => (controls.has(id) ? gridOf(sim.range(id, defaults)) : [defaults[id]]);
const grid: State[] = values('ty').flatMap((ty) => values('tb').flatMap((tb) => values('eta').map((eta) => ({ ty, tb, eta }))));
const solved = grid.map((state) => ({ state, q: solve(state) }));

/**
 * Metindeki durumların, aynı paketle ama tablo kullanılmadan hesaplanan entalpileri [kJ/kg] ve kompresör çıkışı [°C]:
 * h1, h2s, h3. Sayfanın sayıları buradan elle çıkarılır, ürünün işlevinden değil.
 */
const DIRECT = {
  open: { h1: 392.665, h2s: 437.053, h3: 287.505, eta: 0.7, t2: 83.64 },
  end: { h1: 392.665, h2s: 423.585, h3: 249.007, eta: 0.7, t2: 53.53 },
  freezer: { h1: 380.319, h2s: 435.205, h3: 263.943, eta: 0.7, t2: 78.69 },
  quiz: { h1: 392.665, h2s: 429.272, h3: 263.943, eta: 0.7, t2: 65.86 },
} as const;
const hand = ({ h1, h2s, h3, eta }: { h1: number; h2s: number; h3: number; eta: number }) => {
  const [absorbed, work] = [h1 - h3, (h2s - h1) / eta];
  return { cop: absorbed / work, w: (100 * work) / absorbed, qh: 100 + (100 * work) / absorbed };
};

type Challenge = (typeof config.challenges)[number];
const [cheap, deep] = config.challenges as [Challenge, Challenge];
const holds = (state: State, challenge: Challenge, q = solve(state)) => evaluateConditions(challenge.conditions, { ...state, ...q });
const printed = (q: Solved, id: string) => Number(formatById(sim, q as never, id).replace('−', '-').replace(/[^\d,-]/g, '').replace(',', '.'));
const sentencesOf = (text: string) => squash(text.replaceAll('**', '')).split(/(?<=[.!?])\s+(?=[\p{Lu}])/u).filter(Boolean);
const body = concept.body
  .trim()
  .split(/\n\s*\n/u)
  .map((paragraph) => paragraph.replace(/<Canli id="(\w+)" \/>/gu, '{$1}'));

describe('Buhar Sıkıştırmalı Soğutma', () => {
  it('çekirdek süresi en çok 420 s', () => {
    expect(concept.time.core.seconds).toBeLessThanOrEqual(420);
  });

  it('kapının tek doğru seçeneği modelden: mutfağa net giren enerji her durumda işin kendisidir, artıdır', () => {
    const { prompt, options } = concept.data.predict;
    expect(squash(prompt)).toBe('Mutfak kapalı, dışarıyla ısı alışverişi yok. Buzdolabının kapısını açık bırakıp dolabı saatlerce çalıştırıyorsun. Mutfağın ortalama sıcaklığı ne olur?');
    // Kapı açıkken dolap ısıyı mutfaktan alır (Q_L) ve mutfağa verir (Q_H): farkın işareti sıcaklığın yönüdür.
    const trend = (q: Solved) => (q.qh > q.ql + 1e-9 ? 'yukselir' : q.qh < q.ql - 1e-9 ? 'duser' : 'degismez');
    expect(new Set(solved.map(({ q }) => trend(q)))).toEqual(new Set(['yukselir']));
    expect(options.filter((option) => option.correct).map(({ id }) => id)).toEqual([trend(solve(shown))]);
    expect(options.map(({ id, label }) => [id, squash(label)])).toEqual([['duser', 'Düşer'], ['yukselir', 'Yükselir'], ['degismez', 'Değişmez']]);
    const given = `100 kJ alırken ${comma(hand(DIRECT.end).qh, 1)} kJ verir`;
    expect(given).toBe('100 kJ alırken 130,7 kJ verir');
    expect(Object.fromEntries(options.map(({ id, feedback }) => [id, squash(feedback)]))).toEqual({
      duser: `Dolap soğuk üretmez, ısı taşır. İçeriden aldığı ısıyı arkasından geri verir; kompresörün harcadığı elektrik de ısıya dönüşür. Örneğin ${given}: mutfak ısınır.`,
      yukselir: `Dolap içeriden aldığı ısıyı arkasından geri verir; kompresörün harcadığı elektrik de ısıya dönüşür. Örneğin ${given}: fark mutfakta kalır.`,
      degismez: `Alınan ısı geri verilir, ama yalnız değildir: kompresörün harcadığı elektrik de ısıya dönüşür. Örneğin dolap ${given}: mutfak ısınır.`,
    });
  });

  it('kilitli kapının altındaki metin cevabı vermez', () => {
    const locked = [...body, ...concept.data.formulas.map((entry) => `${entry.label} ${entry.note ?? ''}`), ...concept.cards.sticky.map((entry) => entry.text), concept.cards.selfExplainPrompt].map(squash);
    for (const text of locked) expect(text).not.toMatch(/yükselir|değişmez|ısın(?:ır|ma|dı)|serinle|kapı|kapalı|elektrik|130,7/iu);
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['tb', 'ty']);
    const gate = concept.data.predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : []));
    expect(gate).toEqual(['fridge-makes-cold']);
    expect(gate).not.toContain(concept.data.misconceptions[0]!.id);
    for (const { data } of concept.misconceptions.filter(({ id }) => gate.includes(id)))
      for (const text of [data.title, data.claim, data.whyWrong, data.correct]) expect(text).not.toMatch(/yüksel|ısın(?:ır|ma|dı)|kapı|serinle/iu);
  });

  it('çekirdeğin her cümlesi, kapının açıklamaları ve görev cümleleri ulaşılabilen her durumda doğrudur', () => {
    type Check = (q: Solved, p: State) => boolean;
    const near = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b));
    const sabit: Check = () => true;
    const once = (check: () => boolean): Check => {
      const result = check();
      return () => result;
    };
    const sum: Check = (q) => near(q.qh, q.ql + q.w) && q.w > 0 && q.ql === 100;
    const example = once(() => comma(hand(DIRECT.end).qh, 1) === '130,7' && comma(solve(shown).qh, 1) === '130,7');
    const levels: Check = (_, p) => p.tb < 4 && p.ty > 25;
    // Yalnızca yolun boyu: aynı kompresörle kısa yolun her çifti, 1 °C uzun yolun her çiftinden az iş ister.
    const byLift = new Map<string, number[]>();
    for (const { state, q } of solved) byLift.set(`${state.eta} ${q.lift}`, [...(byLift.get(`${state.eta} ${q.lift}`) ?? []), q.w]);
    const shorter: Check = (q, p) => {
      const longer = byLift.get(`${p.eta} ${q.lift + 1}`);
      return !longer || q.w < Math.min(...longer);
    };
    const boils: Check = (q, p) => q.low < q.high && perKilogram(p).absorbed > 0;
    const flashes: Check = (_, p) => perKilogram(p).x4 > 0 && perKilogram(p).x4 < 1;
    const table: ReadonlyArray<[string, Check]> = [
      ['Isı kendiliğinden hep sıcaktan soğuğa akar.', sabit],
      ['Buzdolabı ise içerideki ısıyı daha sıcak olan mutfağa taşıyor.', levels],
      ['Bunu nasıl başarıyor?', sabit],
      ['Mutfak kapalı, dışarıyla ısı alışverişi yok.', sabit],
      ['Buzdolabının kapısını açık bırakıp dolabı saatlerce çalıştırıyorsun.', sabit],
      ['Mutfağın ortalama sıcaklığı ne olur?', sabit],
      ['Dolap soğuk üretmez, ısı taşır.', sum],
      ['İçeriden aldığı ısıyı arkasından geri verir; kompresörün harcadığı elektrik de ısıya dönüşür.', sum],
      ['Örneğin 100 kJ alırken 130,7 kJ verir: mutfak ısınır.', example],
      ['Dolap içeriden aldığı ısıyı arkasından geri verir; kompresörün harcadığı elektrik de ısıya dönüşür.', sum],
      ['Örneğin 100 kJ alırken 130,7 kJ verir: fark mutfakta kalır.', example],
      ['Alınan ısı geri verilir, ama yalnız değildir: kompresörün harcadığı elektrik de ısıya dönüşür.', sum],
      ['Örneğin dolap 100 kJ alırken 130,7 kJ verir: mutfak ısınır.', example],
      ["Dolabın içi 4 °C, mutfak 25 °C'dir.", sabit],
      ['Isı kendiliğinden yalnızca sıcaktan soğuğa aktığı için aralarında dolaşan soğutucu akışkan içeride dolaptan soğuk, dışarıda mutfaktan sıcak olmak zorundadır.', levels],
      ['Bir asansör gibidir: ısıyı altta yükler, üstte boşaltır.', (_, p) => p.tb < p.ty],
      ['Buharlaştırıcıda akışkan düşük basınçta, {tb} sıcaklıkta kaynar ve dolaptan ısı alır.', boils],
      ['Kompresör buharı sıkıştırır; basıncı da sıcaklığı da artar.', (q, p) => q.high > q.low && q.t2 > p.tb],
      ['Kondenserde akışkan soğur, {ty} sıcaklıkta yoğuşur ve mutfağa ısı verir.', (q, p) => q.t2 > p.ty && q.qh > 0],
      ['Kısılma vanasında basıncı birden düşer; sıvının bir bölümü buharlaşır, akışkan soğur ve tur yeniden başlar.', (q, p) => flashes(q, p) && q.high > q.low && p.tb < p.ty],
      ['Mutfağa verilen ısı (Q_H), dolaptan alınan ısı (Q_L) ile kompresörün işinin (W) toplamıdır.', sum],
      ['Etkinlik katsayısı (COP), kompresörün 1 kJ işi karşılığında dolaptan kaç kJ ısı alındığını söyler.', (q) => near(q.cop, q.ql / q.w)],
      ['Verim değildir: iş, alınan ısının kaynağı değil, taşınmasının bedelidir.', sabit],
      ["Bu yüzden 1'den büyük olabilir; çizimdeki her durumda öyledir.", (q) => q.cop > 1],
      ['Asansörün yolu, yoğuşma ile buharlaşma sıcaklığının farkıdır.', (q, p) => q.lift === p.ty - p.tb],
      ['Aynı kompresörle bu yol kısaldıkça iş azalır, COP büyür.', shorter],
      // 1 °C sıcak kondenser: yol 1 °C uzar, iş artar.
      ['Tozlanan kondenser ısıyı ancak daha sıcakken atabilir: yol uzar.', (q, p) => p.ty === 60 || (solve({ ...p, ty: p.ty + 1 }).lift === q.lift + 1 && solve({ ...p, ty: p.ty + 1 }).w > q.w)],
      ['Soğutma içindir: Q_L dolaptan alınan ısı, W kompresörün işidir.', (q) => near(q.cop, q.ql / q.w)],
      ['Tamamlanan her turda geçerlidir.', sabit],
      ['Q_H mutfağa verilen ısıdır; H sıcak, L soğuk taraftır.', sum],
      ['Isı asansörü: akışkan altta dolaptan soğuktur, ısıyı yükler; üstte mutfaktan sıcaktır, ısıyı boşaltır.', levels],
      ['Onu yukarı kompresör çeker.', sabit],
      ['Aynı kompresörle, buharlaşma ve yoğuşma sıcaklığı birbirine yaklaştıkça iş azalır, COP büyür.', shorter],
      ["COP 1'i aşabilir, ama iki sıcaklığın koyduğu Carnot sınırını aşamaz.", (q, p) => q.cop > 1 && q.cop < q.carnot && near(q.carnot, (p.tb + 273.15) / (p.ty - p.tb))],
      ['Buzdolabı ısıyı soğuk yerden sıcak yere taşırken ısı neden hiçbir adımda soğuktan sıcağa akmaz?', levels],
      ['Kendi kelimelerinle yaz.', sabit],
      ['Dolaptan alınan 100 kJ ısıyı en çok 20 kJ işle taşı.', sabit],
      ['W ≤ 20 kJ', sabit],
      ['Asansörün yolunu iki ucundan kısalt: üst durak insin, alt durak yükselsin.', shorter],
      ['Daha verimli kompresör de işi azaltır.', (q, p) => p.eta === 100 || solve({ ...p, eta: p.eta + 5 }).w < q.w],
      ["Asansörün yolu 45 °C'nin altına indi: aynı ısı, en çok beşte biri kadar işle taşındı.", (q, p) => !holds(p, cheap, q) || (q.lift < solve(shown).lift && printed(q, 'w') <= q.ql / 5)],
      ["Buharlaşma −25 °C'de ya da daha soğukta iken COP'yi en az 2,50 yap.", sabit],
      ['T_b ≤ −25 °C, COP ≥ 2,50', sabit],
      ["Bu soğukta kondenseri 30 °C'ye indirmek tek başına yetmez.", once(() => values('tb').every((tb) => !holds({ tb, ty: 30, eta: shown.eta }, deep)))],
      ['Kompresörün verimi neyi değiştiriyor?', sabit],
      ['Alt durak soğudukça asansörün yolu uzar; farkı daha verimli bir kompresör kapattı.', (q, p) => !holds(p, deep, q) || p.eta > shown.eta],
    ];
    const { predict } = concept.data;
    const core = [
      ...sentencesOf(concept.data.hook), ...sentencesOf(predict.prompt), ...predict.options.flatMap((option) => sentencesOf(option.feedback)),
      ...body.flatMap(sentencesOf),
      ...concept.data.formulas.filter((entry) => !entry.depth).flatMap((entry) => sentencesOf(entry.note ?? '')),
      ...concept.cards.sticky.flatMap((entry) => sentencesOf(entry.text)), ...sentencesOf(concept.cards.selfExplainPrompt),
      ...config.challenges.flatMap((challenge) => [challenge.goal, challenge.short ?? '', challenge.hint, challenge.success].flatMap(sentencesOf)),
    ];
    const checks = new Map(table);
    expect(core.filter((sentence) => !checks.has(sentence))).toEqual([]);
    expect([...checks.keys()].filter((sentence) => !core.includes(sentence))).toEqual([]);
    expect(solved).toHaveLength(31 * 31 * 7);
    const active = table.filter(([, check]) => check !== sabit);
    const wrong: string[] = [];
    for (const { state, q } of solved) for (const [sentence, check] of active) if (!check(q, state)) wrong.push(`${sentence} ${JSON.stringify(state)}`);
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  it('görevler: koşul tabloyla aynı, birden çok çözüm; açılış, gösteri sonu, tek dokunuş ve hazır ayar tamamlamaz', () => {
    const mismatched = solved.filter(({ state, q }) => holds(state, cheap, q) !== printed(q, 'w') <= 20 || holds(state, deep, q) !== (state.tb <= -25 && printed(q, 'cop') >= 2.5));
    expect(mismatched).toEqual([]);
    const done = (challenge: Challenge, id: keyof State, rest: Partial<State>) => values(id).filter((value) => holds({ ...shown, ...rest, [id]: value }, challenge));
    // Gösteri sonundan bir kontrol ayarlandıktan sonra ikincisinin tamamlayan değerleri.
    expect(done(cheap, 'tb', { ty: 30 })).toEqual([-2, -1, 0]);
    expect(done(cheap, 'tb', { eta: 100 })).toEqual([-7, -6, -5, -4, -3, -2, -1, 0]);
    expect(done(deep, 'ty', { tb: -25, eta: 90 })).toEqual([30, 31, 32, 33, 34, 35, 36, 37, 38]);
    expect(done(deep, 'eta', { tb: -25 })).toEqual([85, 90, 95, 100]);
    expect(done(deep, 'eta', { tb: -30, ty: 30 })).toEqual([85, 90, 95, 100]);
    expect([cheap, deep].map((challenge) => solved.filter(({ state, q }) => holds(state, challenge, q)).length)).toEqual([306, 202]);
    for (const challenge of config.challenges) {
      expect(holds(defaults, challenge) || holds(shown, challenge), challenge.id).toBe(false);
      for (const start of [defaults, shown]) for (const id of ['ty', 'tb', 'eta'] as const) for (const value of values(id)) expect(holds({ ...start, [id]: value }, challenge), `${challenge.id} ${id} ${value}`).toBe(false);
      for (const preset of config.presets) for (const { state } of solved.filter((_, i) => i % 499 === 0)) expect(holds(sim.normalize(preset.values, state) as State, challenge), `${preset.id} ${challenge.id}`).toBe(false);
    }
  });

  it('hazır ayarların durumu ve açıklaması: sayılar tablosuz hesaptan, üçünde de akışkan dolaptan soğuk ve mutfaktan sıcaktır', () => {
    expect(config.presets.map(({ id, label, values: v }) => [id, label, v])).toEqual([
      ['havadar', 'Havadar arka yüz', { ty: 35, tb: -10, eta: 70 }],
      ['tozlu', 'Tozlu, dar yer', { ty: 60, tb: -10, eta: 70 }],
      ['dondurucu', 'Dondurucu bölmeli dolap', { ty: 45, tb: -30, eta: 70 }],
    ]);
    const numbers = (direct: Parameters<typeof hand>[0]) => `iş ${comma(hand(direct).w, 1)} kJ, COP ${comma(hand(direct).cop, 2)}.`;
    const said = [
      `Kondenser 35 °C'de ısı atabiliyor: ${numbers(DIRECT.end)}`,
      `Kondenser ancak 60 °C'de ısı atabiliyor: ${numbers(DIRECT.open)}`,
      `Aynı buharlaştırıcı dondurucu bölmesini de soğutur, çok daha soğuk olmalıdır: ${numbers(DIRECT.freezer)}`,
    ];
    for (const [i, preset] of config.presets.entries()) {
      const [state, ...others] = presetStates(sim, defaults, preset) as State[];
      expect(others).toEqual([]);
      expect(squash(preset.description!)).toBe(said[i]);
      const q = solve(state!);
      expect(squash(preset.description!)).toContain(`iş ${squash(formatById(sim, q as never, 'w'))}, COP ${formatById(sim, q as never, 'cop')}.`);
      expect(state!.tb < 4 && state!.ty > 25).toBe(true);
    }
  });

  it('formüller ve türetim modelin bağıntılarıdır', () => {
    expect(concept.data.formulas.map(({ id, latex, depth }) => [id, latex, depth])).toEqual([
      ['cop', '\\text{COP} = \\frac{Q_L}{W}', false],
      ['denge', 'Q_H = Q_L + W', false],
      ['kilogram', '\\begin{aligned} q_L &= h_1 - h_3 \\\\[4pt] w &= \\frac{h_{2s} - h_1}{\\eta_k} \\\\[4pt] q_H &= q_L + w \\end{aligned}', true],
      ['carnot', '\\text{COP} \\le \\frac{T_b}{T_y - T_b}', true],
    ]);
    expect(concept.data.derivation.map(({ title, latex }) => [title, latex])).toEqual([
      ['Her elemanda enerji dengesi', 'q + w = h_{\\text{çıkış}} - h_{\\text{giriş}}'],
      ['Kısılma vanası', 'h_4 = h_3'],
      ['Kompresör', 'w = h_2 - h_1 = \\frac{h_{2s} - h_1}{\\eta_k}'],
      ['Üç denge birleşir', '\\begin{aligned} q_H &= h_2 - h_3 \\\\ &= (h_1 - h_3) + (h_2 - h_1) \\\\ &= q_L + w \\end{aligned}'],
      ['Aynı çevrim basınç-entalpi (p-h) diyagramında', undefined],
    ]);
    const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;
    const broken = solved.filter(({ state, q }) => {
      const r = perKilogram(state);
      return (
        !near(q.cop, q.ql / q.w) || !near(q.qh, q.ql + q.w) || !near(r.absorbed, r.h1 - r.h3) || !near(r.work, (r.h2s - r.h1) / (state.eta / 100)) || !near(r.work, r.h2 - r.h1) ||
        !near(r.rejected, r.h2 - r.h3) || !near(r.rejected, r.absorbed + r.work) || !near(q.cop, r.absorbed / r.work) || q.cop > (state.tb + 273.15) / (state.ty - state.tb)
      );
    });
    expect(broken).toEqual([]);
    // Vananın buhar payı: hf(−10 °C) = 186,697 kJ/kg, doğrudan paketten.
    const share = (263.943 - 186.697) / (392.665 - 186.697);
    expect(squash(concept.data.derivation[1]!.text)).toContain(`45 °C'den −10 °C'ye inen akışkanın %${Math.round(100 * share)}'i vanadan buhar olarak çıkar.`);
    expect(perKilogram({ tb: -10, ty: 45, eta: 70 }).x4).toBeCloseTo(share, 4);
    // Koşul cümlededir: en az iş yalnızca ısı kaybetmeyen kompresörler arasında tersinir olanındır; soğutularak yapılan tersinir sıkıştırma daha az iş ister.
    expect(squash(concept.data.derivation[2]!.text)).toBe('Isı kaybetmeyen bir kompresörde, aynı basınca en az işi tersinir sıkıştırma ister. Gerçek kompresörün işi, bu işin verime bölümüdür.');
    expect(squash(concept.data.derivation[4]!.text)).toBe(
      "Soğutmacılar çevrimi bu diyagramda okur. Buharlaştırıcı ve kondenser yatay çizgidir, çünkü basınç sabittir; vana düşey çizgidir, çünkü entalpi sabittir. Yatay uzunluklar doğrudan q_L, w ve q_H'dir.",
    );
    // Modelin sabitleri öğrencinin okuduğu varsayımlarda da yazar.
    const assumptions = concept.data.assumptions.map(squash);
    expect(assumptions[0]).toBe("Dolabın içi 4 °C'de, mutfak 25 °C'de sabittir");
    expect(assumptions[4]).toContain(`dolaptan hep ${solve(shown).ql} kJ ısı alınır`);
    expect(solved.every(({ state, q }) => q.t2 > state.ty) && assumptions[5]!.includes('kompresörden çıkan buhar ondan da sıcaktır')).toBe(true);
  });

  it('quiz: doğru seçenek ve sayılar enerji dengesinden ve modelden; seçenekler benzer uzunlukta ve çekirdekte yazmaz', () => {
    const quiz = concept.cards.quiz.map((item) => {
      if (item.type !== 'choice') throw new Error(`${item.id} seçmeli olmalı`);
      const labels = Object.fromEntries(item.options.map((option) => [option.id, squash(option.label)]));
      return { ...item, labels, right: labels[item.correct]!, why: squash(item.explanation), ask: squash(item.prompt) };
    });
    const [q1, q2, q3] = quiz as [(typeof quiz)[0], (typeof quiz)[0], (typeof quiz)[0]];
    const [heat, work] = [400, 160];
    expect(q1.ask).toBe(`Dolaba sıcak bir tencere kondu. Tencere soğuyana dek dolaptan ${heat} kJ ısı alınıyor, kompresör ${work} kJ iş harcıyor. Dolap bu sürede mutfağa ne kadar ısı verir?`);
    expect(q1.labels).toEqual({ a: `${work} kJ: kompresörün işi kadar`, b: `${heat} kJ: alınan ısı kadar`, c: `${heat + work} kJ: ikisinin toplamı` });
    expect(q1.right).toBe(q1.labels.c);
    expect(q1.why).toBe(`Tencerenin ısısı yok olmaz, mutfağa taşınır; kompresörün işi de ona eklenir: ${heat} + ${work} = ${heat + work} kJ.`);
    // Sorudaki COP'ler ulaşılabilen durumlarda vardır: model imkânsız bir dolap anlatmaz.
    for (const ratio of [heat / work, 3]) expect(solved.some(({ q }) => Math.abs(q.cop - ratio) < 0.02), `${ratio}`).toBe(true);
    expect(q2.ask).toBe('Bir dolap 1 kJ elektrikle içeriden 3 kJ ısı alıyor. Enerjinin korunumu buna ne der?');
    expect(q2.labels).toEqual({ a: 'Olamaz: 2 kJ yoktan var olur', b: 'Olur: 3 kJ zaten içerideydi', c: 'Olur: 2 kJ mutfaktan gelir' });
    expect(q2.right).toBe(q2.labels.b);
    expect(q2.why).toBe(`Isı üretilmiyor, yer değiştiriyor. Denge tutar: 3 kJ dolaptan, 1 kJ elektrikten gelir, ${3 + 1} kJ mutfağa verilir.`);
    // Üç yerin sıcaklığı: kompresörün girişi T_b, çıkışı T₂, kondenserin çıkışı T_y.
    const places = { a: DIRECT.quiz.t2, b: -10, c: 45 };
    expect(q3.ask).toBe('Buharlaşma −10 °C, yoğuşma 45 °C, kompresör verimi %70. Akışkan çevrimin neresinde en sıcaktır?');
    expect(q3.labels).toEqual({ a: 'Kompresörün çıkışında', b: 'Kompresörün girişinde', c: 'Kondenserin çıkışında' });
    expect(q3.correct).toBe(Object.entries(places).sort(([, x], [, y]) => y - x)[0]![0]);
    expect(q3.why).toBe(`Kompresöre −10 °C'de giren buhar sıkıştırılınca ısınır, ${Math.round(places.a)} °C'de çıkar. Kondenserde önce 45 °C'ye soğur, sonra o sıcaklıkta yoğuşur.`);
    expect(squash(formatById(sim, at(-10, 45) as never, 't2'))).toBe(`${Math.round(places.a)} °C`);
    const core = [...body, ...concept.data.formulas.map((entry) => entry.note ?? ''), ...concept.cards.sticky.map((entry) => entry.text)].map(squash);
    for (const item of quiz) {
      const lengths = item.options.map((option) => option.label.length);
      const longest = Math.max(...item.options.filter((option) => option.id !== item.correct).map((option) => option.label.length));
      expect(item.right.length, item.id).toBeLessThanOrEqual(longest);
      expect(Math.max(...lengths) - Math.min(...lengths), item.id).toBeLessThanOrEqual(5);
      for (const text of core) expect(text).not.toContain(item.right);
      for (const { label } of config.presets) expect(Object.values(item.labels)).not.toContain(label);
    }
    expect(quiz.map(({ correct }) => correct)).toEqual(['c', 'b', 'a']);
    expect(quiz.map((item) => item.misconception?.id)).toEqual(['fridge-makes-cold', 'cop-above-one-impossible', 'compressor-cools']);
    expect(concept.data.misconceptions.map((entry) => entry.id)).toEqual(['compressor-cools', 'cop-above-one-impossible', 'fridge-makes-cold']);
    // Yanılgı kartındaki sayı quizdekiyle aynı durumun sayısıdır.
    const card = squash(concept.misconceptions.find(({ id }) => id === 'compressor-cools')!.data.whyWrong);
    expect(card).toContain(`Yoğuşma 45 °C, buharlaşma −10 °C ve kompresör verimi %70 iken buhar kompresörden ${Math.round(places.a)} °C'de çıkar.`);
  });

  it('tekrar kartlarının cevapları tam metniyledir; bağıntıları modelle tutar', () => {
    expect(concept.cards.flashcards.map(({ front, back }) => [squash(front), squash(back)])).toEqual([
      ['Buhar sıkıştırmalı soğutmanın dört elemanı akışkana sırayla ne yapar?', 'Buharlaştırıcı kaynatır (ısı girer), kompresör sıkıştırıp ısıtır (iş girer), kondenser yoğuşturur (ısı çıkar), kısılma vanası basıncını ve sıcaklığını düşürür.'],
      ['Soğutmada etkinlik katsayısı (COP) nedir?', 'Dolaptan alınan ısının kompresörün işine oranı: COP = Q_L/W.'],
      ['Buzdolabının mutfağa verdiği ısı neye eşittir?', 'Dolaptan alınan ısı ile kompresörün işinin toplamına: Q_H = Q_L + W.'],
      ['Soğutucu akışkan neden buharlaştırıcıda dolaptan soğuk, kondenserde mutfaktan sıcak olmalıdır?', 'Isı kendiliğinden yalnızca sıcaktan soğuğa akar: içeride akışkana girebilmesi, dışarıda ondan çıkabilmesi için.'],
    ]);
    expect(solved.every(({ state, q }) => q.t2 > state.tb && q.high > q.low && Math.abs(q.cop - q.ql / q.w) < 1e-9 && Math.abs(q.qh - q.ql - q.w) < 1e-9)).toBe(true);
  });

  it('çözümlü örnek ve "Sıra sende" elle hesapla tutar', () => {
    const { worked } = concept.data;
    // −20 / 40 °C, %80; entalpiler doğrudan paketten, metinde iki basamak.
    const [h1, h2s, h3] = [386.55, 429.03, 256.41];
    expect(squash(worked.intro)).toBe(
      `Bir dolapta R-134a −20 °C'de buharlaşıyor, 40 °C'de yoğuşuyor; kompresör verimi %80. Tablodan: h₁ = ${comma(h1, 2)} kJ/kg; h_2s = ${comma(h2s, 2)} kJ/kg; h₃ = ${comma(h3, 2)} kJ/kg. Dolabın içine günde 3 MJ ısı sızıyorsa kompresör günde ne kadar iş harcar?`,
    );
    const model = perKilogram({ tb: -20, ty: 40, eta: 80 });
    for (const [text, value] of [[h1, model.h1], [h2s, model.h2s], [h3, model.h3]] as const) expect(Math.abs(text - value)).toBeLessThan(0.01);
    const [absorbed, work] = [h1 - h3, (h2s - h1) / 0.8];
    const ratio = comma(absorbed / work, 2);
    const day = 3 / Number(ratio.replace(',', '.'));
    expect([comma(absorbed, 2), comma(work, 2), ratio, comma(day, 2)]).toEqual(['130,14', '53,10', '2,45', '1,22']);
    expect(worked.steps.map((step) => squash(step.text))).toEqual([
      `${comma(h1, 2)} − ${comma(h3, 2)} = ${comma(absorbed, 2)} kJ/kg`,
      `(${comma(h2s, 2)} − ${comma(h1, 2)}) / 0,80 = ${comma(h2s - h1, 2)} / 0,80 = ${comma(work, 2)} kJ/kg`,
      `${comma(absorbed, 2)} / ${comma(work, 2)} = ${ratio}`,
      `Sıcaklıkların sabit kalması için sızan 3 MJ geri alınmalıdır: W = 3 MJ / ${ratio} = ${comma(day, 2)} MJ. Mutfağa verilen ısı 3 + ${comma(day, 2)} = ${comma(3 + day, 2)} MJ.`,
    ]);
    expect(worked.steps.map((step) => step.latex)).toEqual(['q_L = h_1 - h_3', 'w = \\frac{h_{2s} - h_1}{\\eta_k}', '\\text{COP} = \\frac{q_L}{w}', undefined]);
    // Kaydırıcıları bu duruma getiren öğrenci aynı COP'yi görür.
    expect(formatById(sim, at(-20, 40, 80) as never, 'cop')).toBe(ratio);

    const { faded } = worked;
    const own = hand({ h1: 389.63, h2s: 433.2, h3: 271.62, eta: 0.75 });
    expect(squash(faded.prompt)).toBe(
      "R-134a −15 °C'de buharlaşıyor, 50 °C'de yoğuşuyor; kompresör verimi %75. h₁ = 389,63 kJ/kg; h_2s = 433,20 kJ/kg; h₃ = 271,62 kJ/kg. COP'yi ve dolaptan alınan her 100 kJ için mutfağa verilen ısıyı bul.",
    );
    expect(faded.given).toEqual({ ty: 50, tb: -15, eta: 75 });
    expect(faded.fields.map((field) => [squash(field.label), quantityOf(field), field.unit])).toEqual([['Etkinlik katsayısı COP', 'cop', undefined], ['Mutfağa verilen ısı Q_H', 'qh', 'kJ']]);
    const answers = solve(faded.given);
    expect([comma(own.cop, 2), comma(own.qh, 1)]).toEqual(['2,03', '149,2']);
    expect([answers.cop, answers.qh]).toEqual([expect.closeTo(own.cop, 2), expect.closeTo(own.qh, 1)]);
    // Yalnızca işi (49,2 kJ) ya da ters oranı yazan cevap kabul payının dışındadır.
    const tolerance = faded.fields.map((field) => field.tolerance);
    expect([Math.abs(own.w / own.qh - 1) > tolerance[1]!, Math.abs(1 / own.cop / own.cop - 1) > tolerance[0]!]).toEqual([true, true]);
  });

  it('Derinleş’in kartları ve sınırları: sayılar ve yön sözcükleri modelden', () => {
    const { applications, breaks } = concept.data;
    const card = (id: string) => squash(applications.find((entry) => entry.id === id)!.description);
    expect(applications.map(({ id, verdict, preset }) => [id, verdict, preset])).toEqual([
      ['tozlu', 'genuine', 'tozlu'], ['isi-pompasi', 'genuine', undefined], ['klima', 'genuine', undefined], ['testi', 'partial', undefined], ['vantilator', 'misattributed', undefined],
    ]);
    const [clean, dusty] = [hand(DIRECT.end).w, hand(DIRECT.open).w];
    expect(dusty / clean).toBeGreaterThan(1.9);
    expect(dusty / clean).toBeLessThan(2);
    expect(card('tozlu')).toBe(
      `Toz ve dar yer ısının kondenserden çıkmasını zorlaştırır; akışkan aynı ısıyı ancak daha sıcakken verebilir. Yoğuşma 35 °C'den 60 °C'ye çıkarsa aynı ısı için gereken iş iki katına yaklaşır: ${comma(clean, 1)} kJ yerine ${comma(dusty, 1)} kJ.`,
    );
    // Isı pompasının COP'si aynı çevrimde her zaman 1 fazladır.
    expect(solved.every(({ q }) => Math.abs(q.qh / q.w - q.cop - 1) < 1e-9)).toBe(true);
    expect(card('isi-pompasi')).toContain("Isıtma COP'si Q_H/W'dir, yani aynı çevrimin soğutma COP'sinden 1 fazladır.");
    expect(card('klima')).toContain('Buharlaştırıcı odadadır, kondenser dışarıda.');
    expect(card('testi')).toContain('kompresör, kondenser ve geri dönen akışkan yoktur.');
    expect(card('vantilator')).toContain('ısıyı soğuk yerden sıcak yere taşımaz, havayı da soğutmaz.');
    expect(breaks.map(({ condition }) => squash(condition))).toEqual(['Kompresöre sıvı damlası girerse', 'Borularda basınç düşüyorsa', "Oda 25 °C'den sıcaksa", 'Dolap yeni çalıştırıldıysa']);
    // Yoğuşma sıcaklığı artınca COP küçülür; boru kaybı da basınç aralığını açar.
    expect(solved.every(({ state, q }) => state.ty === 60 || solve({ ...state, ty: state.ty + 1 }).cop < q.cop)).toBe(true);
    expect(squash(breaks[2]!.why)).toBe('Kondenser odadan sıcak kalmak zorundadır: yoğuşma sıcaklığı da artar, COP küçülür.');
    expect(squash(breaks[1]!.why)).toContain('gerçek COP, modelin yazdığından küçük olur.');
  });
});
