import { describe, expect, it } from 'vitest';
import { computeLayout, omegaX } from '@/components/sims/bode/geometry';
import { readoutRows } from '@/components/sims/bode/text';
import { amplitudeRatio, decibels, phaseShift, straightLine } from '@/lib/physics/bode';
import { amplitudePeak } from '@/lib/physics/resonance';
import { systemOf, type BodeParams } from '@/lib/sim/bode.sim';
import { evaluateConditions } from '@/lib/sim/conditions';
import { formatById } from '@/lib/sim/display';
import type { SimParams } from '@/lib/sim/types';
import { stringsIn } from '../support/content';
import { comma, conceptOf, gridOf, simOf, squash } from '../support/page';

/**
 * Bode Diyagramı sayfasına özgü iddialar: çekirdek cümleleri, kapı, görevler, hazır ayarlar, quiz, kartlar, formüller,
 * türetim ve çözümlü örnek, ulaşılabilen 682 durumun modeline karşı. Ortak kurallar `content.test.ts` içindedir.
 */
const concept = conceptOf('me.control.frequency-response.bode-plot');
const config = concept.data.sim!;
const sim = simOf(concept);
type Solved = Record<'omega' | 'corner' | 'relative' | 'tau' | 'ratio' | 'db' | 'drop' | 'phase', number>;
const defaults = sim.normalize(config.defaults) as unknown as BodeParams;
const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, config.defaults) as unknown as BodeParams;
const controls = new Set([...config.primary, ...config.secondary]);
const grid = (id: 'logOmega' | 'logCorner') => (controls.has(id) ? gridOf(sim.range(id, config.defaults)) : [defaults[id]]);
const choices: BodeParams['walls'][] = controls.has('walls') ? ['bir', 'iki'] : [defaults.walls];
const states: BodeParams[] = grid('logOmega').flatMap((logOmega) => grid('logCorner').flatMap((logCorner) => choices.map((walls) => ({ logOmega, logCorner, walls }))));
const solve = (params: BodeParams | SimParams) => sim.solve({ ...params }) as unknown as Solved;
const at = (logOmega: number, logCorner = 0, walls: BodeParams['walls'] = 'bir'): BodeParams => ({ logOmega, logCorner, walls });
const minus = (text: string) => text.replace('-', '−');
const degrees = (rad: number) => (rad * 180) / Math.PI;
/** Elle: tek duvarın genlik oranı, doğrudan formülden */
const single = (x: number) => 1 / Math.sqrt(1 + x * x);

type Challenge = (typeof config.challenges)[number];
const [extend, second] = config.challenges as [Challenge, Challenge];
const holds = (p: BodeParams, challenge: Challenge) => evaluateConditions(challenge.conditions, { ...p, ...sim.solve({ ...p }) });
const row = (p: BodeParams, id: string) => squash(readoutRows(sim.solve({ ...p }), false).find((entry) => entry.id === id)!.value);

const sentencesOf = (text: string) => squash(text).split(/(?<=[.!?])\s+(?=[\p{Lu}\dωτ−])/u).filter(Boolean);
const body = concept.body.trim().split(/\n\s*\n/u).map((paragraph) => paragraph.replace(/<Canli id="(\w+)" \/>/gu, '{$1}').replaceAll('**', ''));

/**
 * Denklemin çözümü mü: τ·y₁′ + y₁ = u, τ·y₂′ + y₂ = y₁ ve u = sin ωt iken y = M·sin(ωt + φ) her anda denklemi sağlar.
 * Aynı frekanstaki tek sinüsün kalıcı çözüm olduğunu gösterir.
 */
const solvesEquation = (p: BodeParams, q: Solved): boolean => {
  const one = { ratio: single(q.relative), phase: -Math.atan(q.relative) };
  const stages = p.walls === 'iki' ? [one, { ratio: q.ratio, phase: (q.phase * Math.PI) / 180 }] : [{ ratio: q.ratio, phase: (q.phase * Math.PI) / 180 }];
  return [0.1, 0.9, 2.2, 4.7].every((angle) => {
    const outputs = [Math.sin(angle), ...stages.map(({ ratio, phase }) => ratio * Math.sin(angle + phase))];
    return stages.every(({ ratio, phase }, i) => Math.abs(q.tau * q.omega * ratio * Math.cos(angle + phase) + outputs[i + 1]! - outputs[i]!) < 1e-9);
  });
};

