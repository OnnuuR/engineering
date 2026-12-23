import { describe, expect, it } from 'vitest';
import { readoutRows } from '@/components/sims/freevib/text';
import { displacement, staticDeflection } from '@/lib/physics/freevib';
import { evaluateConditions } from '@/lib/sim/conditions';
import { FIRST_AMPLITUDE } from '@/lib/sim/freevib.sim';
import { getSim } from '@/lib/sim/registry';
import type { SimParams } from '@/lib/sim/types';
import { loadConcepts, stringsIn } from '../support/content';
import { comma, gridOf } from '../support/page';

/**
 * Doğal Frekans sayfasına özgü iddialar: çekirdek cümleleri, kapı, görevler, hazır ayarlar, quiz, çözümlü örnek ve
 * Derinleş'in sayıları, ulaşılabilen bütün durumların modeline karşı. Beklenen değerler burada elle yazılmış
 * formüllerden gelir. Ortak kurallar `content.test.ts`tedir.
 */
const concept = loadConcepts().find((entry) => entry.data.canonical_id === 'me.vibrations.free.natural-frequency')!;
const config = concept.data.sim!;
const sim = getSim(config.component);
const squash = (text: string) => text.replace(/\s+/g, ' ').trim();
const sentencesOf = (text: string) => squash(text.replaceAll('**', '')).split(/(?<=[.!?])\s+(?=[\p{Lu}\dωk])/u).filter(Boolean);
const near = (a: number, b: number, tolerance = 1e-9) => Math.abs(a - b) <= tolerance * Math.max(1, Math.abs(b));

type State = { a: number; m: number; k: number };
const defaults = sim.normalize(config.defaults) as State;
const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, defaults) as State;
const controls = new Set([...config.primary, ...config.secondary]);
const grid = (id: keyof State): number[] => (controls.has(id) ? gridOf(sim.range(id, defaults)) : [defaults[id]]);
const systems = grid('m').flatMap((m) => grid('k').map((k) => ({ m, k })));
const states: State[] = grid('a').flatMap((a) => systems.map((system) => ({ a, ...system })));

/** Elle: ωₙ [rad/s], fₙ [Hz], δ [mm] */
const W = ({ m, k }: { m: number; k: number }) => Math.sqrt(k / m);
const F = (s: { m: number; k: number }) => W(s) / (2 * Math.PI);
const SAG = ({ m, k }: { m: number; k: number }) => (m * 9.81 * 1000) / k;
const row = (params: SimParams, id: string) => readoutRows(sim.solve(params), false).find((entry) => entry.id === id)!.values.map(squash);

type Challenge = (typeof config.challenges)[number];
const [stiffen, ruler] = config.challenges as [Challenge, Challenge];
const holds = (params: SimParams, challenge: Challenge) => evaluateConditions(challenge.conditions, { ...params, ...sim.solve(params) });

const body = concept.body
  .trim()
  .split(/\n\s*\n/u)
  .map((paragraph) => paragraph.replace(/<Canli id="(\w+)" \/>/gu, '{$1}').replaceAll('**', ''));

