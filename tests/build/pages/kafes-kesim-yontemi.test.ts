import { describe, expect, it } from 'vitest';
import { readoutRows, sceneTexts } from '@/components/sims/truss/text';
import { evaluateConditions } from '@/lib/sim/conditions';
import type { SimParams } from '@/lib/sim/types';
import { barsCut, byJoints, cutPlace, type JointBar, type JointKind } from '../../unit/support/truss-joints';
import { stringsIn } from '../support/content';
import { comma, conceptOf, gridOf, simOf, squash } from '../support/page';

const KAFES = 'me.statics.structures.method-of-sections';

/**
 * Kafes Sistemler: Kesim Yöntemi sayfasına özgü iddialar: kapı, çekirdek cümleleri, görevler, hazır ayarlar, quiz, kartlar,
 * çözümlü örnek ve Derinleş. Beklenen kuvvetler üründen değil, düğüm yönteminden (`truss-joints.ts`, 18 denklem) ya da
 * elle hesaptan gelir.
 */
interface State {
  cut: number;
  seek: JointKind;
  a: number;
}
const concept = conceptOf(KAFES);
const sim = simOf(concept);
const config = concept.data.sim!;
const defaults = sim.normalize(config.defaults) as unknown as State;
const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, { ...defaults }) as unknown as State;
const KINDS: JointKind[] = ['top', 'diagonal', 'bottom'];
const cuts = gridOf(sim.range('cut', {}));
const places = gridOf(sim.range('a', {}));
const states: State[] = places.flatMap((a) => cuts.flatMap((cut) => KINDS.map((seek) => ({ cut, seek, a }))));
const solve = (p: State | SimParams) => sim.solve({ ...p }) as unknown as Record<string, number> & { tension: boolean; outside: boolean };
const near = (a: number, b: number, slack = 1e-9) => Math.abs(a - b) <= slack;
/** Tam sayıysa sıfırsız, değilse bir ondalıkla */
const say = (value: number) => comma(value, Number.isInteger(value) ? 0 : 1).replace('-', '−');

/** Durumun elle hesabı: aranan çubuğun kuvveti, sol parçadaki dış kuvvetler, raptiye */
const own = ({ cut, seek, a }: State) => {
  const three = barsCut(cut, a);
  const { left, right } = byJoints(a).reactions;
  const x = cutPlace(cut);
  const loaded = a < x;
  const [first, second] = KINDS.filter((kind) => kind !== seek).map((kind) => three[kind]) as [JointBar, JointBar];
  const pin = [first.from, first.to].find((node) => [second.from, second.to].some((other) => other.join() === node.join())) ?? null;
  const moment = pin ? left * pin[0] - (loaded ? 24 * (pin[0] - a) : 0) : null;
  return { three, force: three[seek].force, left, right, x, loaded, v: left - (loaded ? 24 : 0), pin, moment };
};

type Challenge = (typeof config.challenges)[number];
const [outside, squeezed] = config.challenges as [Challenge, Challenge];
const holds = (p: State | SimParams, challenge: Challenge) => evaluateConditions(challenge.conditions, { ...p, ...sim.solve({ ...p }) });
const sentencesOf = (text: string) => squash(text.replaceAll('**', '')).split(/(?<=[.!?])\s+(?=[\p{Lu}\d])/u).filter(Boolean);
const body = concept.body.trim().split(/\n\s*\n/u).map((entry) => entry.replace(/<Canli id="(\w+)" \/>/gu, '{$1}'));

/** Sol mesnetle ortadaki yük arasındaki çaprazların büyüklükleri, mesnetten yüke doğru */
const towardsLoad = byJoints(defaults.a).bars.filter(({ kind, to }) => kind === 'diagonal' && to[0] <= defaults.a).map(({ force }) => Math.abs(force));