describe('Bode Diyagramı', () => {
  it('çekirdek süresi en çok 420 s', () => {
    expect(concept.time.core.seconds).toBeLessThanOrEqual(420);
  });

  it('çekirdeğin her cümlesi ulaşılabilen her durumda doğrudur; tabloda olmayan cümle yoktur', () => {
    expect(states).toHaveLength(31 * 11 * 2);
    type Check = (p: BodeParams, q: Solved) => boolean;
    const always: Check = () => true;
    const [before, after] = [solve(defaults), solve(shown)];
    const near = (a: number, b: number, tolerance = 0.01) => Math.abs(a - b) <= tolerance * Math.abs(b);
    const log: Check = (_, q) => near(q.db, 20 * Math.log10(q.ratio), 1e-9);
    const tenth: Check = (p, q) => log(p, q) && near(after.ratio, before.ratio / 10) && comma(before.db, 0) === '-20' && comma(after.db, 0) === '-40' && near(10 ** (-20 / 20), 0.1, 1e-12);
    const hundredth: Check = (p, q) => tenth(p, q) && near(before.ratio, 1 / 10) && near(after.ratio, 1 / 100);
    const steady: Check = (p, q) => solvesEquation(p, q);
    const lagging: Check = (_, q) => q.phase < 0 && q.phase > -180;
    const wide = computeLayout(840, 436);
    const equalSteps: Check = () => near(omegaX(wide, 10) - omegaX(wide, 1), omegaX(wide, 100) - omegaX(wide, 10), 1e-12) && near(omegaX(wide, 5) - omegaX(wide, 0.5), omegaX(wide, 10) - omegaX(wide, 1), 1e-12);
    const smaller: Check = (_, q) => decibels(1) === 0 && q.db < 0 && q.ratio < 1 && q.ratio > 0;
    /** Aynı köşeyle, verilen frekansta eğrinin yüksekliği */
    const height = (p: BodeParams, x: number, stages = 1) => decibels(amplitudeRatio(x * solve(p).corner, { corner: solve(p).corner, stages }));
    const flat: Check = (p) => height(p, 1) > -3.05 && height(p, 0.3) > -0.4;
    const slope: Check = (p) => [10, 30, 100].every((x) => near(height(p, 10 * x) - height(p, x), -20, 0.005));
    const corner: Check = (p, q) => near(q.tau, 1 / q.corner, 1e-12) && flat(p, q) && slope(p, q);
    // Kalın duvarın kütlesi, onunla zaman sabiti büyür: τ = m″/(2ρc).
    const thicker: Check = (p, q) => q.corner === 1 || solve({ ...p, logCorner: 0 }).tau > q.tau;
    const live: Check = (p, q) => squash(formatById(sim, sim.solve({ ...p }), 'phase')) === `−${Math.round(-q.phase)}°` && q.phase <= -0.5;
    const sums: Check = (p, q) => near(solve({ ...p, walls: 'iki' }).db, 2 * solve({ ...p, walls: 'bir' }).db, 1e-9) && near(height(p, 1000, 2) - height(p, 100, 2), 2 * (height(p, 1000) - height(p, 100)), 1e-9) && q.db < 0;
    /** 200 kg/m² duvarda 100 Hz bas ile 1000 Hz tiz */
    const heard = (hertz: number) => amplitudeRatio(2 * Math.PI * hertz, { corner: (2 * 413) / 200, stages: 1 });
    const extended: Check = (p, q) => !holds(p, extend) || (q.tau < solve(shown).tau && q.corner > solve(shown).corner && q.db > -3.05 && q.omega >= 5);
    const needsTwo: Check = (p, q) => !holds(p, second) || (p.walls === 'iki' && solve({ ...p, walls: 'bir' }).db > -20 && sums(p, q));
    const table: ReadonlyArray<[string, Check]> = [
      ['Komşu müziği açınca duvarın bu yanına en çok bas gelir; tizler neredeyse duyulmaz.', () => near(heard(100), 10 * heard(1000))],
      ['Aynı duvar hangi sesi ne kadar kısar?', always],
      ['Duvara gelen sesin genliğini değiştirmeden frekansını yükseltiyorsun.', () => before.omega === 10 && after.omega === 100 && before.corner === after.corner && defaults.walls === shown.walls],
      ["Bode diyagramında okuduğun değer −20 dB'den −40 dB'ye iniyor.", tenth],
      ['Duvarın arkasına geçen sesin genliğine ne olur?', always],
      ["−40, sayı olarak −20'nin iki katıdır; ama dB bir logaritmadır.", log],
      ["20 dB'lik her basamakta genlik onda birine iner.", tenth],
      ["Merdiven gibi oku: 20 dB'lik her basamakta genlik onda birine iner.", tenth],
      ['Çıkış, girişin onda birinden yüzde birine düştü.', hundredth],
      ['20 dB, yirmi kat demek değildir; dB bir logaritmadır.', log],
      ['Duvara tek frekanslı, genliği sabit bir ses gelsin.', always],
      ['Geçici cevap sönünce arkada aynı frekansta bir dalga kalır; buna kalıcı rejim denir.', steady],
      ['Değişen yalnızca genlik ve gecikmedir.', steady],
      ['Doğrusal ve kararlı her sistem sinüse böyle cevap verir.', steady],
      ['Bu iki değişimin frekansa göre çizimi frekans cevabıdır; Bode diyagramı onu logaritmik eksende verir.', equalSteps],
      ['Yatayda eşit aralık eşit kattır: on kat frekans bir dekattır.', equalSteps],
      ['Genlik eğrisi genlik oranını (çıkış / giriş) desibelle (dB) yazar.', log],
      ['0 dB aynı genliktir; eksi değer yön değil, daha küçük bir çıkış bildirir.', smaller],
      ['Gecikmeyi faz (φ) söyler: eksi faz, çıkış geride demektir; şu an {phase}.', (p, q) => lagging(p, q) && steady(p, q) && live(p, q)],
      ['Yalnızca kütlesiyle direnen tek duvar birinci mertebe bir sistemdir.', steady],
      ['Eğrisi köşe frekansına (ωₖ = 1/τ) kadar neredeyse düzdür; köşenin çok üstünde her dekatta 20 dB iner.', corner],
      ['Duvar kalınlaştıkça τ uzar, köşe sola kayar.', thicker],
      ["Art arda iki duvar birbirini etkilemiyorsa dB'ler toplanır, yokuş iki kat dikleşir.", sums],
      ['M genlik oranıdır; doğrusal ve kararlı sistemin kalıcı rejiminde geçerlidir.', steady],
      ['ω girişin açısal frekansı, τ zaman sabitidir.', corner],
      ['Kazancı 1 olan birinci mertebede geçerlidir.', steady],
      ['Doğrusal ve kararlı sistem kalıcı rejimde sinüsün frekansını değiştirmez; yalnızca genliğini ve fazını değiştirir.', steady],
      ['Köşede (ωₖ = 1/τ) birinci mertebe sistemin genlik eğrisi 3 dB aşağıdadır, çıkışı 45° geridedir.', (p) => comma(height(p, 1), 0) === '-3' && Math.round(degrees(phaseShift(1, { corner: 1, stages: 1 }))) === -45],
      ['Birinci mertebe sistemin eğrisi köşenin çok üstünde dekatta 20 dB iner; art arda, birbirini etkilemeyen iki tanesininki 40 dB.', (p, q) => slope(p, q) && sums(p, q)],
      ['Komşudan neden en çok bas duyulur?', () => heard(100) > heard(1000)],
      ['Köşeyi ve yokuşu kullanarak yaz.', always],
      ["ω'yı en az 5 rad/s yap; top −3 dB'nin altına inmesin.", (p, q) => !holds(p, extend) || (q.omega >= 5 && comma(q.drop, 1) <= '3,0')],
      ['ω ≥ 5 ve top ≥ −3 dB', always],
      ['Eğri köşe frekansına kadar neredeyse düzdür.', flat],
      ["ω'yı 5 ile 10 rad/s arasına getir, sonra köşeyi ona yetiştir.", (p, q) => !holds(p, extend) || (q.omega >= 5 && q.omega <= 10)],
      ['Duvar inceldi, τ kısaldı, köşe sağa kaydı: düzlük bu frekansa uzandı.', extended],
      ["ω 10 rad/s'nin altındayken topu −20 dB'ye ya da altına indir.", (p, q) => !holds(p, second) || (q.omega < 10 && q.ratio <= 0.1006)],
      ['ω < 10 ve top ≤ −20 dB', always],
      ["Tek duvarla en alçak köşede bile kaç dB'ye inebildiğine bak.", (p, q) => p.walls === 'iki' || q.omega >= 10 || q.db > -20],
      ['Sonra duvar sayısını değiştir.', needsTwo],
      ["Tek duvar bu frekanslarda −20 dB'ye varamıyordu.", needsTwo],
      ["İki duvarın dB'leri toplandı, genlik oranları çarpıldı.", (p, q) => needsTwo(p, q) && near(solve({ ...p, walls: 'iki' }).ratio, solve({ ...p, walls: 'bir' }).ratio ** 2, 1e-9)],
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
      ...config.challenges.flatMap((c) => [c.goal, c.short ?? '', c.hint, c.success].flatMap(sentencesOf)),
    ];
    const checks = new Map(table.map(([sentence, check]) => [squash(sentence), check]));
    expect(core.filter((sentence) => !checks.has(sentence))).toEqual([]);
    expect([...checks.keys()].filter((sentence) => !core.includes(sentence))).toEqual([]);
    const wrong: string[] = [];
    for (const p of states) {
      const q = solve(p);
      for (const [sentence, check] of checks) if (!check(p, q)) wrong.push(`${JSON.stringify(p)}: ${sentence}`);
    }
    expect(wrong.slice(0, 10)).toEqual([]);
  });

  it('kapının tek doğru seçeneği modelden: eğri 20 dB inince genlik onda birine iner', () => {
    const { prompt, options } = concept.data.predict;
    expect([defaults, shown]).toEqual([at(1), at(2)]);
    const [before, after] = [solve(defaults), solve(shown)];
    // Sorunun kendisi frekansın katını söylemez: "on katına" görenin "onda birine" demesi tahmin olmazdı.
    expect(after.omega / before.omega).toBe(10);
    expect(squash(prompt)).not.toMatch(/10|on kat|rad\/s/iu);
    expect(squash(prompt)).toContain(`${minus(comma(before.db, 0))} dB'den ${minus(comma(after.db, 0))} dB'ye iniyor`);
    const times = Math.round(before.ratio / after.ratio);
    const claims = { yari: 2, onda: 10, yirmide: 20 } as Record<string, number>;
    expect(options.filter((option) => option.correct).map((option) => option.id)).toEqual(Object.keys(claims).filter((id) => claims[id] === times));
    expect(options.map((option) => [option.id, option.label])).toEqual([['yari', 'Yarısına iner'], ['onda', 'Onda birine iner'], ['yirmide', 'Yirmide birine iner']]);
    expect(options.filter((option) => option.correct)).toHaveLength(1);
  });

  it('kilitli kapının altındaki çekirdek kapının cevabını vermez', () => {
    const locked = [...body, ...concept.cards.sticky.map((entry) => entry.text), ...concept.data.formulas.filter((f) => !f.depth).map((f) => f.note ?? ''), concept.cards.selfExplainPrompt];
    for (const text of locked) {
      expect(squash(text)).not.toMatch(/onda bir|yüzde bir|on kat küç|kat küç|yarı|1\/10|0,1|0,01|−20|−40|ters orantı/iu);
      // 20 dB'lik inişin yanında genliğe ne olduğu yazmaz.
      for (const sentence of sentencesOf(text)) if (/\d0 dB/u.test(sentence)) expect(sentence).not.toMatch(/oran|küçül|katı/iu);
    }
    // Quiz de kapının altında açık durur: −20 dB'yi anan sorunun metni ve seçenekleri onun hangi oran olduğunu yazmaz.
    for (const item of concept.cards.quiz) {
      const asked = squash([item.prompt, ...(item.type === 'choice' ? item.options.map((option) => option.label) : [])].join(' '));
      if (/−(?:20|40) dB/u.test(asked)) expect(asked, item.id).not.toMatch(/onda bir|yüzde bir|1\/10|10 katı/iu);
    }
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['phase']);
    const gated = concept.data.predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : []));
    expect(gated).toEqual(['db-is-a-plain-number']);
    expect(gated).not.toContain(concept.data.misconceptions[0]!.id);
    for (const entry of concept.misconceptions.filter(({ id }) => gated.includes(id)))
      for (const { text } of stringsIn(entry.data)) expect(squash(text)).not.toMatch(/onda bir|yüzde bir|on kat|1\/10|10 kat/iu);
  });

  it('görevler: gösteri sonundan iki kontrolle, birçok değerle; hazır ayar bitirmez; koşul tabloyla aynı', () => {
    const done = (challenge: Challenge) => states.filter((p) => holds(p, challenge));
    const name = (p: BodeParams) => `${solve(p).omega};${solve(p).corner};${p.walls}`;
    expect(done(extend).map(name).sort()).toEqual([
      '5;5;bir', '5;6.3;bir', '5;7.9;bir', '5;10;bir', '6.3;6.3;bir', '6.3;7.9;bir', '6.3;10;bir', '7.9;7.9;bir', '7.9;10;bir', '10;10;bir', '5;7.9;iki', '5;10;iki', '6.3;10;iki',
    ].sort());
    expect(done(second).map(name).sort()).toEqual([
      '3.2;1;iki', '4;1;iki', '5;1;iki', '6.3;1;iki', '7.9;1;iki', '4;1.3;iki', '5;1.3;iki', '6.3;1.3;iki', '7.9;1.3;iki', '5;1.6;iki', '6.3;1.6;iki', '7.9;1.6;iki', '6.3;2;iki', '7.9;2;iki', '7.9;2.5;iki',
    ].sort());
    for (const challenge of config.challenges) {
      const alone = (start: BodeParams) => [
        ...grid('logOmega').map((logOmega) => ({ ...start, logOmega })), ...grid('logCorner').map((logCorner) => ({ ...start, logCorner })), ...choices.map((walls) => ({ ...start, walls })),
      ].filter((p) => holds(p, challenge));
      expect(alone(shown), challenge.id).toEqual([]);
      // Açılıştan (Sıfırla) tek dokunuşla yalnızca en ince duvar ilk görevi bitirir.
      expect(alone(defaults), challenge.id).toEqual(challenge === extend ? [at(1, 1)] : []);
      for (const preset of config.presets) for (const start of states) expect(holds(sim.normalize(preset.values, { ...start }) as unknown as BodeParams, challenge), `${preset.id} ${challenge.id}`).toBe(false);
    }
    const read = (p: BodeParams) => Number(row(p, 'db').replace(' dB', '').replace('−', '-').replace(',', '.'));
    const mismatched = states.filter((p) => holds(p, extend) !== (solve(p).omega >= 5 && read(p) >= -3) || holds(p, second) !== (solve(p).omega < 10 && read(p) <= -20));
    expect(mismatched).toEqual([]);
    expect(config.challenges.map(({ id, unlocks }) => [id, unlocks])).toEqual([['duzlugu-uzat', 'algilayici'], ['ikinci-duvar', 'komsu']]);
  });

  it('hazır ayarların durumu ve açıklaması modelden', () => {
    expect(config.presets.map(({ id, label, values }) => [id, label, values])).toEqual([
      ['kosede', 'Tam köşede', at(0)],
      ['duzlukte', 'Düzlükte', at(-1)],
      ['iki-duvar', 'İki duvarla yokuşta', at(1, 0, 'iki')],
    ]);
    const texts = config.presets.map(({ values, description }) => {
      const p = values as unknown as BodeParams;
      const q = solve(p);
      const omega = q.omega === q.corner ? 'ω = ωₖ = 1 rad/s' : `ω = ${String(q.omega).replace('.', ',')} rad/s, ωₖ = 1 rad/s`;
      expect(squash(description!)).toBe(`${omega}, ${p.walls} duvar: ${row(p, 'db')}, genlik oranı ${row(p, 'ratio')}, faz ${row(p, 'phase')}.`);
      return [row(p, 'db'), row(p, 'ratio'), row(p, 'phase')];
    });
    // Elle: 1/√2, 1/√1,01 ve 1/101
    expect(texts).toEqual([['−3,0 dB', '0,71', '−45°'], ['0,0 dB', '1,00', '−6°'], ['−40,1 dB', '0,0099', '−169°']]);
  });

  it('quiz: doğru seçenekler ve sayılar modelden; harfleri farklı; seçenekler aynı biçimde', () => {
    const quiz = concept.cards.quiz.map((item) => {
      if (item.type !== 'choice') throw new Error(`${item.id} seçmeli olmalı`);
      const labels = item.options.map((option) => squash(option.label));
      return { ...item, labels, right: squash(item.options.find((option) => option.id === item.correct)!.label), ask: squash(item.prompt), why: squash(item.explanation) };
    });
    type Item = (typeof quiz)[number];
    const [q1, q2, q3] = quiz as [Item, Item, Item];
    // q1: 40 dB'lik farkın katı. Çeldiriciler: −60/−20 ve 60 − 20
    expect(q1.ask).toContain("birinin genlik eğrisi −20 dB'de, öbürününki −60 dB'de. Birincinin çıkış genliği ikincininkinin kaç katıdır?");
    expect(q1.labels).toEqual([`${60 / 20} katı`, `${60 - 20} katı`, `${Math.round(10 ** ((60 - 20) / 20))} katı`]);
    expect(q1.right).toBe('100 katı');
    expect(q1.why).toBe('Aralarında 40 dB, yani iki basamak var; her biri genliği onda birine indirir: 10 × 10 = 100.');
    // q2: köşenin on katında 30 kPa'nın 1/√101'i
    expect(q2.ask).toContain("Köşe frekansı 0,5 rad/s olan birinci mertebe bir basınç ölçer, genliği 30 kPa olan 5 rad/s'lik bir dalgalanmayı ölçüyor.");
    const read = 30 * amplitudeRatio(5, { corner: 0.5, stages: 1 });
    expect(read).toBeCloseTo(30 / Math.sqrt(101), 9);
    expect(q2.labels).toEqual([`${Math.round(read)} kPa`, '0 kPa', '30 kPa']);
    expect(q2.right).toBe('3 kPa');
    expect(q2.why).toBe("Frekans köşenin bir dekat üstündedir: eğri −20 dB'de, genlik onda birdedir. Köşe dalgayı kesmez, yokuşu başlatır.");
    expect(decibels(amplitudeRatio(5, { corner: 0.5, stages: 1 }))).toBeCloseTo(-20, 1);
    // q3: iki eşit direnç: oran R/(R + R) = 1/2 ve faz 0
    expect(q3.ask).toContain('İki eşit dirençli bir gerilim bölücü her frekansta −6 dB ve 0° faz veriyor.');
    expect(comma(decibels(1 / (1 + 1)), 0)).toBe('-6');
    expect(q3.labels).toEqual(['Yarı genlikte, girişe zıt', 'Yarı genlikte, girişle birlikte', 'Aynı genlikte, girişe zıt']);
    expect(q3.right).toBe('Yarı genlikte, girişle birlikte');
    expect(q3.why).toBe('Eksi dB yön değil küçüklük bildirir: −6 dB yaklaşık yarısıdır. Yönü faz söyler: 0° iken ikisi birlikte yükselir, birlikte alçalır.');
    expect(quiz.map((item) => item.correct)).toEqual(['c', 'a', 'b']);
    for (const item of quiz) for (const text of [...body, ...concept.cards.sticky.map((entry) => entry.text)]) expect(squash(text), item.id).not.toContain(item.right);
    expect(quiz.map((item) => item.misconception?.id).sort()).toEqual(concept.data.misconceptions.map((entry) => entry.id).sort());
  });

  it('tekrar kartlarının cevapları tam metniyle ve modelden', () => {
    expect(concept.cards.flashcards.map(({ front, back }) => [squash(front), squash(back)])).toEqual([
      ['−6 dB, −20 dB ve −40 dB hangi genlik oranlarıdır?', 'Yaklaşık 1/2, tam 1/10 ve tam 1/100.'],
      ['Köşenin çok üstünde frekans bir dekat artarsa birinci mertebe sistemin eğrisine ve çıkışına ne olur?', 'Eğri 20 dB iner, çıkışın genliği onda birine düşer.'],
      ['Birinci mertebe sistemin köşe frekansı kaçtır? Orada genlik oranı ve faz nedir?', "ωₖ = 1/τ. Genlik oranı 0,71 (−3 dB), faz −45°'dir."],
      ['Art arda bağlı, birbirini etkilemeyen iki sistemin genlik oranı ve dB değeri nasıl bulunur?', "Genlik oranları çarpılır, dB'ler toplanır."],
    ]);
    expect([decibels(1 / 2), decibels(1 / 10), decibels(1 / 100)].map((db) => comma(db, 2))).toEqual(['-6.02', '-20.00', '-40.00'].map((text) => text.replace('.', ',')));
    const far = [100, 1000].map((omega) => amplitudeRatio(omega, { corner: 1, stages: 1 }));
    expect(far[0]! / far[1]!).toBeCloseTo(10, 2);
    expect([comma(single(1), 2), comma(decibels(single(1)), 0), Math.round(degrees(phaseShift(3, { corner: 3, stages: 1 })))]).toEqual(['0,71', '-3', -45]);
  });

  it('formüller ve türetim tam metniyle; bağıntılar modeldekidir', () => {
    const { formulas, derivation } = concept.data;
    // Tek duvara ait bağıntılar adlarında bunu söyler: iki duvarda faz da yokuş da iki kattır.
    expect(formulas.map(({ label }) => label)).toEqual(['Desibel', 'Tek duvarın genlik oranı', 'Tek duvarın fazı', 'Tek duvarın köşeli çizimi (asimptotlar)', 'Art arda bağlı sistemler']);
    expect(formulas.map(({ id, latex, depth }) => [id, latex, depth])).toEqual([
      ['desibel', '\\begin{gathered} M_\\text{dB} = 20\\log_{10} M \\\\[4pt] M = \\frac{\\text{çıkışın genliği}}{\\text{girişin genliği}} \\end{gathered}', false],
      ['genlik', '\\begin{gathered} M = \\frac{1}{\\sqrt{1 + (\\omega/\\omega_k)^2}} \\\\[6pt] \\omega_k = \\frac{1}{\\tau} \\end{gathered}', false],
      ['faz', '\\varphi = -\\arctan\\frac{\\omega}{\\omega_k}', true],
      ['koseli', '\\begin{aligned} \\omega \\le \\omega_k: \\; & M_\\text{dB} \\approx 0 \\\\ \\omega > \\omega_k: \\; & M_\\text{dB} \\approx -20\\log_{10}\\frac{\\omega}{\\omega_k} \\end{aligned}', true],
      ['art-arda', '\\begin{gathered} M = M_1 M_2 \\\\ M_\\text{dB} = M_{1,\\text{dB}} + M_{2,\\text{dB}} \\end{gathered}', true],
    ]);
    const notes = formulas.map((formula) => squash(formula.note ?? ''));
    expect(notes[2]).toBe("Faz eğrisi 0°'den başlar, köşede −45°'den geçer, −90°'ye yaklaşır. Rezonans sayfası aynı gecikmeyi artı işaretle yazar.");
    const error = (stages: number) => comma(straightLine(2, { corner: 2, stages }) - decibels(amplitudeRatio(2, { corner: 2, stages })), 1);
    expect(notes[3]).toBe(`En büyük hatası köşededir: gerçek eğri tek duvarda ${error(1)} dB, iki duvarda ${error(2)} dB aşağıdadır.`);
    expect([error(1), error(2)]).toEqual(['3,0', '6,0']);
    expect(notes[4]).toBe('İkinci sistem birincinin çıkışını değiştirmiyorsa geçerlidir. Fazlar da toplanır.');
    for (const p of states) {
      const q = solve(p);
      const x = q.omega * q.tau;
      const stages = systemOf(p).stages;
      expect(q.ratio).toBeCloseTo(single(x) ** stages, 12);
      expect(q.phase).toBeCloseTo(-stages * degrees(Math.atan(x)), 9);
    }
    expect(derivation.map((step) => [step.title, step.latex])).toEqual([
      ['Duvarın hareketi', "m''\\dot{v} = (2u - y) - y, \\qquad y = \\rho c\\,v"],
      ['Zaman sabiti', "\\tau\\dot{y} + y = u, \\qquad \\tau = \\frac{m''}{2\\rho c}"],
      ['Dik üçgen', 'A^2 = (MA)^2 + (\\omega\\tau MA)^2'],
      ['Genlik oranı ve faz', 'M = \\frac{1}{\\sqrt{1 + (\\omega/\\omega_k)^2}}, \\qquad \\tan\\varphi = -\\frac{\\omega}{\\omega_k}'],
      ['Yokuş', 'M \\approx \\frac{\\omega_k}{\\omega} \\;\\Rightarrow\\; M_\\text{dB} \\approx -20\\log_{10}\\frac{\\omega}{\\omega_k}'],
    ]);
    // Telefonun gördüğü iki satırlık yazımlar aynı bağıntılardır.
    expect(derivation.map((step) => step.latexNarrow)).toEqual([
      "\\begin{gathered} m''\\dot{v} = (2u - y) - y \\\\ y = \\rho c\\,v \\end{gathered}",
      undefined,
      undefined,
      '\\begin{aligned} M &= \\frac{1}{\\sqrt{1 + (\\omega/\\omega_k)^2}} \\\\ \\tan\\varphi &= -\\frac{\\omega}{\\omega_k} \\end{aligned}',
      '\\begin{aligned} M &\\approx \\frac{\\omega_k}{\\omega} \\\\ M_\\text{dB} &\\approx -20\\log_{10}\\frac{\\omega}{\\omega_k} \\end{aligned}',
    ]);
    expect(derivation.map((step) => squash(step.text))).toEqual([
      "u duvara gelen, y arkasına geçen ses basıncı, v duvarın hızıdır. m″ metrekare başına kütle, ρc havanın yoğunluğu ile ses hızının çarpımıdır. Öndeki basınç gelen ile yansıyan dalganın toplamıdır: u + (u − y) = 2u − y.",
      'v yerine y/(ρc) yazılır. Suya daldırılan termometrenin denklemi de budur; ağır duvarın zaman sabiti uzundur.',
      "u = A sin ωt ise kalıcı rejimde y = MA sin(ωt + φ) olur. τẏ'nin genliği ωτMA'dır; kendisi y'den çeyrek tur öndedir. Aralarında çeyrek tur olan iki sinüs toplanınca genlikleri Pisagor'la birleşir.",
      "ωₖ = 1/τ'dur. Toplam, yani giriş, y'nin önündedir; çıkış geride kaldığı için φ eksidir.",
      'Köşenin çok üstünde frekans on katına çıkınca genlik onda birine, eğri 20 dB aşağı iner.',
    ]);
    // Birinci ve ikinci adım: duvarın hareket denklemi modelin çözümüyle her anda sağlanır (kütle ve hava elle verilir).
    const [mass, air] = [200, 413];
    const wall = { corner: (2 * air) / mass, stages: 1 };
    for (const omega of [0.7, 4.13, 60]) {
      const [M, phi] = [amplitudeRatio(omega, wall), phaseShift(omega, wall)];
      for (const t of [0.01, 0.4, 1.3]) {
        const [u, y] = [Math.sin(omega * t), M * Math.sin(omega * t + phi)];
        const acceleration = (M * omega * Math.cos(omega * t + phi)) / air;
        expect(mass * acceleration).toBeCloseTo(2 * u - y - y, 9);
      }
      // Üçüncü ve dördüncü adım: dik üçgen ve açısı
      expect(M ** 2 + ((omega / wall.corner) * M) ** 2).toBeCloseTo(1, 12);
      expect(Math.tan(phi)).toBeCloseTo(-omega / wall.corner, 9);
    }
    expect(decibels(amplitudeRatio(500, { corner: 1, stages: 1 }))).toBeCloseTo(-20 * Math.log10(500), 4);
  });

  it('"Nerede bozulur?" ve varsayımlar: rezonans eşiği modelden', () => {
    expect(concept.data.breaks.map(({ condition }) => condition)).toEqual(['İki duvar birbirine yakınsa', 'Sistemin rezonansı varsa', 'Çıkış sinüs olmaktan çıkarsa']);
    // Toplama kuralının koşulu; hesabı `tests/unit/bode.test.ts` içinde, yankının kendisiyle.
    expect(squash(concept.data.breaks[0]!.why)).toBe("Aradaki hava yay gibi davranır ve duvarları birbirine bağlar. dB'ler artık toplanmaz; bir frekansta rezonans doğar ve ses orada daha kolay geçer.");
    expect(squash(concept.data.breaks[1]!.why)).toBe("Sönüm oranı 0,71'in altındaki ikinci mertebe sistemde eğri köşeye gelmeden 0 dB'nin üstüne çıkar. Köşeli çizim bu tepeyi göstermez.");
    expect(amplitudePeak(0.71)).toBeNull();
    for (const zeta of [0.1, 0.4, 0.7]) {
      const peak = amplitudePeak(zeta)!;
      expect([peak.r < 1, peak.ratio > 1]).toEqual([true, true]);
    }
    expect(concept.data.assumptions.map(squash)).toContain('Art arda iki duvar aynıdır ve birbirini etkilemez: ikincinin girişi, birincinin çıkışıdır');
  });

  it('çözümlü örnek ve "Sıra sende" elle yapılan hesapla tutar', () => {
    const { worked } = concept.data;
    const [mass, air] = [200, 413];
    const wall = { corner: (2 * air) / mass, stages: 1 };
    expect(squash(worked.intro)).toBe(
      "Komşuyla arandaki duvarın her metrekaresi 200 kg'dır (m″ = 200 kg/m²). Havada ρc = 413 Pa·s/m. Yalnızca kütlesiyle direnen duvarın köşe frekansı 2ρc/m″'dir.",
    );
    expect(worked.steps.map(({ title, latex }) => [title, latex])).toEqual([
      ['Köşe frekansı', "\\omega_k = \\frac{2\\rho c}{m''}"],
      ['Bas', 'M \\approx \\frac{\\omega_k}{\\omega}'],
      ['Desibel', undefined],
      ['Tiz', undefined],
    ]);
    const steps = worked.steps.map((step) => squash(step.text));
    expect(steps[0]).toBe(`2 × 413 Pa·s/m ÷ 200 kg/m² = ${comma(wall.corner, 2)} rad/s. Bu ${comma(wall.corner / (2 * Math.PI), 2)} Hz'dir; kulağın duyduğu sesler 20 Hz'ten başlar, hepsi köşenin üstündedir.`);
    const omega = 2 * Math.PI * 100;
    const times = Math.round(omega / wall.corner);
    expect(steps[1]).toBe(`100 Hz'te ω = 2π × 100 = ${Math.round(omega)} rad/s, köşenin ${Math.round(omega)}/${comma(wall.corner, 2)} = ${times} katıdır. M ≈ 1/${times} = ${comma(1 / times, 4)}.`);
    const loss = (hertz: number) => minus(comma(decibels(amplitudeRatio(2 * Math.PI * hertz, wall)), 1));
    expect(steps[2]).toBe(`20 log₁₀(1/${times}) = ${loss(100)} dB.`);
    expect(minus(comma(20 * Math.log10(1 / times), 1))).toBe(loss(100));
    expect(steps[3]).toBe(`1000 Hz bir dekat daha yüksektir: eğri 20 dB daha iner, ${loss(1000)} dB. İki ses duvara aynı genlikle gelse de tizin arkadaki genliği basınkinin onda biridir.`);
    expect([comma(wall.corner, 2), times, loss(100), loss(1000)]).toEqual(['4,13', 152, '−43,6', '−63,6']);

    const { faded } = worked;
    expect(faded.given).toEqual({ logOmega: 1.6, logCorner: 0.6, walls: 'bir' });
    expect(squash(faded.prompt)).toContain('Zaman sabiti 0,25 s olan bir duvara açısal frekansı 40 rad/s olan bir dalga geliyor.');
    const key = solve(faded.given);
    expect([key.tau, key.omega]).toEqual([0.25, 40]);
    expect(faded.fields.map(({ id, unit, quantity }) => [id, unit, quantity])).toEqual([['kose', 'rad/s', 'corner'], ['oran', undefined, 'ratio'], ['inis', 'dB', 'drop']]);
    // Elle: 1/0,25 = 4; 1/√(1 + 10²) = 0,0995; 10·log₁₀ 101 = 20,04. Üçü de artıdır.
    expect(key.corner).toBe(4);
    expect(key.ratio).toBeCloseTo(0.0995, 4);
    expect(key.drop).toBeCloseTo(20.043, 3);
    expect(faded.fields.map((field) => squash(field.hint))).toEqual(['ωₖ = 1/τ', 'Önce ω/ωₖ oranını bul, sonra tek duvarın genlik oranı formülüne koy.', "20 log₁₀ M'yi hesapla ve eksi işaretini at."]);
    // Çözümlü örneğin köşe frekansını (4,13) yazan ve onunla devam eden cevap ilk iki alanda da kabul edilmez.
    expect(Math.abs(wall.corner - key.corner) / key.corner).toBeGreaterThan(faded.fields[0]!.tolerance);
    expect(Math.abs(amplitudeRatio(40, wall) - key.ratio) / key.ratio).toBeGreaterThan(faded.fields[1]!.tolerance);
    // Kökü unutan (1/101) ve 20 yerine 10 kullanan (10 dB) cevap kabul edilmez.
    expect(Math.abs(1 / 101 - key.ratio) / key.ratio).toBeGreaterThan(faded.fields[1]!.tolerance);
    expect(Math.abs(10.02 - key.drop) / key.drop).toBeGreaterThan(faded.fields[2]!.tolerance);
  });

  it('yanılgı ve gerçek dünya kartlarının sayıları, yönleri ve bağları', () => {
    const card = (id: string) => concept.misconceptions.find((entry) => entry.id === id)!.data;
    expect(concept.data.misconceptions.map(({ id }) => id)).toEqual(['corner-cuts-everything', 'negative-db-means-inverted', 'db-is-a-plain-number']);
    expect(squash(card('corner-cuts-everything').whyWrong)).toBe('Köşede kapanan bir şey yoktur. Birinci mertebe sistemin eğrisi orada yalnızca 3 dB aşağıdadır; sonra da birden düşmez, her dekatta 20 dB iner.');
    expect(squash(card('corner-cuts-everything').correct)).toBe('Köşenin üstünde çıkışı sıfır sayma, eğriden oku: frekans arttıkça genlik küçülür, ama sıfır olmaz.');
    expect(squash(card('negative-db-means-inverted').whyWrong)).toBe("Eksi işaret logaritmadan gelir: 1'den küçük her oranın logaritması eksidir. Genlik oranının kendisi hiçbir zaman eksi olmaz.");
    expect(squash(card('negative-db-means-inverted').correct)).toContain('ters yönde olması için fazın 180° olması gerekir.');
    expect(squash(card('db-is-a-plain-number').title)).toBe('dB iki katına çıkınca çıkış yarıya iner');
    expect(squash(card('db-is-a-plain-number').claim)).toBe("−40, −20'nin iki katıdır; öyleyse −40 dB'deki çıkışın genliği −20 dB'dekinin yarısıdır.");
    expect(squash(card('db-is-a-plain-number').correct)).toBe("Önce iki dB değerinin farkını al, sonra o farkın hangi genlik oranı olduğunu bul: dB'lerde çıkarmak, genliklerde bölmek demektir.");
    expect(concept.data.applications.map(({ id, verdict, preset, see }) => [id, verdict, preset, see])).toEqual([
      ['komsu', 'partial', undefined, undefined],
      ['algilayici', 'genuine', 'kosede', 'me.control.response.first-order-time-constant'],
      ['uzaklik', 'misattributed', undefined, undefined],
    ]);
    const text = (id: string) => squash(concept.data.applications.find((entry) => entry.id === id)!.description);
    const sensor = solve(at(0));
    expect(text('algilayici')).toBe(
      `Zaman sabiti 5 s olan termometrenin köşe frekansı ${comma(1 / 5, 1)} rad/s'dir. Suyun sıcaklığı bu frekansta dalgalanırsa gösterge dalganın ${comma(sensor.ratio, 2)}'ini ${Math.round(-sensor.phase)}° geriden gösterir; daha hızlı dalgalanma göstergede gittikçe silinir.`,
    );
    expect(text('algilayici')).toContain("0,2 rad/s'dir. Suyun sıcaklığı bu frekansta dalgalanırsa gösterge dalganın 0,71'ini 45° geriden");
    // Küresel yayılma: uzaklık iki katına çıkınca basınç genliği yarıya iner.
    expect(text('uzaklik')).toContain(`uzaklık iki katına çıkınca ses ${comma(-decibels(1 / 2), 0)} dB azalır.`);
    expect(text('komsu')).toContain('bas da tiz de yokuştadır, tiz daha aşağıda.');
  });
});
