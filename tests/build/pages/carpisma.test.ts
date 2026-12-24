import { describe, expect, it } from 'vitest';
import { lossLine, readoutRows } from '@/components/sims/impact/text';
import { evaluateConditions } from '@/lib/sim/conditions';
import type { SimParams } from '@/lib/sim/types';
import { stringsIn } from '../support/content';
import { comma, conceptOf, gridOf, simOf, squash } from '../support/page';

/**
 * Çarpışma ve Esneklik Katsayısı sayfasına özgü iddialar: çekirdek cümleleri, kapı, görevler, hazır ayarlar, quiz,
 * tekrar kartları, çözümlü örnek ve gerçek dünya kartlarının sayıları. Beklenen değerler burada elle yazılmış
 * formüllerden gelir. Bütün sayfaların ortak kuralları `content.test.ts`tedir.
 */
const concept = conceptOf('me.dynamics.impulse-momentum.impact-restitution');
const config = concept.data.sim!;
const sim = simOf(concept);
const sentencesOf = (text: string) => squash(text).split(/(?<=[.!?])\s+(?=[\p{Lu}\dev])/u).filter(Boolean);

interface State { e: number; mA: number; mB: number }
type Id = keyof State;
/**
 * Fiziğin elle yazılmış karşılığı: iki denklem (toplam momentum ve ayrılma hızı) doğrudan çözülür.
 * m_A·a + m_B·(a + e·(vA − vB)) = m_A·vA + m_B·vB
 */
function hit(mA: number, mB: number, e: number, vA = 50, vB = 0) {
  const gap = e * (vA - vB);
  const a = (mA * vA + mB * vB - mB * gap) / (mA + mB);
  const b = a + gap;
  const energy = (first: number, second: number) => 0.5 * mA * first ** 2 + 0.5 * mB * second ** 2;
  return { a, b, gap, before: energy(vA, vB), after: energy(a, b), lost: (100 * (energy(vA, vB) - energy(a, b))) / energy(vA, vB) };
}
const of = ({ e, mA, mB }: State) => hit(mA, mB, e);

const controls = [...config.primary, ...config.secondary];
const defaults = sim.normalize(config.defaults) as unknown as State;
const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, { ...defaults }) as unknown as State;
const grid = (id: Id): number[] => (controls.includes(id) ? gridOf(sim.range(id, { ...defaults })) : [defaults[id]]);
const states: State[] = grid('e').flatMap((e) => grid('mA').flatMap((mA) => grid('mB').map((mB) => ({ e, mA, mB }))));
const solve = (params: SimParams | State) => sim.solve({ ...params });
const cell = (params: SimParams | State, id: string): string => squash(readoutRows(solve(params), false).find((entry) => entry.id === id)!.after);
const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;

type Challenge = (typeof config.challenges)[number];
const [backTask, lossTask] = config.challenges as [Challenge, Challenge];
const holds = (params: SimParams | State, challenge: Challenge) => evaluateConditions(challenge.conditions, { ...params, ...solve(params) });

const body = concept.body
  .trim()
  .split(/\n\s*\n/u)
  .map((paragraph) => paragraph.replace(/<Canli id="(\w+)" \/>/gu, '{$1}').replaceAll('**', ''));
const cardText = (id: string) => stringsIn(concept.misconceptions.find((entry) => entry.id === id)!.data).map(({ text }) => squash(text)).join(' ');

