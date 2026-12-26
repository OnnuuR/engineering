import { describe, expect, it } from 'vitest';
import { computeLayout, reX } from '@/components/sims/moody/geometry';
import { LAMINAR_BELOW, TURBULENT_ABOVE, frictionFactor, pipeFlow, type Pipe } from '@/lib/physics/moody';
import { evaluateConditions } from '@/lib/sim/conditions';
import { PIPE_FLUIDS } from '@/lib/sim/moody.sim';
import type { SimParams } from '@/lib/sim/types';
import { stringsIn } from '../support/content';
import { comma, conceptOf, gridOf, simOf, squash, readingCore } from '../support/page';

/**
 * Reynolds Sayısı ve Moody Diyagramı sayfasına özgü iddialar: kapı, çekirdek cümleleri, görevler, hazır ayarlar, quiz
 * ve Derinleş'in sayıları, ulaşılabilen bütün durumların modeline karşı. Ortak kurallar `content.test.ts`tedir.
 */
const SAYFA = 'me.fluid-mechanics.pipe-flow.reynolds-moody';
const concept = conceptOf(SAYFA);
const config = concept.data.sim!;
const sim = simOf(concept);
const sentencesOf = (text: string) => squash(text.replaceAll('**', '')).split(/(?<=[.!?])\s+(?=[\p{Lu}%0-9])/u).filter(Boolean);

type State = { fluid: 'su' | 'yag'; v: number; eps: number };
type Solved = { diameter: number; length: number; v: number; eps: number; re: number; relRough: number; f: number; sublayer: number; head: number; dp: number; turbulent: boolean };
const defaults = sim.normalize(config.defaults) as State;
const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, defaults) as State;
const solve = (params: SimParams) => sim.solve(params) as unknown as Solved;
const at = (fluid: State['fluid'], v: number, eps: number) => solve({ fluid, v, eps });
const [speeds, sizes] = [gridOf(sim.range('v', defaults)), gridOf(sim.range('eps', defaults))];
/** Ulaşılabilen durumlar: iki akışkan, her hız, her pürüz */
const states: State[] = (['su', 'yag'] as const).flatMap((fluid) => speeds.flatMap((v) => sizes.map((eps) => ({ fluid, v, eps }))));

type Challenge = (typeof config.challenges)[number];
const [slowTask, pumpTask] = config.challenges as [Challenge, Challenge];
const holds = (params: SimParams, challenge: Challenge) => evaluateConditions(challenge.conditions, { ...params, ...sim.solve(params) });
const loss = (fluid: State['fluid'], v: number, pipe: Pipe) => pipeFlow(v, PIPE_FLUIDS[fluid], pipe).drop;
const steel = (diameter: number): Pipe => ({ diameter, length: 10, roughness: 45e-6 });

const body = concept.body
  .trim()
  .split(/\n\s*\n/u)
  .map((paragraph) => paragraph.replace(/<Canli id="(\w+)" \/>/gu, '{$1}'));
const coreNotes = concept.data.formulas.filter((entry) => !entry.depth).flatMap((entry) => [entry.says ?? '', entry.note ?? '']);
const story = concept.data.story!.map(({ say }) => say);

