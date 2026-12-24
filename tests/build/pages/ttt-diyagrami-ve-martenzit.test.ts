import { describe, expect, it } from 'vitest';
import { readoutRows } from '@/components/sims/ttt/text';
import { evaluateConditions } from '@/lib/sim/conditions';
import { formatById } from '@/lib/sim/display';
import { getSim } from '@/lib/sim/registry';
import type { SimParams } from '@/lib/sim/types';
import { loadConcepts, stringsIn } from '../support/content';
import { comma, gridOf, squash } from '../support/page';

/**
 * TTT Diyagramı ve Martenzit sayfasına özgü iddialar: kapı, çekirdek cümleleri, görevler, hazır ayarlar, quiz, formüller,
 * kartlar ve çözümlü örnek, ulaşılabilen 1128 durumun modeline karşı. Ortak kurallar `content.test.ts`tedir.
 */
const concept = loadConcepts().find((entry) => entry.data.canonical_id === 'me.materials.phase-transformations.ttt-martensite')!;
const config = concept.data.sim!;
const sim = getSim(config.component);
const sentencesOf = (text: string) => squash(text.replaceAll('**', '')).split(/(?<=[.!?])\s+(?=[\p{Lu}%0-9])/u).filter(Boolean);
const numbers = (text: string, unit: string) => [...squash(text).matchAll(new RegExp(`(−?\\d+(?:,\\d+)?) ${unit}(?!\\p{L})`, 'gu'))].map((match) => Number(match[1]!.replace(',', '.').replace('−', '-')));
const near = (a: number, b: number, slack = 1e-9) => Math.abs(a - b) <= slack;
const percent = (share: number, digits = 1) => `%${comma(100 * share, digits)}`;

type State = { temp: number; hold: string; quench: boolean };
type Solved = Record<'temp' | 'time' | 'start' | 'pearlite' | 'bainite' | 'martensite' | 'austenite' | 'final', number>;
const controls = new Set([...config.primary, ...config.secondary]);
const defaults = sim.normalize(config.defaults) as State;
const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, defaults) as State;
const HOLDS = ['1', '10', '100', '1000'];
const TEMPS = controls.has('temp') ? gridOf(sim.range('temp', defaults)) : [defaults.temp];
const states: State[] = TEMPS.flatMap((temp) => HOLDS.flatMap((hold) => [false, true].map((quench) => ({ temp, hold, quench }))));
const solve = (params: SimParams) => sim.solve(params) as Solved;
const row = (p: State, id: string) => squash(readoutRows(p as Parameters<typeof readoutRows>[0], sim.solve(p), false).find((entry) => entry.id === id)!.value);

/** Elle: ürünün fiziğini çağırmaz. Başlama süresi [s], dönüşen pay ve M_s'ye varan östenitten martenzit payı */
const start = (t: number) => {
  const m = t >= 550 ? 5 : 4;
  return (177 / (727 - t)) ** m * Math.exp(((m * 823 ** 2) / 177) * (1 / (t + 273) - 1 / 823));
};
const X = (t: number, time: number) => (t < 220 ? 0 : 1 - 0.99 ** ((time / start(t)) ** 3));
const M = (t: number) => (t >= 220 ? 0 : 1 - Math.exp(-0.011 * (220 - t)));
/** Bekleme, başlama eğrisine değmeden biter (M_s'nin altında eğri yoktur). */
const untouched = ({ temp, hold }: State) => temp < 220 || Number(hold) < start(temp);
/** Dört süre de aynı martenziti verir. */
const holdFree = (state: State) => new Set(HOLDS.map((hold) => solve({ ...state, hold }).martensite)).size === 1;

type Challenge = (typeof config.challenges)[number];
const [cut, wait] = config.challenges as [Challenge, Challenge];
const holds = (params: SimParams, challenge: Challenge) => evaluateConditions(challenge.conditions, { ...params, ...sim.solve(params) });

const body = concept.body
  .trim()
  .split(/\n\s*\n/u)
  .map((paragraph) => paragraph.replace(/<Canli id="(\w+)" \/>/gu, '{$1}'));

