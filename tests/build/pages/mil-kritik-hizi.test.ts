import { describe, expect, it } from 'vitest';
import { NEAR_TEXT, readoutRows } from '@/components/sims/whirl/text';
import { evaluateConditions } from '@/lib/sim/conditions';
import { getSim } from '@/lib/sim/registry';
import type { SimParams } from '@/lib/sim/types';
import { loadConcepts, stringsIn } from '../support/content';

/**
 * Mil Kritik Hızı sayfasına özgü iddialar: çekirdek cümleleri, kapı, formüller, görevler, hazır ayarlar, quiz, kartlar ve
 * çözümlü örneğin sayıları. Beklenen değerler burada elle yazılmış formüllerden gelir. Bütün sayfaların ortak kuralları
 * `content.test.ts`tedir.
 */
const CONCEPTS = loadConcepts();
const concept = CONCEPTS.find((entry) => entry.data.canonical_id === 'me.machine-design.shafts.critical-speed')!;
const resonance = CONCEPTS.find((entry) => entry.data.canonical_id === 'me.vibrations.forced.resonance-and-phase')!;
const balancing = CONCEPTS.find((entry) => entry.data.canonical_id === 'me.theory-of-machines.machine-dynamics.balancing')!;
const config = concept.data.sim!;
const sim = getSim(config.component);
const squash = (text: string) => text.replace(/\s+/g, ' ').trim();
const comma = (value: number, digits: number) => value.toFixed(digits).replace('.', ',');
const sentencesOf = (text: string) => squash(text).split(/(?<=[.!?])\s+(?=[\p{Lu}\d“])/u).filter(Boolean);

interface State { speed: number; diameter: number; span: number }
const [E, MASS, ZETA] = [200e9, 30, 0.1];
/** Fiziğin bağımsız karşılığı. Rijitlik [N/m] ve kritik hız [d/dk] */
const stiffnessOf = (diameter: number, span: number) => (48 * E * ((Math.PI * (diameter / 1000) ** 4) / 64)) / span ** 3;
const criticalOf = (diameter: number, span: number, mass = MASS) => (Math.sqrt(stiffnessOf(diameter, span) / mass) * 30) / Math.PI;
/** Ağır yanın yönü 1 alınınca milin merkezi karmaşık düzlemde q²/(1 − q² + 2iζq) noktasındadır. */
function rotorAt(q: number, zeta = ZETA) {
  const [re, im] = [1 - q * q, 2 * zeta * q];
  const size = re * re + im * im;
  const [x, y] = [(q * q * re) / size, (-q * q * im) / size];
  return { q, bend: Math.hypot(x, y), lead: (Math.atan2(-y, x) * 180) / Math.PI, offset: Math.hypot(x + 1, y) };
}
const rotor = ({ speed, diameter, span }: State) => rotorAt(speed / criticalOf(diameter, span));

const controls = [...config.primary, ...config.secondary];
const defaults = sim.normalize(config.defaults) as unknown as State;
const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, { ...defaults }) as unknown as State;
const grid = (id: keyof State): number[] => {
  if (!controls.includes(id)) return [defaults[id]];
  const { min, max, step } = sim.range(id, { ...defaults });
  return Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => Math.round((min + i * step) * 1e6) / 1e6);
};
const states: State[] = grid('diameter').flatMap((diameter) => grid('span').flatMap((span) => grid('speed').map((speed): State => ({ speed, diameter, span }))));
const near = (a: number, b: number, tolerance = 1e-6) => Math.abs(a - b) < tolerance;
const solve = (params: SimParams | State) => sim.solve({ ...params }) as Record<string, number>;
const row = (params: SimParams | State, id: string) => squash(readoutRows(solve(params), false).find((entry) => entry.id === id)!.value);

type Challenge = (typeof config.challenges)[number];
const [stiffTask, softTask] = config.challenges as [Challenge, Challenge];
const holds = (params: SimParams | State, challenge: Challenge) => evaluateConditions(challenge.conditions, { ...params, ...solve(params) });

const body = concept.body
  .trim()
  .split(/\n\s*\n/u)
  .map((paragraph) => paragraph.replace(/<Canli id="(\w+)" \/>/gu, '{$1}').replaceAll('**', ''));
const coreFormulas = concept.data.formulas.filter((formula) => !formula.depth);

