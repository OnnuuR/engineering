import { describe, expect, it } from 'vitest';
import { readoutRows } from '@/components/sims/ottodiesel/text';
import { evaluateConditions } from '@/lib/sim/conditions';
import type { OttoDieselParams } from '@/lib/sim/ottodiesel.sim';
import type { SimParams } from '@/lib/sim/types';
import { stringsIn } from '../support/content';
import { comma, conceptOf, gridOf, simOf, squash } from '../support/page';

const SAYFA = 'me.thermodynamics.power-cycles.otto-diesel-cycles';

/** Ürünün fiziğinden bağımsız ikinci yol: çevrimler elle, sabitler yazılı. T kelvin, P kPa, enerji kJ/kg. */
const CV = 0.718;
const CP = 1.0052;
const byHand = {
  otto(r: number, q: number) {
    const t2 = 300 * r ** 0.4;
    const t3 = t2 + q / CV;
    const lost = CV * (t3 / r ** 0.4 - 300);
    return { t2, p3: (100 * r * t3) / 300, lost, work: q - lost, eta: 100 * (1 - lost / q) };
  },
  diesel(r: number, q: number) {
    const t2 = 300 * r ** 0.4;
    const cutoff = (t2 + q / CP) / t2;
    const lost = CV * (300 * cutoff ** 1.4 - 300);
    return { t2, p3: 100 * r ** 1.4, cutoff, roof: (cutoff - 1) / r, lost, work: q - lost, eta: 100 * (1 - lost / q) };
  },
};

/**
 * Otto ve Diesel Çevrimleri sayfasına özgü iddialar: kapı, çekirdek cümleleri, görevler, hazır ayarlar, kartlar, quiz,
 * formüller ve çözümlü örnek, ulaşılabilen bütün durumların elle hesabına karşı.
 */
