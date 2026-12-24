import { describe, expect, it } from 'vitest';
import { readoutRows } from '@/components/sims/workenergy/text';
import { evaluateConditions } from '@/lib/sim/conditions';
import type { SimParams } from '@/lib/sim/types';
import { stringsIn } from '../support/content';
import { comma, conceptOf, gridOf, simOf, squash } from '../support/page';

/**
 * İş-Enerji İlkesi sayfasına özgü iddialar: çekirdek cümleleri, kapı, görevler, hazır ayarlar, quiz, tekrar kartları,
 * çözümlü örnek ve gerçek dünya kartlarının sayıları. Beklenen değerler burada elle yazılmış formüllerden gelir. Bütün
 * sayfaların ortak kuralları `content.test.ts`tedir.
 */
const concept = conceptOf('me.dynamics.work-energy.work-energy-principle');
const config = concept.data.sim!;
const sim = simOf(concept);
const sentencesOf = (text: string) => squash(text).split(/(?<=[.!?])\s+(?=[\p{Lu}\dxμ])/u).filter(Boolean);

interface State { x: number; v: number; mu: number }
type Id = keyof State;
const G = 9.81;
const MASS = 1200;
/** Fiziğin elle yazılmış karşılığı; km/h, m, kJ */
const kj = (kmh: number) => (0.5 * MASS * (kmh / 3.6) ** 2) / 1000;
const pull = (mu: number) => (mu * MASS * G) / 1000;
const stopOf = (kmh: number, mu: number) => (kmh / 3.6) ** 2 / (2 * mu * G);
const speedAt = (kmh: number, mu: number, x: number) => (x >= stopOf(kmh, mu) ? 0 : 3.6 * Math.sqrt((kmh / 3.6) ** 2 - 2 * mu * G * x));

const controls = [...config.primary, ...config.secondary];
const defaults = sim.normalize(config.defaults) as unknown as State;
const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, { ...defaults }) as unknown as State;
const grid = (id: Id): number[] => (controls.includes(id) ? gridOf(sim.range(id, { ...defaults })) : [defaults[id]]);
/** Yolun cümle taramasındaki değerleri: baş, durma yollarının çevresi ve son */
const ROADS = controls.includes('x') ? [0, 0.1, 1, 2.5, 5, 7.5, 10, 10.9, 12.3, 15, 17.5, 20, 24.6, 30, 40, 50, 60, 70, 79.6, 80] : [defaults.x];
const states: State[] = grid('v').flatMap((v) => grid('mu').flatMap((mu) => ROADS.map((x) => ({ x, v, mu }))));
const solve = (params: SimParams | State) => sim.solve({ ...params });
const cells = (params: SimParams | State, id: string): [string, string] => {
  const row = readoutRows(solve(params), false).find((entry) => entry.id === id)!;
  return [squash(row.upper), squash(row.lower)];
};
const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;

type Challenge = (typeof config.challenges)[number];
const [halfTask, squareTask] = config.challenges as [Challenge, Challenge];
const holds = (params: SimParams | State, challenge: Challenge) => evaluateConditions(challenge.conditions, { ...params, ...solve(params) });

const body = concept.body
  .trim()
  .split(/\n\s*\n/u)
  .map((paragraph) => paragraph.replace(/<Canli id="(\w+)" \/>/gu, '{$1}').replaceAll('**', ''));
const cardText = (id: string) => stringsIn(concept.misconceptions.find((entry) => entry.id === id)!.data).map(({ text }) => squash(text)).join(' ');

