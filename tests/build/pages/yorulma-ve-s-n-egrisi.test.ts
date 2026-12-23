import { describe, expect, it } from 'vitest';
import { lifeText, readoutRows, timeText } from '@/components/sims/fatigue/text';
import { amplitudeAt, cyclesToFailure, type MaterialId } from '@/lib/physics/fatigue';
import { evaluateConditions } from '@/lib/sim/conditions';
import { formatById } from '@/lib/sim/display';
import { START } from '@/lib/sim/fatigue.sim';
import { getSim } from '@/lib/sim/registry';
import type { SimParams } from '@/lib/sim/types';
import { loadConcepts, stringsIn } from '../support/content';
import { quantityOf } from '../support/page';

/**
 * Yorulma ve S-N Eğrisi sayfasına özgü iddialar: kapı, çekirdek cümleleri, görevler, hazır ayarlar, quiz ve çözümlü
 * örnek, ulaşılabilen bütün durumların modeline karşı. Ortak kurallar `content.test.ts`tedir.
 */
const concept = loadConcepts().find((entry) => entry.data.canonical_id === 'me.materials.fatigue.sn-curve')!;
const config = concept.data.sim!;
const sim = getSim(config.component);
const squash = (text: string) => text.replace(/\s+/g, ' ').trim();
const comma = (value: number, digits: number) => value.toFixed(digits).replace('.', ',');
const sentencesOf = (text: string) => squash(text.replaceAll('**', '')).split(/(?<=[.!?])\s+(?=[\p{Lu}%0-9])/u).filter(Boolean);

type State = { material: MaterialId; amplitude: number };
type Solved = State & { life: number; minutes: number; limit: number; yield: number; ultimate: number; endless: boolean };
const start = sim.normalize(config.defaults) as unknown as State;
const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, { ...start }) as unknown as State;
const grid = (material: MaterialId): State[] => {
  const { min, max, step } = sim.range('amplitude', { material });
  return Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => ({ material, amplitude: min + i * step }));
};
const states: State[] = (['steel', 'aluminium'] as const).flatMap(grid);
const solve = (params: State | SimParams) => ({ ...params, ...sim.solve({ ...params }) }) as unknown as Solved;
const row = (p: State, id: string) => squash(readoutRows(p, sim.solve({ ...p }), false).find((entry) => entry.id === id)!.value);
const steel = (amplitude: number): State => ({ material: 'steel', amplitude });
/** Elle: çelikte eğik bölümün ömrü [çevrim], sayfadaki yuvarlanmış üsle */
const byHand = (amplitude: number) => 1e6 * (300 / amplitude) ** 11.75;

type Challenge = (typeof config.challenges)[number];
const [endless, hundred] = config.challenges as [Challenge, Challenge];
const holds = (params: State, challenge: Challenge) => evaluateConditions(challenge.conditions, { ...params, ...sim.solve({ ...params }) });

// Terimdeki görünmeyen sözcük birleştirici (U+2060) yalnızca tireden bölünmeyi engeller.
const body = concept.body
  .replace('S-&#8288;N', 'S-N')
  .trim()
  .split(/\n\s*\n/u)
  .map((paragraph) => paragraph.replace(/<Canli id="(\w+)" \/>/gu, '{$1}'));