describe('Kafes Sistemler: Kesim Yöntemi', () => {
  it('çekirdek süresi en çok 420 s; kapının tek doğru seçeneği modelden: mesnetten yüke dört çapraz da eşit kuvvet taşır', () => {
    expect(concept.time.core.seconds).toBeLessThanOrEqual(420);
    // Kapının köprüsü açılıştakidir: yük tam ortada. Gösteri kesimi yüke doğru kaydırır.
    expect([defaults, shown]).toEqual([{ cut: 2, seek: 'diagonal', a: 6 }, { cut: 4, seek: 'diagonal', a: 6 }]);
    expect(towardsLoad).toHaveLength(4);
    const [first, last] = [towardsLoad[0]!, towardsLoad.at(-1)!];
    const right = towardsLoad.every((force) => near(force, first)) ? 'ayni' : last > first ? 'yuke' : 'mesnede';
    const { prompt, options } = concept.data.predict;
    expect(squash(prompt)).toBe(
      'Eş üçgenlerden kurulu, ağırlıksız bir köprü iki ucundan mesnetli; tam ortasındaki alt düğümden tek bir yük asılı. Sol mesnetten bu yüke doğru giderken eğik çubukların (çaprazların) taşıdığı kuvvetin büyüklüğü nasıl değişir?',
    );
    expect(options.map(({ id, label, correct }) => [id, label, correct])).toEqual([
      ['yuke', 'Yüke yaklaştıkça büyür', right === 'yuke'], ['ayni', 'Baştan sona aynı kalır', right === 'ayni'], ['mesnede', 'Mesnede yaklaştıkça büyür', right === 'mesnede'],
    ]);
    expect(options.filter((option) => option.correct)).toHaveLength(1);
    for (const { id, feedback } of options) for (const part of [`${say(first)} kN`, `${say(byJoints(6).reactions.left)} kN'luk`]) expect(squash(feedback), id).toContain(part);
    // Biçim doğru seçeneği ele vermez.
    const lengths = options.map(({ label }) => label.length);
    expect(Math.max(...lengths) - Math.min(...lengths)).toBeLessThanOrEqual(4);
  });

  it('kilitli kapının altındaki metin cevabı vermez', () => {
    const locked = [
      concept.data.hook, ...body, ...concept.data.formulas.filter((entry) => !entry.depth).map((entry) => entry.note ?? ''), ...concept.cards.sticky.map((entry) => entry.text),
      concept.cards.selfExplainPrompt, ...sim.params.map((param) => param.hint ?? ''), ...config.challenges.flatMap((c) => [c.goal, c.short ?? '', c.hint]),
    ].map(squash);
    for (const text of locked) expect(text).not.toMatch(/aynı kal|değişmez|eşit|büyür|küçülür|yaklaş|uzaklaş|15 kN|sabit|her çapraz|yükün yakın/iu);
    // Başlıkların momenti, çaprazların kesmeyi taşıdığını söyleyen köprü cümlesi yalnızca Derinleş'tedir.
    for (const text of locked) expect(text).not.toMatch(/kesme kuvvet|eğilme moment/iu);
    expect(squash(concept.data.applications.find(({ id }) => id === 'kiris')!.description)).toContain('eğilme momentini iki başlık, kesme kuvvetini çaprazlar taşır');
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['cut']);
    const gated = concept.data.predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : []));
    expect(gated).toEqual(['near-load-bar-works-hardest']);
    expect(gated).not.toContain(concept.data.misconceptions[0]!.id);
    for (const { text } of stringsIn(concept.misconceptions.find(({ id }) => id === gated[0])!.data)) expect(squash(text)).not.toMatch(/aynı|eşit|değişmez|15 kN/iu);
  });

  it('çekirdeğin her cümlesi, kapının açıklamaları, kontrol ipuçları ve görev cümleleri 54 durumda da doğrudur', () => {
    expect(states).toHaveLength(54);
    type Check = (p: State) => boolean;
    const always: Check = () => true;
    /** Sol parçaya etkiyen üç çubuk kuvveti ve dış kuvvetler; çekilen çubuk sağ uca doğru çeker */
    const pulls = ({ three }: ReturnType<typeof own>) =>
      KINDS.map((kind) => {
        const { from, to, force } = three[kind];
        const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
        return { kind, x: from[0], y: from[1], fx: (force * (to[0] - from[0])) / length, fy: (force * (to[1] - from[1])) / length };
      });
    const momentAt = (list: ReadonlyArray<{ x: number; y: number; fx: number; fy: number }>, [ox, oy]: readonly [number, number]) => list.reduce((sum, f) => sum + (f.x - ox) * f.fy - (f.y - oy) * f.fx, 0);
    const outer = ({ left, loaded }: ReturnType<typeof own>, a: number) => [{ x: 0, y: 0, fx: 0, fy: left }, ...(loaded ? [{ x: a, y: 0, fx: 0, fy: -24 }] : [])];
    /** Parça dengededir ve bunu yalnızca kesilen üç çubuk ile dış kuvvetler sağlar: iç çubuklar toplamda yoktur. */
    const balanced: Check = (p) => {
      const o = own(p);
      const all = [...pulls(o), ...outer(o, p.a)];
      return near(all.reduce((sum, { fx }) => sum + fx, 0), 0) && near(all.reduce((sum, { fy }) => sum + fy, 0), 0) && near(momentAt(all, [0, 0]), 0);
    };
    const three: Check = ({ cut, a }) => byJoints(a).bars.filter(({ from, to }) => from[0] < cutPlace(cut) && cutPlace(cut) < to[0]).length === 3;
    /** Raptiyeye göre momentte aranmayan iki kuvvetin payı sıfır, arananınki değildir; ürünün raptiyesi de oradadır. */
    const pinned: Check = (p) => {
      const o = own(p);
      const q = solve(p);
      if (!o.pin) return p.seek === 'diagonal' && Number.isNaN(q.pin);
      const list = pulls(o);
      return list.every((force) => near(momentAt([force], o.pin!), 0) === (force.kind !== p.seek)) && near(q.pin!, o.pin[0]) && near(q.m!, o.moment!);
    };
    /** Çapraz aranırken: başlıkların düşeyi yoktur, çaprazınki dış kuvvetlerin düşey toplamını karşılar. */
    const vertical: Check = (p) => {
      const o = own(p);
      const list = pulls(o);
      return list.filter(({ kind }) => kind !== 'diagonal').every(({ fy }) => fy === 0) && near(list.find(({ kind }) => kind === 'diagonal')!.fy, -o.v) && near(solve(p).v!, o.v);
    };
    const signs: Check = (p) => near(solve(p).n!, own(p).force) && solve(p).tension === own(p).force > 0;
    const gate: Check = () => towardsLoad.every((force) => force === 15) && byJoints(6).reactions.left === 12 && cuts.filter((cut) => cutPlace(cut) < 6).every((cut) => own({ cut, seek: 'diagonal', a: 6 }).v === 12);
    /** Görevi tamamlayan her durumda doğru olması gereken cümle */
    const done = (challenge: Challenge, check: Check): Check => (p) => !holds(p, challenge) || check(p);
    const off: Check = (p) => own(p).pin![0] > own(p).x;
    const table: ReadonlyArray<[string, Check]> = [
      ['Demir bir köprüde onlarca çubuk var.', always],
      ['Ortadaki tek bir çubuğun ne kadar zorlandığını merak ediyorsun: hepsini sırayla hesaplamak zorunda mısın?', always],
      ['Eş üçgenlerden kurulu, ağırlıksız bir köprü iki ucundan mesnetli; tam ortasındaki alt düğümden tek bir yük asılı.', () => defaults.a === 6],
      ['Sol mesnetten bu yüke doğru giderken eğik çubukların (çaprazların) taşıdığı kuvvetin büyüklüğü nasıl değişir?', always],
      ['Dört çaprazın dördü de 15 kN taşır.', gate],
      ["Kesimi yüke doğru kaydırınca solda kalan parçaya yeni bir düşey kuvvet katılmaz: orada hep 12 kN'luk sol tepki vardır.", gate],
      ['Dört çaprazda da 15 kN.', gate],
      ["Yüke varana dek solda kalan parçanın tek düşey dış kuvveti 12 kN'luk tepkidir; yatay başlıklar onu karşılayamaz, çapraz karşılar.", (p) => gate(p) && vertical({ ...p, a: 6 })],
      ["Mesnedin yanındaki çapraz da yükün yanındaki de 15 kN taşır: iki yerde de solda kalan parçanın tek düşey dış kuvveti 12 kN'luk tepkidir.", gate],
      // "Ne oluyor?"
      ['Köprüyü aradığın çubuktan kes; kesim şu an soldan {cut}. çaprazdan geçiyor.', (p) => solve(p).cut === p.cut && three(p)],
      ['Solda kalan parça tek bir cisimdir ve dengededir: kesilen çubukların ona uyguladığı kuvvetleri kesik uçlara çiz.', balanced],
      ['İçinde kalan çubuklar hesaba girmez.', balanced],
      ['Düzlemde bir parçanın üç denge denklemi vardır: kesim en çok üç bilinmeyen çubuktan geçmelidir.', three],
      ['Mesnet tepkilerini bulduysan öbür düğümleri çözmen gerekmez.', (p) => balanced(p) && signs(p)],
      ['Üçünü birden çözmen de gerekmez.', pinned],
      ['Bir raptiyeyi, aramadığın iki çubuğun kesiştiği noktaya sapla ve momenti ona göre yaz.', pinned],
      ['O iki kuvvet raptiyeden geçer, kolları sıfırdır: denklemde yalnızca aradığın çubuk kalır.', pinned],
      ['Aramadığın iki çubuk paralelse, buradaki iki başlık gibi, raptiye yoktur.', (p) => (p.seek === 'diagonal') === (own(p).pin === null)],
      ['O zaman onlara dik dengeyi yaz: düşey dengeye kesilenlerden yalnızca çapraz girer.', vertical],
      ['Kesilen her çubuğu çekme varsay: oku kesimden dışarı çiz.', signs],
      ['Sonuç artıysa çubuk gerçekten çekiliyordur.', signs],
      ['Eksiyse basılıyordur: ok kesik uca bakar.', signs],
      // Kaydırıcıların altındaki ipuçları
      ['Soldan sayılır.', (p) => own(p).x === (p.cut - 0.5) * 1.5],
      ['Kesim üst ve alt başlıktan da geçer.', three],
      ['Sol mesnetten ölçülür.', (p) => near(own(p).left * 12, 24 * (12 - p.a))],
      ['Göz 3 m, yükseklik 2 m, yük 24 kN.', (p) => solve(p).height === 2 && solve(p).load === 24 && byJoints(p.a).bars.filter(({ kind }) => kind === 'top').every(({ from, to }) => to[0] - from[0] === 3 && from[1] === 2)],
      ['O noktası raptiyenin yeridir: aranmayan iki çubuk orada kesişir.', pinned],
      ['İkinci satır, iki başlık da yataysa geçerlidir.', vertical],
      // "Akılda kalsın"
      ['Köprüyü aradığın çubuktan kes: ayrılan parça da dengededir.', balanced],
      ['Üç denklemi vardır; kesim en çok üç bilinmeyen çubuktan geçsin.', three],
      ['Raptiyeyi, aramadığın iki çubuğun kesiştiği noktaya sapla: ikisi de moment denkleminden düşer.', pinned],
      ['Paralelseler onlara dik dengeyi yaz.', vertical],
      ['Kesilen her çubuğu çekme varsay, oku kesimden dışarı çiz.', signs],
      ['Eksi çıkan çubuk basılıyordur.', signs],
      ['Raptiyeyi nereye, neden sapladığını kendi kelimelerinle yaz.', always],
      // Görevler
      ['Alt başlığı ara.', done(outside, (p) => p.seek === 'bottom')],
      ['Kesimi, raptiye sol parçanın dışında kalacak bir yere taşı.', (p) => holds(p, outside) === (p.seek === 'bottom' && off(p))],
      ['Raptiye parçanın dışında', done(outside, off)],
      ['Alt başlığı ararken raptiye, üst başlık ile kesilen çaprazın birleştiği düğümdedir.', (p) => p.seek !== 'bottom' || (own(p).pin![1] === 2 && [own(p).three.diagonal.from, own(p).three.diagonal.to].some((node) => node.join() === own(p).pin!.join()))],
      ['O düğüm kesimin hangi yanında kalıyor?', always],
      ['Moment noktası parçanın üstünde olmak zorunda değil.', done(outside, (p) => off(p) && pinned(p))],
      ['Aranmayan iki kuvvetin doğrusu oradan geçiyor, yine tek bilinmeyen kalıyor.', done(outside, pinned)],
      ['Üst başlığı ara.', done(squeezed, (p) => p.seek === 'top')],
      ['27 kN ile basıldığı bir kesim ve yük yeri bul.', (p) => holds(p, squeezed) === (p.seek === 'top' && own(p).force === -27)],
      ['Üst başlıkta 27 kN basma', done(squeezed, (p) => own(p).three.top.force === -27)],
      ['Yükseklik 2 m olduğuna göre raptiyeye göre moment 54 kN·m olmalı.', (p) => p.seek !== 'top' || (own(p).force === -27) === (own(p).moment === 54)],
      ['Kesim de yükün yeri de bu momenti değiştirebilir.', (p) => p.seek !== 'top' || (new Set(cuts.map((cut) => own({ ...p, cut }).moment)).size > 1 && new Set(places.map((a) => own({ ...p, a }).moment)).size > 1)],
      ["54 kN·m'lik momenti, 2 m yukarıdaki üst başlık 27 kN ile karşılıyor.", done(squeezed, (p) => own(p).moment === 54 && own(p).pin![1] === 0 && 27 * 2 === 54)],
      ['Çekme varsaydığın için sonuç eksi.', done(squeezed, (p) => solve(p).n! < 0)],
    ];
    const { predict } = concept.data;
    const core = [
      ...sentencesOf(concept.data.hook), ...sentencesOf(predict.prompt), ...predict.options.flatMap((option) => sentencesOf(option.feedback)),
      ...body.flatMap(sentencesOf), ...sim.params.flatMap((param) => sentencesOf(param.hint ?? '')),
      ...concept.data.formulas.filter((entry) => !entry.depth).flatMap((entry) => sentencesOf(entry.note ?? '')),
      ...concept.cards.sticky.flatMap((entry) => sentencesOf(entry.text)), ...sentencesOf(concept.cards.selfExplainPrompt),
      ...config.challenges.flatMap((c) => [c.goal, c.short ?? '', c.hint, c.success].flatMap(sentencesOf)),
    ];
    const checks = new Map(table);
    expect(core.filter((sentence) => !checks.has(sentence))).toEqual([]);
    expect([...checks.keys()].filter((sentence) => !core.includes(sentence))).toEqual([]);
    const wrong = states.flatMap((p) => table.filter(([, check]) => !check(p)).map(([sentence]) => `${sentence} ${JSON.stringify(p)}`));
    expect(wrong.slice(0, 8)).toEqual([]);
  });

  it('görevler: tamamlayan durumlar, koşul tabloyla aynı; tek dokunuş ne açılıştan ne gösteri sonundan, hazır ayar hiçbir durumdan bitirmez', () => {
    const table = (p: State, id: string) => squash(readoutRows(sim.solve({ ...p }), false).find((row) => row.id === id)!.value);
    expect(states.filter((p) => holds(p, outside)).map(({ cut, a }) => [cut, a])).toEqual(places.flatMap((a) => [3, 5, 7].map((cut) => [cut, a])));
    expect(states.filter((p) => holds(p, squeezed)).map(({ cut, seek, a }) => [cut, seek, a])).toEqual([[2, 'top', 3], [3, 'top', 3], [6, 'top', 9], [7, 'top', 9]]);
    for (const p of states) expect(holds(p, squeezed), JSON.stringify(p)).toBe(p.seek === 'top' && table(p, 'n') === '−27 kN');
    const touches: SimParams[] = [...cuts.map((cut) => ({ cut })), ...places.map((a) => ({ a })), ...KINDS.map((seek) => ({ seek }))];
    for (const start of [defaults, shown])
      for (const patch of touches) for (const challenge of config.challenges) expect(holds(sim.normalize(patch, { ...start }), challenge), JSON.stringify({ start, patch })).toBe(false);
    // İki dokunuşla ikisi de açılıştan bitirilebilir.
    expect(holds(sim.normalize({ seek: 'bottom', cut: 3 }, { ...defaults }), outside)).toBe(true);
    expect(holds(sim.normalize({ seek: 'top', a: 3 }, { ...defaults }), squeezed)).toBe(true);
    for (const start of states) for (const preset of config.presets) for (const challenge of config.challenges) expect(holds(sim.normalize(preset.values, { ...start }), challenge), preset.id).toBe(false);
  });

  it('hazır ayarlar: adı ve açıklaması vardığı durumdur; bütün kontrolleri verirler', () => {
    const landed = (index: number): State => {
      const all = states.map((start) => sim.normalize(config.presets[index]!.values, { ...start }));
      expect(new Set(all.map((state) => JSON.stringify(state))).size).toBe(1);
      return all[0] as unknown as State;
    };
    const [diagonal, top, edge] = [landed(0), landed(1), landed(2)];
    expect([diagonal, top, edge]).toEqual([{ cut: 2, seek: 'diagonal', a: 6 }, { cut: 4, seek: 'top', a: 6 }, { cut: 2, seek: 'diagonal', a: 3 }]);
    expect(config.presets.map(({ label }) => label)).toEqual(['Yük ortada, çaprazı ara', 'Yük ortada, üst başlığı ara', 'Yük kenarda']);
    const word = (p: State) => (own(p).force > 0 ? 'çekme' : 'basma');
    expect(config.presets.map((preset) => squash(preset.description!))).toEqual([
      `Raptiye yok: çaprazı düşey denge verir. ${say(Math.abs(own(diagonal).force))} kN, ${word(diagonal)}.`,
      `Raptiye yükün asıldığı düğümde, sol mesnetten ${own(top).pin![0]} m uzakta. ${say(Math.abs(own(top).force))} kN, ${word(top)}.`,
      `Yük sol mesnetten ${edge.a} m uzakta: sol tepki ${say(own(edge).left)} kN, kesilen çapraz ${say(own(edge).force)} kN ${word(edge)} taşır.`,
    ]);
    expect([own(diagonal).pin, own(top).pin]).toEqual([null, [top.a, 0]]);
  });

  it('formüller ve türetim harfi harfine; her satır düğüm yönteminin kuvvetleriyle sağlanır', () => {
    expect(concept.data.formulas.map(({ id, label, latex, depth }) => [id, label, latex, depth])).toEqual([
      ['denge', 'Tek bilinmeyenli denge', '\\begin{gathered} \\sum M_O = 0 \\;\\Rightarrow\\; N_{\\text{başlık}} \\\\[4pt] \\sum F_y = 0 \\;\\Rightarrow\\; N_{\\text{çapraz}} \\end{gathered}', false],
      [
        'paralel', 'Yatay başlıklı kafeste çubuk kuvvetleri',
        '\\begin{gathered} N_{\\text{alt}} = \\frac{M}{h}, \\quad N_{\\text{üst}} = -\\frac{M}{h} \\\\[6pt] |N_{\\text{çapraz}}| = \\frac{|V|}{\\sin\\theta} \\end{gathered}', true,
      ],
    ]);
    expect(squash(concept.data.formulas[1]!.note!)).toBe(
      'M, sol parçadaki dış kuvvetlerin raptiyeye göre momentidir; sol tepkininki artı alınır. V aynı kuvvetlerin düşey toplamı, h başlıkların arası, θ çaprazın yatayla açısıdır.',
    );
    expect(concept.data.derivation.map(({ title, latex }) => [title, latex])).toEqual([
      ['Sol tepki', 'P\\,(L - a) - R_A\\,L = 0 \\;\\Rightarrow\\; R_A = \\frac{P\\,(L - a)}{L}'],
      ['Alt başlık', 'N_{\\text{alt}}\\,h - R_A\\,x + P\\,(x - a) = 0'],
      ['Üst başlık', '-N_{\\text{üst}}\\,h - R_A\\,x + P\\,(x - a) = 0'],
      ['Çapraz', 'V \\pm N_{\\text{çapraz}}\\sin\\theta = 0'],
      ['Nokta neden parçanın dışında olabilir?', undefined],
    ]);
    const [h, L, P, sine] = [2, 12, 24, 0.8];
    for (const p of states) {
      const { force, left, loaded, pin, moment, v, three } = own(p);
      expect(left * L - P * (L - p.a)).toBeCloseTo(0, 9);
      // "Çekilen çapraz sağa doğru yükseliyorsa sol parçayı yukarı (artı), alçalıyorsa aşağı (eksi) çeker."
      const rising = three.diagonal.to[1] > three.diagonal.from[1];
      expect(v + (rising ? 1 : -1) * three.diagonal.force * sine, JSON.stringify(p)).toBeCloseTo(0, 9);
      expect(Math.abs(three.diagonal.force)).toBeCloseTo(Math.abs(v) / sine, 9);
      const equation = squash(sceneTexts(sim.solve({ ...p }), p.seek).equation[0]);
      if (!pin) {
        // Düşey dengede uzunluk yoktur: yükün uzaklığı yalnızca moment denklemlerinde, kol olarak geçer (yakınlık kartı).
        expect(equation, JSON.stringify(p)).toBe(`${say(left)}${loaded ? ' − 24' : ''} ${rising ? '+' : '−'} N × 0,8 = 0`);
        continue;
      }
      expect((p.seek === 'bottom' ? 1 : -1) * force * h - left * pin[0] + (loaded ? P * (pin[0] - p.a) : 0), JSON.stringify(p)).toBeCloseTo(0, 9);
      expect(force).toBeCloseTo(((p.seek === 'bottom' ? 1 : -1) * moment!) / h, 9);
      // Tuvaldeki denklem türetimdeki denklemin sayılı hâlidir.
      expect(equation).toBe(`${p.seek === 'bottom' ? '' : '−'}N × 2 − ${say(left)} × ${say(pin[0])}${loaded && pin[0] > p.a ? ` + 24 × ${say(pin[0] - p.a)}` : ''} = 0`);
    }
    // Kart boşuna konuşmaz: yükün kolu 36 başlık denkleminin 15'inde yazar.
    expect(states.map(own).filter(({ pin, loaded }, i) => pin && loaded && pin[0] > states[i]!.a)).toHaveLength(15);
    expect(squash(concept.data.derivation[0]!.text)).toContain('Bütün köprünün sağ mesnede göre momentinden; saat yönünün tersi artıdır.');
    expect(squash(concept.data.derivation[1]!.text)).toBe("Raptiye üst başlık ile çaprazın düğümünde, sol mesnetten x uzakta. P'li terim yalnızca yük kesimin solundaysa yazılır.");
    expect(squash(concept.data.derivation[3]!.text)).toBe(
      `Yatay başlıkların düşey bileşeni yoktur. Çekilen çapraz sağa doğru yükseliyorsa sol parçayı yukarı (artı), alçalıyorsa aşağı (eksi) çeker. Bu köprüde sin θ = 2/${say(Math.hypot(1.5, 2))} = ${say(2 / Math.hypot(1.5, 2))}.`,
    );
  });

  it('quiz: sorular ve seçenekler tam metinle, doğru seçenek modelden; seçenekler benzer uzunlukta, doğru harf değişir', () => {
    const quiz = concept.cards.quiz.map((item) => {
      if (item.type !== 'choice') throw new Error(`${item.id} seçmeli olmalı`);
      return { ...item, labels: item.options.map((option) => squash(option.label)), right: squash(item.options.find((option) => option.id === item.correct)!.label), why: squash(item.explanation), ask: squash(item.prompt) };
    });
    const [q1, q2, q3] = quiz as [(typeof quiz)[0], (typeof quiz)[0], (typeof quiz)[0]];
    // q1: parçanın iç çubukları raptiyeye göre momente girmez (cümle tablosundaki `balanced` ve `pinned`).
    expect(q1.ask).toBe('Köprüyü kestin, alt başlığı arıyorsun; tepkiler belli. Sol parçanın içinde, kuvvetini bilmediğin 14 çubuk var. En kısa yol hangisi?');
    expect(q1.labels).toEqual(['Önce o 14 çubuğu sırayla çözerim', 'Onları boş verir, momenti yazarım', 'Kesimi mesnede doğru kaydırırım']);
    expect(q1.right).toBe('Onları boş verir, momenti yazarım');
    expect(q1.why).toBe('Onlar parçanın içinde kalır: iki ucundaki düğümlere uyguladıkları kuvvetler birbirini götürür. Onları çözmek de sonuca varır, ama gerekmez. Kesimi kaydırırsan aradığın çubuğu kesmezsin.');
    // q2: eksi sonuç, aynı büyüklükte basma.
    const [, result] = /aradığın çubuk (−\d+) kN çıktı/u.exec(q2.ask)!;
    const n = Number(result!.replace('−', '-'));
    expect(q2.ask).toBe('Kesilen üç çubuğu da çekme varsaydın; aradığın çubuk −40 kN çıktı. Hangisi doğru?');
    expect(q2.labels).toEqual(['40 kN ile basılıyor, ok ters döner', '40 kN ile çekiliyor, eksi önemsiz', 'Bir işaret yanlış, hesabı yenilerim']);
    expect(q2.right).toBe(`${Math.abs(n)} kN ile ${n < 0 ? 'basılıyor, ok ters döner' : 'çekiliyor, eksi önemsiz'}`);
    expect(q2.why).toBe('Eksi yalnızca yönü düzeltir: ok kesimden dışarı değil, kesik uca bakar. 40 kN doğrudur.');
    // q3: ortaya eşit uzaklıkta iki eşit yük: 3 ve 9 m'deki yüklerin çözümleri toplanır.
    expect(q3.ask).toBe('Başlıkları yatay, ağırlıksız bir köprü iki ucundan mesnetli. İki eşit yük, ortaya eşit uzaklıktaki iki alt düğümden asılı. İki yükün arasındaki çaprazlar ne kadar zorlanır?');
    const [one, other] = [byJoints(3), byJoints(9)];
    const both = one.bars.map((bar, i) => ({ ...bar, force: bar.force + other.bars[i]!.force })).filter(({ kind }) => kind === 'diagonal');
    const between = both.filter(({ from, to }) => from[0] >= 3 && to[0] <= 9).map(({ force }) => Math.abs(force));
    const beside = both.filter(({ to }) => to[0] <= 3).map(({ force }) => Math.abs(force));
    expect(between).toHaveLength(4);
    expect(q3.labels).toEqual(['En çok onlar: iki yüke de yakınlar', 'Uçtaki çaprazlar kadar: yükler eşit', 'Hiç: soldaki düşey toplam sıfır']);
    expect(q3.right).toBe(between.every((force) => near(force, 0)) ? q3.labels[2] : near(between[0]!, beside[0]!) ? q3.labels[1] : q3.labels[0]);
    expect(one.reactions.left + other.reactions.left).toBe(24);
    expect(q3.why).toBe('Her tepki bir yük kadardır. İki yükün arasından kesersen sol parçada tepki ile yük birbirini götürür: çaprazın karşılayacağı düşey kuvvet kalmaz.');
    const core = [...body, ...concept.cards.sticky.map((entry) => entry.text)].map((text) => squash(text).toLocaleLowerCase('tr'));
    for (const item of quiz) {
      const longest = Math.max(...item.labels.filter((label) => label !== item.right).map((label) => label.length));
      expect(item.right.length, item.id).toBeLessThanOrEqual(longest + 2);
      for (const text of core) expect(text, item.id).not.toContain(item.right.toLocaleLowerCase('tr'));
    }
    expect(quiz.map((item) => item.correct)).toEqual(['b', 'a', 'c']);
    expect(quiz.map((item) => item.misconception?.id).sort()).toEqual(concept.data.misconceptions.map((entry) => entry.id).sort());
  });

  it('çözümlü örnek elle hesapla tutar, bulunan üç kuvvet sağ parçayı dengeler; "Sıra sende"nin cevapları düğüm yöntemindendir', () => {
    const { worked } = concept.data;
    expect(squash(worked.intro)).toBe(
      "İki gözlü bir kafes duvardan yatay uzanıyor. Duvarda iki düğümü var: altta C, onun 1,5 m üstünde D. Gözler 2 m genişliğinde, başlıklar yatay. Alttaki ara düğüm E, boştaki alt uç F; F'den 6 kN asılı. Duvarın yanındaki gözde çapraz D'den E'ye iniyor. Bu gözdeki üç çubuğu bulalım.",
    );
    const [C, D, E, F, P] = [[0, 0], [0, 1.5], [2, 0], [4, 0], 6] as const;
    // Raptiyeye göre moment, saat yönünün tersi artı; çekilen çubuk sağ parçayı duvara doğru çeker.
    const top = (P * (F[0] - E[0])) / D[1];
    const bottom = -(P * (F[0] - D[0])) / D[1];
    const sine = D[1] / Math.hypot(E[0], D[1]);
    const diagonal = P / sine;
    expect(worked.steps.map(({ title, latex }) => [title, latex])).toEqual([
      ['Hangi parça?', undefined],
      ['Üst başlık', `N_{\\text{üst}} = \\frac{6\\ \\text{kN} \\cdot 2\\ \\text{m}}{1{,}5\\ \\text{m}} = ${top}\\ \\text{kN}`],
      ['Alt başlık', `N_{\\text{alt}} = -\\frac{6\\ \\text{kN} \\cdot 4\\ \\text{m}}{1{,}5\\ \\text{m}} = ${bottom}\\ \\text{kN}`],
      ['Çapraz', `N_{\\text{çapraz}} = \\frac{6\\ \\text{kN}}{0{,}6} = ${diagonal}\\ \\text{kN}`],
      ['Sağlama', undefined],
    ]);
    expect([top, bottom, diagonal, sine]).toEqual([8, -16, 10, 0.6]);
    // Sağ parça: üç kuvvet ile yük. Üst başlık (−1, 0), alt başlık (−1, 0), çapraz E'den D'ye doğru çeker.
    const cosine = E[0] / Math.hypot(E[0], D[1]);
    const all = [
      { x: 1, y: D[1], fx: -top, fy: 0 }, { x: 1, y: C[1], fx: -bottom, fy: 0 },
      { x: E[0], y: E[1], fx: -diagonal * cosine, fy: diagonal * sine }, { x: F[0], y: F[1], fx: 0, fy: -P },
    ];
    expect(all.reduce((sum, { fx }) => sum + fx, 0)).toBeCloseTo(0, 9);
    expect(all.reduce((sum, { fy }) => sum + fy, 0)).toBeCloseTo(0, 9);
    for (const [ox, oy] of [C, D, E, F]) expect(all.reduce((sum, f) => sum + (f.x - ox) * f.fy - (f.y - oy) * f.fx, 0)).toBeCloseTo(0, 9);
    const text = (i: number) => squash(worked.steps[i]!.text);
    expect(text(0)).toBe("Bu gözden kes ve duvara bağlı olmayan sağ parçayı al. Ona etkiyen tek dış kuvvet 6 kN'luk yüktür: duvarın tepkilerini bulman gerekmez.");
    expect(text(1)).toBe("Aranmayan ikisi E'de kesişir: raptiye orada. Yük parçayı saat yönünde, çekilen üst başlık saat yönünün tersine döndürür. Artı: çekme.");
    expect(text(2)).toBe("Üst başlık ile çapraz D'de kesişir; yükün D'ye göre kolu 4 m. Çekilen alt başlık yükle aynı yöne döndürürdü. Eksi: basma.");
    expect(text(3)).toBe('Başlıklar paralel, raptiye yok: düşey denge. Çapraz 1,5-2-2,5 üçgenidir, sin θ = 0,6. Çekme.');
    expect(text(4)).toBe(`Yatayda üst başlık ${top} kN, çapraz ${diagonal} kN × ${say(cosine)} = ${diagonal * cosine} kN ile duvara doğru çeker; alt başlık ${-bottom} kN ile duvardan uzağa iter. Toplam sıfır.`);

    const { faded } = worked;
    expect(faded.given).toEqual({ cut: 4, seek: 'bottom', a: 9 });
    const given = faded.given as unknown as State;
    const answer = own(given);
    expect(squash(faded.prompt)).toBe(`Simülasyondaki köprüde 24 kN'luk yük sol mesnetten ${given.a} m uzakta. Açıklık 12 m, gözler 3 m, yükseklik 2 m. Önce sol tepkiyi bul; sonra köprüyü soldan ${given.cut}. çaprazdan kesip alt başlığın kuvvetini hesapla.`);
    expect(faded.fields.map((field) => [squash(field.label), field.unit, field.quantity, solve(given)[field.quantity!]])).toEqual([['Sol tepki', 'kN', 'ra', answer.left], ['Alt başlığın kuvveti', 'kN', 'n', answer.force]]);
    // Telefonun ondalık tuş takımında eksi tuşu olmayabilir: iki cevap da artıdır.
    expect([answer.left, answer.force]).toEqual([6, 13.5]);
    expect(faded.fields.map((field) => squash(field.hint))).toEqual([
      `Sağ mesnede göre moment al: yükün kolu ${12 - given.a} m, sol tepkininki 12 m.`,
      `Raptiye, üst başlık ile bu çaprazın düğümündedir: sol mesnetten ${say(answer.pin![0])} m uzakta, alt başlığın 2 m üstünde.`,
    ]);
  });

  it('tekrar kartları, akılda kalanlar, yanılgı kartları ve gerçek dünya kartları tam metinle', () => {
    expect(concept.cards.sticky.map(({ kind, text }) => [kind, squash(text)])).toEqual([
      ['limit', 'Köprüyü aradığın çubuktan kes: ayrılan parça da dengededir. Üç denklemi vardır; kesim en çok üç bilinmeyen çubuktan geçsin.'],
      ['story', 'Raptiyeyi, aramadığın iki çubuğun kesiştiği noktaya sapla: ikisi de moment denkleminden düşer. Paralelseler onlara dik dengeyi yaz.'],
      ['mechanism', 'Kesilen her çubuğu çekme varsay, oku kesimden dışarı çiz. Eksi çıkan çubuk basılıyordur.'],
    ]);
    expect(concept.cards.flashcards.map((card) => [squash(card.front), squash(card.back)])).toEqual([
      ['Kesim neden en çok üç bilinmeyen çubuktan geçmeli?', 'Ayrılan parça düzlemde üç denge denklemi verir. Dördüncü bilinmeyen genel olarak çözümsüz kalır.'],
      ['Kesim yönteminde moment noktasını nasıl seçersin?', 'Aranmayan iki çubuğun doğrularının kesiştiği yer: ikisinin de kolu sıfırdır, tek bilinmeyen kalır. Nokta parçanın dışında da olabilir.'],
      ['Aranmayan iki çubuk paralelse ne yaparsın?', 'Onlara dik doğrultuda kuvvet dengesi yazarsın. İki başlığı da yatay kafeste düşey denge çaprazı verir.'],
      ['Bütün çubukları çekme varsaydın, biri eksi çıktı. Ne demektir?', 'O çubuk basılıyordur: ok kesik uca döner. Büyüklük doğrudur.'],
    ]);
    const correct = Object.fromEntries(concept.misconceptions.map(({ id, data }) => [id, squash(data.correct)]));
    expect(correct).toEqual({
      'all-joints-first': 'Tek bir çubuk isteniyorsa tepkileri bul ve köprüyü o çubuktan kes. Bütün çubuklar isteniyorsa düğüm yöntemi yine iyi bir seçimdir.',
      'minus-means-mistake': 'Varsayımı değiştirme, sonucu oku: artı çekme, eksi basma. O kuvveti başka bir denklemde kullanacaksan işaretiyle birlikte yerine koy.',
      'near-load-bar-works-hardest': 'Çubuğa değil kesime bak: ayrılan parçada hangi dış kuvvetler kaldı, raptiyeye uzaklıkları ne? Karşılaştırmayı bununla yap.',
    });
    // Başlıklar yüke doğru daha çok zorlanır: kart yakınlığın etkisini yok saymaz, onu moment koluna bağlar.
    const nearLoad = concept.misconceptions.find(({ id }) => id === 'near-load-bar-works-hardest')!;
    expect(squash(nearLoad.data.whyWrong)).toBe(
      'Yakınlık tek başına karar vermez: yükün uzaklığı yalnızca moment denklemlerinde, kol olarak geçer. Çubuğun kuvvetini, kesimin bir yanında kalan dış kuvvetlerin toplamı ya da raptiyeye göre momenti belirler.',
    );
    // Üst başlığın her durumda basıldığı, alt başlığın çekildiği modelden; kesit ve burkulma sözleri hakem notundadır.
    for (const a of places) for (const { kind, force } of byJoints(a).bars) if (kind !== 'diagonal') expect(force > 0, `${kind} ${a}`).toBe(kind === 'bottom');
    const card = (id: string) => concept.data.applications.find((entry) => entry.id === id)!;
    expect(squash(card('ustbaslik').description)).toContain('İki ucundan mesnetli köprüde üst başlık basılır, alt başlık çekilir.');
    expect([card('ustbaslik').preset, card('ustbaslik').see, card('kiris').see]).toEqual(['ust', 'me.mechanics-of-materials.buckling.euler-buckling', 'me.statics.internal-forces.shear-and-moment-diagrams']);
    expect(config.challenges.map(({ id, unlocks }) => [id, unlocks])).toEqual([['disarida', 'kiris'], ['basma', 'ustbaslik']]);
  });
});