describe('Mil Kritik Hızı', () => {
  it('çekirdek süresi en çok 420 s', () => {
    expect(concept.time.core.seconds).toBeLessThanOrEqual(420);
  });

  it('kapının tek doğru seçeneği modelden: kritik hızın üç katında ağır yan kavisin iç yanındadır', () => {
    expect([defaults, shown]).toEqual([{ speed: 750, diameter: 30, span: 0.8 }, { speed: 4500, diameter: 30, span: 0.8 }]);
    const { prompt, options } = concept.data.predict;
    expect(squash(prompt)).toBe('Milin ortasındaki diskin bir yanı biraz ağır. Mil, kritik hızının üç katında, hafif bir kavisle düzgün dönüyor. Diskin ağır yanı bu kavisin neresindedir?');
    expect(Math.round(rotor(shown).q)).toBe(3);
    // Ağır yanın kavis doğrultusundaki izdüşümü: artı ise dışta, eksi ise içte, sıfıra yakınsa dik.
    const along = Math.cos((rotor(shown).lead * Math.PI) / 180);
    const verdict = Math.abs(along) < 0.2 ? 'yan' : along > 0 ? 'dis' : 'ic';
    expect(options.filter((option) => option.correct).map(({ id }) => id)).toEqual([verdict]);
    // Yön sönüme bağlı değildir: sorunun sönümü söylememesi cevabı değiştirmez.
    for (const zeta of [0.01, 0.1, 0.5, 1]) expect(rotorAt(3, zeta).lead).toBeGreaterThan(130);
    expect(options.map(({ id, label }) => [id, squash(label)])).toEqual([
      ['dis', 'Kavisin dış yanında, eksenden uzakta'],
      ['ic', 'Kavisin iç yanında, eksene yakın'],
      ['yan', 'Yan tarafta, kavise dik yönde'],
    ]);
    const [angle, critical] = [comma(rotor(shown).lead, 0), Math.round(criticalOf(30, 0.8))];
    expect(Object.fromEntries(options.map(({ id, feedback }) => [id, squash(feedback)]))).toEqual({
      dis: `Kritik hızın altında öyledir. ${shown.speed} d/dk'da ise kavis ağır yanın ${angle}° gerisinde kalır: ağır yan içeri bakar.`,
      ic: `${shown.speed} d/dk'da kavis ağır yanın ${angle}° gerisindedir, neredeyse yarım tur. Ağır yan içeri bakar, kütle merkezi eksene yaklaşır.`,
      yan: `Bu, tam kritik hızdaki durumdur: ${critical} d/dk'da açı 90°'dir. ${shown.speed} d/dk'da ${angle}° olur, ağır yan içeri bakar.`,
    });
    expect([row(defaults, 'lead'), row(shown, 'lead'), row(shown, 'criticalSpeed')]).toEqual(['8°', '176°', '1505 d/dk']);
  });

  it('kilitli kapının altındaki çekirdek kapının cevabını vermez', () => {
    const answer = /içeri|içte|iç yan|yarım tur|zıt|ters|180|176|eksene (?:yak|kaçık)|merkezi dönme eksenin/iu;
    const locked = [...body, ...concept.cards.sticky.map((entry) => entry.text), ...coreFormulas.map((formula) => formula.note ?? ''), concept.cards.selfExplainPrompt, ...config.presets.map((preset) => preset.description!), ...concept.cards.quiz.map((item) => item.prompt)];
    for (const text of locked) expect(squash(text)).not.toMatch(answer);
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['stiffness', 'criticalSpeed', 'ratio']);
    // Kontrollerin altındaki notlar da kilitliyken okunur.
    for (const param of sim.params) expect(param.hint ?? '').not.toMatch(answer);
    const gated = [...new Set(concept.data.predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : [])))];
    expect(gated).toEqual(['heavy-side-always-out']);
    expect(gated).not.toContain(concept.data.misconceptions[0]!.id);
    for (const entry of concept.misconceptions.filter(({ id }) => gated.includes(id))) {
      for (const { text } of stringsIn(entry.data)) expect(squash(text)).not.toMatch(answer);
    }
  });

  it('çekirdeğin her cümlesi ulaşılabilen her durumda doğrudur; tabloda olmayan cümle yoktur', () => {
    expect(states).toHaveLength(121 * 21 * 11);
    type Check = (s: State) => boolean;
    /** Tanım, soru, hedef ya da modelin dışındaki bilgi */
    const always: Check = () => true;
    const rests = (s: State) => s.speed === 0;
    const critical = (s: State) => solve(s).criticalSpeed!;
    const atCritical = (s: State) => solve({ ...s, speed: critical(s) });
    const faster = (s: State): State => ({ ...s, speed: s.speed + 50 });
    const scaling: Check = (s) => near(critical({ ...s, diameter: 2 * s.diameter }) / critical(s), 4) && near(critical({ ...s, span: s.span / 2 }) / critical(s), 2.8, 0.05);
    const belongs: Check = (s) => near(critical(s), criticalOf(s.diameter, s.span)) && near(critical(s), (Math.sqrt((solve(s).stiffness! * 1000) / MASS) * 30) / Math.PI);
    /** Eğilme başına geri çekme ile atalet, kritik hızda eşittir; kalan, sönümün sınırladığı 1/(2ζ) katıdır. */
    const cancels: Check = (s) => near((MASS * ((critical(s) * Math.PI) / 30) ** 2) / stiffnessOf(s.diameter, s.span), 1) && near(atCritical(s).bend!, 1 / (2 * ZETA));
    const opensNear: Check = (s) => rotor(s).bend < 3 || Math.abs(rotor(s).q - 1) < 0.2;
    const gate: Check = () => row(shown, 'lead') === '176°' && 180 - rotor(shown).lead < 5;
    const inside: Check = (s) => gate(s) && rotor(shown).offset < 0.2 && rotor(defaults).offset > 1;
    const table: ReadonlyArray<[string, Check]> = [
      ['Dönen çelik mil, belli bir devirde atlama ipi gibi açılır: kritik hızı budur.', (s) => cancels(s) && opensNear(s)],
      ['Devri daha da artırırsan mile ne olur?', always],
      ['Milin ortasındaki diskin bir yanı biraz ağır.', always],
      ['Mil, kritik hızının üç katında, hafif bir kavisle düzgün dönüyor.', () => rotor(shown).bend > 1 && rotor(shown).bend < 1.2],
      ['Diskin ağır yanı bu kavisin neresindedir?', always],
      ['Kritik hızın altında öyledir.', (s) => rests(s) || s.speed >= critical(s) || solve(s).lead! < 90],
      ["4500 d/dk'da ise kavis ağır yanın 176° gerisinde kalır: ağır yan içeri bakar.", gate],
      ["4500 d/dk'da kavis ağır yanın 176° gerisindedir, neredeyse yarım tur.", gate],
      ['Ağır yan içeri bakar, kütle merkezi eksene yaklaşır.', inside],
      ["Bu, tam kritik hızdaki durumdur: 1505 d/dk'da açı 90°'dir.", () => row(defaults, 'criticalSpeed') === '1505 d/dk' && near(atCritical(defaults).lead!, 90)],
      ["4500 d/dk'da 176° olur, ağır yan içeri bakar.", gate],
      ['Hiçbir disk kusursuz dengeli değildir: kütle merkezi (G), milin merkezinden küçük bir kaçıklık (e) kadar uzaktadır.', always],
      ['Mil dönünce bu kaçıklık onu eğer.', (s) => rests(s) || solve(s).bend! > 0],
      ['Eğik mil, dönme ekseninin (O) çevresinde atlama ipi gibi dolanır; buna savrulma denir.', always],
      ['Düzgün dönüşte kavis değişmez, mil ileri geri yaylanmaz.', always],
      ['Rijitlik (k, şu an {stiffness}), milin ortasını 1 mm eğen kuvvettir.', (s) => near(solve(s).stiffness!, stiffnessOf(s.diameter, s.span) / 1000)],
      ['Rijitlik kavisi kapatmaya, diskin ataleti büyütmeye çalışır; ikisi de eğilmeyle (y) orantılıdır.', always],
      ['Kritik hızda (n_kr, şu an {criticalSpeed}) birbirini götürürler: eğilmeyi yalnızca sönüm sınırlar, mil en çok o civarda açılır.', (s) => cancels(s) && belongs(s) && opensNear(s)],
      ['Kritik hızı kaçıklık değil, rijitlik ile diskin kütlesi (m) belirler.', belongs],
      ['Dengeleme, ağır yanın karşısına ağırlık takarak kaçıklığı küçültür: eğilme azalır, kritik hız yerinde kalır.', belongs],
      ['Kavis ağır yanın gerisinden gelir.', (s) => rests(s) || solve(s).lead! > 0],
      ['Aradaki açı (φ) devirle büyür: çok yavaş dönüşte sıfıra yakındır, tam kritik hızda 90° olur.', (s) => (rests(s) || solve(faster(s)).lead! > solve(s).lead!) && near(atCritical(s).lead!, 90) && solve({ ...s, speed: critical(s) / 10 }).lead! < 1.5],
      [
        'Bu, Rezonans ve Faz sayfasındaki faz açısıdır; oradaki frekans oranı r, burada hız oranıdır: q = n/n_kr (şu an {ratio}).',
        (s) => near(solve(s).ratio!, s.speed / criticalOf(s.diameter, s.span)) && (rests(s) || near(solve(s).lead!, getSim('resonance').solve({ r: solve(s).ratio!, zeta: ZETA }).phase as number)),
      ],
      ['Makine kritik hızının yakınında çalıştırılmaz.', always],
      ['Altında çalışacaksa mil kalın ve kısa seçilir.', (s) => critical({ ...s, diameter: s.diameter + 1 }) > critical(s) && critical({ ...s, span: s.span - 0.05 }) > critical(s)],
      ['Üstünde çalışacaksa yol alırken o bölgeden oyalanmadan geçer.', always],
      ['Devir olarak n_kr = 30·ω_kr/π. m diskin kütlesi, E elastisite modülü, I = πd⁴/64 kesitin atalet momenti, L yatak aralığı, d mil çapı.', belongs],
      ['Disk ortadaysa ve mil diskin yanında hafifse geçerlidir.', always],
      ['Kritik hızda milin rijitliği ile diskin ataleti birbirini götürür: mil atlama ipi gibi açılır.', cancels],
      ['Disk aynıyken mil çapını iki katına çıkarmak kritik hızı 4 katına, yatak aralığını yarıya indirmek 2,8 katına çıkarır.', scaling],
      ['Dengeleme eğilmeyi küçültür, kritik hızın yerini değiştirmez.', belongs],
      ['Çalışma hızı kritik hızdan uzak seçilir.', always],
      ['Mil kritik hızı geçince neden yeniden toparlanır?', (s) => solve({ ...s, speed: 2 * critical(s) }).bend! < 0.3 * atCritical(s).bend!],
      ['Kendi kelimelerinle yaz.', always],
      ['Devir sayısı 1500 d/dk iken eğilmeyi kaçıklıktan küçük yap.', always],
      ['1500 d/dk, y/e < 1,00', always],
      ['Şeritteki kritik hız işaretini devrin çok sağına taşı.', (s) => !holds(s, stiffTask) || critical(s) > 1.35 * s.speed],
      ['Onu mil çapı ile yatak aralığı oynatır.', (s) => critical(s) === critical(faster(s))],
      ['Rijit mil: kritik hız çalışma hızının üstünde, ağır yan kavisin dış yanında.', (s) => !holds(s, stiffTask) || (critical(s) > s.speed && rotor(s).lead < 45)],
      ['Devir sayısı yine 1500 d/dk.', always],
      ['Bu kez kritik hızın üstünde çalış, eğilme kaçıklığın 1,50 katını geçmesin.', always],
      ['1500 d/dk, q > 1, y/e ≤ 1,50', always],
      ['Kritik hız işaretini bu kez devrin soluna, uzağa taşı.', (s) => !holds(s, softTask) || critical(s) < 0.6 * s.speed],
      ['Hangi mil daha kolay eğilir: kalın mı ince mi, kısa mı uzun mu?', always],
      ['Esnek mil: kritik hız çalışma hızının altında, ağır yan kavisin iç yanında.', (s) => !holds(s, softTask) || (critical(s) < s.speed && rotor(s).lead > 150)],
    ];
    const { predict } = concept.data;
    const core = [
      ...sentencesOf(concept.data.hook),
      ...sentencesOf(predict.prompt),
      ...predict.options.flatMap((option) => sentencesOf(option.feedback)),
      ...body.flatMap(sentencesOf),
      ...coreFormulas.flatMap((formula) => sentencesOf(formula.note ?? '')),
      ...concept.cards.sticky.flatMap((entry) => sentencesOf(entry.text)),
      ...sentencesOf(concept.cards.selfExplainPrompt),
      ...config.challenges.flatMap((c) => [c.goal, c.hint, c.success].flatMap(sentencesOf)),
      ...config.challenges.map((c) => squash(c.short ?? '')),
    ];
    const checks = new Map(table.map(([sentence, check]) => [squash(sentence), check]));
    expect(core.filter((sentence) => !checks.has(sentence))).toEqual([]);
    expect([...checks.keys()].filter((sentence) => !core.includes(sentence))).toEqual([]);
    const active = [...checks].filter(([, check]) => check !== always);
    const wrong: string[] = [];
    // Komşu durumları da çözen denetimler pahalıdır: ızgaranın her üçüncü devri, bütün çap ve aralıklar; iki görevin devri hep içinde.
    for (const state of states.filter(({ speed }) => speed % 150 === 0 || speed === 50)) for (const [sentence, check] of active) if (!check(state)) wrong.push(`${JSON.stringify(state)}: ${sentence}`);
    expect(wrong.slice(0, 10)).toEqual([]);
  }, 30_000);

  it('modelin eğilmesi, açısı ve kütle merkezinin yeri bütün ızgarada elle yazılan formülle aynıdır; Dengeleme ve Rezonans bağları gerçek sayfalaradır', () => {
    const wrong = states.filter((s) => {
      const [q, own] = [solve(s), rotor(s)];
      return !(near(q.ratio!, own.q) && near(q.bend!, own.bend) && near(q.offset!, own.offset) && (s.speed === 0 ? Number.isNaN(q.lead!) : near(q.lead!, own.lead)));
    });
    expect(wrong.slice(0, 5)).toEqual([]);
    expect(concept.links).toEqual([{ text: 'Dengeleme', href: balancing.url }, { text: resonance.data.title, href: resonance.url }]);
    expect(concept.data.requires).toEqual([resonance.data.canonical_id]);
  });

  it('formüller: sayfanın yazdığı her bağıntı beklenen metindir ve modelin değerleri ona her durumda uyar', () => {
    /** Yazılan formül ve onun elle yazılmış karşılığı: eşitliğin iki yanı; e = 1 alınır, `w` açısal hız [rad/s] */
    type Values = { k: number; m: number; w: number; wkr: number; q: number; y: number; phi: number; delta: number; n: number; nkr: number; I: number; L: number };
    const [sin, cos] = [Math.sin, Math.cos];
    const stiff = String.raw`k = \frac{48\,E\,I}{L^3}`;
    const bend = String.raw`\frac{y}{e} = \frac{q^2}{\sqrt{(1-q^2)^2 + (2\zeta q)^2}}`;
    const kOf = ({ k, I, L }: Values): [number, number] => [k, (48 * E * I) / L ** 3];
    const bendOf = ({ y, q }: Values): [number, number] => [y, q ** 2 / Math.sqrt((1 - q ** 2) ** 2 + (2 * ZETA * q) ** 2)];
    const omegaOf = ({ wkr, k, m }: Values): [number, number] => [wkr, Math.sqrt(k / m)];
    const table: ReadonlyArray<readonly [latex: string, sides: (v: Values) => ReadonlyArray<readonly [number, number]>]> = [
      [String.raw`\begin{gathered} \omega_{\text{kr}} = \sqrt{\frac{k}{m}} \\[4pt] ${stiff} \end{gathered}`, (v) => [omegaOf(v), kOf(v)]],
      [String.raw`\begin{gathered} ${bend} \\[4pt] \tan\varphi = \frac{2\zeta q}{1-q^2} \end{gathered}`, (v) => [bendOf(v), [Math.tan(v.phi), (2 * ZETA * v.q) / (1 - v.q ** 2)]]],
      [String.raw`\begin{gathered} \delta = \frac{m g}{k}, \quad \omega_{\text{kr}} = \sqrt{\frac{g}{\delta}} \\[4pt] n_{\text{kr}} \approx \frac{946}{\sqrt{\delta}} \end{gathered}`, (v) => [[v.delta, (v.m * 9.81) / v.k], [v.wkr, Math.sqrt(9.81 / v.delta)], [Math.round(v.nkr * Math.sqrt(1000 * v.delta)), 946]]],
      // Türetim
      [stiff, (v) => [kOf(v)]],
      [String.raw`k\,y = m\,\omega^2\,(y + e\cos\varphi)`, (v) => [[v.k * v.y, v.m * v.w ** 2 * (v.y + cos(v.phi))]]],
      [String.raw`c\,\omega\,y = m\,\omega^2\,e\sin\varphi`, (v) => [[2 * ZETA * Math.sqrt(v.k * v.m) * v.w * v.y, v.m * v.w ** 2 * sin(v.phi)]]],
      [bend, (v) => [bendOf(v)]],
      [String.raw`(k - m\,\omega^2)\,y = 0`, (v) => [[v.k, v.m * v.wkr ** 2]]],
      // Çözümlü örnek
      [stiff, (v) => [kOf(v)]],
      [String.raw`\omega_{\text{kr}} = \sqrt{\frac{k}{m}}`, (v) => [omegaOf(v)]],
      [String.raw`q = \frac{n}{n_{\text{kr}}}`, (v) => [[v.q, v.n / v.nkr]]],
    ];
    const { formulas, derivation, worked } = concept.data;
    expect([...formulas, ...derivation, ...worked.steps].flatMap((entry) => ('latex' in entry && entry.latex ? [entry.latex] : []))).toEqual(table.map(([latex]) => latex));
    const wrong = states.filter(({ speed }) => speed > 0 && speed % 350 === 0).flatMap((s) => {
      const q = solve(s);
      const values: Values = {
        k: q.stiffness! * 1000, m: MASS, w: (s.speed * Math.PI) / 30, wkr: (q.criticalSpeed! * Math.PI) / 30, q: q.ratio!, y: q.bend!, phi: (q.lead! * Math.PI) / 180,
        delta: q.sag! / 1000, n: s.speed, nkr: q.criticalSpeed!, I: (Math.PI * (s.diameter / 1000) ** 4) / 64, L: s.span,
      };
      return table.filter(([, sides]) => sides(values).some(([left, right]) => Math.abs(left / right - 1) > 1e-9)).map(([latex]) => `${JSON.stringify(s)}: ${latex}`);
    });
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  it('görevler: açılıştan ve gösteri sonundan çözümler; koşul tablonun yazdığıyla aynı', () => {
    const along = (id: keyof State, start: State, challenge: Challenge) => grid(id).filter((value) => holds(sim.normalize({ [id]: value }, { ...start }), challenge));
    for (const start of [defaults, shown]) {
      // Tek kaydırıcı hiçbirini bitirmez: önce devir 1500 d/dk olur, sonra mil değişir.
      for (const challenge of config.challenges) for (const id of ['speed', 'diameter', 'span'] as const) expect(along(id, start, challenge)).toEqual([]);
      const running = { ...start, speed: 1500 };
      expect([along('diameter', running, stiffTask), along('span', running, stiffTask)]).toEqual([[36, 37, 38, 39, 40], [0.5, 0.55, 0.6]]);
      expect([along('diameter', running, softTask), along('span', running, softTask)]).toEqual([[20, 21, 22], []]);
      expect(along('span', { ...running, diameter: 25 }, softTask)).toEqual([0.9, 0.95, 1]);
    }
    expect([stiffTask, softTask].map((challenge) => states.filter((s) => holds(s, challenge)).length)).toEqual([77, 32]);
    const number = (s: State, id: string) => Number(row(s, id).replace(',', '.'));
    const mismatched = states.filter((s) => s.speed === 1500 || s.speed % 1000 === 0).filter(
      (s) => holds(s, stiffTask) !== (s.speed === 1500 && number(s, 'bend') < 1) || holds(s, softTask) !== (s.speed === 1500 && rotor(s).q > 1 && number(s, 'bend') <= 1.5),
    );
    expect(mismatched.slice(0, 5)).toEqual([]);
    expect(config.challenges.map((c) => c.unlocks)).toEqual(['kardan', 'turbin']);
  });

  it('hazır ayarlar: durum ve açıklamadaki sayılar elle; hiçbiri görev tamamlamaz', () => {
    expect(config.presets.map(({ id, label, values }) => [id, label, values])).toEqual([
      ['altinda', 'Kritiğin altında', { speed: 750, diameter: 30, span: 0.8 }],
      ['kritikte', 'Kritik hızda', { speed: 1500, diameter: 30, span: 0.8 }],
      ['ustunde', 'Kritiğin üstünde', { speed: 3000, diameter: 30, span: 0.8 }],
      ['kalin', 'Kalın mil, yüksek devir', { speed: 3000, diameter: 40, span: 0.8 }],
    ]);
    const [below, at, above, thick] = config.presets.map((preset) => ({ text: squash(preset.description!), s: preset.values as unknown as State, r: rotor(preset.values as unknown as State) })) as Array<{ text: string; s: State; r: ReturnType<typeof rotor> }>;
    for (const { text, s, r } of [below!, at!, above!]) expect(text).toBe(`${s.speed} d/dk${r.q < 1 && r.q > 0.99 ? ', kritik hızın hemen altı' : ''}: hız oranı ${comma(r.q, 2)}, eğilme kaçıklığın ${comma(r.bend, 2)} katı.`);
    expect([below!.r.q < 0.8, Math.abs(at!.r.q - 1) < 0.005, above!.r.q > 1.2]).toEqual([true, true, true]);
    // Aynı devirde kalın mil: kritik hız devre yaklaşır, eğilme büyür.
    expect(thick!.text).toBe(`3000 d/dk, çap 40 mm: kritik hız ${Math.round(criticalOf(40, 0.8))} d/dk olur, eğilme kaçıklığın ${comma(thick!.r.bend, 2)} katı.`);
    expect(thick!.r.bend).toBeGreaterThan(2 * above!.r.bend);
    expect(config.presets.flatMap((preset) => config.challenges.filter((c) => holds(preset.values, c)).map((c) => `${preset.id} ${c.id}`))).toEqual([]);
    // Uyarının çıktığı hazır ayarlar, kritik hıza çok yakın olanlardır.
    expect(config.presets.filter((preset) => sim.solve(preset.values).near).map(({ id }) => id)).toEqual(['kritikte', 'kalin']);
    expect(NEAR_TEXT).toMatch(/^Kritik hıza çok yakın: /);
  });

  it('quiz: doğru seçenekler elle hesapla; uzunluğuyla ayrılmaz, çekirdekte aynen yazmaz', () => {
    const quiz = concept.cards.quiz.map((item) => {
      if (item.type !== 'choice') throw new Error(`${item.id} seçmeli olmalı`);
      return { ...item, labels: item.options.map((option) => squash(option.label)), right: squash(item.options.find((option) => option.id === item.correct)!.label), ask: squash(item.prompt), why: squash(item.explanation) };
    });
    const [raise, run, balance] = quiz as [(typeof quiz)[number], (typeof quiz)[number], (typeof quiz)[number]];
    expect(raise.ask).toBe('Bir pompanın çalışma hızı, milinin kritik hızının hemen altında. Hangisi kritik hızı yükseltir?');
    expect(raise.labels).toEqual(['Akma dayanımı yüksek çelik seçmek', 'Yatakları birbirine yaklaştırmak', 'Diski daha iyi dengelemek']);
    expect(raise.right).toBe(criticalOf(30, 0.7) > criticalOf(30, 0.8) ? 'Yatakları birbirine yaklaştırmak' : '');
    expect(raise.why).toBe("Yatak aralığı kısalınca rijitlik artar. Dengeleme yalnızca kaçıklığı küçültür; akma dayanımı yüksek çeliğin E'si ise hemen hemen aynıdır.");

    const speeds = [1800, 2200, 5000];
    const bends = speeds.map((speed) => rotorAt(speed / 2000).bend);
    expect(run.ask).toBe('Hafif sönümlü bir rotorun kritik hızı 2000 d/dk. Hangi hızda sürekli dönerse mil en az eğilir?');
    expect(run.labels).toEqual(speeds.map((speed) => `${speed} d/dk`));
    expect(run.right).toBe(`${speeds[bends.indexOf(Math.min(...bends))]} d/dk`);
    expect(run.why).toBe(`Eğilmenin tepesi kritik hızın yakınındadır. Sönüm oranı 0,10 ise eğilme sırayla kaçıklığın ${bends.slice(0, 2).map((value) => comma(value, 2)).join('; ')} ve ${comma(bends[2]!, 2)} katıdır.`);
    // Sıra, hafif sönümün her değerinde aynıdır.
    for (const zeta of [0.01, 0.05, 0.2]) expect(rotorAt(2.5, zeta).bend).toBeLessThan(Math.min(rotorAt(0.9, zeta).bend, rotorAt(1.1, zeta).bend));

    expect(balance.ask).toBe('Kritik hızının çok üstünde dönen rotorda, milin dışa en çok açıldığı yan işaretlendi. Dengelemek için ağırlık nereye takılmalı?');
    expect(balance.labels).toEqual(['İşaretin bulunduğu yana', 'İşaretin tam karşısına', 'İşaretin çeyrek tur gerisine']);
    // Ağırlık ağır yanın karşısına takılır; işaret kavisin yönüdür. Kritik hızın çok altında cevap tersine dönerdi.
    const counterweight = (q: number) => Math.cos(((rotorAt(q).lead + 180) * Math.PI) / 180);
    expect(balance.right).toBe(counterweight(5) > 0.9 ? 'İşaretin bulunduğu yana' : 'İşaretin tam karşısına');
    expect(counterweight(0.2)).toBeLessThan(-0.9);
    expect(balance.why).toBe('Bu hızda ağır yan kavisin iç yanında, işaretin karşısındadır. Ağırlık da onun karşısına, işaretin bulunduğu yana takılır.');

    const core = [...body, ...concept.cards.sticky.map((entry) => entry.text)].map((text) => squash(text).toLocaleLowerCase('tr'));
    for (const item of quiz) {
      const others = item.options.filter((option) => option.id !== item.correct).map((option) => [...option.label].length);
      expect([...item.right].length, item.id).toBeLessThanOrEqual(Math.max(...others) + 1);
      expect([...item.right].length, item.id).toBeGreaterThanOrEqual(Math.min(...others) - 1);
      for (const text of core) expect(text, item.id).not.toContain(item.right.toLocaleLowerCase('tr'));
    }
    expect(quiz.map((item) => item.correct)).toEqual(['b', 'c', 'a']);
    expect(quiz.map((item) => item.misconception?.id)).toEqual(['balancing-moves-critical-speed', 'above-critical-is-forbidden', 'heavy-side-always-out']);
  });

  it('tekrar kartları aynen beklenen metindir; sayıları ve yönleri elle', () => {
    const factor = [criticalOf(60, 0.8) / criticalOf(30, 0.8), criticalOf(30, 0.4) / criticalOf(30, 0.8)];
    expect(concept.cards.flashcards.map(({ front, back }) => [squash(front), squash(back)])).toEqual([
      ['Bir milin kritik hızını ne belirler?', 'Milin eğilme rijitliği ile taşıdığı kütle: ω_kr = √(k/m). Kaçıklık ve dengeleme onu değiştirmez.'],
      ['Disk aynı kalırken mil çapı iki katına çıkarsa kritik hız ne olur? Yatak aralığı yarıya inerse?', `Çap iki katına çıkınca ${comma(factor[0]!, 0)} katına, yatak aralığı yarıya inince ${comma(factor[1]!, 1)} katına çıkar.`],
      ['Diskin ağır yanı kritik hızın altında ve üstünde kavisin neresindedir?', `Altında ${rotorAt(0.5).lead < 90 ? 'dış' : 'iç'} yanında, üstünde ${rotorAt(2).lead < 90 ? 'dış' : 'iç'} yanında. Tam kritik hızda kavise diktir.`],
      ['Kritik hızın çok üstünde eğilme neye yaklaşır?', 'Kaçıklığa (e). Kütle merkezi dönme eksenine yaklaşır; rotor kendi kütle merkezinin çevresinde döner.'],
    ]);
    expect([rotorAt(12).bend, rotorAt(12).offset]).toEqual([expect.closeTo(1, 1), expect.closeTo(0, 1)]);
  });

  it('çözümlü örnek ve "Sıra sende" elle hesapla tutar', () => {
    const { worked } = concept.data;
    expect(squash(worked.intro)).toBe('40 mm çaplı çelik milin yatakları arası 0,9 m; ortasındaki fan 50 kg. Fan 1500 d/dk\'da çalışacak. Kritik hız uygun mu, değilse ne yapılmalı? E = 200 GPa.');
    const moment = (Math.PI * 0.04 ** 4) / 64;
    const k = stiffnessOf(40, 0.9);
    const omega = Math.sqrt(k / 50);
    const critical = Math.round(criticalOf(40, 0.9, 50));
    const sag = (50 * 9.81) / (Math.round(k / 1000) * 1000) * 1000;
    const moved = Math.round(criticalOf(40, 0.7, 50));
    expect(worked.steps.map((step) => squash(step.text))).toEqual([
      `I = π × (0,04 m)⁴ / 64 = ${comma(moment * 1e7, 3)} × 10⁻⁷ m⁴; k = 48 × 200 × 10⁹ Pa × ${comma(moment * 1e7, 3)} × 10⁻⁷ m⁴ / (0,9 m)³ = ${comma(k / 1e6, 3)} × 10⁶ N/m, yani ${Math.round(k / 1000)} N/mm`,
      `√(${comma(k / 1e6, 3)} × 10⁶ / 50) = ${comma(omega, 1)} rad/s; n_kr = ${comma(omega, 1)} × 30/π = ${critical} d/dk`,
      `δ = 50 kg × 9,81 m/s² / ${Math.round(k / 1000)} N/mm = ${comma(sag, 3)} mm; 946/√${comma(sag, 3)} = ${Math.round(946 / Math.sqrt(Number(sag.toFixed(3))))} d/dk. Yuvarlama farkıyla aynı.`,
      `1500/${critical} = ${comma(1500 / critical, 2)}: fan kritik hıza çok yakın çalışırdı.`,
      `Yatak aralığı 0,7 m olursa kritik hız 0,9/0,7 oranının 1,5. kuvvetiyle, ${comma((0.9 / 0.7) ** 1.5, 2)} katına çıkar: ${moved} d/dk. Hız oranı ${comma(1500 / moved, 2)}'a iner.`,
    ]);
    // Uyarının sınırlarına göre: önce çok yakın, sonra uzak.
    expect([1500 / critical > 0.8, 1500 / moved < 0.8]).toEqual([true, true]);

    expect(squash(worked.faded.prompt)).toBe('25 mm çaplı çelik milin yatakları arası 0,6 m, ortasındaki disk 30 kg; E = 200 GPa. Milin kritik hızını ve diskin ağırlığının yaptığı durgun sehimi bul.');
    expect(worked.faded.given).toEqual({ diameter: 25, span: 0.6 });
    expect(worked.faded.fields.map(({ id, unit, quantity }) => [id, unit, quantity])).toEqual([['kritik', 'd/dk', 'criticalSpeed'], ['sehim', 'mm', 'sag']]);
    // I = 1,9175·10⁻⁸ m⁴, k = 852 211 N/m: ω = 168,5 rad/s
    const given = solve(worked.faded.given);
    expect([given.criticalSpeed, given.sag]).toEqual([expect.closeTo(1609.5, 1), expect.closeTo(0.3453, 4)]);
    expect(squash(worked.faded.fields[0]!.hint)).toBe('I = πd⁴/64 ve k = 48EI/L³; uzunlukları metreyle yaz. √(k/m) rad/s verir, 30/π ile çarp.');
    expect(squash(worked.faded.fields[1]!.hint)).toBe('δ = mg/k metre verir; 1000 ile çarp.');
  });

  it('varsayımlar, kartlar ve yanılgılar: sayılar ve yön sözcükleri modelle tutar', () => {
    const { assumptions, applications, breaks, derivation } = concept.data;
    // Milin kütlesi (Rayleigh: 17/35'i ortaya eklenir) kritik hızı ne kadar oynatır?
    const excess = grid('diameter').flatMap((d) => grid('span').map((L) => Math.sqrt(1 + ((17 / 35) * ((7850 * Math.PI * (d / 1000) ** 2) / 4) * L) / MASS) - 1));
    expect(squash(assumptions[0]!)).toBe(`Disk ${MASS} kg'dır ve milin tam ortasındadır; milin kendi kütlesi sayılmaz. Bu, kritik hızı gerçeğinden %${Math.round(100 * Math.min(...excess))} ile %${Math.round(100 * Math.max(...excess))} arası yüksek gösterir`);
    expect(squash(assumptions[1]!)).toBe('Mil çeliktir (E = 200 GPa); yataklar rijittir ve milin uçları mafsallıdır');
    expect(squash(assumptions[3]!)).toBe("Sönüm oranı her devirde 0,10'dur");
    const card = (id: string) => applications.find((entry) => entry.id === id)!;
    expect(applications.map(({ id, verdict, preset, see }) => [id, verdict, preset, see])).toEqual([
      ['turbin', 'genuine', 'ustunde', undefined],
      ['kardan', 'partial', undefined, 'me.mechanics-of-materials.torsion.shaft-torsion'],
      ['ip', 'misattributed', undefined, undefined],
    ]);
    expect(squash(card('turbin').description)).toContain('ilk kritik hızının üstünde çalışır');
    expect(squash(card('kardan').description)).toContain('yatak aralığı kısalınca kritik hız yükselir');
    expect(criticalOf(30, 0.5)).toBeGreaterThan(criticalOf(30, 1));
    expect(squash(card('ip').description)).toContain('kritik hızının yakınında açılır, onu geçince toparlanır');
    expect(squash(breaks.find(({ condition }) => condition === 'Yataklar esniyorsa')!.why)).toMatch(/^Rijitlik düşer, kritik hız da düşer\./);
    // Geçici hareket `tests/unit/whirl.test.ts` içinde zamanda çözülür.
    expect(squash(breaks.at(-1)!.why)).toBe('Eğilmenin büyümesi zaman ister. Kritik hızdan çok çabuk geçen mil, düzgün dönüş için hesaplanan kadar açılmaz.');
    expect(squash(derivation[2]!.text)).toContain('ağır yan kavisin önündedir');
    const claim = (id: string) => squash(concept.misconceptions.find((entry) => entry.id === id)!.data.correct);
    expect(claim('above-critical-is-forbidden')).toContain('Kritik hızın çok üstünde eğilme küçülür ve kaçıklığa yaklaşır');
    expect(rotorAt(3).bend < rotorAt(1).bend && rotorAt(10).bend - 1 < rotorAt(3).bend - 1).toBe(true);
    expect(claim('balancing-moves-critical-speed')).toContain('Kritik hızı yükselten, kalın mil, kısa yatak aralığı ya da hafif disktir.');
    expect([criticalOf(31, 0.8), criticalOf(30, 0.75), criticalOf(30, 0.8, 25)].every((value) => value > criticalOf(30, 0.8))).toBe(true);
    const wrong = (id: string) => squash(concept.misconceptions.find((entry) => entry.id === id)!.data.whyWrong);
    expect(wrong('heavy-side-always-out')).toBe('Bu yalnızca yavaş dönüşte doğrudur. Kavis ağır yanı anında izlemez, gerisinden gelir; devir arttıkça geride kalması büyür.');
    expect(wrong('above-critical-is-forbidden')).toBe('Eğilme devirle durmadan büyümez; tepesi kritik hızın yakınındadır. Tehlikeli olan kritik hızı geçmek değil, orada oyalanmaktır.');
    expect(claim('heavy-side-always-out')).toContain('Açı kritik hızın çok altında sıfıra yakındır, tam kritik hızda çeyrek turdur; devir arttıkça büyümeyi sürdürür.');
  });
});