describe('Çarpışma ve Esneklik Katsayısı', () => {
  it('çekirdek süresi en çok 420 s', () => {
    expect(concept.time.core.seconds).toBeLessThanOrEqual(420);
  });

  it('kapının tek doğru seçeneği modelden: 50 m/s ile gelen sopa topu 75 m/s ile fırlatır', () => {
    expect([defaults, shown]).toEqual([{ e: 0, mA: 200, mB: 40 }, { e: 0.8, mA: 200, mB: 40 }]);
    expect(squash(concept.data.predict.prompt)).toBe(
      "Golf sopasının 200 g'lık başı 50 m/s ile gelip duran 40 g'lık topa tam ortadan çarpıyor. Esneklik katsayısı 0,8 (1 tam esnek, 0 yapışma). Top hangi hızla fırlar?",
    );
    const { a, b, gap, before } = hit(200, 40, 0.8);
    expect([a, b, gap].map((v) => v.toFixed(6))).toEqual(['35.000000', '75.000000', '40.000000']);
    expect(solve(shown).vB2).toBeCloseTo(b, 9);
    // Çeldiriciler: hızın e katı, vuranın hızı ve vuranın bütün momentumu.
    const answers = { oran: 0.8 * 50, sopa: 50, hizli: Math.round(b), hepsi: (200 * 50) / 40 };
    const place = (v: number) => (v === 250 ? 'beş kat hızlı' : v === 50 ? 'sopa kadar' : v > 50 ? 'sopadan hızlı' : 'sopadan yavaş');
    const { options } = concept.data.predict;
    expect(options.map(({ id, label }) => [id, squash(label)])).toEqual(Object.entries(answers).map(([id, v]) => [id, `${v} m/s ile, ${place(v)}`]));
    expect(options.filter((option) => option.correct).map(({ id }) => id)).toEqual(Object.entries(answers).flatMap(([id, v]) => (Math.abs(v - b) < 0.5 ? [id] : [])));
    // Doğru seçenek uzunluğuyla ayrılmaz.
    const lengths = options.map(({ label }) => [...label].length);
    expect(Math.max(...lengths) - Math.min(...lengths)).toBeLessThanOrEqual(6);

    const lostMomentum = (200 * (50 - a)) / 1000;
    expect(lostMomentum * 1000 / 40).toBeCloseTo(b, 9);
    const wanted = (0.5 * 0.04 * answers.hepsi ** 2).toFixed(0);
    expect([wanted, (before / 1000).toFixed(0)]).toEqual(['1250', '250']);
    expect(Object.fromEntries(options.map(({ id, feedback }) => [id, squash(feedback)]))).toEqual({
      oran: `0,8 topun payı değil, ayrılma hızının yaklaşma hızına oranıdır: ${gap} m/s, top ile sopanın hız farkıdır. Sopa 35 m/s'ye yavaşlar, top 75 m/s ile fırlar.`,
      sopa: `Aktarılan hız değil momentumdur. Sopa 35 m/s'ye yavaşlar; yitirdiği ${lostMomentum} kg·m/s, beşte bir kütledeki topu 75 m/s'ye çıkarır.`,
      hizli: `Sopa 35 m/s'ye yavaşlar; yitirdiği ${lostMomentum} kg·m/s, beşte bir kütledeki topu 75 m/s'ye çıkarır. Aradaki fark ${gap} m/s: yaklaşma hızının 0,8 katı.`,
      hepsi: `Sopanın bütün momentumunu alsaydı böyle olurdu, ama enerji yetmez: top ${wanted} J isterdi, sopada 250 J var. Sopa 35 m/s'ye yavaşlar, top 75 m/s ile fırlar.`,
    });
  });

  it('kilitli kapının altındaki çekirdek kapının cevabını vermez', () => {
    const locked = [...body, ...concept.cards.sticky.map((entry) => entry.text), ...concept.data.formulas.filter((formula) => !formula.depth).map((formula) => formula.note ?? '')];
    for (const text of locked) expect(squash(text)).not.toMatch(/75|35 m|sopa|golf|fırla|hafif|ağır|vuran|vurulan|hızlı(?!\p{L})/iu);
    // Canlı değerler çarpışmanın değiştiremediği iki büyüklük ile enerji kaybıdır; son hızlar değildir.
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['total', 'vCm', 'lost']);
    const gated = [...new Set(concept.data.predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : [])))];
    expect(gated).toEqual(['struck-cannot-outrun-striker']);
    expect(gated).not.toContain(concept.data.misconceptions[0]!.id);
    for (const id of gated) expect(cardText(id)).not.toMatch(/75|golf|sopa|(?<!\d)40|(?<!\d)200/iu);
  });

  it('çekirdeğin her cümlesi ulaşılabilen her durumda doğrudur; tabloda olmayan cümle yoktur', () => {
    expect(states).toHaveLength(21 * 36 * 39);
    type Quantities = ReturnType<typeof solve>;
    type Check = (s: State, q: Quantities) => boolean;
    /** Tanım, soru ya da modelin varsayımı: `tests/unit/impact.test.ts` sınar. */
    const always: Check = () => true;
    const gate: Check = () => cell(shown, 'vA') === '35,0 m/s' && cell(shown, 'vB') === '75,0 m/s' && cell(shown, 'approach') === '40,0 m/s';
    const momentum: Check = (s, q) => near(q.total as number, (s.mA * 50) / 1000) && near(q.pA2 as number, (s.mA * of(s).a) / 1000) && near(q.pB2 as number, (s.mB * of(s).b) / 1000);
    /** Birinin yitirdiği öbürünün kazandığıdır. */
    const exchange: Check = (s, q) => near((s.mA * 50) / 1000 - (q.pA2 as number), q.pB2 as number);
    const centre: Check = (s, q) => near(q.vCm as number, (s.mA * 50) / (s.mA + s.mB)) && near((s.mA * (q.vA2 as number) + s.mB * (q.vB2 as number)) / (s.mA + s.mB), q.vCm as number);
    const ratio: Check = (s, q) => near(q.separation as number, s.e * (q.approach as number)) && near(q.separation as number, of(s).gap);
    const elastic: Check = (s, q) => ratio(s, q) && (s.e !== 1 || (near(q.separation as number, 50) && near(q.lost as number, 0)));
    const sticking: Check = (s, q) => ratio(s, q) && (s.e !== 0 || near(q.vA2 as number, q.vB2 as number));
    const both: Check = (s, q) => near(q.vA2 as number, of(s).a) && near(q.vB2 as number, of(s).b);
    /** Kütle merkezinin payı aynen kalır; göreli payın e² kadarı kalır. */
    const energy: Check = (s, q) => {
      const common = (0.5 * (s.mA + s.mB) * (q.vCm as number) ** 2) / 1000;
      const relative = (q.energy as number) - common;
      return near(q.energy2 as number, common + s.e ** 2 * relative) && relative > 0 && near((q.spendable as number) / 100, relative / (q.energy as number));
    };
    const notAlways: Check = (s, q) => (s.e === 1 ? near(q.lost as number, 0) : (q.lost as number) > 0);
    const back: Check = (s, q) => !holds(s, backTask) || (s.mB > s.mA && (q.pA2 as number) < 0 && (q.pB2 as number) > (q.total as number) && momentum(s, q));
    const drained: Check = (s, q) => !holds(s, lossTask) || ((q.lost as number) > 50 && momentum(s, q));
    const heavier: Check = (s, q) => s.mB === 400 || (solve({ ...s, mB: s.mB + 10 }).spendable as number) > (q.spendable as number);
    const zeroNotEnough: Check = (s, q) => s.e !== 0 || (q.vA2 as number) > 0;
    const mostAtZero: Check = (s, q) => (q.lost as number) <= (solve({ ...s, e: 0 }).lost as number) + 1e-9;
    const table: ReadonlyArray<[string, Check]> = [
      ['Golf sopası topa bir milisaniyeden kısa süre değer, top fırlar.', always],
      ['O kısacık anda topun hızını ne belirler?', always],
      ["Golf sopasının 200 g'lık başı 50 m/s ile gelip duran 40 g'lık topa tam ortadan çarpıyor.", () => shown.mA === 200 && shown.mB === 40 && solve(shown).vA === 50 && solve(shown).vB === 0],
      ['Esneklik katsayısı 0,8 (1 tam esnek, 0 yapışma).', () => shown.e === 0.8],
      ['Top hangi hızla fırlar?', always],
      ['0,8 topun payı değil, ayrılma hızının yaklaşma hızına oranıdır: 40 m/s, top ile sopanın hız farkıdır.', gate],
      ["Sopa 35 m/s'ye yavaşlar, top 75 m/s ile fırlar.", gate],
      ['Aktarılan hız değil momentumdur.', exchange],
      ["Sopa 35 m/s'ye yavaşlar; yitirdiği 3 kg·m/s, beşte bir kütledeki topu 75 m/s'ye çıkarır.", gate],
      ['Aradaki fark 40 m/s: yaklaşma hızının 0,8 katı.', gate],
      ['Sopanın bütün momentumunu alsaydı böyle olurdu, ama enerji yetmez: top 1250 J isterdi, sopada 250 J var.', gate],
      ['Cisimler değerken birbirini eşit ve zıt kuvvetle iter; bu kuvvetlerin itkisi de (ortalama kuvvet × süre) eşit ve zıttır.', exchange],
      ['Birinin yitirdiği momentumu öbürü kazanır.', exchange],
      ['Değme çok kısa sürdüğü için elin ve yerçekiminin itkisi ihmal edilir.', always],
      ['Bu yüzden toplam momentum (şu an {total}) çarpışmada değişmez, cisimler yapışsa bile.', momentum],
      ['Momentum, kütle ile hızın çarpımıdır ve hız gibi işaretlidir: sağa artı, sola eksi.', momentum],
      ['Toplamı değişmeyen iki cismin ortak kütle merkezi çarpışmayı fark etmez; hep aynı hızla gider (şu an {vCm}).', centre],
      ['İki cismin birbirinden ne hızla ayrılacağını esneklik katsayısı (e) söyler: ayrılma hızı, yaklaşma hızının e katıdır.', ratio],
      ['e = 1 ise yaklaştıkları hızla ayrılırlar (tam esnek).', elastic],
      ['e = 0 ise ayrılmaz, birlikte giderler (plastik).', sticking],
      ['Bu iki kural, iki son hızı da belirler.', both],
      ['Kinetik enerji ise yalnızca e = 1 iken korunur.', notAlways],
      ['Kütle merkezinin hareketindeki paya çarpışma dokunamaz; yalnızca cisimlerin birbirine göre hareketinin enerjisi harcanabilir.', energy],
      ['Onun e² kadarı kalır, gerisi ısıya, sese ve kalıcı ezilmeye gider (kinetik enerji kaybı şu an {lost}).', (s, q) => energy(s, q) && near(q.lost as number, of(s).lost)],
      ['Doğrusal, merkezi ve dış itkinin ihmal edilebildiği çarpışmada geçerlidir.', always],
      ['v′ (v üssü) çarpışmadan sonraki hızdır.', always],
      ['Dış itki ihmal edilebiliyorsa çarpışma toplam momentumu değiştiremez: ortak kütle merkezi aynı hızla gider.', (s, q) => momentum(s, q) && centre(s, q)],
      ['Ayrılma hızı, yaklaşma hızının e katıdır: e = 1 tam esnek, e = 0 yapışık.', (s, q) => elastic(s, q) && sticking(s, q)],
      ['Çarpışma yalnızca cisimlerin birbirine göre hareketinin enerjisini harcayabilir; onun da e² kadarı kalır.', energy],
      ['İki disk yapışınca toplam momentum neden değişmez de kinetik enerji azalır?', (s, q) => s.e !== 0 || (momentum(s, q) && (q.lost as number) > 0)],
      ['Kendi kelimelerinle yaz.', always],
      ['Vuranı geri sektir: çarpışmadan sonra sola gitsin.', always],
      ['A sola gitsin', always],
      ['Vuran hangi cisme çarpınca geri seker: kendinden hafifine mi, ağırına mı?', back],
      ['e = 0 iken kütleler yetmez.', zeroNotEnough],
      ['Vuran, duran cisimden ancak ondan hafifse geri seker.', (s, q) => (q.vA2 as number) >= -1e-9 || s.mB > s.mA],
      ['Momentumu eksiye döndü, vurulanınki toplamı aştı; toplam değişmedi.', back],
      ["Çarpışma kinetik enerjinin en az %60'ını harcasın.", always],
      ['enerji kaybı ≥ %60', always],
      ['Kaybı en çok yapan e hangisi?', mostAtZero],
      ['O değerde kal, kütleleri oynat ve kinetik enerji kaybını yazan satırı izle.', (_, q) => squash(lossLine(q, false)).startsWith('Kinetik enerji kaybı %')],
      ['Kinetik enerjinin çoğu gitti, toplam momentum aynı kaldı.', drained],
      ['Vurulan, vurana göre ağırlaştıkça en büyük kayıp artar.', heavier],
    ];
    const { predict } = concept.data;
    const core = [
      ...sentencesOf(concept.data.hook),
      ...sentencesOf(predict.prompt),
      ...predict.options.flatMap((option) => sentencesOf(option.feedback)),
      ...body.flatMap(sentencesOf),
      ...concept.data.formulas.filter((formula) => !formula.depth).flatMap((formula) => sentencesOf(formula.note ?? '')),
      ...concept.cards.sticky.flatMap((entry) => sentencesOf(entry.text)),
      ...sentencesOf(concept.cards.selfExplainPrompt),
      ...config.challenges.flatMap((c) => [c.goal, c.hint, c.success].flatMap(sentencesOf)),
      ...config.challenges.map((c) => squash(c.short ?? '')),
    ];
    const checks = new Map(table.map(([sentence, check]) => [squash(sentence), check]));
    expect(core.filter((sentence) => !checks.has(sentence))).toEqual([]);
    expect([...checks.keys()].filter((sentence) => !core.includes(sentence))).toEqual([]);
    expect(gate(shown, solve(shown))).toBe(true);
    // Aynı denetim birkaç cümlede geçer; her durumda bir kez koşar.
    const active = new Map([...checks].filter(([, check]) => check !== always && check !== gate).map(([sentence, check]) => [check, sentence]));
    const wrong: string[] = [];
    for (const state of states) {
      const q = solve(state);
      for (const [check, sentence] of active) if (!check(state, q)) wrong.push(`${JSON.stringify(state)}: ${sentence}`);
    }
    expect(wrong.slice(0, 10)).toEqual([]);
  }, 60_000);

  it('görevler: her biri bir başlangıçtan tek kaydırıcıyla, öbüründen ikisiyle tamamlanır; koşul tablonun yazdığıyla aynı', () => {
    const along = (id: Id, start: State, challenge: Challenge) => grid(id).filter((value) => holds(sim.normalize({ [id]: value }, { ...start }), challenge));
    // Geri sekme: gösteri sonunda vurulanı 250 g'ın üstüne çıkarmak yeter; açılışta (e = 0) kütlelerle olmaz.
    expect(along('mB', shown, backTask)).toEqual(gridOf({ min: 260, max: 400, step: 10 }));
    // Kayıp: açılışta vurulanı 300 g'a çıkarmak yeter; gösteri sonunda (e = 0,8) kütlelerle olmaz.
    expect(along('mB', defaults, lossTask)).toEqual(gridOf({ min: 300, max: 400, step: 10 }));
    expect(states.filter((s) => s.e === 0 && holds(s, backTask))).toEqual([]);
    expect(states.filter((s) => s.e === 0.8 && holds(s, lossTask))).toEqual([]);
    for (const [start, challenge] of [[defaults, backTask], [shown, lossTask]] as const) {
      for (const id of ['e', 'mA', 'mB'] as const) expect(along(id, start, challenge), `${challenge.id} ${id}`).toEqual([]);
      // Vurulan 400 g iken e'nin en az beş değeri tamamlar.
      expect(along('e', { ...start, mB: 400 }, challenge).length).toBeGreaterThanOrEqual(5);
    }
    // Vuranın her kütlesinde bir çözüm vardır; tek ayrıklık, kendinden ağırına çarpamayan 400 g'lık vurandır.
    expect(grid('mA').filter((mA) => !states.some((s) => s.mA === mA && holds(s, backTask)))).toEqual([400]);
    expect(grid('mA').filter((mA) => !states.some((s) => s.mA === mA && holds(s, lossTask)))).toEqual(gridOf({ min: 270, max: 400, step: 10 }));

    const mismatched: string[] = [];
    for (const state of states) {
      const { a, lost } = of(state);
      // Tablo eksi yazıyorsa vuran geri sekmiştir; "0,0 m/s" yazan durum görevi tamamlamaz.
      if (holds(state, backTask) !== cell(state, 'vA').startsWith('−')) mismatched.push(`geri ${JSON.stringify(state)} ${a}`);
      const printed = Number(/kaybı %(\d+,\d)/.exec(squash(lossLine(solve(state), false)))![1]!.replace(',', '.'));
      if (holds(state, lossTask) !== printed >= 60) mismatched.push(`kayıp ${JSON.stringify(state)} ${lost}`);
    }
    expect(mismatched.slice(0, 5)).toEqual([]);
  }, 60_000);

  it('hazır ayarlar: durum ve sayılar elle; hiçbiri görev tamamlamaz', () => {
    expect(config.presets.map(({ id, label, values }) => [id, label, values])).toEqual([
      ['golf', 'Golf vuruşu', { e: 0.8, mA: 200, mB: 40 }],
      ['yapisan', 'Yapışan özdeş diskler', { e: 0, mA: 100, mB: 100 }],
      ['ozdes', 'Tam esnek özdeş toplar', { e: 1, mA: 100, mB: 100 }],
    ]);
    const [golf, stuck, equal] = config.presets.map(({ values }) => of(values as unknown as State)) as [ReturnType<typeof hit>, ReturnType<typeof hit>, ReturnType<typeof hit>];
    expect([stuck.a, equal.a]).toEqual([stuck.b, 0]);
    expect(config.presets.map((preset) => squash(preset.description!))).toEqual([
      `e = 0,80: sopa ${comma(golf.a, 1)} m/s'ye yavaşlar, top ${comma(golf.b, 1)} m/s ile fırlar.`,
      `e = 0: iki disk birlikte ${comma(stuck.b, 1)} m/s ile gider, kinetik enerji kaybı %${comma(stuck.lost, 1)}.`,
      `e = 1: vuran durur, vurulan ${comma(equal.b, 1)} m/s ile gider.`,
    ]);
    for (const preset of config.presets) {
      // Üç parametreyi de verir: başlangıç durumu sonucu değiştirmez.
      expect(Object.keys(preset.values).sort()).toEqual(['e', 'mA', 'mB']);
      for (const challenge of config.challenges) expect(holds(preset.values, challenge), `${preset.id} ${challenge.id}`).toBe(false);
    }
  });

  it('formüller, türetim, tekrar kartları ve varsayımlar tam metniyle; derindeki iki formül modelle aynı sayıyı verir', () => {
    expect(concept.data.formulas.map(({ id, latex, depth }) => [id, latex, depth])).toEqual([
      ['kurallar', "\\begin{gathered} m_A v_A + m_B v_B \\\\ {} = m_A v_A' + m_B v_B' \\\\ e = \\frac{v_B' - v_A'}{v_A - v_B} \\end{gathered}", false],
      ['sonuc', "\\begin{gathered} v_A' = \\frac{m_A - e\\,m_B}{m_A + m_B}\\,v_A \\\\ v_B' = \\frac{(1 + e)\\,m_A}{m_A + m_B}\\,v_A \\end{gathered}", true],
      ['kayip', "\\begin{gathered} E_k - E_k' = (1 - e^2)\\,E_\\text{göreli} \\\\ E_\\text{göreli} = \\frac{m_A m_B\\,(v_A - v_B)^2}{2\\,(m_A + m_B)} \\end{gathered}", true],
    ]);
    for (const s of [shown, { e: 0.35, mA: 90, mB: 310 }, { e: 1, mA: 400, mB: 20 }]) {
      const { e, mA, mB } = s;
      const [a, b] = [((mA - e * mB) / (mA + mB)) * 50, (((1 + e) * mA) / (mA + mB)) * 50];
      expect([mA * 50, (b - a) / 50]).toEqual([expect.closeTo(mA * a + mB * b, 6), expect.closeTo(e, 9)]);
      const q = solve(s);
      expect([q.vA2, q.vB2]).toEqual([expect.closeTo(a, 9), expect.closeTo(b, 9)]);
      // E_k − E_k′: önce eksi sonra. İş-Enerji İlkesi "değişim"i son eksi ilk yazar; "ΔE_k" bu yüzden yazılmaz.
      expect((q.energy as number) - (q.energy2 as number)).toBeCloseTo(((1 - e ** 2) * ((mA * mB) / (mA + mB)) * (50 ** 2 / 2)) / 1000, 9);
    }
    expect([solve(shown).energy, solve(shown).energy2]).toEqual([expect.closeTo(250, 9), expect.closeTo(235, 9)]);
    expect(squash(concept.data.formulas.find(({ id }) => id === 'kayip')!.note!)).toBe(
      'E_k iki cismin çarpışmadan önceki, E_k′ sonraki toplam kinetik enerjisidir; farkları giden enerjidir. Göreli enerji, cisimlerin birbirine göre hareketindeki kinetik enerjidir. Çarpışma en çok onu harcayabilir.',
    );
    // İki eşik: vuran e > m_A/m_B ise geri seker, vurulan e > m_B/m_A ise vuranın önceki hızını geçer.
    const note = squash(concept.data.formulas.find(({ id }) => id === 'sonuc')!.note!);
    expect(note).toBe('İki kuralın v_B = 0 için çözümüdür. Vuran ancak e > m_A/m_B ise geri seker; vurulan, vuranın önceki hızını ancak e > m_B/m_A ise geçer.');
    expect([hit(100, 200, 0.5).a, hit(100, 200, 0.55).a < 0, hit(200, 40, 0.2).b, hit(200, 40, 0.25).b > 50]).toEqual([expect.closeTo(0, 9), true, expect.closeTo(50, 9), true]);

    expect(concept.data.derivation.map(({ latex }) => latex)).toEqual([
      "\\begin{gathered} m_A v_A' = m_A v_A - I \\\\ m_B v_B' = m_B v_B + I \\end{gathered}",
      "m_A v_A' + m_B v_B' = m_A v_A + m_B v_B",
      'v_{KM} = \\frac{m_A v_A + m_B v_B}{m_A + m_B}',
      "v_B' - v_A' = e\\,(v_A - v_B)",
      "\\begin{gathered} v_A' = v_{KM} - e\\,(v_A - v_{KM}) \\\\ v_B' = v_{KM} - e\\,(v_B - v_{KM}) \\end{gathered}",
      'E_k = E_\\text{ortak} + E_\\text{göreli}',
    ].map((latex, i) => (i === 5 ? expect.stringContaining(latex) : latex)));
    const [cm, moving] = [(3 * 4 - 2) / 4, hit(3, 1, 0.5, 4, -2)];
    expect([cm - 0.5 * (4 - cm), cm - 0.5 * (-2 - cm)]).toEqual([expect.closeTo(moving.a, 9), expect.closeTo(moving.b, 9)]);
    // Türetimin ve sınırların yön bildiren cümleleri
    const steps = concept.data.derivation.map(({ text }) => squash(text)).join(' ');
    expect(steps).toContain("Değerken B'yi iten kuvvetin itkisi I'dır. Etki-tepki gereği A'ya aynı büyüklükte, ters yönde itki gelir.");
    expect(steps).toContain('Kütle merkezinden bakınca iki cisim de geldiği yöne, hızının e katıyla döner.');
    expect(steps).toContain('fark e katına inince o e² katına iner, giden enerji (1 − e²) kadarıdır.');
    const breaks = concept.data.breaks.map(({ condition, why }) => squash(`${condition}: ${why}`)).join(' ');
    expect(breaks).toContain('e yalnızca değme yüzeyine dik hızlara yazılır.');
    expect(breaks).toContain('Hızlı çarpan cisimler daha çok ezilir ve e çoğunlukla küçülür.');

    expect(concept.cards.flashcards.map(({ front, back }) => [squash(front), squash(back)])).toEqual([
      ['Çarpışmada ne her zaman korunur, ne korunmayabilir?', 'Dış itki ihmal edilebiliyorsa toplam momentum her zaman korunur. Kinetik enerji yalnızca e = 1 iken korunur.'],
      ['Esneklik katsayısı neyin oranıdır?', 'Ayrılma hızının yaklaşma hızına oranı: e = (v_B′ − v_A′)/(v_A − v_B).'],
      ['e = 0,8 iken cisimlerin birbirine göre hareketindeki enerjinin ne kadarı gider?', `%${Math.round(100 * (1 - 0.8 ** 2))}'sı: 1 − 0,8² = ${comma(1 - 0.8 ** 2, 2)}. Kütle merkezinin hareketindeki enerjiye çarpışma dokunamaz.`],
    ]);
    const assumed = concept.data.assumptions.map(squash).join(' ');
    expect(assumed).toContain('Vuran (A) hep 50 m/s ile gelir, vurulan (B) başta durur');
    expect(assumed).toContain("Golf sayıları örnek değerlerdir: gerçek golf topu yaklaşık 46 g'dır");
    expect(assumed).toContain('Yuvarların hacmi kütleyle orantılıdır; boyları fotoğrafın ölçeğinde değildir');
    expect(new Set(states.map((s) => `${solve(s).vA} ${solve(s).vB}`))).toEqual(new Set(['50 0']));
  });

  it('quiz: doğru seçenekler elle hesapla; yerleri farklı, uzunluğuyla ayrılmaz, çekirdekte aynen yazmaz', () => {
    const quiz = concept.cards.quiz.map((item) => {
      if (item.type !== 'choice') throw new Error(`${item.id} seçmeli olmalı`);
      return { ...item, labels: item.options.map((option) => squash(option.label)), right: squash(item.options.find((option) => option.id === item.correct)!.label), ask: squash(item.prompt), why: squash(item.explanation) };
    });
    const [tennis, stuck, cars] = quiz as [(typeof quiz)[number], (typeof quiz)[number], (typeof quiz)[number]];
    expect(quiz.map((item) => item.correct)).toEqual(['c', 'a', 'b']);

    expect(tennis.ask).toBe('Tenis topu 20 m/s ile gelirken raket ona doğru 10 m/s ile gidiyor ve bu hızı hiç değişmiyor. e = 0,8 ise top hangi hızla döner?');
    // Çok ağır raket: topun hızı sınırda 10 + 0,8 × 30'a gider, raketinki 10'da kalır.
    const heavy = hit(1e9, 1, 0.8, 10, -20);
    expect([heavy.a, heavy.b, heavy.gap]).toEqual([expect.closeTo(10, 5), expect.closeTo(34, 5), expect.closeTo(24, 9)]);
    // Vurandan hızlı gidemez diyen 10, ayrılma hızını topun hızı sanan 24 der.
    expect(tennis.labels).toEqual(['10 m/s', `${Math.round(heavy.gap)} m/s`, `${Math.round(heavy.b)} m/s`]);
    expect(tennis.right).toBe('34 m/s');
    expect(tennis.why).toBe("Yaklaşma hızı 20 + 10 = 30 m/s, ayrılma hızı 0,8 × 30 = 24 m/s'dir. Raket de aynı yöne 10 m/s ile gittiği için top 34 m/s ile döner.");

    expect(stuck.ask).toBe('Buzda birbirine doğru 3 m/s ile kayan iki özdeş disk yapışıp oldukları yerde kalıyor. Toplam momentuma ne oldu?');
    const still = hit(1, 1, 0, 3, -3);
    expect([still.a, still.b, still.lost, 1 * 3 + 1 * -3]).toEqual([0, 0, 100, 0]);
    expect(stuck.labels).toEqual(['Aynı kaldı: baştan beri sıfırdı', 'Kayboldu: artık hareket eden yok', 'Isıya dönüştü: diskler ısındı']);
    expect(stuck.right).toBe('Aynı kaldı: baştan beri sıfırdı');
    expect(stuck.why).toBe('Momentum işaretlidir: sağa gideninki ile sola gideninki birbirini götürür. Isıya dönüşen kinetik enerjidir; kütle merkezi durduğu için hepsi gitti.');

    expect(cars.ask).toBe('İki özdeş oyuncak araba eşit süratle kafa kafaya çarpışıyor; e = 0,5. Kinetik enerjilerinin toplamından ne kadarı kalır?');
    const headOn = hit(1, 1, 0.5, 2, -2);
    const left = headOn.after / headOn.before;
    const shares: Record<string, number> = { Yarısı: 1 / 2, 'Dörtte biri': 1 / 4, 'Dörtte üçü': 3 / 4 };
    expect(cars.labels).toEqual(Object.keys(shares));
    expect(shares[cars.right]).toBeCloseTo(left, 9);
    expect([headOn.a, headOn.b]).toEqual([-1, 1]);
    expect(cars.why).toBe('Kütle merkezi duruyor, enerjinin hepsi birbirine göre harekettedir: e² = 0,25 kadarı kalır. Arabalar yarı süratle döner; yarı sürat, dörtte bir enerjidir.');

    const core = [...body, ...concept.cards.sticky.map((entry) => entry.text)].map(squash);
    const elsewhere = [...core, ...config.challenges.flatMap((c) => [c.hint, c.success]).map(squash), ...concept.misconceptions.map(({ id }) => cardText(id))];
    for (const item of quiz) {
      const longest = Math.max(...item.options.filter((option) => option.id !== item.correct).map((option) => [...option.label].length));
      expect([...item.right].length, item.id).toBeLessThanOrEqual(longest + 1);
      for (const text of elsewhere) expect(text, item.id).not.toContain(item.right);
    }
    expect(quiz.map((item) => item.misconception?.id).sort()).toEqual(concept.data.misconceptions.map((entry) => entry.id).sort());
  });

  it('çözümlü örnek ve "Sıra sende" elle hesapla tutar', () => {
    const { worked } = concept.data;
    expect(squash(worked.intro)).toBe("3 kg'lık A diski sağa 4 m/s ile, 1 kg'lık B diski sola 2 m/s ile kayıyor. Merkezden çarpışıyorlar; e = 0,5. Son hızları ve giden enerji ne kadar?");
    const { a, b, gap, before, after } = hit(3, 1, 0.5, 4, -2);
    const total = 3 * 4 + 1 * -2;
    expect(3 * a + 1 * b).toBeCloseTo(total, 9);
    expect(worked.steps.map((step) => squash(step.text))).toEqual([
      `4 − (−2) = ${4 - -2} m/s. B sola gittiği için hızı eksidir.`,
      `0,5 × 6 m/s = ${gap} m/s. Demek ki v_B′ = v_A′ + ${gap} m/s.`,
      `3 kg × 4 m/s + 1 kg × (−2 m/s) = ${total} kg·m/s; çarpışmadan sonra da bu kadardır.`,
      `4·v_A′ = ${total - gap}: v_A′ = ${comma(a, 2)} m/s ve v_B′ = ${comma(b, 2)} m/s. İkisi de artı: ikisi de sağa gider.`,
      `Önce ½ × 3 kg × (4 m/s)² + ½ × 1 kg × (2 m/s)² = ${before} J; sonra ${comma(after, 1)} J. Çarpışma ${comma(before - after, 1)} J harcadı.`,
    ]);
    const { faded } = worked;
    expect(squash(faded.prompt)).toBe("90 g'lık disk 50 m/s ile gelip duran 210 g'lık diske merkezden çarpıyor; esneklik katsayısı 0,2. İki diskin son hızlarını bul.");
    expect(faded.given).toEqual({ e: 0.2, mA: 90, mB: 210 });
    // 90·v + 210·(v + 10) = 4500 → v = 8; öbürü 18. İkisi de artıdır: ondalık tuş takımında eksi yoktur. Kütle (kg) × 50 ikisini de vermez.
    const mine = hit(90, 210, 0.2);
    expect([mine.a, mine.b]).toEqual([expect.closeTo(8, 9), expect.closeTo(18, 9)]);
    expect(faded.fields.map((field) => [field.id, solve(faded.given)[field.quantity!], field.unit])).toEqual([['vuran', expect.closeTo(8, 9), 'm/s'], ['vurulan', expect.closeTo(18, 9), 'm/s']]);
    expect(squash(faded.fields[0]!.hint)).toBe('Kütleler gram kalabilir: 90·v_A′ + 210·v_B′ = 90 × 50. Ayrılma hızı ikinci denklemi verir: v_B′ = v_A′ + 0,2 × 50.');
    expect(90 * mine.a + 210 * mine.b).toBeCloseTo(90 * 50, 9);
    expect(mine.a + 0.2 * 50).toBeCloseTo(mine.b, 9);
  });

  it('gerçek dünya ve yanılgı kartlarının sayıları ve yönleri elle hesapla tutar', () => {
    const card = (id: string) => squash(concept.data.applications.find((entry) => entry.id === id)!.description);
    // Örs ağırlaştıkça harcanan pay büyür; kazık çakmada çekiç ağırlaştıkça küçülür.
    expect(card('dovme')).toContain('Dövmede enerjinin parçayı ezmeye gitmesi istenir: e küçüktür');
    expect(card('dovme')).toContain('vurulan yan (parça ile altındaki örs) çekiçten çok ağır seçilir');
    expect(card('dovme')).toContain('çekicin kazıktan ağır olması istenir');
    expect([hit(1, 20, 0.1).lost > hit(1, 2, 0.1).lost, hit(10, 1, 0.1).lost < hit(1, 1, 0.1).lost]).toEqual([true, true]);
    expect(card('besik')).toContain("İki özdeş çelik bilyede e 1'e yakındır: vuran neredeyse durur, hız öbürüne geçer.");
    expect([hit(1, 1, 0.95).a, hit(1, 1, 0.95).b, hit(1, 1, 1).a]).toEqual([expect.closeTo(1.25, 9), expect.closeTo(48.75, 9), 0]);
    // Üç bilyede iki kural (momentum ve e = 1'in enerjisi) tek sonuç vermez: 0, 0, 1 de −1/3, 2/3, 2/3 de tutar.
    expect(card('besik')).toContain('Bilye sayısı üç ve üstündeyse iki kural son hızları tek başına vermez');
    for (const speeds of [[0, 0, 1], [-1 / 3, 2 / 3, 2 / 3]]) {
      expect(speeds.reduce((sum, v) => sum + v, 0)).toBeCloseTo(1, 12);
      expect(speeds.reduce((sum, v) => sum + v * v, 0)).toBeCloseTo(1, 12);
    }
    expect(card('on-bolme')).toContain('geri sekmeyi azaltır: e küçülür.');
    expect(card('on-bolme')).toContain('Araba durunca momentumunun hepsini yitirmiş olur; bu itki daha uzun süreye yayılınca kuvvet küçülür. Bunu e değil itki söyler.');
    expect(card('sicrama')).toContain("100 cm'den bırakılıp 49 cm'ye sıçrayan topta e = √0,49 = 0,7'dir.");
    expect(Math.sqrt(49 / 100)).toBeCloseTo(0.7, 12);

    expect(cardText('sticking-loses-momentum')).toContain('Disk, duran eşine çarpıp yapışınca hız yarıya iner, giden kütle iki katına çıkar: çarpımları değişmez.');
    expect(hit(1, 1, 0).a).toBe(25);
    expect(cardText('restitution-is-energy-share')).toContain(`e = 0,8 iken bu %${Math.round(100 * 0.8 ** 2)}'tür. Sert zemine 1 m'den bırakılan top bu yüzden 80 cm'ye değil ${Math.round(100 * 0.8 ** 2)} cm'ye sıçrar.`);
    expect(cardText('struck-cannot-outrun-striker')).toContain('Bu hız, vuranın önceki hızını ancak e > m_B/m_A ise geçer; onun (1 + e) katına ise hiç ulaşmaz.');
    expect(states.every((s) => of(s).b < (1 + s.e) * 50 && of(s).b > 50 + 1e-9 === s.e * s.mA > s.mB + 1e-9)).toBe(true);
  });
});