describe('Otto ve Diesel çevrimleri', () => {
  const concept = conceptOf(SAYFA);
  const config = concept.data.sim!;
  const sim = simOf(concept);
  const controls = new Set([...config.primary, ...config.secondary]);
  const defaults = sim.normalize(config.defaults) as unknown as OttoDieselParams;
  const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, { ...defaults }) as unknown as OttoDieselParams;
  const values = (id: keyof OttoDieselParams): number[] => (controls.has(id) ? gridOf(sim.range(id, { ...defaults })) : [defaults[id]]);
  /** Sayfadaki kontrollerin ulaşabildiği bütün durumlar */
  const states: OttoDieselParams[] = values('ro').flatMap((ro) => values('rd').flatMap((rd) => values('q').map((q) => ({ ro, rd, q }))));
  type Challenge = (typeof config.challenges)[number];
  const [weak, lead] = config.challenges as [Challenge, Challenge];
  const holds = (p: OttoDieselParams | SimParams, { conditions }: Challenge) => evaluateConditions(conditions, { ...p, ...sim.solve({ ...p }) });
  const cell = (p: OttoDieselParams, id: string, kind: 'otto' | 'diesel') => squash(readoutRows(sim.solve({ ...p }), false).find((row) => row.id === id)![kind]);
  const number = (text: string) => Number(/\d+(?:,\d+)?/u.exec(text)![0].replace(',', '.'));
  const percent = (value: number) => `%${comma(value, 1)}`;
  const sentencesOf = (text: string) => squash(text.replaceAll('**', '')).split(/(?<=[.!?])\s+/u).filter(Boolean);
  const paragraphs = concept.body.trim().split(/\n\s*\n/u).map((entry) => entry.replace(/<Canli id="(\w+)" \/>/gu, '{$1}'));
  const { otto, diesel } = byHand;

  it('çekirdek süresi en çok 420 s; kapının tek doğru seçeneği gösteri sonundaki modelden: aynı oranda Otto', () => {
    expect(concept.time.core.seconds).toBeLessThanOrEqual(420);
    expect([defaults, shown]).toEqual([{ ro: 10, rd: 16, q: 800 }, { ro: 10, rd: 10, q: 800 }]);
    const { prompt, options } = concept.data.predict;
    expect(squash(prompt)).toBe(`İdeal Otto ile ideal Diesel çevriminin ikisinde de sıkıştırma oranı ${shown.rd}, alınan ısı ${shown.q} kJ/kg. Hangisinin verimi yüksektir?`);
    expect(shown.ro).toBe(shown.rd);
    expect(options.map(({ id, label }) => [id, label])).toEqual([['diesel', 'Diesel'], ['otto', 'Otto'], ['esit', 'İkisi eşit']]);
    const [a, b] = [otto(shown.ro, shown.q), diesel(shown.rd, shown.q)];
    const right = Math.abs(a.eta - b.eta) < 0.05 ? 'esit' : a.eta > b.eta ? 'otto' : 'diesel';
    expect(options.filter((option) => option.correct).map(({ id }) => id)).toEqual([right]);
    expect([cell(shown, 'eta', 'otto'), cell(shown, 'eta', 'diesel')]).toEqual([percent(a.eta), percent(b.eta)]);
    for (const { id, feedback } of options)
      expect(squash(feedback), id).toContain(`Otto ${a.work.toFixed(0)} kJ/kg, Diesel ${b.work.toFixed(0)} kJ/kg iş çıkarır: ${percent(a.eta)} ve ${percent(b.eta)}.`);
  });

  it('kilitli kapının altındaki metin cevabı vermez', () => {
    const locked = [...paragraphs, ...concept.data.formulas.map((entry) => entry.note ?? ''), ...concept.cards.sticky.map((entry) => entry.text), concept.cards.selfExplainPrompt].map(squash);
    // Aynı oranda karşılaştırma ve Otto'nun önde olduğu hiçbir kilitli cümlede yoktur.
    for (const text of locked) expect(text).not.toMatch(/aynı oran|oran(?:lar)?ı? (?:aynı|eşit)|eşit oran|Otto[^.]*(?:önde|üstün|daha verimli|daha yüksek)|Diesel[^.]*(?:geride|daha düşük)/iu);
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['t2D']);
    const gate = new Set(concept.data.predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : [])));
    expect([...gate]).toEqual(['diesel-shape-is-better']);
    expect(concept.data.misconceptions.map(({ id }) => id)).toEqual(['diesel-needs-spark', 'more-fuel-more-efficiency', 'diesel-shape-is-better']);
    const card = concept.misconceptions.find((entry) => entry.id === 'diesel-shape-is-better')!;
    for (const { text } of stringsIn(card.data)) expect(text).not.toMatch(/Otto|%|benzinli motor(?:un|dan)? .*verimli/u);
  });

  it('çekirdeğin her cümlesi, kapının açıklamaları ve görev cümleleri ulaşılabilen her durumda doğrudur', () => {
    type Check = (p: OttoDieselParams) => boolean;
    const sabit: Check = () => true;
    const near = (a: number, b: number, slack = 1e-6) => Math.abs(a - b) <= slack;
    const solved = (p: OttoDieselParams) => sim.solve({ ...p }) as Record<string, number>;
    const gate: Check = () => otto(10, 800).work > diesel(10, 800).work;
    /** Çatının sonunda gelen ısı v₃'ten, başında gelen v₂'den genişler. */
    const lateHeat: Check = ({ rd, q }) => rd / diesel(rd, q).cutoff < rd;
    const climbs: Check = ({ ro, rd, q }) => (ro === 12 || otto(ro + 1, q).eta > otto(ro, q).eta) && (rd === 22 || diesel(rd + 1, q).eta > diesel(rd, q).eta);
    const onlyRatio: Check = (p) => near(solved(p).etaO!, 100 * (1 - 1 / p.ro ** 0.4)) && near(solved(p).etaO!, solved({ ...p, q: 400 }).etaO!);
    const heatWorks: Check = (p) => onlyRatio(p) && (p.q === 1200 || (solved({ ...p, q: p.q + 100 }).wO! > solved(p).wO! && solved({ ...p, q: p.q + 100 }).p3O! > solved(p).p3O!));
    const roof: Check = ({ rd, q }) => q === 1200 || (diesel(rd, q + 100).roof > diesel(rd, q).roof && diesel(rd, q + 100).eta < diesel(rd, q).eta);
    const hot: Check = (p) => near(solved(p).t2D!, diesel(p.rd, p.q).t2 - 273.15, 1e-3);
    const self: Check = () => comma(diesel(18, 800).t2 - 273.15, 0) === '680';
    const done1 = (check: Check): Check => (p) => !holds(p, weak) || check(p);
    const done2 = (check: Check): Check => (p) => !holds(p, lead) || check(p);

    const table: ReadonlyArray<[string, Check]> = [
      ['Benzinli motorda yakıtı kıvılcım tutuşturur, dizel motorda ise sıkışmış sıcak hava.', sabit],
      ['Isıyı farklı biçimde almak verimi değiştirir mi?', sabit],
      ['İdeal Otto ile ideal Diesel çevriminin ikisinde de sıkıştırma oranı 10, alınan ısı 800 kJ/kg.', () => shown.ro === 10 && shown.rd === 10 && shown.q === 800],
      ['Hangisinin verimi yüksektir?', sabit],
      ['Dizel motorun ünü yüksek sıkıştırma oranından gelir; burada oranlar eşit.', () => shown.ro === shown.rd],
      ['Aynı ısıdan Otto 482 kJ/kg, Diesel 424 kJ/kg iş çıkarır: %60,2 ve %53,1.', gate],
      ['Diesel ısıyı hacim büyürken alır; son gelen ısıya daha az genişleme kalır.', lateHeat],
      ['Otto 482 kJ/kg, Diesel 424 kJ/kg iş çıkarır: %60,2 ve %53,1.', gate],
      // "Ne oluyor?"
      ['İki çevrim de havayı sıkıştırır, ısıtır, genişletir ve ısıyı atar; P-v diyagramında çevrimin içinde kalan alan net iştir.', (p) => near(solved(p).wO!, otto(p.ro, p.q).work, 1e-3) && near(solved(p).wD!, diesel(p.rd, p.q).work, 1e-3)],
      ['Tek fark ısıtmadadır.', sabit],
      ['Benzinli motorun ideali olan Otto ısıyı sabit hacimde alır: piston dururken basınç fırlar, çizgi dik bir duvardır.', ({ ro, q }) => otto(ro, q).p3 > 100 * ro ** 1.4],
      ['Dizel motorun ideali olan Diesel sabit basınçta alır: ısınan hava pistonu iter, çizgi düz bir çatıdır.', ({ rd, q }) => diesel(rd, q).cutoff > 1],
      ['Sıkıştırma oranı (r), silindirdeki en büyük hacmin en küçük hacme bölümüdür.', sabit],
      ['Diyagramın altındaki cetvel en büyük hacmi r eşit dilime böler: piston alt ölü noktadan üst ölü noktaya çıkınca hava ilk dilime sıkışır.', sabit],
      ["Sıkışan hava ısınır: Diesel'de şu an {t2D}.", (p) => hot(p) && solved(p).t2D! > 27],
      ['Alınan ısı aynıyken r büyüdükçe iki çevrimin de verimi artar.', climbs],
      ["İdeal Otto'da verimi yalnızca r belirler: daha çok ısı duvarı yükseltir, işi artırır, verimi değiştirmez.", heatWorks],
      ["İdeal Diesel'de r aynıyken ısı arttıkça çatı uzar; sonunda gelen ısıya daha az genişleme kalır, verim düşer.", (p) => roof(p) && lateHeat(p)],
      ['Benzinli motorda r istendiği kadar artırılamaz: yakıt havayla birlikte sıkışır, karışım fazla ısınırsa alevi beklemeden tutuşur.', () => values('ro').at(-1) === 12],
      ['Buna vuruntu denir.', sabit],
      ["Dizel motor yalnızca havayı sıkıştırır, yakıtı en sonda püskürtür; ideal modelde r = 18 iken 680 °C'ye ısınan hava yakıtı tutuşturur.", self],
      ['Gerçek motorların verimi daha düşüktür.', sabit],
      // Ana formülün notu
      ['İdeal çevrim içindir.', sabit],
      ['r sıkıştırma oranı, γ ısı sığaları oranıdır: soğuk havada 1,4 (bazı kitaplarda k).', () => near(CP / CV, 1.4)],
      ['w_net net iş, q_g alınan ısıdır.', (p) => near(solved(p).etaO!, (100 * solved(p).wO!) / p.q)],
      // "Akılda kalsın"
      ['Otto ısıyı sabit hacimde alır: dik bir duvar.', sabit],
      ['Diesel sabit basınçta alır: düz bir çatı.', sabit],
      ['Öbür üç adım aynı türdendir.', sabit],
      ["İdeal Otto'nun verimi 1 − 1/r^0,4 kadardır: r = 8'de %56,5, r = 12'de %63,0.", (p) => onlyRatio(p) && percent(otto(8, p.q).eta) === '%56,5' && percent(otto(12, p.q).eta) === '%63,0'],
      ['Alınan ısı bu hesaba girmez.', onlyRatio],
      ['Dizel motorun üstünlüğü çatının biçiminden değil, başlıca sıkıştırma oranından gelir; benzinli motoru vuruntu durdurur.', () => diesel(18, 800).eta > otto(12, 800).eta && gate(shown)],
      ['Dizel motor neden daha yüksek bir sıkıştırma oranıyla çalışabilir?', () => values('rd').at(-1)! > values('ro').at(-1)!],
      ['Neyi sıkıştırdığından başlayarak kendi kelimelerinle yaz.', sabit],
      // Görevler
      ["Otto'nun sıkıştırma oranı en çok 8 iken net işini en az 500 kJ/kg yap.", done1(({ ro }) => ro <= 8)],
      ['Otto r ≤ 8, w_net ≥ 500 kJ/kg', done1(({ ro }) => ro <= 8)],
      ["Oran düşünce Otto'nun verimi de işi de azalır.", ({ ro, q }) => ro === 6 || (otto(ro - 1, q).eta < otto(ro, q).eta && otto(ro - 1, q).work < otto(ro, q).work)],
      ['Hangisini ısıyla geri alabilirsin?', heatWorks],
      ["İş geri geldi, verim gelmedi: ideal Otto'nun verimini yalnızca sıkıştırma oranı belirler.", done1((p) => heatWorks(p) && otto(p.ro, p.q).work > otto(10, 800).work && otto(p.ro, p.q).eta < otto(10, 800).eta - 3)],
      ["Otto'yu en yüksek oranına, 12'ye çıkar; Diesel'in verimi yine de onunkini geçsin.", () => Math.max(...values('ro')) === 12],
      ['Otto r = 12, Diesel önde', done2(({ ro, rd, q }) => ro === 12 && diesel(rd, q).eta > otto(ro, q).eta)],
      ['Otto burada durur: benzinli motorda daha yükseği vuruntu yapar.', () => Math.max(...values('ro')) === 12],
      ['Dizel motor yalnızca havayı sıkıştırır, onun oranı yükselebilir.', () => Math.max(...values('rd')) > 12],
      ['Diesel öne geçti, çünkü havayı daha çok sıkıştırıyor.', done2(({ ro, rd }) => rd > ro)],
      // Oranlar eşit olsaydı her ısıda geride kalırdı.
      ['Üstünlüğü veren çatı değil, orandır.', done2(({ ro, q }) => diesel(ro, q).eta < otto(ro, q).eta)],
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
    expect(states).toHaveLength(7 * 13 * 9);
    const active = table.filter(([, check]) => check !== sabit);
    const wrong = states.flatMap((p) => active.filter(([, check]) => !check(p)).map(([sentence]) => `${sentence} ${JSON.stringify(p)}`));
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  it('görevler: çok çözüm var, koşul tabloyla aynı; açılış, gösteri sonu, tek kaydırıcı ve hazır ayar tamamlamaz', () => {
    const mismatched = states.filter(
      (p) =>
        holds(p, weak) !== (p.ro <= 8 && number(cell(p, 'w', 'otto')) >= 500) ||
        holds(p, lead) !== (p.ro === 12 && number(cell(p, 'eta', 'diesel')) > number(cell(p, 'eta', 'otto'))),
    );
    expect(mismatched).toEqual([]);
    expect(config.challenges.map((challenge) => states.filter((p) => holds(p, challenge)).length)).toEqual([130, 49]);
    // Gösteri sonundan: oran 8 iken dört ısı, Otto 12 iken beş Diesel oranı yeter.
    expect(values('q').filter((q) => holds({ ...shown, ro: 8, q }, weak))).toEqual([900, 1000, 1100, 1200]);
    expect(values('rd').filter((rd) => holds({ ...shown, ro: 12, rd }, lead))).toEqual([18, 19, 20, 21, 22]);
    for (const start of [defaults, shown])
      for (const challenge of config.challenges)
        for (const id of ['ro', 'rd', 'q'] as const) for (const value of values(id)) expect(holds({ ...start, [id]: value }, challenge), `${challenge.id} ${id} ${value}`).toBe(false);
  });

  it('hazır ayarlar: ad kurduğu durumla, açıklamadaki sayılar elle hesaptan; yalnızca ısı değişir, hiçbiri görev tamamlamaz', () => {
    expect(config.presets.map(({ id, label, values: set }) => [id, label, set])).toEqual([
      ['orta-isi', 'Tipik oranlar, orta ısı', { ro: 10, rd: 18, q: 800 }],
      ['az-isi', 'Tipik oranlar, az ısı', { ro: 10, rd: 18, q: 400 }],
      ['cok-isi', 'Tipik oranlar, çok ısı', { ro: 10, rd: 18, q: 1200 }],
    ]);
    for (const preset of config.presets) {
      const after = sim.normalize(preset.values, { ...shown }) as unknown as OttoDieselParams;
      expect(after).toEqual(preset.values);
      expect(squash(preset.description!)).toBe(
        `Otto ${after.ro}, Diesel ${after.rd}; ısı ${after.q} kJ/kg: verimler ${percent(otto(after.ro, after.q).eta)} ve ${percent(diesel(after.rd, after.q).eta)}.`,
      );
      for (const challenge of config.challenges) expect(holds(after, challenge), preset.id).toBe(false);
    }
  });

  it('formüllerin LaTeX\'i tam metinle; değeri bütün durumlarda modelinki', () => {
    expect(concept.data.formulas.map(({ id, latex, depth }) => [id, latex, depth])).toEqual([
      ['otto', '\\eta_{\\text{Otto}} = \\frac{w_{\\text{net}}}{q_g} = 1 - \\frac{1}{r^{\\gamma-1}}', false],
      ['diesel', '\\eta_{\\text{Diesel}} = 1 - \\frac{1}{r^{\\gamma-1}} \\cdot \\frac{r_k^{\\gamma}-1}{\\gamma\\,(r_k-1)}', true],
    ]);
    const wrong = states.filter((p) => {
      const q = sim.solve({ ...p }) as Record<string, number>;
      const rk = q.cutoff!;
      return (
        Math.abs(q.etaO! - 100 * (1 - 1 / p.ro ** 0.4)) > 1e-9 || Math.abs(q.etaD! - 100 * (1 - (1 / p.rd ** 0.4) * ((rk ** 1.4 - 1) / (1.4 * (rk - 1))))) > 1e-9 ||
        // Not: çatının sonundaki hacmin başındakine oranı r_k'dir, ısı arttıkça büyür.
        Math.abs(rk - diesel(p.rd, p.q).cutoff) > 1e-9 || (p.q < 1200 && !((sim.solve({ ...p, q: p.q + 100 }).cutoff as number) > rk))
      );
    });
    expect(wrong).toEqual([]);
    // Türetimin iki ara sonucu: atılan pay Otto'da T₁/T₂; Diesel'de T₄/T₁ = r_k^γ.
    const { derivation } = concept.data;
    expect(derivation.map(({ latex }) => latex)).toEqual([
      'T\\,v^{\\gamma-1} = \\text{sabit} \\;\\Rightarrow\\; \\frac{T_2}{T_1} = r^{\\gamma-1}',
      'q_g = c_v (T_3 - T_2), \\qquad q_{\\text{ç}} = c_v (T_4 - T_1)',
      '\\frac{T_3}{T_4} = \\frac{T_2}{T_1} = r^{\\gamma-1} \\;\\Rightarrow\\; \\frac{q_{\\text{ç}}}{q_g} = \\frac{T_1}{T_2} = \\frac{1}{r^{\\gamma-1}}',
      'q_g = c_p (T_3 - T_2), \\qquad r_k = \\frac{v_3}{v_2} = \\frac{T_3}{T_2}',
      '\\frac{T_4}{T_1} = r_k^{\\gamma} \\;\\Rightarrow\\; \\frac{q_{\\text{ç}}}{q_g} = \\frac{T_1}{\\gamma\\,T_2} \\cdot \\frac{r_k^{\\gamma}-1}{r_k-1}',
    ]);
    for (const p of states) {
      const q = sim.solve({ ...p }) as Record<string, number>;
      expect(Math.abs(q.qoutO! / p.q - 300 / (q.t2O! + 273.15))).toBeLessThan(1e-9);
      expect(Math.abs(q.qoutD! / p.q - (300 / (1.4 * (q.t2D! + 273.15))) * ((q.cutoff! ** 1.4 - 1) / (q.cutoff! - 1)))).toBeLessThan(1e-9);
    }
  });

  it('akılda kalanlar, tekrar kartları ve vuruntunun sınırı tam metinle; sayıları elle hesaptan', () => {
    const { sticky, flashcards } = concept.cards;
    expect(sticky.map((entry) => [entry.kind, squash(entry.text)])).toEqual([
      ['mechanism', 'Otto ısıyı sabit hacimde alır: dik bir duvar. Diesel sabit basınçta alır: düz bir çatı. Öbür üç adım aynı türdendir.'],
      ['scaling', `İdeal Otto'nun verimi 1 − 1/r^0,4 kadardır: r = 8'de ${percent(otto(8, 800).eta)}, r = 12'de ${percent(otto(12, 800).eta)}. Alınan ısı bu hesaba girmez.`],
      ['limit', 'Dizel motorun üstünlüğü çatının biçiminden değil, başlıca sıkıştırma oranından gelir; benzinli motoru vuruntu durdurur.'],
    ]);
    expect(flashcards.map((card) => [squash(card.front), squash(card.back)])).toEqual([
      ['Otto ve Diesel çevrimlerinin tek farkı nedir?', "Isının alındığı adım. Otto'da hacim sabittir (dik duvar), Diesel'de basınç sabittir (düz çatı)."],
      ['Sıkıştırma oranı nedir?', 'En büyük hacmin en küçük hacme bölümü. r = 10 ise hava, hacminin onda birine sıkışır.'],
      ['İdeal Otto çevriminde sıkıştırma oranı aynıyken alınan ısı iki katına çıkarsa net iş ve verim ne olur?', 'Net iş de iki katına çıkar, verim değişmez. Verim 1 − 1/r^(γ−1) kadardır; ısı bu formülde yoktur.'],
      ['Benzinli motorun sıkıştırma oranını ne sınırlar? Dizel motor neden bu sınıra takılmaz?', 'Vuruntu: kıvılcımdan sonra, alevin henüz ulaşmadığı karışım kendiliğinden tutuşur. Dizel motor yalnızca havayı sıkıştırır.'],
    ]);
    for (const r of values('ro')) expect(otto(r, 1200).work / otto(r, 600).work).toBeCloseTo(2, 9);
    // Vuruntu "Nerede bozulur?"da da kartın tanımıyladır: kıvılcımdan önce tutuşma erken ateşlemedir, ayrı bir olaydır.
    const [knock] = concept.data.breaks;
    expect([knock!.condition, squash(knock!.why)]).toEqual([
      'Karışım alev ulaşmadan tutuşursa',
      'Vuruntudur: benzinli motorda oran çok yükselince karışımın yanmamış bölümü kendiliğinden tutuşur. Formül daha yüksek verim söyler, motor ise zarar görebilir.',
    ]);
  });

  it('quiz: doğru seçenek ve açıklamalar elle hesaptan; seçenekler benzer uzunlukta, doğru harf değişir', () => {
    const quiz = concept.cards.quiz.map((item) => {
      if (item.type !== 'choice') throw new Error(`${item.id} seçmeli olmalı`);
      return { ...item, ask: squash(item.prompt), right: squash(item.options.find((option) => option.id === item.correct)!.label), why: squash(item.explanation) };
    });
    const [fuel, roofs, start] = quiz as [(typeof quiz)[0], (typeof quiz)[0], (typeof quiz)[0]];
    // Birinci madde: ısı 1,5 katına çıkınca iş de 1,5 katıdır; birim ısının işi (verim) aynı kalır.
    const more = values('ro').map((r) => [otto(r, 1200).work / otto(r, 800).work, otto(r, 1200).eta - otto(r, 800).eta]);
    for (const [work, eta] of more) expect([work, eta]).toEqual([expect.closeTo(1.5, 9), expect.closeTo(0, 9)]);
    expect(fuel.ask).toContain('yanan yakıt 1,5 katına çıkıyor');
    expect(fuel.right).toBe('Aynı kalır');
    expect(fuel.why).toContain('İş 1,5 katına çıkar, ama yakıt da öyle.');
    // İkinci madde: çatısı daha yüksekte ve daha kısa olan çevrimin verimi, ızgaranın bütün çiftlerinde daha yüksektir.
    const roofsOf = values('rd').flatMap((r) => values('q').map((q) => diesel(r, q)));
    const pairs = roofsOf.flatMap((a) => roofsOf.filter((b) => a.p3 > b.p3 && a.roof < b.roof).map((b) => a.eta - b.eta));
    expect(pairs.length).toBeGreaterThan(1000);
    expect(Math.min(...pairs)).toBeGreaterThan(0);
    expect(roofs.ask).toContain("A'nın çatısı yüksekte ve kısa, B'ninki alçakta ve uzun.");
    expect([roofs.right, squash(roofs.options.find(({ id }) => id === 'c')!.label)]).toEqual(["A'nınki", 'Eşittir']);
    // Üçüncü madde
    expect(start.right).toBe('Yakıtın püskürtüldüğü an');
    expect(start.why).toContain(`(r = 18'de ${(diesel(18, 800).t2 - 273.15).toFixed(0)} °C)`);
    expect(quiz.map(({ correct }) => correct)).toEqual(['b', 'a', 'c']);
    for (const item of quiz) {
      const longest = Math.max(...item.options.filter((option) => option.id !== item.correct).map((option) => option.label.length));
      expect(item.right.length, item.id).toBeLessThanOrEqual(longest + 2);
      for (const text of [...paragraphs, ...concept.cards.sticky.map((entry) => entry.text)]) expect(squash(text)).not.toContain(item.right);
    }
    expect(quiz.map((item) => item.misconception?.id).sort()).toEqual(concept.data.misconceptions.map((entry) => entry.id).sort());
    // Yanılgı kartlarının sayısı ve yönü de modelden: ısı iki katına çıkınca Diesel'de atılan ısı iki katını aşar.
    const whyWrong = (id: string) => squash(concept.misconceptions.find((entry) => entry.id === id)!.data.whyWrong);
    expect(whyWrong('diesel-needs-spark')).toContain(`oranı 18 iken ideal modelde hava ${(diesel(18, 800).t2 - 273.15).toFixed(0)} °C'ye ısınır`);
    expect(squash(concept.misconceptions.find((entry) => entry.id === 'more-fuel-more-efficiency')!.data.correct)).toBe(
      'İdeal çevrimde daha çok yakıt daha çok iş verir; payı büyüten ise havanın daha çok sıkışmasıdır.',
    );
    expect(whyWrong('more-fuel-more-efficiency')).toContain("İdeal Diesel'de atılan ısı daha hızlı büyür: çatı uzar, son gelen ısıya daha az genişleme kalır.");
    for (const r of values('rd')) expect(diesel(r, 1200).lost / diesel(r, 600).lost).toBeGreaterThan(2);
  });

  it('çözümlü örneğin her adımı ve "Sıra sende"nin cevapları elle hesaptan', () => {
    const { worked } = concept.data;
    const text = worked.steps.map((step) => squash(step.text));
    expect(squash(worked.intro)).toBe("İdeal Diesel çevrimi 300 K ve 100 kPa'da başlıyor, 1 kg hava 1000 kJ ısı alıyor. c_v = 0,718 kJ/kg·K; c_p = 1,005 kJ/kg·K; γ = 1,4.");
    // Yuvarlanmış değerlerle adım adım, öğrencinin yapacağı gibi.
    const t2 = Math.round(300 * 16 ** 0.4);
    const rise = Math.round(1000 / 1.005);
    const rk = Number(((t2 + rise) / t2).toFixed(3));
    const t4 = Math.round(300 * rk ** 1.4);
    const lost = Math.round(0.718 * (t4 - 300));
    expect(text).toEqual([
      `300 K × 16^0,4 = 300 K × ${comma(16 ** 0.4, 3)} = ${t2} K`,
      `1000/1,005 = ${rise} olduğundan T₃ = ${t2} + ${rise} = ${t2 + rise} K; r_k = ${t2 + rise}/${t2} = ${comma(rk, 3)}`,
      `300 K × ${comma(rk, 3)}^1,4 = 300 K × ${comma(rk ** 1.4, 3)} = ${t4} K`,
      `q_ç = 0,718 × (${t4} − 300) = ${lost} kJ/kg; net iş 1000 − ${lost} = ${1000 - lost} kJ/kg. Verim ${comma(1 - lost / 1000, 3)}, yani ${percent(100 - lost / 10)}.`,
    ]);
    expect(Math.abs(diesel(16, 1000).eta - (100 - lost / 10))).toBeLessThan(0.05);
    const { faded } = worked;
    expect(squash(faded.prompt)).toContain('sıkıştırma oranı 14, alınan ısı 1200 kJ/kg');
    expect([faded.given.rd, faded.given.q]).toEqual([14, 1200]);
    const own = diesel(14, 1200);
    const answers = sim.solve(faded.given) as Record<string, number>;
    expect(faded.fields.map(({ quantity }) => comma(answers[quantity!]!, 2))).toEqual([comma(own.cutoff, 2), comma(own.eta, 2)]);
    expect([own.cutoff.toFixed(2), own.eta.toFixed(1)]).toEqual(['2.38', '57.4']);
    // Otto'nun formülünü kullanan öğrencinin sonucu kabul payının dışındadır.
    const wrongPath = otto(14, 1200).eta;
    expect(Math.abs(wrongPath / own.eta - 1)).toBeGreaterThan(2 * faded.fields[1]!.tolerance);
  });
});