describe('TTT Diyagramı ve Martenzit', () => {
  it('çekirdek süresi en çok 420 s', () => {
    expect(concept.time.core.seconds).toBeLessThanOrEqual(420);
  });

  it('kapının tek doğru seçeneği modelden: 10 s sonunda 700 °C\'de ve 600 °C\'de perlitin payı', () => {
    const { prompt, options } = concept.data.predict;
    expect(squash(prompt)).toContain('Bütünüyle östenit olan çok ince iki eş parçadan (%0,76 karbon) biri 700 °C\'lik, öbürü 600 °C\'lik banyoya daldırılıyor. İkisi de 10 s banyoda kalıyor. Hangi banyoda daha çok perlit oluşur?');
    expect([defaults, shown]).toEqual([{ temp: 700, hold: '10', quench: false }, { temp: 600, hold: '10', quench: false }]);
    const [hot, cool] = [X(700, 10), X(600, 10)];
    expect([solve(defaults).pearlite, solve(shown).pearlite]).toEqual([expect.closeTo(100 * hot, 9), expect.closeTo(100 * cool, 9)]);
    const says: Record<string, boolean> = { yediyuz: hot > cool + 0.01, altiyuz: cool > hot + 0.01, esit: near(hot, cool, 0.01) };
    expect(options.map(({ id, label }) => [id, squash(label)])).toEqual([['yediyuz', "700 °C'de"], ['altiyuz', "600 °C'de"], ['esit', 'İkisinde de eşit']]);
    expect(options.filter((option) => option.correct).map(({ id }) => id)).toEqual(Object.keys(says).filter((id) => says[id]));
    // Açıklamalar: 600 °C'deki pay ve 700 °C'de perlitin başlamamış olması (%1'e varmak 336 s sürer).
    expect([percent(cool), start(700) > 10, hot < 1e-6]).toEqual(['%97,7', true, true]);
    for (const { feedback } of options) {
      expect(squash(feedback)).toContain(`${percent(cool)}'si perlittir`);
      expect(squash(feedback)).toContain('perlit daha başlamamıştır');
    }
  });

  it('kilitli kapının altındaki metin cevabı vermez', () => {
    const locked = [...body, ...concept.data.formulas.map((entry) => entry.note ?? ''), ...concept.cards.sticky.map((entry) => entry.text), concept.cards.selfExplainPrompt].map(squash);
    // Kapının sıcaklıkları, burnun sıcaklığı ve 10 saniyenin sonucu çekirdekte yazmaz.
    for (const text of locked) expect(text).not.toMatch(/\b(?:550|600|700)\b|97,7|10 s\b|daha çok perlit/iu);
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['temp', 'time']);
    const gate = concept.data.predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : []));
    expect(gate).toEqual(['hotter-transforms-faster']);
    expect(gate).not.toContain(concept.data.misconceptions[0]!.id);
    for (const entry of concept.misconceptions.filter(({ id }) => gate.includes(id))) for (const { text } of stringsIn(entry.data)) expect(squash(text)).not.toMatch(/\d/u);
    // Kontrollerin altındaki ipuçları da kilitliyken okunur.
    expect(sim.params.map((param) => param.hint ?? '')).toEqual([
      'Çelik %0,76 karbonlu. Parça çok ince ve başta bütünüyle östenit.', 'Süre yalnızca banyoda işler: banyoya ve suya iniş bir anda sayılır.', '',
    ]);
  });

  it('çekirdeğin her cümlesi, kapının açıklamaları ve görev cümleleri ulaşılabilen her durumda doğrudur', () => {
    type Check = (q: Solved, s: State) => boolean;
    const sabit: Check = () => true;
    const product = (q: Solved) => (q.pearlite + q.bainite) / 100;
    const gate: Check = () => percent(X(600, 10)) === '%97,7' && X(700, 10) < 0.01;
    // İtici güç çarpanı 727 °C'ye yaklaştıkça, atomların yavaşlığı soğudukça süreyi uzatır; burun ikisinin arasındadır.
    const cShape: Check = (q) => q.temp < 225 || (q.temp > 550 ? start(q.temp) > start(q.temp - 5) : q.temp === 550 || start(q.temp) > start(q.temp + 5));
    const incubates: Check = (q) => q.temp < 220 || (start(q.temp) >= 1 && near(q.start, start(q.temp), 1e-6 * q.start));
    const kinds: Check = (q) => (q.temp >= 220 || product(q) === 0) && (q.pearlite === 0 || q.temp >= 550) && (q.bainite === 0 || q.temp < 550);
    // 550 °C'nin altındaki banyoya burnun önünden inilir. M_s'nin altına inende, eğriye değmediyse (ve yalnızca o zaman) %1'i bile dönüşmemiştir.
    const escapes: Check = (q, s) => q.temp >= 550 || q.final >= 220 || untouched(s) === (product(q) < 0.01);
    const below: Check = (q) => (q.final < 220 ? product(q) > 1 - 1e-9 || q.martensite > 0 : q.martensite === 0);
    const lowest: Check = (q) => near(q.martensite / 100, (1 - X(q.temp, q.time)) * M(q.final));
    // M_s'ye varan östenit martenzit olur; burnun önünden geçip M_s'nin üstünde kalanda martenzit yoktur.
    const hardens: Check = (q, s) => q.temp >= 550 || (q.final < 220 ? lowest(q, s) : q.martensite === 0);
    // M_s'nin altındaki banyoda pay yalnızca son sıcaklıktan çıkar.
    const coldHold: Check = (q, s) => q.temp >= 220 || (holdFree(s) && near(q.martensite / 100, M(q.final)));
    const onlyRest: Check = (q, s) => {
      const bath = solve({ ...s, quench: false });
      return near(product(q), product(bath)) && near(q.martensite + q.austenite, bath.martensite + bath.austenite, 1e-9);
    };
    const retained: Check = (q) => q.martensite === 0 || q.austenite > 0;
    // Toplama kuralı: 20 °C/s ile sürekli soğuma eğriyi 645 °C dolayında keser, dönüşüm daha soğukta başlar.
    const continuous: Check = () => {
      let [spent, t] = [0, 727 - 0.05];
      for (; spent < 1 && t > 220; t -= 0.05) spent += 0.05 / 20 / start(t);
      let crossing = 726;
      while ((727 - crossing) / 20 < start(crossing)) crossing -= 0.05;
      return t < crossing - 5;
    };
    const table: ReadonlyArray<[string, Check]> = [
      ['Aynı çelikten iki bıçak kor hâle getirildi.', sabit],
      ['Suya atılan camı çiziyor, havada soğuyan bükülüyor.', sabit],
      ['Fark nereden geliyor?', sabit],
      ["Östenit, çeliğin 727 °C'nin üstündeki yapısıdır; daha soğukta zamanla perlite dönüşür.", () => solve({ temp: 730, hold: '1000', quench: false }).austenite === 100 && X(700, 1e4) > 0.99],
      ["Bütünüyle östenit olan çok ince iki eş parçadan (%0,76 karbon) biri 700 °C'lik, öbürü 600 °C'lik banyoya daldırılıyor.", sabit],
      ['İkisi de 10 s banyoda kalıyor.', () => defaults.hold === '10' && shown.hold === '10'],
      ['Hangi banyoda daha çok perlit oluşur?', sabit],
      ["Atomlar orada daha hızlıdır, ama 727 °C'ye bu kadar yakınken itici güç çok azdır: perlit daha başlamamıştır.", gate],
      ["600 °C'deki parçanın %97,7'si perlittir.", gate],
      ["10 s sonunda parçanın %97,7'si perlittir.", gate],
      ["700 °C'de perlit daha başlamamıştır: 727 °C'ye bu kadar yakınken itici güç çok azdır.", gate],
      ['Süre aynı, ama dönüşümün ne zaman başladığı sıcaklığa bağlıdır.', (q) => gate(q, defaults) && cShape(q, defaults)],
      ["600 °C'deki parçanın %97,7'si perlittir; 700 °C'dekinde perlit daha başlamamıştır.", gate],
      ["Östenit 727 °C'nin altında kararsızdır, ama perlite hemen dönüşmez: önce bir bekleme süresi geçer.", incubates],
      ['TTT diyagramı (zaman-sıcaklık-dönüşüm) bu süreyi her sıcaklık için gösterir.', sabit],
      ['Çizimde parça bir anda banyoya iner; şu an banyo {temp}, süre {time}.', (q, s) => squash(formatById(sim, q, 'temp')) === `${s.temp} °C` && squash(formatById(sim, q, 'time')) === `${s.hold} s`],
      ['Başlama eğrisi C biçimindedir, sola bakan bir yüz gibidir.', cShape],
      ["727 °C'ye yakınken dönüşümün itici gücü azdır; soğukta güç çoktur, ama atomlar yavaştır.", sabit],
      ['Dönüşüm en çabuk ikisinin arasında, burunda başlar.', cShape],
      ['Burnun üstünde perlit, burun ile yaklaşık 220 °C arasında beynit oluşur.', kinds],
      ['İkisi de karbonun yayılmasını bekler.', sabit],
      ['Burnun önünden, eğriye değmeden 220 °C dolayının (M_s) altına inen parçada karbon yayılmaya vakit bulamaz.', escapes],
      ['Kristal birden kayar ve karbonu içinde hapseder: martenzit.', below],
      ['Çok serttir, ama gevrektir; bu yüzden sonra biraz ısıtılarak menevişlenir.', sabit],
      ["M_s'nin altında beklemek martenziti artırmaz; payını inilen en düşük sıcaklık belirler.", coldHold],
      ['Yalnızca kalan östenit martenzite döner; oluşmuş perlit suda da perlit kalır.', onlyRest],
      ["Sertleştirilecek çelik bu yüzden önce 727 °C'nin üstüne ısıtılır.", sabit],
      ['Suda dönüşmeyen östenite artık östenit denir.', retained],
      ['Eğriler sabit sıcaklık ve %0,76 karbonlu çelik içindir.', sabit],
      ['Sürekli soğumada dönüşüm daha geç ve daha soğukta başlar: onu CCT diyagramı gösterir, TTT kaba bir tahmindir.', continuous],
      ["W_γ, M_s'ye dönüşmeden varan östenitin payı; T_son, inilen en düşük sıcaklıktır (°C).", lowest],
      ["Yalnızca M_s'nin altında geçerlidir.", below],
      ['Formülde süre yoktur.', coldHold],
      ["Burnun önünden geçip M_s'nin altına inen östenit karbonu hapseder ve martenzit olur: çok sert, ama gevrek.", hardens],
      ["Ötektoid çelikte martenzit yaklaşık 220 °C'nin (M_s) altında oluşur; payını orada geçen süre değil, kalan östenit ve inilen en düşük sıcaklık belirler.", (q, s) => below(q, s) && coldHold(q, s) && lowest(q, s)],
      ['TTT eğrisi sabit sıcaklıkta bekletme içindir; sürekli soğumada dönüşüm daha geç ve daha soğukta başlar.', continuous],
      ['Burnun önünden geçmek ne demektir ve çeliği neden sertleştirir?', sabit],
      ['Kendi kelimelerinle yaz.', sabit],
      ['Suya at: parçada en az %20 perlit ve en az %20 martenzit olsun.', (_, s) => !holds(s, cut) || s.quench],
      ['perlit ve martenzit ≥ %20', sabit],
      ['Perlit yarı yoldayken suya at.', sabit],
      // Bu aralıkta kesilen her perlit görevi tamamlar.
      ['Önce suyu kapat; perlitin %20 ile %75 arasında olduğu bir sıcaklık ve süre bul.', (_, s) => {
        const { pearlite } = solve({ ...s, quench: false });
        return pearlite < 20 || pearlite > 75 || holds({ ...s, quench: true }, cut);
      }],
      ['Oluşmuş perlit perlit kaldı; martenzite yalnızca kalan östenit döndü.', (q, s) => !holds(s, cut) || (onlyRest(q, s) && q.pearlite >= 19.95 && q.martensite > 0)],
      ["220 °C'nin üstünde en az 100 s beklet, sonra suya at: martenzit en az %85 olsun.", (q, s) => !holds(s, wait) || (s.quench && q.temp > 220 && q.time >= 100)],
      ['100 s bekle, martenzit ≥ %85', sabit],
      // Cevabı: başlama süresi 100 s'yi aşan her sıcaklıkta 100 s bekleyip suya atmak görevi tamamlar.
      ["Başlama eğrisi hangi sıcaklıklarda 100 s'nin sağında kalıyor?", (q) => q.temp <= 220 || start(q.temp) <= 100 || holds({ temp: q.temp, hold: '100', quench: true }, wait)],
      ['Beklemeyi orada yap.', sabit],
      ['Beklerken östenit neredeyse hiç dönüşmedi; martenzit suda oluştu.', (q, s) => !holds(s, wait) || (product(q) < 0.05 && solve({ ...s, quench: false }).martensite === 0)],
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
    expect(states).toHaveLength(141 * 4 * 2);
    const wrong: string[] = [];
    for (const [i, state] of states.entries()) {
      const q = solve(state);
      // Durumdan bağımsız denetimler yalnızca ilk durumda koşar.
      for (const [sentence, check] of table) if ((check.length > 0 || i === 0) && !check(q, state)) wrong.push(`${JSON.stringify(state)}: ${sentence}`);
    }
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  it('çekirdeğin koşulları gereklidir: burnun önünden geçip M_s\'nin üstünde kalan martenzit olmaz; M_s\'nin üstündeki bekleme payı değiştirir', () => {
    // 220-545 °C'lik 66 banyo: hepsine burnun önünden inilir.
    const passing = states.filter(({ temp }) => temp >= 220 && temp < 550);
    const bath = passing.filter(({ quench }) => !quench);
    const quenched = passing.filter((state) => state.quench && untouched(state));
    expect([bath.length, quenched.length]).toEqual([264, 119]);
    expect(bath.filter((state) => solve(state).martensite > 0)).toEqual([]);
    expect(quenched.filter((state) => solve(state).martensite < 88)).toEqual([]);
    // "Beynit olana dek beklet" ayarı ve ikinci görevde 350 °C'yi seçen öğrenci
    expect([row({ temp: 300, hold: '1000', quench: false }, 'bainite'), row({ temp: 350, hold: '100', quench: true }, 'bainite')]).toEqual(['%100,0', '%76,7']);
    expect(HOLDS.map((hold) => row({ temp: 630, hold, quench: true }, 'martensite'))).toEqual(['%88,9', '%49,5', '%0,0', '%0,0']);
  });

  it('görevler: çözümler, tabloyla aynı koşul; açılış, gösteri sonu, tek dokunuş ve hazır ayarlar tamamlamaz', () => {
    const read = (state: State, id: string) => Number(/[\d,]+/u.exec(row(state, id))![0].replace(',', '.'));
    const mismatched = states.filter(
      (state) =>
        holds(state, cut) !== (read(state, 'pearlite') >= 20 && read(state, 'martensite') >= 20) ||
        holds(state, wait) !== (state.temp > 220 && Number(state.hold) >= 100 && read(state, 'martensite') >= 85),
    );
    expect(mismatched).toEqual([]);
    const temps = (challenge: Challenge, hold: string, quench = true) => TEMPS.filter((temp) => holds({ temp, hold, quench }, challenge));
    // Suyu açtıktan sonra banyonun kaç değeri yeter: 10 s'de beş; süre uzadıkça aralık 727 °C'ye yaklaşır ve daralır.
    expect(HOLDS.map((hold) => temps(cut, hold))).toEqual([[], [620, 625, 630, 635, 640], [675, 680], [700]]);
    expect(HOLDS.map((hold) => temps(wait, hold).length)).toEqual([0, 0, 25, 11]);
    expect([temps(wait, '100')[0], temps(wait, '100').at(-1), temps(wait, '1000')[0]]).toEqual([225, 720, 225]);
    for (const hold of HOLDS) expect([...temps(cut, hold, false), ...temps(wait, hold, false)]).toEqual([]);
    const one = (from: State): State[] => [...TEMPS.map((temp) => ({ ...from, temp })), ...HOLDS.map((hold) => ({ ...from, hold })), { ...from, quench: !from.quench }];
    for (const from of [defaults, shown]) for (const state of [from, ...one(from)]) for (const challenge of config.challenges) expect(holds(state, challenge), JSON.stringify(state)).toBe(false);
  });

  it('hazır ayarlar bütün kontrolleri yazar, görev tamamlamaz; adları ve açıklamaları modelden', () => {
    expect(config.presets.map(({ id, label, values }) => [id, label, values])).toEqual([
      ['dogrudan', 'Doğrudan suya at', { temp: 20, hold: '1', quench: true }],
      ['perlit', 'Perlit olana dek beklet', { temp: 650, hold: '100', quench: false }],
      ['beynit', 'Beynit olana dek beklet', { temp: 300, hold: '1000', quench: false }],
    ]);
    for (const preset of config.presets) {
      expect(Object.keys(preset.values).sort()).toEqual([...controls].sort());
      const after = sim.normalize(preset.values, shown) as State;
      expect(after).toEqual(preset.values);
      for (const challenge of config.challenges) expect(holds(after, challenge), preset.id).toBe(false);
    }
    expect(config.presets.map(({ description }) => squash(description!))).toEqual([
      `20 °C'lik su: burnun önünden iner. Martenzit ${percent(M(20))}, kalan östenit ${percent(1 - M(20))}.`,
      `650 °C'de 100 s: perlit ${comma(start(650), 1)} s sonra başlar, sonunda pay ${percent(X(650, 100))}.`,
      `300 °C'de 1000 s: beynit ${start(300).toFixed(0)} s sonra başlar, sonunda pay ${percent(X(300, 1000))}.`,
    ]);
  });

  it('formüller ve türetim tam metniyle; modelin söylediğini verirler', () => {
    expect(concept.data.formulas.map(({ id, latex, depth }) => [id, latex, depth])).toEqual([
      ['martenzit', '\\begin{aligned} W_M &= W_{\\gamma}\\,(1 - e^{-u}) \\\\ u &= 0{,}011\\,\\Delta T \\\\ \\Delta T &= M_s - T_{\\text{son}} \\end{aligned}', false],
      ['baslama', '\\begin{aligned} t_b &= \\left(\\frac{177}{727 - T}\\right)^{m} e^{B z} \\\\ z &= \\frac{1}{T + 273} - \\frac{1}{823} \\end{aligned}', true],
      ['pay', 'X = 1 - 0{,}99^{(t/t_b)^3}', true],
    ]);
    const notes = concept.data.formulas.map(({ note }) => squash(note!));
    expect(notes[1]).toContain('Burnun üstünde m = 5, altında m = 4; B = m × 823²/177.');
    expect(notes[2]).toBe("t, banyoda geçen süredir. t = t_b iken X = %1 olur; süre t_b'nin 7,7 katına varınca X = %99.");
    expect([X(300, start(300)), X(300, 7.71 * start(300))]).toEqual([expect.closeTo(0.01, 9), expect.closeTo(0.99, 3)]);
    const off = states.filter((state) => {
      const q = solve(state);
      return !near((q.pearlite + q.bainite) / 100, X(q.temp, q.time)) || !near(q.martensite / 100, (1 - X(q.temp, q.time)) * M(q.final));
    });
    expect(off).toEqual([]);

    expect(concept.data.derivation.map(({ latex }) => latex)).toEqual([
      '\\frac{dW_A}{dT} = 0{,}011\\,W_A',
      'W_A = W_{\\gamma}\\,e^{-u}',
      'W_M = W_{\\gamma} - W_A',
      undefined,
    ]);
    // Bir derece inmek kalan östenitin %1,1'ini götürür.
    expect(percent(1 - (1 - M(99)) / (1 - M(100)))).toBe('%1,1');
    const steps = concept.data.derivation.map(({ text }) => squash(text));
    expect(steps[0]).toContain("M_s'nin altında inilen her derece, kalan östenitin yaklaşık %1,1'ini martenzite çevirir.");
    expect(steps[1]).toContain("u, M_s'nin altına inilen derece sayısının (ΔT) 0,011 katıdır.");
    expect(steps[3]).toBe(`T_son = 20 °C iken u = 0,011 × 200 = ${comma(0.011 * (220 - 20), 1)} olur; e üzeri −2,2 = ${comma(Math.exp(-2.2), 3)}. Östenitin ${percent(M(20))}'u martenzite döner, ${percent(1 - M(20))}'i kalır.`);
  });

  it('tekrar kartları tam metniyle; söyledikleri modelden', () => {
    expect(concept.cards.flashcards.map(({ front, back }) => [squash(front), squash(back)])).toEqual([
      ['TTT diyagramındaki başlama eğrisi neden C biçimindedir?', "727 °C'ye yakınken itici güç azdır, soğukta atomlar yavaştır. Dönüşüm en çabuk ikisinin arasında, burunda başlar."],
      ['Martenzitin payını ne belirler?', "M_s'ye dönüşmeden varan östenit ve inilen en düşük sıcaklık. M_s'nin altında beklemek payı değiştirmez."],
      ['Yarısı perlite dönmüş östenit suya atılınca ne olur?', 'Perlit perlit kalır. Kalan östenitin çoğu martenzite döner, biraz artık östenit de kalır.'],
    ]);
    expect([start(720) > start(550), start(250) > start(550), M(20) > 0.5, M(20) < 1]).toEqual([true, true, true, true]);
    const cold = states.filter(({ temp }) => temp < 220);
    expect([cold.length, cold.filter((state) => !holdFree(state))]).toEqual([40 * 4 * 2, []]);
    const half = { temp: 630, hold: '10' };
    expect(solve({ ...half, quench: true }).pearlite).toBe(solve({ ...half, quench: false }).pearlite);
  });

  it('quizin sayıları ve doğru seçenekleri elle hesapla tutar; doğru seçenek yerinden, boyundan ve gövdeden seçilmez', () => {
    const quiz = concept.cards.quiz.map((item) => {
      if (item.type !== 'choice') throw new Error(`${item.id} seçmeli olmalı`);
      return { ...item, labels: item.options.map((option) => squash(option.label)), right: squash(item.options.find((option) => option.id === item.correct)!.label), why: squash(item.explanation) };
    });
    const [q1, q2, q3] = quiz as [(typeof quiz)[0], (typeof quiz)[0], (typeof quiz)[0]];
    // 1: 650 °C östenit yapmaz; östenit yoksa martenzit payı sıfırdır.
    expect(squash(q1.prompt)).toBe("Yapısı bütünüyle perlit olan ince bir çelik 650 °C'ye ısıtılıp suya atılıyor. Yapısına ne olur?");
    expect(numbers(q1.prompt, '°C').every((t) => t < 727)).toBe(true);
    expect(q1.labels).toEqual(['Martenzite döner', 'Östenite döner', 'Değişmeden kalır']);
    expect(q1.right).toBe('Değişmeden kalır');
    expect(q1.why).toBe("Martenzit yalnızca östenitten oluşur. Parça 727 °C'yi geçmediği için östenit olmadı.");
    // 2: iki sıcaklıkta aynı süre; aradaki sıcaklıkta daha kısa.
    const [hot, cool, middle] = numbers(q2.prompt, '°C') as [number, number, number];
    expect([hot, cool, middle]).toEqual([650, 400, 525]);
    expect(squash(q2.prompt)).toBe("%0,76 karbonlu çelikte dönüşüm hem 650 °C'de hem 400 °C'de yaklaşık 5 s sonra başlıyor. 525 °C'lik banyoda ne zaman başlar?");
    expect([start(hot), start(cool)].map(Math.round)).toEqual([5, 5]);
    const verdict = start(middle) < 4.5 ? 'Daha erken' : start(middle) > 5.5 ? 'Daha geç' : 'Aynı sürede';
    expect(q2.labels).toEqual(['Daha erken', 'Aynı sürede', 'Daha geç']);
    expect(q2.right).toBe(verdict);
    expect(q2.why).toBe(`Aynı süreyi veren iki sıcaklığın arasında burun vardır: ${middle} °C'de dönüşüm yaklaşık ${Math.round(start(middle))} s sonra başlar.`);
    // 3: −80 °C'ye inmek artık östenitin çoğunu çevirir; beklemek çevirmez, ısıtmak yeni martenzit yapmaz.
    expect(squash(q3.prompt)).toBe('Suya atılan ince parçada %11 artık östenit kaldı. Hemen ardından ne yapılırsa çoğu martenzite döner?');
    expect(Math.round(100 * (1 - M(20)))).toBe(11);
    const converts = (t: number) => (M(Math.min(20, t)) - M(20)) / (1 - M(20)) > 0.5;
    expect(q3.labels).toEqual(['Suda bir gün bekletilirse', "−80 °C'lik banyoya indirilirse", "100 °C'ye ısıtılıp bekletilirse"]);
    expect([converts(20), converts(-80), converts(100)]).toEqual([false, true, false]);
    expect(q3.right).toBe("−80 °C'lik banyoya indirilirse");
    expect(q3.why).toBe(`Beklemek payı değiştirmez, soğutmak değiştirir. −80 °C'de formül ${percent(M(-80))} martenzit verir: artık östenit ${percent(1 - M(-80))}'ye iner.`);
    for (const item of quiz) {
      const longest = Math.max(...item.labels.filter((label) => label !== item.right).map((label) => label.length));
      expect(item.right.length, item.id).toBeLessThanOrEqual(longest);
      for (const text of [...body, ...concept.cards.sticky.map((entry) => entry.text)]) expect(squash(text).toLocaleLowerCase('tr')).not.toContain(item.right.toLocaleLowerCase('tr'));
    }
    expect(new Set(quiz.map((item) => item.correct)).size).toBe(quiz.length);
    expect(quiz.map((item) => item.misconception?.id).sort()).toEqual(concept.data.misconceptions.map((entry) => entry.id).sort());
  });

  it('çözümlü örnek, "Sıra sende" ve yanılgı kartlarının sayıları elle hesapla tutar', () => {
    const { worked } = concept.data;
    const steps = worked.steps.map((step) => squash(step.text));
    expect(squash(worked.intro)).toContain("450 °C'lik banyoda 10 s tutulup 20 °C'lik suya atılıyor. Beynit bu sıcaklıkta 2,18 s sonra başlar.");
    expect(comma(start(450), 2)).toBe('2,18');
    // Kâğıtta, iki basamakla: her adım bir öncekinin yazdığı sayıyı kullanır.
    const ratio = Number((10 / 2.18).toFixed(2));
    const cube = Number((ratio ** 3).toFixed(1));
    const rest = Number((0.99 ** cube).toFixed(2));
    const left = Number(Math.exp(-2.2).toFixed(2));
    const hard = Number((rest * (1 - left)).toFixed(2));
    const soft = Number((rest * left).toFixed(2));
    expect(steps[0]).toBe(`t/t_b = 10 s / 2,18 s = ${comma(ratio, 2)}. Parça başlama eğrisini geçmiş, 7,7'ye yani bitiş eğrisine varmamıştır.`);
    expect(steps[1]).toBe(`${comma(ratio, 2)}'un küpü ${comma(cube, 1)}'dir ve 0,99 üzeri ${comma(cube, 1)} = ${comma(rest, 2)}'dir. Beynit 1 − ${comma(rest, 2)} = ${comma(1 - rest, 2)} eder.`);
    expect(steps[2]).toBe(`Martenzite yalnızca kalan ${comma(rest, 2)} dönebilir. u = 0,011 × (220 − 20) = ${comma(0.011 * 200, 1)} ve e üzeri −2,2 = ${comma(left, 2)}; martenzit ${comma(rest, 2)} × ${comma(1 - left, 2)} = ${comma(hard, 2)}.`);
    expect(steps[3]).toBe(`${comma(rest, 2)} × ${comma(left, 2)} = ${comma(soft, 2)}. Denetim: ${comma(1 - rest, 2)} + ${comma(hard, 2)} + ${comma(soft, 2)} = 1.`);
    expect(1 - rest + hard + soft).toBeCloseTo(1, 9);
    expect(worked.steps.map(({ latex }) => latex)).toEqual([undefined, 'X = 1 - 0{,}99^{\\,4{,}59^3}', 'W_M = 0{,}38\\,(1 - e^{-2{,}2})', undefined]);
    // Model aynı üç payı verir.
    const model = solve({ temp: 450, hold: '10', quench: true });
    expect([model.bainite, model.martensite, model.austenite].map((value) => comma(value / 100, 2))).toEqual([1 - rest, hard, soft].map((value) => comma(value, 2)));

    const { faded } = worked;
    expect(faded.given).toEqual({ temp: 90, hold: '100', quench: false });
    expect(squash(faded.prompt)).toBe("Aynı östenitten bir parça bir anda 90 °C'lik yağa indi ve orada 100 s bekledi. Martenzitin ve kalan östenitin payını bul.");
    // Elle: 0,011 × 130 = 1,43; e üzeri −1,43 = 0,239. Süre hesaba girmez.
    const byHand = 1 - Math.exp(-1.43);
    expect([percent(byHand), percent(1 - byHand)]).toEqual(['%76,1', '%23,9']);
    const solved = sim.solve(faded.given);
    expect(faded.fields.map((field) => [field.id, squash(field.label), squash(formatById(sim, solved, field.quantity!))])).toEqual([
      ['martenzit', 'Martenzitin payı W_M', percent(byHand)],
      ['ostenit', 'Kalan östenitin payı', percent(1 - byHand)],
    ]);
    for (const hold of HOLDS) expect(sim.solve({ ...faded.given, hold }).martensite).toBe(solved.martensite);

    const card = concept.misconceptions.find(({ id }) => id === 'cold-hold-makes-more-martensite')!.data;
    expect(squash(card.whyWrong)).toContain(`150 °C'lik banyoda 1 s de 1000 s de ${percent(M(150))} martenzit verir.`);
    for (const hold of ['1', '1000']) expect(row({ temp: 150, hold, quench: false }, 'martensite')).toBe(percent(M(150)));
    const first = concept.misconceptions.find(({ id }) => id === 'quenching-hardens-any-steel')!.data;
    expect(squash(first.correct)).toContain("Çelik önce 727 °C'nin üstünde, bütünüyle östenit olana dek ısıtılır; sonra burnun önünden geçecek hızla soğutulur.");
  });

  it('gerçek dünya kartları modelin söylediğiyle uyuşur ve doğru sayfaya, hazır ayara bağlanır', () => {
    const { applications } = concept.data;
    const card = (id: string) => applications.find((entry) => entry.id === id)!;
    expect(applications.map(({ id, verdict }) => [id, verdict])).toEqual([['bicak', 'genuine'], ['kilic', 'genuine'], ['kesintili', 'genuine'], ['kalin', 'partial'], ['tel', 'misattributed']]);
    expect([card('bicak').preset, card('kalin').see, card('tel').see]).toEqual(['dogrudan', 'me.heat-transfer.transient-conduction.lumped-capacitance', 'me.materials.dislocations.strain-hardening']);
    expect(config.challenges.map(({ unlocks }) => unlocks)).toEqual(['kilic', 'kesintili']);
    // M_s'nin hemen üstünde beynit dakikalar sonra başlar: 250 °C'de 14 dk; 100 s'lik bekleme sonra suda %88,9 martenzit bırakır.
    expect(squash(card('kesintili').description)).toContain("M_s'nin hemen üstündeki bir banyoda, içi ile yüzeyi aynı sıcaklığa gelene dek bekletilir; beynit başlamadan çıkarılıp soğutulur.");
    expect(start(250) / 60).toBeGreaterThan(13);
    expect(row({ temp: 250, hold: '100', quench: true }, 'martensite')).toBe('%88,9');
    // Tel kartı pekleşmede biter. Isıtılan tele ne olduğu, bağlandığı sayfanın kapısıdır; o sayfanın testi yasağı bu kartta da koşar.
    expect(squash(card('tel').description)).toBe('Yumuşak demir tel büküldükçe sertleşir, ama bu martenzit değildir. Telin içinde dislokasyon denen kristal kusurları çoğalır ve birbirini engeller; buna pekleşme denir.');
    // "Nerede bozulur?"un yön sözcükleri; sürekli soğumanın daha geç ve daha soğukta başladığını birim testi sayısal çözümle sınar.
    expect(concept.data.breaks.map(({ why }) => squash(why))).toEqual([
      'TTT eğrisi sabit sıcaklık içindir. Sürekli soğumada dönüşüm daha geç ve daha düşük sıcaklıkta başlar; onu sürekli soğuma (CCT) diyagramı gösterir. TTT burnuna hiç değmeyen sabit hızlı bir soğuma bu yüzden güvenli taraftadır.',
      'Yüzey burnun önünden geçerken iç daha yavaş soğur ve perlite dönebilir. Sertlik yalnızca yüzeyde kalır.',
      'Krom, molibden, nikel ve manganez burnu sağa iter. Böyle bir çelik yağda, bazıları havada bile martenzit olur.',
      "Karbon arttıkça M_s düşer ve artık östenit çoğalır. Karbonu az çelikte burun solda kalır, martenzit de daha yumuşaktır.",
    ]);
    // Sürekli soğuyan parçanın yapısı bu diyagramdan okunmaz: kılıç ve kalın mil kartları bunu söyler.
    expect(squash(card('kilic').description)).toContain('Soğuma süreklidir: paylar bu diyagramdan okunmaz.');
    expect(squash(card('kalin').description)).toBe('Suya atılan kalın milin yüzeyi martenzit, içi perlit olabilir. Hangi soğumada hangi yapının çıkacağını sürekli soğuma (CCT) diyagramı, içinin ne kadar geç soğuduğunu ise ısı iletimi söyler.');
  });
});