describe('Yorulma ve S-N Eğrisi', () => {
  it('çekirdek süresi en çok 420 s', () => {
    expect(concept.time.core.seconds).toBeLessThanOrEqual(420);
  });

  it('kapının tek doğru seçeneği modelden: genlik %10 azalınca milin süresi', () => {
    const { prompt, options } = concept.data.predict;
    expect(start).toEqual(START);
    expect(shown).toEqual(steel(350 * 0.9));
    const [before, after] = [solve(start), solve(shown)];
    expect(squash(prompt)).toBe(
      `Cilalı bir çelik mil dakikada 3000 tur dönüyor. Yüzeyindeki gerilme her turda +${start.amplitude} ile −${start.amplitude} MPa arasında gidip geliyor. ` +
        `Çeliğin akma dayanımı ${before.yield} MPa, ama mil yaklaşık ${before.minutes.toFixed(0)} dk sonra kırılıyor. ` +
        `Gerilmeyi %10 azaltıp ${shown.amplitude} MPa'ya indirirsen mil ne kadar dayanır?`,
    );
    // Seçenekler: aynı süre, %10 fazlası ve modelin süresi.
    const minutes = options.map(({ label }) => Number(/^Yaklaşık (\d+) dk$/.exec(squash(label))![1]));
    expect(minutes).toEqual([before.minutes, before.minutes * 1.1, after.minutes].map(Math.round));
    const nearest = (value: number) => options[minutes.reduce((best, entry, i) => (Math.abs(entry - value) < Math.abs(minutes[best]! - value) ? i : best), 0)]!.id;
    expect(options.filter((option) => option.correct).map(({ id }) => id)).toEqual([nearest(after.minutes)]);
    // Üs 8,3 ile 20 arasında ne olursa olsun en yakın seçenek aynıdır.
    for (const k of [8.3, 11.75, 20]) expect(nearest(before.minutes * 0.9 ** -k)).toBe('uc-kati');
    for (const { feedback } of options) expect(squash(feedback)).toContain(`${after.minutes.toFixed(0)} dk`);
    expect(squash(options[2]!.feedback)).toContain(`ömür üç katını aşar: ${before.minutes.toFixed(0)} dk'dan ${after.minutes.toFixed(0)} dk'ya`);
    const gain = after.minutes / before.minutes;
    expect(gain > 3 && gain < 4).toBe(true);
  });

  it('kilitli kapının altındaki metin cevabı vermez', () => {
    const locked = [...body, ...concept.data.formulas.map((entry) => entry.note ?? ''), ...concept.cards.sticky.map((entry) => entry.text)].map(squash);
    for (const text of locked) expect(text).not.toMatch(/%10|350|315|188|\d dk|üç kat|onda bir/iu);
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['amplitude']);
    const gate = concept.data.predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : []));
    expect(gate).toEqual(['life-shrinks-in-proportion']);
    expect(gate).not.toContain(concept.data.misconceptions[0]!.id);
    for (const entry of concept.misconceptions) for (const { text } of stringsIn(entry.data)) expect(text).not.toMatch(/188|315|üç kat|\d dk/iu);
  });

  it('çekirdeğin her cümlesi, kapının açıklamaları ve görev cümleleri ulaşılabilen her durumda doğrudur', () => {
    type Check = (q: Solved) => boolean;
    const sabit: Check = () => true;
    const belowYield: Check = (q) => q.amplitude < q.yield;
    const answer: Check = () => solve(shown).minutes.toFixed(0) === '188';
    // Genliğin %1 azalması ömrü %1'den çok daha fazla uzatır.
    const sensitive: Check = (q) => q.endless || cyclesToFailure(q.material, q.amplitude * 0.99) / cyclesToFailure(q.material, q.amplitude) > 1.1;
    const plateau: Check = () => [1e6, 1e7, 1e9].every((n) => amplitudeAt('steel', n) === 300) && amplitudeAt('steel', 9e5) > 300;
    const never: Check = (q) => q.material !== 'steel' || q.endless === q.amplitude <= q.limit;
    const always: Check = (q) => q.material !== 'aluminium' || (!q.endless && Number.isFinite(q.life) && amplitudeAt('aluminium', 1e9) < amplitudeAt('aluminium', 1e8));
    const half: Check = () => solve(steel(300)).limit / solve(steel(300)).ultimate === 0.5;
    const table: ReadonlyArray<[string, Check]> = [
      ['Bir mil, rahatça taşıdığı bir yükün altında günlerce döner; sonra bir gün birden ikiye ayrılır.', belowYield],
      ['Kaç tur döneceğini ne belirler?', sabit],
      ['Cilalı bir çelik mil dakikada 3000 tur dönüyor.', sabit],
      ['Yüzeyindeki gerilme her turda +350 ile −350 MPa arasında gidip geliyor.', () => start.amplitude === 350],
      ['Çeliğin akma dayanımı 400 MPa, ama mil yaklaşık 54 dk sonra kırılıyor.', () => solve(start).yield === 400 && solve(start).minutes.toFixed(0) === '54'],
      ["Gerilmeyi %10 azaltıp 315 MPa'ya indirirsen mil ne kadar dayanır?", () => shown.amplitude === 315],
      ['İki gerilme de akma dayanımının altında, ama yorulma akmayı beklemez.', () => [start, shown].every((p) => solve(p).amplitude < 400 && !solve(p).endless)],
      ['Gerilme küçülünce çatlak daha yavaş büyür: mil yaklaşık 188 dk dayanır.', answer],
      ['Ömür gerilmeyle orantılı değişmez, ona çok daha duyarlıdır.', sensitive],
      ['Gerilme %10 azalınca mil yaklaşık 188 dk dayanır.', answer],
      ['Ömür gerilmeye çok duyarlıdır.', sensitive],
      ["Bu çelikte gerilme %10 azalınca ömür üç katını aşar: 54 dk'dan 188 dk'ya.", answer],
      ['Yüklü bir mil dönerken yüzeyindeki her nokta bir çekilir, bir basılır.', sabit],
      ['Gerilmenin sıfırın iki yanındaki bu gidiş gelişine çevrim, vardığı en büyük değere gerilme genliği (σ_a) denir; şu an {amplitude}.', sabit],
      ['Gerilme akma dayanımının altında olsa bile yeterince yinelenirse yüzeyde küçük bir çatlak başlatabilir.', belowYield],
      ['Çatlak her çevrimde biraz büyür.', sabit],
      ['Kalan kesit yükü taşıyamayınca parça, eğilip haber vermeden birden kopar.', belowYield],
      ['Buna yorulma denir.', sabit],
      ['Diyagramda her genlik bir fitildir: yüksekliği genliği, ucu ömrü (N), yani parça kırılana dek geçen çevrim sayısını gösterir.', sabit],
      ['Uçlar S-N eğrisini (Wöhler eğrisi) çizer; adındaki S gerilmedir.', (q) => q.endless || Math.abs(amplitudeAt(q.material, q.life * 1000) - q.amplitude) < 1e-6],
      ['Ömür genliğe çok duyarlıdır.', sensitive],
      ['Bu yüzden diyagramın çevrim ekseni logaritmiktir: her eşit adımda çevrim sayısı 10 katına çıkar.', sabit],
      ['Alttaki şerit aynı ömürleri doğrusal ölçekte gösterir.', sabit],
      ['Çelikte eğri yaklaşık bir milyon çevrimde yatar.', plateau],
      ['Bu düzlüğün gerilmesi dayanma sınırıdır (σ_D): genlik onu aşmazsa fitil bitmez.', never],
      ['Cilalı, sıradan bir çelikte σ_D, çekme dayanımının yarısı dolayındadır.', half],
      ['Alüminyumun eğrisinde düzlük yoktur.', always],
      ['Genlik küçüldükçe fitil uzar, ama hepsi biter.', (q) => q.material !== 'aluminium' || cyclesToFailure('aluminium', q.amplitude * 0.99) > cyclesToFailure('aluminium', q.amplitude)],
      ['Alüminyum parça bu yüzden belli bir ömür için tasarlanır.', always],
      ['Eğri ortanca ömrü verir: aynı genlikteki iki parçanın ömrü birbirinin birkaç katı olabilir.', sabit],
      ['Pürüz ve çentik ömrü kısaltır.', sabit],
      ['Bu sayfadaki çelik (σ_D = 300 MPa) için, yalnızca genlik dayanma sınırından büyükken geçerlidir.', (q) => q.material !== 'steel' || q.endless || Math.abs(byHand(q.amplitude) / (q.life * 1000) - 1) < 1e-3],
      ['Akma dayanımının altındaki gerilme de yeterince yinelenirse kırabilir: çatlak sessizce büyür, parça birden kopar.', belowYield],
      ['S-N eğrisinin çevrim ekseni logaritmiktir: her eşit adımda çevrim sayısı 10 katına çıkar.', sabit],
      ['Genlik dayanma sınırını aşmazsa çelik yorulmayla kırılmaz.', never],
      ['Alüminyumda böyle bir sınır yoktur.', always],
      ['Cilalı, sıradan bir çelikte dayanma sınırı, çekme dayanımının yarısı dolayındadır.', half],
      ['Akma dayanımının altında çalışan bir mil neden birden kırılabilir?', belowYield],
      ['Kendi kelimelerinle yaz.', sabit],
      ["Çelikte, fitili bitmeyen en az 280 MPa'lık bir genlik bul.", (q) => !holds(q, endless) || (q.material === 'steel' && q.endless && q.amplitude >= 280)],
      ['σ_a ≥ 280 MPa, fitil bitmez', (q) => !holds(q, endless) || (q.endless && q.amplitude >= 280)],
      ['Fitilin ucu eğriyi izler.', sabit],
      ['Çeliğin eğrisi hangi yükseklikte yatıyor?', plateau],
      ['Genliği oraya getir.', () => holds(steel(300), endless)],
      ['Genlik dayanma sınırını aşmıyor.', (q) => !holds(q, endless) || q.amplitude <= q.limit],
      ['Fitil sağ kenardan çıkıyor: bu mil yorulmayla kırılmaz.', (q) => !holds(q, endless) || q.endless],
      ['Alüminyum parçayı en az 100 milyon çevrim dayandır.', (q) => !holds(q, hundred) || (q.material === 'aluminium' && q.life * 1000 >= 1e8)],
      ['Alüminyum, N ≥ 100 milyon', (q) => !holds(q, hundred) || q.life * 1000 >= 1e8],
      ['Alüminyumun eğrisi hep iner: genlik küçüldükçe fitil uzar.', always],
      ["100 milyon, çevrim ekseninde 10⁸'dir.", () => 100 * 1e6 === 10 ** 8],
      ['Bu genlik çeliğin dayanma sınırının yarısından küçük.', (q) => !holds(q, hundred) || q.amplitude < 150],
      ['Yine de fitilin bir sonu var.', (q) => !holds(q, hundred) || !q.endless],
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
    // Çelikte 200-390, alüminyumda 95-220 MPa.
    expect(states).toHaveLength(191 + 126);
    const wrong = states.flatMap((state) => table.filter(([, check]) => !check(solve(state))).map(([sentence]) => `${sentence} ${JSON.stringify(state)}`));
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  it('görevler: koşul tabloyla aynı, çok çözüm var; açılış, gösteri sonu, malzeme değişimi ve hazır ayar tamamlamaz', () => {
    const mismatched = states.filter((state) => {
      const life = /^(\d+(?:,\d)?) milyon/.exec(row(state, 'life'));
      const millions = life ? Number(life[1]!.replace(',', '.')) : 0;
      return (
        holds(state, endless) !== (row(state, 'life') === 'bitmez' && Number.parseInt(row(state, 'amplitude'), 10) >= 280) ||
        holds(state, hundred) !== (state.material === 'aluminium' && millions >= 100)
      );
    });
    expect(mismatched).toEqual([]);
    const solving = (challenge: Challenge) => states.filter((state) => holds(state, challenge));
    expect(solving(endless)).toEqual(Array.from({ length: 21 }, (_, i) => steel(280 + i)));
    expect(solving(hundred)).toEqual(Array.from({ length: 16 }, (_, i) => ({ material: 'aluminium', amplitude: 95 + i })));
    for (const state of states)
      for (const challenge of config.challenges) {
        for (const preset of config.presets) expect(holds(sim.normalize(preset.values, { ...state }) as unknown as State, challenge), preset.id).toBe(false);
        // Yalnızca malzemeyi değiştirmek hiçbir genlikten görev tamamlamaz.
        const other = sim.normalize({ material: state.material === 'steel' ? 'aluminium' : 'steel' }, { ...state }) as unknown as State;
        expect(holds(other, challenge), JSON.stringify(state)).toBe(false);
      }
    for (const state of [start, shown]) for (const challenge of config.challenges) expect(holds(state, challenge)).toBe(false);
  });

  it('hazır ayarların durumu ve açıklaması modelden; genlik akmanın altında', () => {
    const texts = config.presets.map((preset) => {
      const p = preset.values as unknown as State;
      const q = solve(p);
      expect(sim.normalize(preset.values, { ...shown })).toEqual(preset.values);
      expect(q.amplitude).toBeLessThan(q.yield);
      return [preset.id, preset.label, p, squash(preset.description!), q] as const;
    });
    const [heavy, light, alloy] = texts as [(typeof texts)[0], (typeof texts)[0], (typeof texts)[0]];
    expect(texts.map(([id, label, p]) => [id, label, p])).toEqual([
      ['agir', 'Çelik, ağır yük', steel(390)], ['hafif', 'Çelik, hafif yük', steel(250)], ['aluminyum', 'Alüminyum, hafif yük', { material: 'aluminium', amplitude: 140 }],
    ]);
    const cycles = (q: Solved) => squash(lifeText(q.life * 1000));
    expect(heavy[3]).toBe(`Genlik 390 MPa, akmanın hemen altında: fitil ${cycles(heavy[4])}de biter, 3000 d/dk'da ${squash(timeText(heavy[4].minutes))} sürer.`);
    expect(cycles(heavy[4])).toBe('46 bin çevrim');
    expect(light[3]).toBe('Genlik 250 MPa, dayanma sınırının altında: fitil bitmez.');
    expect(light[4]).toMatchObject({ endless: true, limit: 300 });
    expect(alloy[3]).toBe(`Genlik 140 MPa: çelikte fitil bitmezdi, alüminyumda ${cycles(alloy[4])}de biter.`);
    expect(cyclesToFailure('steel', 140)).toBe(Infinity);
  });

  it('quiz maddeleri modelden: doğru seçenekler, harfleri ve açıklamaları', () => {
    const quiz = concept.cards.quiz.map((item) => {
      if (item.type !== 'choice') throw new Error(`${item.id} seçmeli olmalı`);
      return { ...item, labels: item.options.map(({ label }) => squash(label)), right: squash(item.options.find((option) => option.id === item.correct)!.label), why: squash(item.explanation), ask: squash(item.prompt) };
    });
    const [q1, q2, q3] = quiz as [(typeof quiz)[0], (typeof quiz)[0], (typeof quiz)[0]];
    expect(quiz.map((item) => item.correct)).toEqual(['b', 'a', 'c']);
    expect(q1.ask).toMatch(/^Akma dayanımının altında çalışan/);
    // 1: akmanın altında aks yük altında esner, yük kalkınca geri döner; olmayan, kalıcı eğilme ve uzamadır.
    expect(q1.labels).toEqual(['Kalıcı eğilme aramak', 'Yüzeyde çatlak aramak', 'Kalıcı uzama aramak']);
    expect(q1.why).toBe('Gerilme akmanın altındaysa yük kalkınca aks eski biçimine döner. Büyüyen yalnızca yüzeydeki çatlaktır.');
    // 2: aynı genlik çeliğin sınırının altındadır; alüminyumun ömrü 10 milyondan çok uzundur, ama sonludur.
    const alloy = 5e8 * (97 / 90) ** 12.42;
    expect(q2.ask).toContain('90 MPa genlikle 10 milyon tur döndü');
    expect([cyclesToFailure('steel', 90), cyclesToFailure('aluminium', 90) / alloy]).toEqual([Infinity, expect.closeTo(1, 3)]);
    expect([q2.right, q2.labels.includes('İkisi de')]).toEqual(['Yalnızca çelik mil', true]);
    expect(q2.why).toContain(`o mil yaklaşık ${comma(alloy / 1e9, 1)} milyar çevrimde kırılır`);
    // 3: on kat ömür için genliğin oranı. Üç pay da 500 bini geçer; soru en az indirimi, yani yeten en büyük payı ister.
    const [short, long] = [5e4, 5e5].map((n) => amplitudeAt('steel', n)) as [number, number];
    const share = { a: 0.1, b: 0.5, c: 0.8 } as const;
    expect(q3.labels).toEqual(['Onda birine', 'Yarısına', 'Beşte dördüne']);
    const ids = Object.keys(share) as (keyof typeof share)[];
    const closest = ids.reduce((best, id) => (Math.abs(share[id] - long / short) < Math.abs(share[best] - long / short) ? id : best));
    const enough = ids.filter((id) => cyclesToFailure('steel', share[id] * short) >= 5e5);
    expect(enough).toEqual(['a', 'b', 'c']);
    expect([closest, enough.reduce((best, id) => (share[id] > share[best] ? id : best))]).toEqual([q3.correct, q3.correct]);
    expect(q3.ask).toBe('50 bin çevrimde kırılan bir çelik parça 500 bin çevrim dayansın isteniyor. Genliği yaklaşık kaçta kaçına indirmek yeter?');
    expect(cyclesToFailure('steel', short / 2)).toBe(Infinity);
    expect(q3.why).toBe(`Çeliğin eğrisi bu ömürlerde ${short.toFixed(0)} ve ${long.toFixed(0)} MPa yüksekliğindedir: oran ${comma(long / short, 2)}. Yarı genlikte parça hiç kırılmaz; bu kadarı gerekmez.`);
    for (const item of quiz) {
      const longest = Math.max(...item.labels.filter((label) => label !== item.right).map((label) => label.length));
      expect(item.right.length, item.id).toBeLessThanOrEqual(longest + 2);
      for (const text of [...body, ...concept.cards.sticky.map((entry) => entry.text), ...concept.misconceptions.flatMap((entry) => stringsIn(entry.data).map(({ text }) => text))]) expect(squash(text)).not.toContain(item.right);
    }
    expect(quiz.map((item) => item.misconception?.id)).toEqual(concept.data.misconceptions.map((entry) => entry.id));
  });

  it('formüller, türetim ve çözümlü örnek elle hesapla ve modelle tutar', () => {
    const { formulas, derivation, worked, assumptions } = concept.data;
    expect(formulas.map(({ id, latex, depth }) => [id, latex, depth])).toEqual([
      ['egik', 'N = 10^6 \\left(\\frac{\\sigma_D}{\\sigma_a}\\right)^{11{,}75}', false],
      ['aluminyum', 'N = 5 \\cdot 10^8 \\left(\\frac{97\\ \\text{MPa}}{\\sigma_a}\\right)^{12{,}42}', true],
      ['miner', '\\frac{n_1}{N_1} + \\frac{n_2}{N_2} + \\dots = 1', true],
    ]);
    // Yazılan üslerle elle: 300/350 = 0,857 ve 97/140 = 0,693.
    expect(byHand(350) / cyclesToFailure('steel', 350)).toBeCloseTo(1, 3);
    expect((5e8 * (97 / 140) ** 12.42) / cyclesToFailure('aluminium', 140)).toBeCloseTo(1, 3);
    expect(squash(formulas[1]!.note!)).toContain('eğrinin 500 milyon çevrimdeki yüksekliğidir');
    expect(amplitudeAt('aluminium', 5e8)).toBeCloseTo(97, 9);
    const k = Math.log10(1e6 / 1e3) / Math.log10(540 / 300);
    expect(k).toBeCloseTo(11.75, 2);
    expect(derivation[2]!.latex).toBe(`k = \\frac{\\log(10^6/10^3)}{\\log(540/300)} = \\frac{3}{${Math.log10(1.8).toFixed(4).replace('.', '{,}')}} \\approx 11{,}75`);
    expect(squash(derivation[1]!.text)).toBe(`Çekme dayanımı 600 MPa olan cilalı çelikte bu iki yükseklik ${0.9 * 600} ve ${0.5 * 600} MPa'dır.`);
    expect(squash(derivation[3]!.text)).toContain(`Genlik beşte bir artarsa ömür 1,2 üzeri 11,75, yani yaklaşık ${comma(1.2 ** 11.75, 1)} kat kısalır.`);
    expect(cyclesToFailure('steel', 310) / cyclesToFailure('steel', 372)).toBeCloseTo(1.2 ** 11.75, 1);
    // Varsayımların sayıları: bin çevrimde σ_ç'nin onda dokuzu, çelikte bir milyonda yarısı.
    for (const material of ['steel', 'aluminium'] as const) expect(cyclesToFailure(material, 0.9 * solve({ material, amplitude: 200 }).ultimate)).toBeCloseTo(1000, 6);
    expect(amplitudeAt('steel', 1e6)).toBe(solve(start).ultimate / 2);
    expect(assumptions.map(squash)).toEqual(expect.arrayContaining([
      'Eğik bölüm bir üs yasasıdır ve bin çevrimde çekme dayanımının onda dokuzundan geçer',
      'Çeliğin eğrisi bir milyon çevrimde yatar ve düzlük hiç bitmez; dayanma sınırı çekme dayanımının yarısıdır (çok dayanımlı çeliklerde oran daha küçüktür)',
    ]));
    expect(squash(derivation[2]!.text)).toBe("Genlik 540 MPa'dan 300 MPa'ya inerken ömür bin çevrimden bir milyona çıkar.");

    // Miner: 370 MPa'da 40 bin çevrim, sonra 320 MPa.
    const [n1, n2] = [byHand(370), byHand(320)];
    const used = 40_000 / n1;
    const left = (1 - used) * n2;
    expect(squash(worked.intro)).toContain('370 MPa genlikle 40 bin çevrim döndü. Sonra yük azaltıldı, genlik 320 MPa oldu');
    expect([Math.round(n1 / 1000), Math.round(n2 / 1000), Number(used.toFixed(2)), Math.round(left / 1000)]).toEqual([85, 468, 0.47, 248]);
    expect(worked.steps.map(({ latex }) => latex)).toEqual([
      'N_1 = 10^6 \\left(\\tfrac{300}{370}\\right)^{11{,}75} \\approx 85\\,000',
      '\\frac{n_1}{N_1} = \\frac{40\\,000}{85\\,000} \\approx 0{,}47',
      'N_2 = 10^6 \\left(\\tfrac{300}{320}\\right)^{11{,}75} \\approx 468\\,000',
      'n_2 \\approx 0{,}53 \\cdot 468\\,000 \\approx 248\\,000',
    ]);
    expect(squash(worked.steps[1]!.text)).toContain(`Fitilin %${Math.round(100 * used)}'si yandı, %${Math.round(100 * (1 - used))}'ü duruyor`);
    expect(squash(worked.steps[3]!.text)).toContain(`3000 d/dk'da yaklaşık ${Math.round(left / 3000)} dk eder`);
    for (const [amplitude, cycles] of [[370, n1], [320, n2]] as const) expect(cyclesToFailure('steel', amplitude) / cycles).toBeCloseTo(1, 2);
  });

  it('"Sıra sende" cevapları elle hesapla tutar: 330 MPa\'da 326 bin çevrim, 109 dk', () => {
    const { prompt, given, fields } = concept.data.worked.faded;
    expect(given).toEqual(steel(330));
    expect(squash(prompt)).toBe('Aynı çelikten bir mil 330 MPa genlikle dönüyor, hızı 3000 d/dk. Ömrünü ve ne kadar sürede kırılacağını bul.');
    const cycles = byHand(330);
    expect([Math.round(cycles / 1000), Math.round(cycles / 3000)]).toEqual([326, 109]);
    const solved = sim.solve({ ...given });
    expect(fields.map((field) => [field.id, field.unit, squash(formatById(sim, solved, quantityOf(field)))])).toEqual([
      ['omur', 'bin çevrim', '326 bin çevrim'], ['sure', 'dk', '109 dk'],
    ]);
  });

  it('tekrar kartlarının cevapları tam metinleriyle; içlerindeki sayı tanımdan', () => {
    expect(concept.cards.flashcards.map(({ front, back }) => [squash(front), squash(back)])).toEqual([
      ['Gerilme genliği (σ_a) nedir?', `En büyük gerilme ile en küçük gerilme arasındaki farkın yarısı. Gerilme +200 ile −200 MPa arasında gidip geliyorsa genlik ${(200 - -200) / 2} MPa'dır.`],
      ['Dayanma sınırı (σ_D) nedir?', 'Çelikte S-N eğrisinin yattığı gerilme. Genlik onu aşmazsa cilalı parça yorulmayla kırılmaz.'],
      ['S-N eğrisinin çevrim ekseni neden logaritmiktir?', 'Ömür genliğe çok duyarlıdır: genlikteki küçük bir değişme ömrü kat kat değiştirir. On binlerle milyarlar ancak logaritmik eksene birlikte sığar.'],
      ['Alüminyum parça neden belli bir ömür için tasarlanır?', 'Alüminyumun S-N eğrisinde düzlük yoktur: genlik ne kadar küçük olursa olsun ömrün bir sonu vardır.'],
    ]);
  });

  it('yanılgı kartları modelin söylediğini söyler: çelikte düzlük var, alüminyumda yok; ömür orantılı değil', () => {
    const says = Object.fromEntries(concept.misconceptions.map(({ id, data }) => [id, [data.whyWrong, data.correct].map(squash)]));
    // Yorulma yalnızca akmanın altında olmaz (ataş kartı): kartın hükmü koşuluyla yazılır.
    expect(says['fatigue-gives-warning']![0]).toBe('Bir parçanın eğilip öyle kalması için gerilmenin akma dayanımını aşması gerekir. Akmanın altında çalışan parçada gerilme bu değere varmaz: parça biçimini korur, yalnızca çatlağın ucundaki küçük bölge zorlanır.');
    expect(says['every-metal-has-endurance-limit']![0]).toBe('S-N eğrisi çelikte yatar, alüminyumda ise inmeyi sürdürür. Küçük gerilme alüminyumun ömrünü uzatır, sonsuz yapmaz.');
    expect([amplitudeAt('steel', 1e9) === amplitudeAt('steel', 1e7), amplitudeAt('aluminium', 1e9) < amplitudeAt('aluminium', 1e7)]).toEqual([true, true]);
    expect(says['life-shrinks-in-proportion']![0]).toBe('S-N eğrisinin eğik bölümü bir doğru orantı değil, üssü büyük bir üs yasasıdır. Genlikteki küçük bir değişme ömrü kat kat değiştirir.');
    // "Yükte küçük görünen bir fazlalık ömrün büyük bölümünü götürebilir": %10 fazlası yarıdan çoğunu.
    expect(says['life-shrinks-in-proportion']![1]).toContain('yükte küçük görünen bir fazlalık, hesaplanan ömrün büyük bölümünü götürebilir');
    expect(cyclesToFailure('steel', 352) / cyclesToFailure('steel', 320)).toBeLessThan(0.5);
  });

  it('gerçek dünya kartları: hükümler, açılan kartlar ve gösterilen hazır ayar', () => {
    const { applications } = concept.data;
    expect(applications.map(({ id, verdict }) => [id, verdict])).toEqual([['vagon', 'genuine'], ['ucak', 'partial'], ['istiridye', 'genuine'], ['atas', 'partial']]);
    expect(config.challenges.map(({ unlocks }) => unlocks)).toEqual(['vagon', 'ucak']);
    expect(applications.filter(({ preset }) => preset).map(({ id, preset }) => [id, preset])).toEqual([['ucak', 'aluminyum']]);
    // Kısmi hükümlü kartlar modelin neyi anlatmadığını söyler.
    const text = Object.fromEntries(applications.map(({ id, description }) => [id, squash(description)]));
    expect(text.ucak).toContain('sayılar bu sayfanın eğrisinden okunmaz');
    expect(text.atas).toContain('Bu sayfanın eğrisi akmanın altını ve bin çevrimin üstünü anlatır');
    for (const state of states) expect(solve(state).amplitude < solve(state).yield && solve(state).life > 1).toBe(true);
  });
});