describe('İş-Enerji İlkesi', () => {
  it('çekirdek süresi en çok 420 s', () => {
    expect(concept.time.core.seconds).toBeLessThanOrEqual(420);
  });

  it('kapının tek doğru seçeneği modelden: 50 ile gelenin durduğu yerde 70 ile gelen 49 km/h ile gider', () => {
    expect([defaults, shown]).toEqual([{ x: 0, v: 70, mu: 0.8 }, { x: 12.3, v: 70, mu: 0.8 }]);
    expect(squash(concept.data.predict.prompt)).toBe(
      'İki özdeş araba aynı çizgide, aynı kuvvetle frene basıyor: biri 50 km/h, öbürü 70 km/h ile. 50 ile gelen tam engelin önünde duruyor. Öbürü engele yaklaşık hangi süratle varır?',
    );
    const right = Math.round(Math.sqrt(70 ** 2 - 50 ** 2));
    expect([Math.round(solve(shown).speedLower as number), Math.round(solve(defaults).impact as number)]).toEqual([right, right]);
    // Çeldiriciler: süratlerin farkı ve süratten enerjinin payı kadarını bırakmak.
    const share = 1 - 50 ** 2 / 70 ** 2;
    const answers = { enerji: right, pay: Math.round(70 * share), fark: 70 - 50 };
    const { options } = concept.data.predict;
    expect(options.map(({ id, label }) => [id, squash(label)])).toEqual([...Object.entries(answers).map(([id, kmh]) => [id, `${kmh} km/h ile varır`]), ['durur', 'Varmadan durur']]);
    expect(options.filter((option) => option.correct).map(({ id }) => id)).toEqual([Object.entries(answers).find(([, kmh]) => kmh === right)![0]]);

    // Aynı an: üstteki t = v/(μg) sonra durur; alttaki o süre boyunca aynı ivmeyle yavaşlar.
    const time = 50 / 3.6 / (0.8 * G);
    const then = { kmh: 70 - 3.6 * 0.8 * G * time, x: (70 / 3.6) * time - 0.5 * 0.8 * G * time ** 2 };
    expect(then.kmh).toBeCloseTo(20, 9);
    const past = comma(then.x - stopOf(50, 0.8), 1);
    const [first, second, rest] = [kj(50), kj(70), kj(70) - kj(50)].map((value) => comma(value, 0)) as [string, string, string];
    expect(kj(70) / kj(50)).toBeCloseTo(1.96, 9);
    expect(Object.fromEntries(options.map(({ id, feedback }) => [id, squash(feedback)]))).toEqual({
      enerji: `Fren ikisinden de ${first} kJ alır. 50 ile gelenin enerjisi bu kadardı; 70 ile gelende ${second} kJ vardı, ${rest} kJ kaldı: ${right} km/h.`,
      pay: `Engelde enerjisinin %${Math.round(100 * share)}'u kalır, süratinin değil. Enerji süratin karesiyle değişir: süratin %${Math.round((100 * right) / 70)}'i, yani ${right} km/h kalır.`,
      fark: `Bu fark aynı anda doğrudur, aynı noktada değil. 50 ile gelen durduğu anda öbürü 20 km/h ile gider, ama engeli ${past} m geçmiştir. Sahne aynı noktayı gösterir: engelde ${right} km/h.`,
      durur: `Fren kuvveti aynıdır, ama 70 ile gelenin enerjisi neredeyse iki kattır: ${second} kJ. Engelde ${rest} kJ kalır, sürati ${right} km/h'dir.`,
    });
  });

  it('kilitli kapının altındaki çekirdek kapının cevabını vermez', () => {
    const locked = [...body, ...concept.cards.sticky.map((entry) => entry.text), ...concept.data.formulas.filter((formula) => !formula.depth).map((formula) => formula.note ?? '')];
    for (const text of locked) expect(squash(text)).not.toMatch(/engel|49|50 ile|70 ile|aynı nokta|geride|geçer(?!\p{L})/iu);
    // Canlı değerler frenin kuvvetini ve işini söyler; sürati ve kalan enerjiyi söylemez.
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['perMetre', 'workLower']);
    const gated = [...new Set(concept.data.predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : [])))];
    expect(gated).toEqual(['brake-removes-equal-speed']);
    expect(gated).not.toContain(concept.data.misconceptions[0]!.id);
    for (const id of gated) expect(cardText(id)).not.toMatch(/49|34 km|70|fark|engel/iu);
  });

  it('çekirdeğin her cümlesi ulaşılabilen her durumda doğrudur; tabloda olmayan cümle yoktur', () => {
    expect(states).toHaveLength(61 * 11 * 20);
    type Quantities = ReturnType<typeof solve>;
    type Check = (s: State, q: Quantities) => boolean;
    /** Tanım, soru ya da modelin varsayımı: `tests/unit/workenergy.test.ts` sınar. */
    const always: Check = () => true;
    const gate: Check = () => squash(cells(shown, 'speed').join(' ')) === 'durdu 49 km/h' && squash(cells(shown, 'work').join(' ')) === '−116 kJ −116 kJ';
    const travelled = (s: State) => Math.min(s.x, stopOf(s.v, s.mu));
    /** Her metrede aynı enerji: iki komşu metrenin farkı kuvvettir, geliş süratine bağlı değildir. */
    const perMetre: Check = (s, q) =>
      near(q.perMetre as number, pull(s.mu)) && (s.x + 1 > stopOf(s.v, s.mu) || near((q.energyLower as number) - (solve({ ...s, x: s.x + 1 }).energyLower as number), pull(s.mu)));
    const live: Check = (s, q) => perMetre(s, q) && near(q.workLower as number, -pull(s.mu) * travelled(s));
    const budget: Check = (s, q) => near((q.startLower as number) + (q.workLower as number), q.energyLower as number) && near(q.startLower as number, kj(s.v));
    const negative: Check = (_, q) => (q.workUpper as number) <= 0 && (q.workLower as number) <= 0;
    const speed: Check = (s, q) => Math.abs((q.speedLower as number) - speedAt(s.v, s.mu, s.x)) < 1e-6;
    /** Son metrelerde çöker: aynı uzunlukta iki parçanın ikincisinde sürat daha çok düşer (zamanla ise eşit düşerdi). */
    const collapse: Check = (s) => {
      const [a, b, c] = [0, 1, 2].map((i) => speedAt(s.v, s.mu, s.x + 0.5 * i)) as [number, number, number];
      return s.x + 1 > stopOf(s.v, s.mu) || b - c > a - b;
    };
    const fourfold: Check = (s) => near((solve({ ...s, v: 2 * s.v }).stopLower as number) / (solve(s).stopLower as number), 4) && near(kj(2 * s.v) / kj(s.v), 4);
    const grip: Check = (s, q) => near(q.force as number, pull(s.mu)) && near(q.stopLower as number, stopOf(s.v, s.mu));
    const samples: Check = () => config.presets.every(({ id, values }) => values.mu === (id === 'islak' ? 0.4 : 0.8));
    const ratioRule: Check = (s, q) => near(q.ratio as number, (s.v / 50) ** 2);
    const halfDone: Check = (s, q) => !holds(s, halfTask) || ((q.shareLower as number) < 50.5 && s.x < stopOf(s.v, s.mu) && Math.abs(speedAt(s.v, s.mu, 0.75 * stopOf(s.v, s.mu)) - s.v / 2) < 1e-6);
    const squareDone: Check = (s, q) => !holds(s, squareTask) || (s.v / 50 > 0.5 && (q.stopLower as number) < 0.5 * (q.stopUpper as number));
    const table: ReadonlyArray<[string, Check]> = [
      ['Önünde engel var, frene bastın; araba hâlâ gidiyor.', always],
      ['Geçtiğin her metre arabadan ne alır?', always],
      ['İki özdeş araba aynı çizgide, aynı kuvvetle frene basıyor: biri 50 km/h, öbürü 70 km/h ile.', () => defaults.v === 70 && solve(defaults).reference === 50],
      ['50 ile gelen tam engelin önünde duruyor.', gate],
      ['Öbürü engele yaklaşık hangi süratle varır?', always],
      ['Bu fark aynı anda doğrudur, aynı noktada değil.', gate],
      ['50 ile gelen durduğu anda öbürü 20 km/h ile gider, ama engeli 9,8 m geçmiştir.', gate],
      ['Sahne aynı noktayı gösterir: engelde 49 km/h.', gate],
      ["Engelde enerjisinin %49'u kalır, süratinin değil.", gate],
      ["Enerji süratin karesiyle değişir: süratin %70'i, yani 49 km/h kalır.", gate],
      ['Fren ikisinden de 116 kJ alır.', gate],
      ['50 ile gelenin enerjisi bu kadardı; 70 ile gelende 227 kJ vardı, 111 kJ kaldı: 49 km/h.', gate],
      ['Fren kuvveti aynıdır, ama 70 ile gelenin enerjisi neredeyse iki kattır: 227 kJ.', gate],
      ["Engelde 111 kJ kalır, sürati 49 km/h'dir.", gate],
      ['Kuvvetin işi (U), hareket doğrultusundaki parçası sabitken o parça ile yolun çarpımıdır.', always],
      ['İleri iten kuvvetin işi artı, geri itenin eksidir.', negative],
      ['Kuvveti sabit fren arabadan her metrede aynı enerjiyi alır (şu an {perMetre}); araba durmadan x metre gidince frenin işi −F·x olur (alttakinde şu an {workLower}).', live],
      ['Azalan şey kinetik enerjidir: $E_k = \\tfrac12 m v^2$.', budget],
      ['İş-enerji ilkesi ikisini bağlar: kuvvetlerin yaptığı toplam iş, kinetik enerjideki değişime eşittir.', budget],
      ['Zaman ve ivme gerekmez; iki uçtaki sürat ile aradaki yol yeter.', speed],
      ['Enerji süratin karesiyle değişir.', budget],
      ['Bu yüzden her metrede aynı enerji giderken sürat ilk metrelerde az, son metrelerde çok düşer.', collapse],
      ['Fren kuvveti aynıysa sürat iki katına çıkınca enerji de durma yolu da dört katına çıkar.', fourfold],
      ['Lastik tutunma sınırındayken fren kuvveti $F = \\mu m g$ olur; μ sürtünme katsayısıdır (kuru yolda 0,80 ve ıslak yolda 0,40 örnek kabuldür).', (s, q) => grip(s, q) && samples(s, q)],
      ['Kütle hem enerjide hem frende çarpandır; sadeleşir ve durma yoluna girmez.', grip],
      ['Harekete dik kuvvet iş yapmaz.', always],
      ['Yolun normal kuvveti arabayı taşır, virajda içe iten kuvvet yönünü çevirir; ikisi de süratini değiştirmez.', always],
      ["Düz yolda, fren kuvveti sabitken geçerlidir; ikinci satırda F = μmg'dir.", grip],
      ['x iki sürat arasındaki yol, d durma yoludur.', speed],
      ['Sabit kuvvetli fren sürati değil enerjiyi keser: her metrede aynı dilim gider, sürat son metrelerde çöker.', (s, q) => perMetre(s, q) && collapse(s, q)],
      ['Sürat iki katına çıkarsa aynı fren kuvvetiyle durma yolu dört katına çıkar.', fourfold],
      ['Harekete dik kuvvet iş yapmaz: yönü çevirebilir, sürati değiştiremez.', always],
      ['Fren her metrede aynı enerjiyi alırken sürat neden son metrelerde çöker?', collapse],
      ['Kendi kelimelerinle yaz.', always],
      ['Alttaki arabanın süratinden en çok %50 kalsın, ama araba durmasın.', always],
      ['süratten kalan ≤ %50', always],
      ['Yolu (x) artır ve tabloda alttaki arabanın sütununu izle: sürat ilk metrelerde az, son metrelerde çok düşer.', collapse],
      ['Süratin yarısı, durma yolunun ancak dörtte üçünde gitti; kalan yarısı son çeyrekte gider.', halfDone],
      ['Alttaki arabanın durma yolunu üsttekinin yarısından kısa yap.', always],
      ['durma yolu yarıdan kısa', always],
      ['μ iki durma yolunu da aynı oranda değiştirir.', ratioRule],
      ['Aralarındaki oranı yalnızca geliş sürati belirler.', ratioRule],
      ['Geliş sürati üsttekinin yarısından çok, durma yolu ise yarısından kısa: enerji süratin karesiyle değişir.', squareDone],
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
  });

  it('görevler: açılıştan ve gösteri sonundan çözümler; koşul tablonun yazdığıyla aynı', () => {
    const along = (id: Id, start: State, challenge: Challenge) => grid(id).filter((value) => holds(sim.normalize({ [id]: value }, { ...start }), challenge));
    for (const start of [defaults, shown]) {
      // Yarı sürat: 70 km/h ve μ = 0,80'de 18,1-24,0 m arası.
      const roads = along('x', start, halfTask);
      expect([roads[0], roads.at(-1), roads.length]).toEqual([18, 24, 61]);
      expect(along('v', start, squareTask)).toEqual([30, 31, 32, 33, 34, 35]);
      for (const id of ['x', 'mu'] as const) expect(along(id, start, squareTask), id).toEqual([]);
      expect(along('mu', start, halfTask)).toEqual([]);
    }
    const mismatched: string[] = [];
    for (const v of grid('v')) {
      for (const mu of grid('mu')) {
        const stop = stopOf(v, mu);
        let solutions = 0;
        for (const x of grid('x')) {
          // Tablo yüzdeyi tam sayıyla yazar, duran arabaya "durdu" der.
          const want = x < stop && Math.round((100 * speedAt(v, mu, x)) / v) <= 50;
          const seen = holds({ x, v, mu }, halfTask);
          if (seen) solutions += 1;
          if (seen !== want) mismatched.push(`yarı ${v} ${mu} ${x}`);
        }
        if (solutions < 5) mismatched.push(`yarı ${v} ${mu}: ${solutions} çözüm`);
        const [upper, lower] = cells({ x: 0, v, mu }, 'stop').map((text) => Number(text.replace(',', '.').split(' ')[0])) as [number, number];
        if (holds({ x: 0, v, mu }, squareTask) !== lower < upper / 2) mismatched.push(`kare ${v} ${mu}`);
      }
    }
    expect(mismatched.slice(0, 5)).toEqual([]);
    for (const [x, share] of [[17.9, '%51'], [18, '%50'], [24, '%6'], [24.1, '%0']] as const) expect(cells({ ...shown, x }, 'share')[1], String(x)).toBe(share);
  }, 60_000);

  it('hazır ayarlar üsttekinin durduğu ana götürür: durum ve sayılar elle; hiçbiri görev tamamlamaz', () => {
    expect(config.presets.map(({ id, label, values }) => [id, label, values])).toEqual([
      ['kuru', '70 ile kuru yolda', { x: 12.3, v: 70, mu: 0.8 }],
      ['islak', '70 ile ıslak yolda', { x: 24.6, v: 70, mu: 0.4 }],
      ['hizli', '90 ile kuru yolda', { x: 12.3, v: 90, mu: 0.8 }],
    ]);
    const parts = config.presets.map(({ values }) => {
      const { x, v, mu } = values as unknown as State;
      // Kaydırıcının adımı 0,1 m: üstteki tam bu adımda durmuştur, bir önceki adımda durmamıştı.
      const stop = stopOf(50, mu);
      expect(x - stop).toBeGreaterThanOrEqual(0);
      expect(x - stop).toBeLessThan(0.1);
      return { stop: comma(stop, 1), kmh: Math.round(speedAt(v, mu, x)) };
    });
    expect(parts.map(({ kmh }) => kmh)).toEqual([49, 49, 75]);
    expect(config.presets.map((preset) => squash(preset.description!))).toEqual([
      `μ = 0,80: üstteki ${parts[0]!.stop} m'de durdu, alttaki aynı yerden ${parts[0]!.kmh} km/h ile geçiyor.`,
      `μ = 0,40: üstteki ancak ${parts[1]!.stop} m'de durdu, alttaki o yerden yine ${parts[1]!.kmh} km/h ile geçiyor.`,
      `μ = 0,80: üstteki ${parts[2]!.stop} m'de durdu, alttaki aynı yerden ${parts[2]!.kmh} km/h ile geçiyor.`,
    ]);
    for (const preset of config.presets) {
      // Üç parametreyi de verir: başlangıç durumu sonucu değiştirmez.
      expect(Object.keys(preset.values).sort()).toEqual(['mu', 'v', 'x']);
      for (const challenge of config.challenges) expect(holds(preset.values, challenge), `${preset.id} ${challenge.id}`).toBe(false);
    }
  });

  it('ana formül, tekrar kartları ve "Akılda kalsın" tam metniyle; formülün iki satırı modelle aynı sayıyı verir', () => {
    expect(concept.data.formulas.map(({ id, latex, depth }) => [id, latex, depth])).toEqual([
      ['ilke', '\\begin{gathered} \\tfrac12 m v_1^2 - F x = \\tfrac12 m v_2^2 \\\\ v_2 = 0:\\quad d = \\frac{v_1^2}{2\\mu g} \\end{gathered}', false],
      ['genel', 'U = \\int_{s_1}^{s_2} F\\cos\\theta\\,ds', true],
      ['korunumlu', '\\begin{aligned} U_\\text{ağırlık} &= -mg\\,(h_2 - h_1) \\\\ U_\\text{yay} &= \\tfrac12 k\\delta_1^2 - \\tfrac12 k\\delta_2^2 \\end{aligned}', true],
      ['guc', 'P = F v', true],
    ]);
    const [m, v1, F, x] = [1200, 70 / 3.6, 0.8 * 1200 * 9.81, 12.3];
    const v2 = Math.sqrt((2 * (0.5 * m * v1 ** 2 - F * x)) / m);
    expect(solve(shown).speedLower).toBeCloseTo(3.6 * v2, 9);
    expect(solve(shown).stopLower).toBeCloseTo(v1 ** 2 / (2 * 0.8 * 9.81), 9);
    expect(concept.cards.flashcards.map(({ front, back }) => [squash(front), squash(back)])).toEqual([
      ['İş-enerji ilkesi ne söyler?', 'Kuvvetlerin yaptığı toplam iş, kinetik enerjideki değişime eşittir: U = ½mv₂² − ½mv₁².'],
      ['Fren kuvveti aynıysa sürat iki katına çıkınca durma yolu kaç katına çıkar, neden?', 'Dört katına: kinetik enerji süratin karesiyle artar, fren ise her metrede aynı enerjiyi alır.'],
      ['Cisme etkidiği hâlde iş yapmayan kuvvet hangisidir?', 'Harekete dik olan. Hızın yönünü çevirebilir, süratini değiştiremez.'],
    ]);
    expect(kj(80) / kj(40)).toBe(4);
    expect(concept.data.derivation.at(-1)!.latex).toBe('-\\mu m g\\,d = 0 - \\tfrac12 m v_1^2 \\;\\Rightarrow\\; d = \\frac{v_1^2}{2\\mu g}');
    // Varsayımlar kütleyi, μ değerlerini ve engelin yerini söyler.
    const assumed = concept.data.assumptions.map(squash).join(' ');
    expect(assumed).toContain('Kuru yolda 0,80 ve ıslak yolda 0,40 örnek kabuldür, ölçüm değildir');
    expect(assumed).toContain(`İki araba da ${MASS} kg'dır`);
    expect(solve(defaults).startLower).toBeCloseTo((0.5 * MASS * (70 / 3.6) ** 2) / 1000, 9);
  });

  it('quiz: doğru seçenekler elle hesapla; yerleri farklı, uzunluğuyla ayrılmaz, çekirdekte aynen yazmaz', () => {
    const quiz = concept.cards.quiz.map((item) => {
      if (item.type !== 'choice') throw new Error(`${item.id} seçmeli olmalı`);
      return { ...item, labels: item.options.map((option) => squash(option.label)), right: squash(item.options.find((option) => option.id === item.correct)!.label), ask: squash(item.prompt), why: squash(item.explanation) };
    });
    const [strip, string, truck] = quiz as [(typeof quiz)[number], (typeof quiz)[number], (typeof quiz)[number]];
    expect(quiz.map((item) => item.correct)).toEqual(['b', 'c', 'a']);

    const taken = 17 ** 2 - 15 ** 2;
    const out = Math.sqrt(10 ** 2 - taken);
    expect(strip.ask).toBe('Buzda kayan disk pürüzlü bir şeride 17 m/s ile girip 15 m/s ile çıkıyor. Aynı şeride 10 m/s ile girerse kaç m/s ile çıkar?');
    // Süratten aynı miktarın gittiğini sanan 8, aynı oranın kaldığını sanan yaklaşık 9 der.
    expect(strip.labels).toEqual([`${10 - (17 - 15)} m/s`, `${out} m/s`, `${Math.round((10 * 15) / 17)} m/s`]);
    expect(strip.right).toBe(`${out} m/s`);
    expect(strip.why).toContain(`17² − 15² = ${taken}. 10² − ${taken} = ${10 ** 2 - taken}, çıkış sürati ${out} m/s.`);

    expect(string.ask).toBe('Sürtünmesiz masada ipe bağlı disk sabit süratle çember çiziyor. İp diski 20 N ile merkeze çekiyor, bir tur 3 m. İpin bir turda yaptığı iş ne kadardır?');
    // İp yarıçap, hareket teğet doğrultusundadır: aradaki açı her yerde 90°.
    const work = Array.from({ length: 360 }, (_, i) => (i * Math.PI) / 180).reduce((sum, a) => sum + 20 * (3 / 360) * (-Math.cos(a) * -Math.sin(a) + -Math.sin(a) * Math.cos(a)), 0);
    expect(work).toBeCloseTo(0, 12);
    expect(string.labels).toEqual([`${20 * 3} J`, `−${20 * 3} J`, '0 J']);
    expect(string.right).toBe(`${Math.abs(Math.round(work))} J`);

    expect(truck.ask).toBe("Boş kamyonet 40 km/h ile kaymaya başlayıp 8 m'de duruyor. Yüklenip iki kat ağırlaşıyor, aynı yolda 80 km/h ile kaymaya başlıyor. Kaç metrede durur?");
    const [light, heavy] = [[1500, 40], [3000, 80]] as const;
    const mu = (40 / 3.6) ** 2 / (2 * G * 8);
    const road = ([mass, kmh]: readonly [number, number]) => (0.5 * mass * (kmh / 3.6) ** 2) / (mu * mass * G);
    expect(road(light)).toBeCloseTo(8, 9);
    expect(truck.labels).toEqual([`${Math.round(road(heavy))} m`, `${2 * 4 * 8} m`, `${2 * 8} m`]);
    expect(truck.right).toBe(`${Math.round(road(heavy))} m`);
    expect(truck.why).toContain('Kütle hem enerjiyi hem sürtünme kuvvetini iki katına çıkarır ve sadeleşir. Sürat iki katıysa yol dört katıdır: 4 × 8 m = 32 m.');

    const core = [...body, ...concept.cards.sticky.map((entry) => entry.text)].map(squash);
    for (const item of quiz) {
      const longest = Math.max(...item.options.filter((option) => option.id !== item.correct).map((option) => [...option.label].length));
      expect([...item.right].length, item.id).toBeLessThanOrEqual(longest + 1);
      for (const text of core) expect(text, item.id).not.toContain(item.right);
    }
    expect(quiz.map((item) => item.misconception?.id).sort()).toEqual(concept.data.misconceptions.map((entry) => entry.id).sort());
  });

  it('çözümlü örnek ve "Sıra sende" elle hesapla tutar', () => {
    const { worked } = concept.data;
    expect(squash(worked.intro)).toBe('20 kg\'lık koli yatay zeminde 5 m/s ile itilip bırakılıyor. Zeminle arasındaki sürtünme katsayısı 0,30. Koli 3 m sonra hangi süratle kayar, nerede durur?');
    const start = 0.5 * 20 * 5 ** 2;
    const force = 0.3 * 20 * G;
    const left = start - force * 3;
    const speed = Math.sqrt((2 * left) / 20);
    const stop = start / force;
    expect(worked.steps.map((step) => squash(step.text))).toEqual([
      `½ × 20 kg × (5 m/s)² = ${start} J`,
      `0,30 × 20 kg × 9,81 m/s² = ${comma(force, 1)} N, harekete ters. Ağırlık ile normal kuvvet harekete diktir: işleri sıfırdır.`,
      `U = −${comma(force, 1)} N × 3 m = −${comma(force * 3, 0)} J`,
      `${start} J − ${comma(force * 3, 0)} J = ${comma(left, 0)} J; v₂ = √(2 × ${comma(left, 0)} J / 20 kg) = ${comma(speed, 1)} m/s`,
      `${start} J / ${comma(force, 1)} N = ${comma(stop, 1)} m. Yolun %${comma((100 * 3) / stop, 0)}'inde süratin hâlâ %${comma((100 * speed) / 5, 0)}'ü duruyordu.`,
    ]);
    const { faded } = worked;
    expect(squash(faded.prompt)).toBe('72 km/h ile gelen araba, sürtünme katsayısı 0,75 olan yolda tutunma sınırında frene basıyor. 16 m sonraki süratini ve durma yolunu bul.');
    expect(faded.given).toEqual({ x: 16, v: 72, mu: 0.75 });
    expect(squash(faded.fields[0]!.label)).toBe('16 m sonraki sürat');
    const answers = Object.fromEntries(faded.fields.map((field) => [field.id, solve(faded.given)[field.quantity!] as number]));
    // v₂² = 20² − 2 × 0,75 × 9,81 × 16 = 164,6; d = 400/14,7. Sürat, sorudaki iki sayının çarpımı (0,75 × 72 = 54) değildir.
    expect(comma(answers.surat!, 1)).toBe('46,2');
    expect(comma(answers.durma!, 1)).toBe('27,2');
    expect(answers.surat).toBeCloseTo(speedAt(72, 0.75, 16), 9);
    expect(answers.durma).toBeCloseTo(stopOf(72, 0.75), 9);
    const given = faded.given as unknown as State;
    const [surat, durma] = faded.fields;
    const off = (value: number, right: number) => Math.abs(value - right) / right;
    // Geliş süratini iki basamaklı m/s'ye yuvarlayan öğrenci elenmez: 72 km/h tam 20 m/s'dir (60 km/h 17'ye yuvarlanır ve elenirdi).
    const rounded = Number((given.v / 3.6).toPrecision(2)) * 3.6;
    expect(off(speedAt(rounded, given.mu, given.x), answers.surat!)).toBeLessThan(surat!.tolerance);
    expect(off(stopOf(rounded, given.mu), answers.durma!)).toBeLessThan(durma!.tolerance);
    // 2μ çarpanını tümüyle unutan cevap kabul edilmez: μ = 0,50 olsaydı çarpan 1 olur, o da aynı sayıyı bulurdu.
    const arrival = given.v / 3.6;
    expect(off(3.6 * Math.sqrt(arrival ** 2 - G * given.x), answers.surat!)).toBeGreaterThan(surat!.tolerance);
    expect(off(arrival ** 2 / G, answers.durma!)).toBeGreaterThan(durma!.tolerance);
  });

  it('gerçek dünya ve yanılgı kartlarının sayıları elle hesapla tutar', () => {
    const card = (id: string) => squash(concept.data.applications.find((entry) => entry.id === id)!.description);
    expect(card('tepki')).toContain(`Sürücü 1 s sonra frene basarsa araba o arada 50 km/h ile ${comma(50 / 3.6, 1)} m, 70 km/h ile ${comma(70 / 3.6, 1)} m gider. Bu yol süratle, frene bastıktan sonraki durma yolu ise süratin karesiyle uzar`);
    expect(stopOf(70, 0.4) / stopOf(70, 0.8)).toBeCloseTo(2, 12);
    expect(card('yagmur')).toContain('Sürtünme katsayısı yarıya inince iki arabanın da durma yolu iki katına çıkar.');
    expect(card('yagmur')).toContain(`50 ile gelenin durduğu yerden ${Math.round(speedAt(70, 0.4, stopOf(50, 0.4)))} km/h ile geçer`);
    expect(card('kacis')).toContain('Bu ikisi yol boyunca sabit sayılırsa iki kat süratle giren kamyon dört kat uzun rampa ister.');
    // 50'den 40'a ve 20'den 10'a: aynı kuvvetle yolların oranı, süratlerin karelerinin farklarının oranıdır.
    expect((stopOf(50, 0.8) - stopOf(40, 0.8)) / (stopOf(20, 0.8) - stopOf(10, 0.8))).toBeCloseTo(3, 9);
    expect(cardText('brake-removes-equal-speed')).toContain("aynı frenle 50 km/h'den 40'a inmek, 20'den 10'a inmenin üç katı yol ister");
    expect(cardText('heavier-car-stops-later')).toContain("Lastik tutunma sınırındaysa fren kuvveti μmg'dir");
    expect(cardText('every-force-does-work')).toContain('Harekete dik kuvvette bu parça sıfırdır.');
  });
});