describe('Reynolds Sayısı ve Moody Diyagramı', () => {
  it('çekirdek süresi, canlı anlatım dışında en çok 420 s', () => {
    expect(readingCore(concept)).toBeLessThanOrEqual(420);
  });

  it('kapının tek doğru seçeneği modelden: pas, laminer yağda basınç farkını değiştirmez, suda üçte bir artırır', () => {
    const { prompt, options } = concept.data.predict;
    // Açılış ve gösteri sonu sorunun iki borusudur; ikisinde de 1 m/s ile yağ akar.
    expect([defaults, shown].map(({ fluid, v }) => [fluid, v])).toEqual([['yag', 1], ['yag', 1]]);
    expect(squash(prompt)).toContain('Bir borunun içi paslanıp pürüzleniyor, çapı aynı kalıyor.');
    expect([shown.eps > defaults.eps, solve(shown).diameter]).toEqual([true, solve(defaults).diameter]);
    const rust = (fluid: State['fluid']) => at(fluid, 1, shown.eps).dp / at(fluid, 1, defaults.eps).dp;
    expect(squash(prompt)).toContain('Su 1 m/s ile akarken pas, gereken basınç farkını yaklaşık üçte bir artırıyor.');
    expect(Math.abs(rust('su') - 4 / 3)).toBeLessThan(0.05);
    const same = rust('su');
    const answer = rust('yag') < 1.05 ? 'degismez' : rust('yag') < same + 0.1 ? 'ucte-bir' : 'daha-cok';
    expect(options.filter((option) => option.correct).map(({ id }) => id)).toEqual([answer]);
    expect(options.map(({ id, label }) => [id, squash(label)])).toEqual([
      ['ucte-bir', 'Yine yaklaşık üçte bir artırır'], ['degismez', 'Hemen hemen değiştirmez'], ['daha-cok', 'Üçte birden çok artırır'],
    ]);
    expect(solve(shown).turbulent).toBe(false);
    for (const { feedback } of options) expect(squash(feedback)).toContain(`odel iki durumda da ${comma(solve(defaults).dp, 1)} kPa verir.`);
    expect(comma(solve(shown).dp, 1)).toBe(comma(solve(defaults).dp, 1));
  });

  it('kilitli kapının altındaki metin cevabı vermez', () => {
    const locked = [...story, ...body, ...coreNotes, ...concept.cards.sticky.map((entry) => entry.text), concept.cards.selfExplainPrompt].flatMap(sentencesOf);
    // Laminer akış (yağ, düzgün katman) ile pürüz aynı cümlede geçmez; pas hiç anılmaz.
    for (const sentence of locked) {
      expect(sentence).not.toMatch(/(?<!\p{L})pas(?!\p{L})|paslı|paslan/iu);
      if (/laminer|yağ|64|düzgün/iu.test(sentence)) expect(sentence).not.toMatch(/pürüz|ε/iu);
    }
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['re', 'v', 'relRough']);
    const gate = [...new Set(concept.data.predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : [])))];
    expect(gate).toEqual(['rough-pipe-always-costs']);
    expect(gate).not.toContain(concept.data.misconceptions[0]!.id);
    const card = concept.misconceptions.find(({ id }) => id === gate[0])!;
    for (const { text } of stringsIn(card.data)) expect(text).not.toMatch(/laminer|yağ|64|değiştirmez|etkisiz/iu);
  });

  it('çekirdeğin her cümlesi, kapının açıklamaları ve görev cümleleri ulaşılabilen her durumda doğrudur', () => {
    type Check = (q: Solved, state: State) => boolean;
    const sabit: Check = () => true;
    const inWater = (check: Check): Check => (q, state) => state.fluid !== 'su' || check(q, state);
    const inOil = (check: Check): Check => (q, state) => state.fluid !== 'yag' || check(q, state);
    const near = (a: number, b: number) => Math.abs(a / b - 1) < 1e-9;
    const still = ['11.5', '11.5'];
    const gate: Check = () => [defaults, shown].map((state) => solve(state).dp.toFixed(1)).every((value, i) => value === still[i]) && !solve(shown).turbulent;
    const wet = at('su', 1, shown.eps);
    const twice = ({ fluid, v, eps }: State) => at(fluid, 2 * v, eps);
    const doubles = inOil((q, state) => state.v > 2 || (near(twice(state).f, q.f / 2) && near(twice(state).head, 2 * q.head)));
    const nearFour = inWater((q, state) => state.v > 2 || (twice(state).dp / q.dp > 3.405 && twice(state).dp / q.dp < 3.955));
    /** Eğrinin yerel eğimi: Re büyüdükçe sıfıra yaklaşır. */
    const slope = (v: number, eps: number) => Math.log(at('su', v * 1.05, eps).f / at('su', v, eps).f);
    const flattens = inWater((_, { v, eps }) => slope(v, eps) < 0 && slope(v * 1.05, eps) > slope(v, eps));
    const thins = inWater((q, { v, eps }) => q.sublayer > 0 && q.sublayer < 0.2 && at('su', v + 0.1, eps).sublayer < q.sublayer);
    const rough = inWater((q, { v, eps }) => at('su', v, eps + 0.005).f > q.f && at('su', v + 0.1, eps).f < q.f);
    const grows = inWater((q, { v, eps }) => eps === 0 || at('su', v + 0.1, eps).f / at('su', v + 0.1, 0).f > q.f / at('su', v, 0).f);
    const limits: Check = (q) => (q.turbulent ? q.re > 4000 : q.re < 2300);
    const between: Check = () => [2300, 3000, 4000].every((re) => {
      try {
        return Number.isNaN(frictionFactor(re, 0.001));
      } catch {
        return true;
      }
    });
    const l = computeLayout(330, 480);
    /** Musluk: aynı boruda çok yavaş su laminer, hızlı su türbülanslıdır. */
    const tap: Check = () => !pipeFlow(0.03, PIPE_FLUIDS.su, steel(0.05)).turbulent && pipeFlow(1, PIPE_FLUIDS.su, steel(0.05)).turbulent;
    /** Sahnenin 2 cm'lik borusu; balın kinematik viskozitesi 7·10⁻³ m²/s alınır. */
    const scene = (v: number, viscosity = 1e-6) => (v * 0.02) / viscosity;
    const isRe: Check = (q, { fluid, v }) => near(q.re, (v * 0.05) / (fluid === 'su' ? 1e-6 : 1e-4));
    const isDrop: Check = (q, { fluid }) => q.head > 0 && near(q.dp * 1000, (fluid === 'su' ? 1000 : 900) * 9.81 * q.head);
    const slow = (check: Check): Check => (q, state) => !holds(state, slowTask) || check(q, state);
    const pump = (check: Check): Check => (q, state) => !holds(state, pumpTask) || check(q, state);
    const table: ReadonlyArray<[string, Check]> = [
      ['Su borudan düzgün de akar, çalkalanarak da.', tap],
      ['Hangisi olacağını Reynolds sayısı söyler; pompanın ne kadar yorulacağı Moody diyagramından okunur.', limits],
      // Canlı anlatım
      ['Bal ağdalıdır: kaşıktan düzgün ve ağır ağır akar.', sabit],
      ['Sonuna kadar açık musluktan ise su çalkalanarak dökülür.', sabit],
      ['Musluğun borusu camdan olsun, suya ince bir mürekkep çizgisi bırakalım.', sabit],
      ['Su yavaşken çizgi dümdüz kalır: buna laminer akış denir.', () => scene(0.1) < LAMINAR_BELOW],
      ['Musluğu açınca su hızlanır, çizgi kıvrılır ve bütün boruya dağılır.', () => scene(0.3) > TURBULENT_ABOVE],
      ['Bu çalkantılı akışa türbülanslı akış denir.', sabit],
      ['Akışın nasıl olacağını tek bir sayı söyler: Reynolds sayısı.', limits],
      ['Su hızlanınca büyür, bal gibi ağdalı sıvıda küçük kalır.', (q, state) => isRe(q, state) && scene(0.3, 7e-3) < 1],
      ['Çalkantı enerji yer: su boru boyunca basınç kaybeder, tüplerdeki su alçalır.', isDrop],
      // Koşulu cümlededir: "böyle akış" çalkantılı akıştır, laminer akış için bir şey söylemez.
      ['Böyle akışta pürüzlü duvar kaybı büyütür, pompa daha güçlü iter.', inWater((q, { v, eps }) => at('su', v, eps + 0.005).dp > q.dp)],
      ['Reynolds sayısı, hız çarpı boru çapı bölü ağdalılıktır.', isRe],
      ["Boruda yaklaşık 2300'ün altında akış düzgün, 4000'in üstünde çalkantılıdır.", limits],
      // Kapı
      ['Bir borunun içi paslanıp pürüzleniyor, çapı aynı kalıyor.', (q) => q.diameter === 50 && shown.eps > defaults.eps],
      ['Su 1 m/s ile akarken pas, gereken basınç farkını yaklaşık üçte bir artırıyor.', () => Math.abs(wet.dp / at('su', 1, defaults.eps).dp - 4 / 3) < 0.05],
      ['Aynı boruda aynı hızla yağ laminer, yani düzgün katmanlarla akarsa pas bu farkı ne yapar?', gate],
      ['Suda farkı büyüten, pürüzün kopardığı çevrintilerdi.', () => wet.turbulent && wet.eps > wet.sublayer],
      ['Düzgün katmanlarda çevrinti yoktur: model iki durumda da 11,5 kPa verir.', gate],
      ['Düzgün katmanlarda pürüz çevrinti koparamaz; farkı, bütün kesitte kayan katmanların sürtünmesi belirler.', gate],
      ['Model iki durumda da 11,5 kPa verir.', gate],
      ['Ağdalı yağ büyük bir fark ister, ama pas onu büyütmez: düzgün katmanlarda çevrinti yoktur.', (q, state) => gate(q, state) && solve(shown).dp > 3 * wet.dp],
      // "Ne oluyor?"
      ['Musluğu az açınca su cam gibi akar, sonuna kadar açınca çalkalanır.', tap],
      ['İlkinde katmanlar karışmadan kayar: laminer akış.', sabit],
      ['İkincisinde küçük girdaplar, yani çevrintiler suyu karıştırır: türbülanslı akış.', sabit],
      ['Hangisi olacağını Reynolds sayısı söyler (şu an {re}).', limits],
      ['Hız ({v}) ve boru çapı onu büyütür, sıvının ağdalılığı, yani viskozitesi küçültür.', isRe],
      ["Boruda yaklaşık 2300'ün altında akış laminer, 4000'in üstünde türbülanslıdır.", limits],
      ['Arası geçiş bölgesidir: akış iki tür arasında gidip gelir.', between],
      ['Akan sıvı sürtünmeyle basınç yitirir; anlatımdaki tüplerde suyun alçaldığı boy yük kaybıdır.', isDrop],
      ['Kayıp, sürtünme katsayısı f ile hızın karesinin çarpımıyla büyür.', (q) => near(q.head, (q.f * q.v ** 2 * 200) / 19.62)],
      ['Laminer akışta $f = 64/\\mathrm{Re}$ olur.', (q) => q.turbulent || near(q.f * q.re, 64)],
      ["Türbülanslı akışta f'yi Moody diyagramından okursun: Re'den yukarı çık, borunun eğrisinde sola dön.", sabit],
      ['Eğriyi bağıl pürüz seçer: pürüzün çapa oranı (şu an {relRough}).', (q, state) => rough(q, state) && Math.abs(q.relRough - q.eps / 50) < 1e-9],
      ['Bu akışta duvarı ince, sakin bir viskoz alt tabaka örter.', thins],
      ['Su hızlandıkça incelir, dışarı çıkan pürüzler çevrinti koparır.', (q, state) => thins(q, state) && grows(q, state)],
      // Türetimde duran üç cümle: laminer ve türbülanslı akışta hızın payı, diyagramın eksenleri
      ['Hız iki katına çıkınca f yarıya iner, kayıp iki katına çıkar.', doubles],
      ['Eksenleri logaritmiktir, eşit aralık eşit kat demektir.', () => near(reX(l, 1000) - reX(l, 100), reX(l, 1e6) - reX(l, 1e5))],
      ['Re büyüdükçe eğri yataylaşır, kayıp hızın karesine yaklaşır: bu boruda hız iki katına çıkınca suyun kaybı 3,4-3,95 katına çıkar.', (q, state) => flattens(q, state) && nearFour(q, state)],
      // Çekirdek formülün cümlesi ve notu
      ['Reynolds sayısı akışın türünü söyler.', limits],
      ['Sürtünme kaybı ondan, pompanın vereceği basınç farkı da kayıptan bulunur.', isDrop],
      ['İçi dolu, düz ve yuvarlak boruda, girişten uzakta geçerlidir; son satır yatay boru içindir.', sabit],
      ['Simülasyonda L = 10 m; ν su için 1,0·10⁻⁶, yağ için 1,0·10⁻⁴ m²/s.', (q) => q.length === 10 && PIPE_FLUIDS.su.viscosity === 1e-6 && PIPE_FLUIDS.yag.viscosity === 1e-4],
      // "Akılda kalsın" ve görevler
      ["Boruda Re = VD/ν yaklaşık 2300'ün altındaysa akış laminer, 4000'in üstündeyse türbülanslıdır.", limits],
      ['Hız tek başına karar vermez.', (_, { v, eps }) => at('su', v, eps).turbulent && !at('yag', v, eps).turbulent],
      ['Hız iki katına çıkınca yük kaybı laminer akışta iki katına çıkar, türbülanslı akışta dört kata yaklaşır.', (q, state) => doubles(q, state) && nearFour(q, state)],
      ['Türbülanslı akışta duvarı ince, sakin bir tabaka örter.', thins],
      // f her hız adımında düşer (rough), ama pürüzlü boruda pürüzsüz borudakinden daha az (grows).
      ["Hız arttıkça incelir; pürüz f'nin düşüşünü yavaşlatır.", (q, state) => thins(q, state) && rough(q, state) && grows(q, state)],
      ['Su hızlandıkça pürüzün etkisi neden büyür?', grows],
      ['Kendi kelimelerinle yaz.', sabit],
      ["Akış 1 m/s'den yavaşken türbülanslı olsun.", slow((q) => q.turbulent && q.v < 1)],
      ['V < 1 m/s, türbülanslı', sabit],
      ['Hızı sonuna dek artır: yağın noktası taralı bölgeyi geçiyor mu?', inOil((_, { eps }) => at('yag', speeds.at(-1)!, eps).re < 2300)],
      ["Sonra Re'nin paydasına bak.", sabit],
      ["Yağ 4 m/s'de bile laminer, su bu yavaşlıkta türbülanslı: kinematik viskozitesi 100 kat küçük.", slow((q, { eps }) => q.turbulent && !at('yag', 4, eps).turbulent && near(PIPE_FLUIDS.yag.viscosity, 100 * PIPE_FLUIDS.su.viscosity))],
      ['Pompa en çok 15 kPa basınç farkı verebiliyor.', pump((q) => Number(q.dp.toFixed(1)) <= 15)],
      ['Suyu en az 2,5 m/s ile akıt.', pump((q, { fluid }) => fluid === 'su' && q.v >= 2.5)],
      ['V ≥ 2,5 m/s, Δp ≤ 15 kPa', sabit],
      ['Su hızlanınca nokta hangi eğride kayıyor?', sabit],
      ['Onu daha alttaki bir eğriye indirecek ayarı bul.', inWater((q, { v, eps }) => eps === 0 || at('su', v, eps - 0.005).f < q.f)],
      ['Pürüz küçük, f küçük.', pump((q, { v }) => q.eps < shown.eps && q.f < at('su', v, shown.eps).f)],
      ["Pürüz 0,26 mm olsaydı bu hız 19 kPa'dan fazlasını isterdi.", pump((_, { v }) => at('su', v, 0.26).dp > 19)],
    ];
    const { predict } = concept.data;
    const core = [
      ...sentencesOf(concept.data.hook), ...story.flatMap(sentencesOf), ...sentencesOf(predict.prompt), ...predict.options.flatMap((option) => sentencesOf(option.feedback)),
      ...body.flatMap(sentencesOf),
      ...coreNotes.flatMap(sentencesOf),
      ...concept.data.derivation.flatMap(({ text }) => sentencesOf(text)).filter((sentence) => /iki katına çıkınca|logaritmiktir/u.test(sentence)),
      ...concept.cards.sticky.flatMap((entry) => sentencesOf(entry.text)), ...sentencesOf(concept.cards.selfExplainPrompt),
      ...config.challenges.flatMap((challenge) => [challenge.goal, challenge.short ?? '', challenge.hint, challenge.success].flatMap(sentencesOf)),
    ];
    const checks = new Map(table);
    expect(core.filter((sentence) => !checks.has(sentence))).toEqual([]);
    expect([...checks.keys()].filter((sentence) => !core.includes(sentence))).toEqual([]);
    expect(states).toHaveLength(2 * 36 * 61);
    const wrong = states.flatMap((state) => {
      const q = solve(state);
      return table.filter(([, check]) => !check(q, state)).map(([sentence]) => `${sentence} ${JSON.stringify(state)}`);
    });
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  it('görevler: çok çözüm var, koşul tabloyla aynı; açılış, gösteri sonu, tek dokunuş ve hazır ayar tamamlamaz', () => {
    const mismatched = states.filter((state) => {
      const { turbulent, dp } = solve(state);
      return holds(state, slowTask) !== (turbulent && state.v < 1) || holds(state, pumpTask) !== (state.fluid === 'su' && state.v >= 2.5 && Number(dp.toFixed(1)) <= 15);
    });
    expect(mismatched).toEqual([]);
    const [slow, pump] = [slowTask, pumpTask].map((task) => states.filter((state) => holds(state, task))) as [State[], State[]];
    expect([...new Set(slow.map(({ v }) => v))]).toEqual([0.5, 0.6, 0.7, 0.8, 0.9]);
    expect(slow).toHaveLength(5 * sizes.length);
    expect([...new Set(pump.map(({ v }) => v))]).toEqual([2.5, 2.6, 2.7, 2.8, 2.9, 3]);
    expect(pump).toHaveLength(46);
    expect(pump.filter(({ v }) => v === 2.5).at(-1)!.eps).toBe(0.085);
    for (const start of [defaults, shown])
      for (const task of [slowTask, pumpTask]) {
        expect(holds(start, task)).toBe(false);
        // Bir kontrolü değiştirmek hiçbir görevi bitirmez: iki görev de akışkanı ve en az bir sürgüyü ister.
        const single: SimParams[] = [{ fluid: 'su' }, ...speeds.map((v) => ({ v })), ...sizes.map((eps) => ({ eps }))];
        expect(single.filter((patch) => holds(sim.normalize(patch, start), task))).toEqual([]);
        for (const preset of config.presets) expect(holds(sim.normalize(preset.values, start), task), preset.id).toBe(false);
      }
  });

  it('hazır ayarların durumu ve açıklaması modelden; hepsi iki türden birindedir', () => {
    expect(config.presets.map(({ id, label, values }) => [id, label, values])).toEqual([
      ['puruzsuz', 'Su, pürüzsüz boru', { fluid: 'su', v: 2, eps: 0 }],
      ['celik', 'Su, çelik boru', { fluid: 'su', v: 2, eps: 0.045 }],
      ['dokum', 'Su, eski döküm boru', { fluid: 'su', v: 2, eps: 0.26 }],
      ['hizli-yag', 'Hızlı yağ', { fluid: 'yag', v: 4, eps: 0.045 }],
    ]);
    const [smooth, mild, old, fast] = config.presets.map((preset) => ({ text: squash(preset.description!), q: solve(preset.values) })) as [
      { text: string; q: Solved }, { text: string; q: Solved }, { text: string; q: Solved }, { text: string; q: Solved },
    ];
    expect(smooth.text).toBe(`2,0 m/s, pürüz yok: basınç farkı ${comma(smooth.q.dp, 1)} kPa. Nokta en alttaki eğride.`);
    expect(mild.text).toBe(`2,0 m/s, pürüz 0,045 mm: basınç farkı ${comma(mild.q.dp, 1)} kPa.`);
    expect(old.text).toBe(`2,0 m/s, pürüz 0,26 mm: basınç farkı ${comma(old.q.dp, 1)} kPa.`);
    expect(fast.text).toBe(`4,0 m/s: Re ${fast.q.re.toFixed(0)}, akış hâlâ laminer. Basınç farkı ${comma(fast.q.dp, 1)} kPa.`);
    expect([smooth, mild, old, fast].map(({ q }) => q.turbulent)).toEqual([true, true, true, false]);
    expect([smooth, mild, old].map(({ q }) => q.dp)).toEqual([smooth, mild, old].map(({ q }) => q.dp).sort((a, b) => a - b));
  });

  it('çekirdek formülü ve dört bilgi kartı tam metinle; bağıntılar elle hesapla, sınırlar ve yön sözcüğü modelden', () => {
    expect(concept.data.formulas[0]!.latex).toBe(
      String.raw`\begin{aligned} \mathrm{Re} &= \frac{V D}{\nu} \\[4pt] h_L &= f\,\frac{L}{D}\,\frac{V^2}{2g} \\[4pt] \Delta p &= \rho g h_L \end{aligned}`,
    );
    // Formülün üç satırı (f1 ve f3 de onlardır) elle: 3 m/s, D 0,05 m, L 10 m; yağda laminer, suda türbülanslı.
    for (const [fluid, density, viscosity] of [['yag', 900, 1e-4], ['su', 1000, 1e-6]] as const) {
      const { re, f, head, dp } = at(fluid, 3, 0.045);
      const byHand = (f * (10 / 0.05) * 3 ** 2) / (2 * 9.81);
      expect(re).toBeCloseTo((3 * 0.05) / viscosity, 6);
      expect(head).toBeCloseTo(byHand, 9);
      expect(dp * 1000).toBeCloseTo(density * 9.81 * byHand, 6);
    }
    const thinner = at('su', 3, 0.045).sublayer < at('su', 1, 0.045).sublayer;
    expect(concept.cards.flashcards.map(({ id, front, back }) => [id, squash(front), squash(back)])).toEqual([
      ['f1', 'Boruda Reynolds sayısı nasıl yazılır?', 'Re = V·D/ν: V kesitteki ortalama hız, D iç çap, ν kinematik viskozite.'],
      ['f2', 'Boruda akış hangi Re değerlerinde laminer, hangilerinde türbülanslıdır?', `Yaklaşık ${LAMINAR_BELOW}'ün altında laminer, ${TURBULENT_ABOVE}'in üstünde türbülanslı. Arası geçiş bölgesidir.`],
      ['f3', 'Dolu bir boruda yük kaybı nasıl hesaplanır?', 'h_L = f·(L/D)·V²/(2g). f Darcy sürtünme katsayısıdır; yatay boruda basınç farkı Δp = ρ·g·h_L.'],
      ['f4', 'Viskoz alt tabaka nedir, hız artınca ne olur?', `Türbülanslı akışta duvarın dibinde kalan çevrintisiz, ince tabaka. Hız artınca ${thinner ? 'incelir' : 'kalınlaşır'} ve pürüzler dışarı çıkar.`],
    ]);
  });

  it('quiz: doğru seçenek ve sayılar elle hesapla ve modelle; harfler ayrı, seçenekler benzer uzunlukta', () => {
    const quiz = concept.cards.quiz.map((item) => {
      if (item.type !== 'choice') throw new Error(`${item.id} seçmeli olmalı`);
      return { ...item, right: squash(item.options.find((option) => option.id === item.correct)!.label), why: squash(item.explanation), ask: squash(item.prompt) };
    });
    const [q1, q2, q3] = quiz as [(typeof quiz)[0], (typeof quiz)[0], (typeof quiz)[0]];
    // Şurup: Re = V · 0,040/10⁻³
    expect(q1.ask).toBe("Koyu bir şurup (ν = 1,0·10⁻³ m²/s) 40 mm'lik borudan 2 m/s ile akıyor. Hız 4 m/s'ye çıkarılırsa akış ne olur?");
    const [slow, fast] = [2, 4].map((v) => Math.round((v * 0.04) / 1e-3)) as [number, number];
    expect(q1.right).toBe(fast < 2300 ? 'Laminer kalır' : fast > 4000 ? 'Türbülanslı olur' : 'Geçiş bölgesine girer');
    expect(q1.why).toBe(`Re ${slow}'den ${fast}'a çıkar; laminer akışın sınırı yaklaşık 2300'dür.`);
    // Pürüz yalnızca f'si pürüzle değişen akışta gerekir.
    const top = sizes.at(-1)! / 50;
    const needed = [1000, 100_000].map((re) => frictionFactor(re, 0) !== frictionFactor(re, top));
    expect(needed).toEqual([false, true]);
    expect(q2.ask).toContain('önce Re = 1000 ile yağ, sonra Re = 100.000 ile su akıyor');
    expect(q2.right).toBe(needed[0] ? (needed[1] ? 'İkisinde de' : 'Yalnızca yağda') : 'Yalnızca suda');
    expect(q2.why).toBe(
      `Re 1000'de f = 64/Re = ${comma(frictionFactor(1000, top), 3)}. Re 100.000'de f, simülasyondaki pürüzlere göre ${comma(frictionFactor(1e5, 0), 3)} ile ${comma(frictionFactor(1e5, top), 3)} arasında değişir.`,
    );
    // Çelik boruda 1 ve 3 m/s: f'ler modelin yuvarlanmış değerleridir.
    const [before, after] = [at('su', 1, 0.045), at('su', 3, 0.045)];
    expect(q3.ask).toBe(`Bir borudaki suyun hızı 1 m/s'den 3 m/s'ye çıkıyor, f ${comma(before.f, 3)}'ten ${comma(after.f, 3)}'e iniyor. Yük kaybı ne olur?`);
    const factor = (9 * 0.021) / 0.024;
    expect(Math.round(after.head / before.head)).toBe(Math.round(factor));
    expect(q3.right).toBe(`Yaklaşık ${Math.round(factor)} katına çıkar`);
    expect(q3.why).toBe(`Kayıp f·V² ile büyür: hızın karesi 9 katına çıkar, f sekizde bir azalır; 9 × 0,021/0,024 ≈ ${comma(factor, 1)}.`);
    expect(1 - 0.021 / 0.024).toBeCloseTo(1 / 8, 9);
    expect(quiz.map((item) => item.correct)).toEqual(['c', 'b', 'a']);
    for (const item of quiz) {
      const longest = Math.max(...item.options.filter((option) => option.id !== item.correct).map((option) => option.label.length));
      expect(item.right.length, item.id).toBeLessThanOrEqual(longest + 2);
      for (const text of [...body, ...concept.cards.sticky.map((entry) => entry.text)]) expect(squash(text)).not.toContain(item.right);
    }
    expect(quiz.map((item) => item.misconception?.id).sort()).toEqual(concept.data.misconceptions.map((entry) => entry.id).sort());
  });

  it('çözümlü örnek ve "Sıra sende" elle hesapla ve modelle tutar', () => {
    const { worked } = concept.data;
    expect(squash(worked.intro)).toContain('İç çapı 100 mm, boyu 100 m olan yatay bir çelik borudan (ε = 0,045 mm) su 2,0 m/s ile akıyor.');
    const model = pipeFlow(2, PIPE_FLUIDS.su, { diameter: 0.1, length: 100, roughness: 45e-6 });
    const [type, ratio, friction, head, difference, power] = worked.steps as [(typeof worked.steps)[0], ...(typeof worked.steps)];
    expect(model.re).toBeCloseTo(200_000, 6);
    expect(type.latex).toContain('= 200\\,000');
    expect(squash(ratio!.text)).toBe(`ε/D = 0,045 mm ÷ 100 mm = ${comma(0.045 / 100, 5)}`);
    const f = Number(model.f.toFixed(4));
    expect(squash(friction!.text)).toContain(`f ≈ ${comma(f, 4)}`);
    const lost = (f * 1000 * 4) / 19.62;
    expect(head!.latex).toContain(`${comma(f, 4).replace(',', '{,}')} \\times`);
    expect(head!.latex).toContain(`\\approx ${comma(lost, 1).replace(',', '{,}')}\\ \\text{m}`);
    expect(comma(model.head, 1)).toBe(comma(lost, 1));
    expect(squash(difference!.text)).toBe(`Δp = 1000 kg/m³ × 9,81 m/s² × ${comma(lost, 1)} m ≈ ${((9.81 * Number(lost.toFixed(1)))).toFixed(0)} kPa`);
    expect((model.drop / 1000).toFixed(0)).toBe('37');
    const flow = (2 * Math.PI * 0.01) / 4;
    expect(power!.latex).toContain(`= ${comma(flow, 4).replace(',', '{,}')}\\ `);
    expect(squash(power!.text)).toContain(`Δp × Q ≈ ${comma((model.drop * flow) / 1000, 2)} kW`);
    expect(squash(worked.faded.prompt)).toContain('İç çapı 50 mm, boyu 10 m olan yatay bir borudan yağ 3,0 m/s ile akıyor (ρ = 900 kg/m³, ν = 1,0·10⁻⁴ m²/s).');
    const given = solve(worked.faded.given);
    const re = (3 * 0.05) / 1e-4;
    expect(given.re).toBeCloseTo(re, 9);
    expect(given.dp).toBeCloseTo(((64 / re) * 200 * 900 * 9) / 2 / 1000, 9);
    expect([given.diameter, given.length]).toEqual([50, 10]);
  });

  it('Derinleş: türetim, bozulma koşulları, gerçek dünya ve yanılgı kartlarının sayıları modelden', () => {
    const { breaks, applications, derivation, formulas } = concept.data;
    // Türetimin laminer hızı: V = Δp·D²/(32ρνL)
    const oil = at('yag', 2, 0.1);
    expect((oil.dp * 1000 * 0.05 ** 2) / (32 * 900 * 1e-4 * 10)).toBeCloseTo(2, 9);
    expect(derivation[2]!.latex).toContain('32\\,\\rho\\nu L');
    expect(formulas.map(({ id, depth }) => [id, depth])).toEqual([['zincir', false], ['colebrook', true]]);
    expect(formulas[1]!.latex).toMatch(/3\{,\}7.*2\{,\}51/);
    const narrowed = breaks.find(({ condition }) => condition === 'Pas çapı da daraltıyorsa')!;
    const slim = 50 - 2 * (0.26 - 0.045);
    const rise = (v: number) => loss('yag', v, steel(slim / 1000)) / loss('yag', 1, steel(0.05)) - 1;
    expect(squash(narrowed.why)).toBe(
      `Pürüz 0,045 mm'den 0,26 mm'ye çıkarken iç çap ${comma(50 - slim, 2)} mm azalsaydı, simülasyondaki yağda basınç farkı aynı hızda %${comma(rise(1) * 100, 1)}, aynı debide %${comma(rise((50 / slim) ** 2) * 100, 1)} artardı.`,
    );
    const card = (id: string) => squash(applications.find((entry) => entry.id === id)!.description);
    expect(loss('yag', 2, steel(0.05)) / loss('yag', 0.5, steel(0.1))).toBeCloseTo(16, 9);
    expect(card('cap')).toContain("laminer akışta 1/16'ya");
    expect(card('cap')).toContain(`2 m/s ile akan suda kayıp yaklaşık 1/${(loss('su', 2, steel(0.05)) / loss('su', 0.5, steel(0.1))).toFixed(0)}'e iner`);
    const tight = [1, 2, 3].map((v) => loss('su', v / 0.81, steel(0.045)) / loss('su', v, steel(0.05)));
    for (const factor of tight) expect(comma(factor, 1)).toBe('1,7');
    expect(card('eski-boru')).toContain('çap onda bir azalırsa kayıp yaklaşık 1,7 katına çıkar');
    const text = (id: string) => stringsIn(concept.misconceptions.find((entry) => entry.id === id)!.data).map((entry) => squash(entry.text)).join(' ');
    expect(text('fast-means-turbulent')).toContain(`yağ 4 m/s ile laminer (Re ${at('yag', 4, 0).re.toFixed(0)}), su 0,5 m/s ile türbülanslı (Re 25.000) akar`);
    expect(at('su', 0.5, 0).re).toBeCloseTo(25_000, 6);
    expect(at('yag', 1, 0).f / at('yag', 4, 0).f).toBeCloseTo(4, 9);
    expect(at('yag', 4, 0).head / at('yag', 1, 0).head).toBeCloseTo(4, 9);
    expect(text('big-f-big-loss')).toContain("1 m/s'den 4 m/s'ye çıkınca f dörtte bire iner, yük kaybı 4 katına çıkar");
  });
});