describe('Tek Serbestlik Dereceli Sistem ve Doğal Frekans', () => {
  it('çekirdek süresi en çok 420 s', () => {
    expect(concept.time.core.seconds).toBeLessThanOrEqual(420);
  });

  it('çekirdeğin her cümlesi, kapının açıklamaları ve görev cümleleri ulaşılabilen her durumda doğrudur', () => {
    expect(states).toHaveLength(51 * 31 * 21);
    type Check = (s: State) => boolean;
    const always: Check = () => true;
    const speeds = row(shown, 'speed');
    // Kapı: açılıştaki sistemde 20 mm ve 60 mm. Kuvvet k·A, en büyük hız A·ωₙ, geçiş T/4.
    const gate: Check = () =>
      defaults.a === FIRST_AMPLITUDE && shown.a === 3 * FIRST_AMPLITUDE && speeds.join() === '0,20 m/s,0,60 m/s' &&
      near(0.02 * W(shown), 0.2) && near(0.06 * W(shown), 0.6);
    const together: Check = () => row(shown, 'arrival').join() === '0,157 s,0,157 s' && comma(Math.PI / 2 / W(shown), 3) === '0,157';
    const live = (id: 'a' | 'freq' | 'sag', value: (s: State) => string): Check => (s) => sim.quantities[id] !== undefined && squash(formatted(s, id)) === value(s);
    const formatted = (s: State, id: string) => (id === 'a' ? row(s, 'amplitude')[1]! : row(s, id)[0]!);
    const root: Check = (s) => near(F({ ...s, m: 4 * s.m }) / F(s), 0.5) && near(F({ ...s, k: 4 * s.k }) / F(s), 2);
    const restoring: Check = ({ a, m, k }) => {
      // Net kuvvet = yayın gerçek uzaması × k − ağırlık; uzaklıkla orantılı ve denge konumuna doğrudur.
      const net = (x: number) => k * (SAG({ m, k }) / 1000 - x) - m * 9.81;
      return near(net(-a / 1000), (k * a) / 1000, 1e-9) && near(net(a / 1000), (-k * a) / 1000, 1e-9);
    };
    const onlyMk: Check = ({ m, k }) => near(sim.solve({ a: 10, m, k }).period as number, 2 * Math.PI * Math.sqrt(m / k));
    const faster: Check = (s) => F({ ...s, k: s.k + 10 }) > F(s) && F({ ...s, m: s.m + 0.1 }) < F(s);
    const byRuler: Check = (s) => near(Math.sqrt(9810 / SAG(s)) / (2 * Math.PI), F(s)) && near(15.8 / Math.sqrt(SAG(s)), F(s), 0.004);
    const opening = { m: defaults.m, k: defaults.k };
    const table: ReadonlyArray<[string, Check]> = [
      ['Yaya asılı bir kütle, aşağı çekip bırakınca belli bir tempoda iner çıkar.', always],
      ['Bu tempoyu ne belirler: kütle mi, yay mı, yoksa ne kadar çektiğin mi?', always],
      ['Aynı tavana asılı iki özdeş kütle-yay var; sürtünme yok, yaylar doğrusal.', always],
      ['Birini denge konumundan 20 mm, öbürünü 60 mm aşağı çekip aynı anda bırakıyorsun.', gate],
      ['Denge konumundan ilk hangisi geçer?', always],
      ['Yolu öbürünün üçte biri, ama hızı da üçte biridir: en çok 0,20 m/s, öbürü 0,60 m/s.', gate],
      ['Yay onu üç kat büyük kuvvetle çeker, ama yolu da üç kat uzundur.', (s) => gate(s) && restoring({ ...shown }) && near((shown.k * shown.a) / (defaults.k * defaults.a), 3)],
      ['Üç kat uzağa çekilenin hızı da üç katı olur: en çok 0,60 m/s, öbürü 0,20 m/s.', gate],
      ['İkisi de 0,157 s sonra denge konumundan geçer.', together],
      ['Kütlenin yerini tek bir sayı söyler: denge konumundan uzaklığı x, yukarı artı.', always],
      ['Böyle sisteme tek serbestlik dereceli denir.', always],
      ['Çekip bırakınca dışarıdan itilmeden salınır; bu, serbest titreşimdir.', always],
      ['Dengeden en büyük uzaklık genliktir (A; ikinci kütlede şu an {a}).', live('a', ({ a }) => `${a} mm`)],
      ['Bir tam salınımın süresine periyot (T) denir.', always],
      ['Kütleyi dengeye yay döndürür: geri çağıran kuvvet, uzaklıkla orantılıdır (kx).', restoring],
      ['Kütle ise hızlanmaya direnir.', always],
      ['Yay sertleştikçe dönüş çabuklaşır, kütle ağırlaştıkça yavaşlar.', faster],
      ['Saniyedeki salınım sayısı doğal frekanstır (fₙ), şu an {freq}.', live('freq', (s) => `${comma(F(s), 2)} Hz`)],
      ['Bağıntıda karekök vardır: frekansı yarıya indirmek için kütleyi dört katına çıkarmak gerekir.', root],
      ['Asılan kütlenin ağırlığı yayı uzatır; bu uzama statik çökmedir (δ), şu an {sag}.', (s) => Math.abs(Number(formatted(s, 'sag').replace(' mm', '').replace(',', '.')) - SAG(s)) <= 0.0500001],
      ['Ağırlık denge konumunu belirler: orada yay onu tam karşılar, kütle o konumun iki yanında salınır.', restoring],
      ['Statik çökme kütle ile yayın oranını taşır: δ = mg/k.', (s) => near(sim.solve(s).sag as number, SAG(s))],
      ['Bu yüzden ikisini de bilmeden, çökmeyi cetvelle ölçerek doğal frekansı bulursun.', byRuler],
      ['k yay katsayısı, m kütledir.', always],
      ['ωₙ doğal açısal frekanstır (rad/s); fₙ aynı tempoyu saniyedeki salınım sayısıyla söyler (Hz).', (s) => near(sim.solve(s).omega as number, W(s))],
      ['Yay doğrusal, sönüm yok sayılır.', always],
      ['Yaklaşık yazımda δ mm, fₙ Hz cinsindendir; g = 9,81 m/s².', byRuler],
      ['Doğal frekans karekökle değişir: yay 4 kat sertleşirse 2 katına çıkar, kütle 4 katına çıkarsa yarıya iner.', root],
      ['Geri çağıran kuvvet uzaklıkla orantılıdır (kx).', restoring],
      ['Periyodun formülünde yalnızca m ve k vardır: T = 2π√(m/k).', onlyMk],
      ['Cetvel kuralı: fₙ ≈ 15,8/√δ (δ mm).', byRuler],
      ['100 mm statik çökme yaklaşık 1,6 Hz demektir.', () => comma(Math.sqrt(9810 / 100) / (2 * Math.PI), 1) === '1,6' && comma(15.8 / 10, 1) === '1,6'],
      ['Doğal frekansı neden kütle ile yay birlikte belirler?', faster],
      ['Kendi kelimelerinle yaz.', always],
      ["Kütleyi 2,0 kg'ın altına indirmeden doğal frekansı en az 2,00 Hz yap.", always],
      ['m ≥ 2,0 kg ve fₙ ≥ 2,00 Hz', (s) => holds(s, stiffen) === (s.m >= 2 && Number(comma(F(s), 2).replace(',', '.')) >= 2)],
      // Açılıştaki yayı onda bir sertleştirmek frekansı yirmide bir bile artırmaz.
      ['Kütle sabitse frekansı yay artırır, ama kareköküyle: biraz daha sert yay yetmez.', (s) => root(s) && F({ ...s, k: 1.1 * s.k }) / F(s) < 1.05 && !holds({ ...defaults, k: 1.5 * defaults.k }, stiffen)],
      ['Açılışa göre yay en az 1,6 kat sertleşti, frekans en az 1,25 kat arttı: arada karekök var.', (s) => !holds(s, stiffen) || (s.k / opening.k >= 1.6 && F(s) / F(opening) >= 1.25 && root(s))],
      ['Statik çökmeyi 140 mm ile 160 mm arasına getir.', always],
      ['140 mm ≤ δ ≤ 160 mm', (s) => holds(s, ruler) === (SAG(s) >= 139.95 && SAG(s) < 160.05)],
      ['Soldaki cetvele bak: δ = mg/k.', (s) => near(sim.solve(s).sag as number, SAG(s))],
      ['Kütleyi artır ya da yayı yumuşat.', (s) => SAG({ ...s, m: s.m + 0.1 }) > SAG(s) && SAG({ ...s, k: s.k - 10 }) > SAG(s) && SAG(defaults) < 140 && SAG(shown) < 140],
      ['Kütle ve yay ne olursa olsun, çökme bu aralıktaysa doğal frekans 1,25 Hz ile 1,33 Hz arasındadır.', (s) => !holds(s, ruler) || (F(s) >= 1.245 && F(s) < 1.335)],
    ];
    const { predict } = concept.data;
    const core = [
      ...sentencesOf(concept.data.hook), ...sentencesOf(predict.prompt), ...predict.options.flatMap((option) => sentencesOf(option.feedback)),
      ...body.flatMap(sentencesOf),
      ...concept.data.formulas.filter((formula) => !formula.depth).flatMap((formula) => sentencesOf(formula.note ?? '')),
      ...concept.cards.sticky.flatMap((entry) => sentencesOf(entry.text)), ...sentencesOf(concept.cards.selfExplainPrompt),
      ...config.challenges.flatMap((c) => [c.goal, c.short ?? '', c.hint, c.success].flatMap(sentencesOf)),
    ];
    const checks = new Map(table);
    expect(core.filter((sentence) => !checks.has(sentence))).toEqual([]);
    expect([...checks.keys()].filter((sentence) => !core.includes(sentence))).toEqual([]);
    const wrong: string[] = [];
    // Genlik yalnızca kendi satırında geçer: sistemlerin hepsi üç genlikte, genliklerin hepsi açılıştaki sistemde sınanır.
    const sampled = states.filter((s) => [10, 20, 60].includes(s.a) || (s.m === defaults.m && s.k === defaults.k));
    for (const s of sampled) for (const [sentence, check] of table) if (!check(s)) wrong.push(`${JSON.stringify(s)}: ${sentence}`);
    expect(wrong.slice(0, 10)).toEqual([]);
  });

  it('kapının tek doğru seçeneği modelden: 20 mm ve 60 mm çekilenlerin denge konumundan ilk geçişi', () => {
    const { prompt, options } = concept.data.predict;
    expect([defaults, shown]).toEqual([{ a: 20, m: 2, k: 200 }, { a: 60, m: 2, k: 200 }]);
    expect(squash(prompt)).toContain(`Birini denge konumundan ${defaults.a} mm, öbürünü ${shown.a} mm aşağı çekip aynı anda bırakıyorsun.`);
    // Eğrinin kendisinden: ilk işaret değişimi, 0,1 ms adımla.
    const first = ({ a, m, k }: State) => {
      for (let i = 1; ; i++) if (displacement({ m, k }, a, i * 1e-4) >= 0) return i;
    };
    const [few, much] = [first(defaults), first(shown)];
    expect(few * 1e-4).toBeCloseTo(0.157, 3);
    const right = few === much ? 'birlikte' : few < much ? 'az' : 'cok';
    expect(options.map(({ id, label, correct }) => [id, label, correct])).toEqual([
      ['az', 'Az çekilen', right === 'az'], ['cok', 'Çok çekilen', right === 'cok'], ['birlikte', 'İkisi aynı anda', right === 'birlikte'],
    ]);
    expect(right).toBe('birlikte');
  });

  it('kilitli kapının altındaki metin cevabı vermez', () => {
    const locked = [...body, ...concept.data.formulas.filter((entry) => !entry.depth).map((entry) => entry.note ?? ''), ...concept.cards.sticky.map((entry) => entry.text), concept.cards.selfExplainPrompt];
    for (const text of locked) expect(squash(text)).not.toMatch(/aynı anda|birlikte geç|0,157|üç kat|ne kadar çek|çekme miktarı|genli\p{L}* (?:bağlı|değişse|formülde)|uzağa/iu);
    // Canlı değerler: ikinci genlik, doğal frekans, statik çökme. Geçiş anı ve hız canlı yazılmaz.
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['a', 'freq', 'sag']);
    const gated = concept.data.predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : []));
    expect(gated).toEqual(['bigger-pull-longer-swing']);
    expect(gated).not.toContain(concept.data.misconceptions[0]!.id);
    for (const entry of concept.misconceptions.filter(({ id }) => gated.includes(id))) for (const { text } of stringsIn(entry.data)) expect(squash(text)).not.toMatch(/aynı an|birlikte|ikisi/iu);
  });

  it('görevler: açılıştan ve gösteri sonundan dokuz yay ve dört kütle değeriyle; hazır ayar hiçbir durumdan tamamlamaz', () => {
    const along = (id: keyof State, start: State, challenge: Challenge) => grid(id).filter((value) => holds(sim.normalize({ [id]: value }, start), challenge));
    for (const start of [defaults, shown]) {
      expect(along('k', start, stiffen)).toEqual([320, 330, 340, 350, 360, 370, 380, 390, 400]);
      expect(along('m', start, ruler)).toEqual([2.9, 3, 3.1, 3.2]);
      // Genlik hiçbir görevi tamamlamaz; bir görevi bitiren yol öbürünü bitirmez.
      for (const challenge of config.challenges) expect(along('a', start, challenge)).toEqual([]);
      expect([along('m', start, stiffen), along('k', start, ruler)]).toEqual([[], []]);
    }
    // Hedefe ulaşılabilen her kütlede ve her yayda çözüm vardır.
    expect(grid('m').filter((m) => m >= 2 && F({ m, k: 400 }) >= 1.995).every((m) => grid('k').some((k) => holds({ a: 20, m, k }, stiffen)))).toBe(true);
    expect(grid('k').filter((k) => SAG({ m: 4, k }) >= 140).every((k) => grid('m').some((m) => holds({ a: 20, m, k }, ruler)))).toBe(true);
    // Ham koşul ile tablonun yazdığı değer aynı kararı verir.
    const read = (s: State, id: string) => Number(/[\d,]+/.exec(row(s, id)[0]!)![0].replace(',', '.'));
    const mismatched = systems.map((system) => ({ a: 20, ...system })).filter(
      (s) => holds(s, stiffen) !== (s.m >= 2 && read(s, 'freq') >= 2) || holds(s, ruler) !== (read(s, 'sag') >= 140 && read(s, 'sag') <= 160),
    );
    expect(mismatched).toEqual([]);
    for (const a of grid('a')) for (const preset of config.presets) for (const challenge of config.challenges) expect(holds(sim.normalize(preset.values, { a, m: 2, k: 200 }), challenge), preset.id).toBe(false);
  });

  it('hazır ayarlar: adı, durumu ve açıklaması modelden, genliğe dokunmaz', () => {
    expect(config.presets.map(({ id, values }) => [id, values])).toEqual([
      ['hafif', { m: 1, k: 400 }], ['agir-sert', { m: 4, k: 400 }], ['yumusak', { m: 4, k: 200 }],
    ]);
    // Düğmeye her durumdan basılır: adı ve açıklaması varılan durumu söyler, "dört katı" gibi bir değişimi değil.
    for (const { label, description, values } of config.presets) {
      const at = values as { m: number; k: number };
      expect(label).toBe(`${at.m === 1 ? 'Hafif' : 'Ağır'}, ${at.k === 400 ? 'sert' : 'yumuşak'}`);
      expect(squash(description!)).toBe(`${at.m} kg ve ${at.k} N/m: doğal frekans ${comma(F(at), 2)} Hz, statik çökme ${row({ a: 20, ...at }, 'sag')[0]}.`);
    }
    // İlk ikisinin arasında yalnızca kütle değişir: dört kat kütle, yarı frekans.
    const [light, heavy] = config.presets.map((preset) => preset.values) as [{ m: number; k: number }, { m: number; k: number }];
    expect([heavy.k, heavy.m / light.m]).toEqual([light.k, 4]);
    expect(F(heavy) / F(light)).toBeCloseTo(0.5, 12);
    expect(sim.normalize(config.presets[0]!.values, { a: 37, m: 3, k: 300 })).toEqual({ a: 37, m: 1, k: 400 });
  });

  it('quiz: doğru seçenekler ve sayılar modelden; seçenekler benzer uzunlukta, cevap metinde aynen yazmaz', () => {
    const quiz = concept.cards.quiz.map((item) => {
      if (item.type !== 'choice') throw new Error(`${item.id} seçmeli olmalı`);
      return { ...item, labels: item.options.map((option) => squash(option.label)), right: squash(item.options.find((option) => option.id === item.correct)!.label), why: squash(item.explanation), ask: squash(item.prompt) };
    });
    const [q1, q2, q3] = quiz as [(typeof quiz)[0], (typeof quiz)[0], (typeof quiz)[0]];
    // q1: genlik 40 mm'den 10 mm'ye; periyot aynı, en büyük hız genlikle birlikte dörtte bire.
    expect(q1.ask).toContain("genliği bir dakikada 40 mm'den 10 mm'ye iniyor");
    const [big, small] = [40, 10].map((a) => sim.solve({ a, m: 2, k: 200 }) as Record<string, number>) as [Record<string, number>, Record<string, number>];
    expect(small.period).toBe(big.period);
    expect(small.speed2! / big.speed2!).toBeCloseTo(1 / 4, 12);
    expect(q1.labels).toEqual(['Dörtte birine iner', 'Değişmeden kalır', 'Yarısına iner']);
    expect(q1.right).toBe('Değişmeden kalır');
    expect(q1.why).toBe("Periyot 2π√(m/k)'dir; genlik formülde yoktur. Yolla birlikte hız da dörtte birine iner.");
    // q2: iki kat kütle; yanılgının cevabı (yarısı) seçeneklerdedir.
    const base = Number(/doğal frekansı (\d+) Hz/u.exec(q2.ask)![1]);
    const doubled = base * (F({ m: 2, k: 200 }) / F({ m: 1, k: 200 }));
    expect(q2.labels).toEqual([`${base} Hz`, `${base / 2} Hz`, `${comma(doubled, 1)} Hz`]);
    expect(q2.right).toBe(`${comma(doubled, 1)} Hz`);
    expect(q2.why).toBe(`Karekökle azalır: ${base}/√2 = ${comma(doubled, 1)}. ${base / 2} Hz'e inmesi için kütlenin dört katına çıkması gerekirdi.`);
    // q3: yatay rayda ağırlık yay doğrultusunda etkimez; frekansı yalnızca k ve m verir.
    expect(q3.labels).toEqual(['Aynı kalır', 'Azalır', 'Yükselir']);
    expect(q3.right).toBe('Aynı kalır');
    expect(q3.why).toBe('Ağırlık yalnızca denge konumunu kaydırıyordu; k ile m, dolayısıyla √(k/m) değişmedi.');
    const core = [...body, ...concept.cards.sticky.map((entry) => entry.text)].map((text) => squash(text).toLocaleLowerCase('tr'));
    for (const item of quiz) {
      const longest = Math.max(...item.labels.filter((label) => label !== item.right).map((label) => label.length));
      expect(item.right.length, item.id).toBeLessThanOrEqual(longest + 2);
      for (const text of core) expect(text, item.id).not.toContain(item.right.toLocaleLowerCase('tr'));
    }
    expect(new Set(quiz.map((item) => item.correct)).size).toBe(3);
    expect(quiz.map((item) => item.misconception?.id).sort()).toEqual(concept.data.misconceptions.map((entry) => entry.id).sort());
  });

  it('çözümlü örnek ve "Sıra sende" elle hesapla tutar', () => {
    const { worked } = concept.data;
    // 16 mm salınımın genliği değil, durgun haldeki statik çökmedir: k = mg/δ yalnızca o zaman geçerlidir.
    const [m, sag] = [Number(/Kütlesi (\d+) kg/u.exec(squash(worked.intro))![1]), Number(/Yaylar (\d+) mm uzadığında fan dengede ve durgun\./u.exec(squash(worked.intro))![1])];
    const k = (m * 9.81) / (sag / 1000);
    const steps = worked.steps.map((step) => squash(step.text));
    expect(steps[0]).toBe(`k = ${m} kg × 9,81 m/s² / 0,0${sag} m = ${Math.round(k)} N/m`);
    expect(steps[1]).toBe(`ωₙ = √(${Math.round(k)}/${m}) = ${comma(Math.sqrt(k / m), 2)} rad/s`);
    // Öğrenci yazılı ara değerlerle de aynı sonuca varır.
    const [omega, f] = [Number(Math.sqrt(Math.round(k) / m).toFixed(2)), Number((Math.sqrt(k / m) / (2 * Math.PI)).toFixed(2))];
    expect((omega / (2 * Math.PI)).toFixed(2)).toBe(f.toFixed(2));
    expect(steps[2]).toBe(`fₙ = ${comma(omega, 2)}/2π = ${comma(f, 2)} Hz; T = 1/${comma(f, 2)} = ${comma(1 / f, 3)} s`);
    expect(steps[3]).toContain(`15,8/√${sag} = ${comma(15.8 / Math.sqrt(sag), 2)} Hz.`);
    const given = worked.faded.given as State;
    expect(squash(worked.faded.prompt)).toContain(`Yay katsayısı ${given.k} N/m olan bir yaya ${comma(given.m, 1)} kg'lık bir kütle asılı. Kütleyi denge konumundan ${given.a} mm çekip`);
    const answers = sim.solve(given) as Record<string, number>;
    expect(worked.faded.fields.map((field) => answers[field.quantity!]!.toFixed(3))).toEqual([F(given).toFixed(3), ((given.a / 1000) * W(given)).toFixed(3)]);
  });

  it('Derinleş ve yanılgı kartlarının sayıları: sarkaç, yay kütlesi, cetvel katsayısı, 1 Hz\'lik çökme, Ay, %29', () => {
    const { breaks, derivation, applications, formulas } = concept.data;
    // Sarkaç: T/T₀ = 1/agm(1, cos θ₀/2)
    const longer = (degrees: number) => {
      let [a, b] = [1, Math.cos((degrees * Math.PI) / 360)];
      for (let i = 0; i < 20; i++) [a, b] = [(a + b) / 2, Math.sqrt(a * b)];
      return 100 / a - 100;
    };
    expect(squash(breaks[0]!.why)).toContain(`küçük salınıma göre 30°'den bırakılınca %${comma(longer(30), 1)}, 90°'den bırakılınca %${longer(90).toFixed(0)}.`);
    expect(squash(breaks[1]!.why)).toBe(`Yayın kütlesinin yaklaşık üçte biri m'ye eklenir. Yayın kütlesi m'nin %10'u ise doğal frekans %${comma(100 * (1 - 1 / Math.sqrt(1 + 0.1 / 3)), 1)} düşer.`);
    const factor = comma(Math.sqrt(9810) / (2 * Math.PI), 1);
    expect(squash(derivation[3]!.text!)).toContain(`g = 9810 mm/s² yazılınca √9810/2π ≈ ${factor} katsayısı çıkar.`);
    expect(formulas[1]!.latex).toContain(`{${factor.replace(',', '{,}')}}`);
    const car = squash(applications.find((entry) => entry.id === 'otomobil')!.description);
    const sag = Number(/(\d+) mm'lik statik çökme 1 Hz demektir/u.exec(car)![1]);
    expect(Math.sqrt(9810 / sag) / (2 * Math.PI)).toBeCloseTo(1, 2);
    // Ay: g = 1,62 m/s². Çökme g ile orantılıdır; oranlarının kökü, yani frekans, aynı kalır.
    const gravity = concept.misconceptions.find(({ id }) => id === 'gravity-sets-the-tempo')!;
    expect(squash(gravity.data.correct)).toContain("Ay'da statik çökme yaklaşık altıda bire iner, ama g de o oranda küçüktür: frekans değişmez.");
    expect(Math.round(staticDeflection({ m: 2, k: 200 }) / staticDeflection({ m: 2, k: 200 }, 1.62))).toBe(6);
    expect(Math.sqrt(1.62 / staticDeflection({ m: 2, k: 200 }, 1.62))).toBeCloseTo(W({ m: 2, k: 200 }), 12);
    const mass = concept.misconceptions.find(({ id }) => id === 'double-mass-halves-frequency')!;
    expect(squash(mass.data.correct)).toContain(`İki kat kütlede yaklaşık %${(100 * (1 - Math.SQRT1_2)).toFixed(0)} düşer; yarıya inmesi için dört kat kütle gerekir.`);
  });
});
