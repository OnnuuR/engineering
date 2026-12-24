import { describe, expect, it } from 'vitest';
import { readoutRows } from '@/components/sims/mobility/text';
import { LENGTHS } from '@/lib/physics/mobility';
import { evaluateConditions } from '@/lib/sim/conditions';
import { getSim } from '@/lib/sim/registry';
import type { SimParams } from '@/lib/sim/types';
import { mobilityByRank, type Pin } from '../../unit/support/planar-mobility';
import { stringsIn } from '../support/content';
import { comma, conceptOf, presetStates, squash } from '../support/page';

/**
 * Serbestlik Derecesi sayfasına özgü iddialar: çekirdek cümleleri, kapı, görevler, hazır ayarlar, quiz, formüller,
 * bilgi kartları ve çözümlü örnek. Sayım burada elle yazılmış bağıntıdan, düzeneklerin gerçek serbestliği pimlerin
 * kısıtlarının rankından (`planar-mobility.ts`) gelir. Bütün sayfaların ortak kuralları `content.test.ts`tedir.
 */
const concept = conceptOf('me.theory-of-machines.planar-mechanisms.mobility-grubler');
const config = concept.data.sim!;
const sim = getSim(config.component);
const sentencesOf = (text: string) => squash(text).split(/(?<=[.!?])\s+(?=[\p{Lu}\d“])/u).filter(Boolean);
const WORDS = ['sıfır', 'bir', 'iki', 'üç', 'dört', 'beş', 'altı'];

interface State { ring: number; brace: boolean; parallel: boolean }
type P = readonly [number, number];
const count = (n: number, j: number) => 3 * (n - 1) - 2 * j;

/** Elle seçilmiş konumlar: genel boylarda üç halka ve paralelkenar */
const SHAPES: Record<string, readonly P[]> = {
  '3': [[0, 0], [1.6, 2.6], [7, 0]],
  '4': [[0, 0], [-0.5, 3], [5.3, 4.7], [7, 0]],
  '5': [[0, 0], [-0.5, 3], [3.7, 7.2], [8.2, 4.9], [7, 0]],
  paralel: [[0, 0], [-0.5, 3], [6.5, 3], [7, 0]],
};
function pinsOf({ ring, brace, parallel }: State): Pin[] {
  const points = SHAPES[parallel ? 'paralel' : String(ring)]!;
  const last = ring - 1;
  const pins = points.map((at, i): Pin => ({ at, links: [i, i === last ? 0 : i + 1] }));
  if (!brace) return pins;
  const on = (from: P, to: P, share: number): P => [from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share];
  const [first, second] = parallel ? [0.5, 0.5] : [1 / 3, 0.8];
  return [...pins, { at: on(points[0]!, points[1]!, first), links: [1, ring] }, { at: on(points[last]!, points[last - 1]!, second), links: [last, ring] }];
}
/** Sayım elle, gerçek serbestlik ranktan */
const hand = (state: State) => {
  const [n, j] = [state.ring + Number(state.brace), state.ring + 2 * Number(state.brace)];
  const real = mobilityByRank(pinsOf(state));
  return { n, j, brought: 3 * (n - 1), taken: 2 * j, F: count(n, j), special: state.brace && state.parallel, motors: real.mobility, real };
};

const defaults = sim.normalize(config.defaults) as unknown as State;
const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, { ...defaults }) as unknown as State;
/** Izgara: yalnızca sayfadaki kontrollerin ulaştığı zincirler */
const controls = [...config.primary, ...config.secondary];
const moves = (state: State): State[] =>
  controls.flatMap((id) => {
    if (id !== 'ring') return [sim.normalize({ [id]: !state[id as 'brace' | 'parallel'] }, { ...state })];
    const { min, max, step } = sim.range(id, { ...state });
    return [state.ring - step, state.ring + step].filter((ring) => ring >= min && ring <= max).map((ring) => sim.normalize({ ring }, { ...state }));
  }) as unknown as State[];
const states: State[] = [defaults];
for (const state of states) for (const next of moves(state)) if (!states.some((known) => JSON.stringify(known) === JSON.stringify(next))) states.push(next);
const solve = (params: SimParams | State) => sim.solve({ ...params });
const row = (state: SimParams | State, id: string) => squash(readoutRows(solve(state), false).find((entry) => entry.id === id)!.value);
const name = ({ ring, brace, parallel }: State) => `${ring}${brace ? '+ara' : ''}${parallel ? ' paralel' : ''}`;

type Challenge = (typeof config.challenges)[number];
const [point, special] = config.challenges as [Challenge, Challenge];
const holds = (state: State, challenge: Challenge) => evaluateConditions(challenge.conditions, { ...state, ...solve(state) });

const body = concept.body
  .trim()
  .split(/\n\s*\n/u)
  .map((paragraph) => paragraph.replace(/<Canli id="(\w+)" \/>/gu, '{$1}').replaceAll('**', ''));
const core = [...body, ...concept.data.formulas.filter((entry) => !entry.depth).map((entry) => entry.note ?? ''), ...concept.cards.sticky.map((entry) => entry.text), concept.cards.selfExplainPrompt].map(squash);

describe('Serbestlik Derecesi: Grübler', () => {
  it('çekirdek süresi en çok 420 s', () => {
    expect(concept.time.core.seconds).toBeLessThanOrEqual(420);
  });

  it('elle sayım ve ranktan bulunan serbestlik modelle aynıdır; kontroller sekiz zincire ulaşır', () => {
    expect(states.map(name).sort()).toEqual(['3', '3+ara', '4', '4 paralel', '4+ara', '4+ara paralel', '5', '5+ara']);
    for (const state of states) {
      const h = hand(state);
      expect([h.real.links, h.real.joints], name(state)).toEqual([h.n, h.j]);
      expect(solve(state), name(state)).toMatchObject({ links: h.n, joints: h.j, brought: h.brought, taken: h.taken, mobility: h.F, actual: h.motors, special: h.special });
    }
  });

  it('kapının tek doğru seçeneği modelden: halkaya giren çubuk gevşetir, iki kolu bağlayan kilitler', () => {
    expect([defaults, shown]).toEqual([{ ring: 4, brace: false, parallel: false }, { ring: 5, brace: false, parallel: false }]);
    const { prompt, options } = concept.data.predict;
    expect(squash(prompt)).toBe(
      'Dört çubuklu bir halkayı tek motor yürütüyor. Bir çubuk daha eklenecek; boylarda özel bir eşitlik yok. Çubuk ya halkaya girecek, halka beş çubuklu olacak; ya da gövdeye mafsallı iki kolu birbirine bağlayacak. Hangisi mekanizmayı kilitler?',
    );
    const [wider, braced] = [shown, { ...defaults, brace: true }];
    const answer = ([first, second]: readonly boolean[]) => (first ? (second ? 'ikisi' : 'halkaya') : second ? 'baglayan' : 'hicbiri');
    const right = answer([wider, braced].map((state) => solve(state).actual === 0));
    expect(right).toBe(answer([wider, braced].map((state) => hand(state).motors === 0)));
    expect(options.filter((option) => option.correct).map(({ id }) => id)).toEqual([right]);
    expect(options.map(({ id, label }) => [id, label])).toEqual([
      ['halkaya', 'Yalnızca halkaya giren'], ['baglayan', 'Yalnızca iki kolu bağlayan'], ['ikisi', 'İkisi de'], ['hicbiri', 'Hiçbiri'],
    ]);
    // Açıklamaların sayıları iki eklemenin sayımdaki farkıdır.
    const [start, hw, hb] = [defaults, wider, braced].map(hand) as [ReturnType<typeof hand>, ReturnType<typeof hand>, ReturnType<typeof hand>];
    expect([hw.n - start.n, hw.j - start.j, hw.F - start.F, hw.motors, hb.motors]).toEqual([1, 1, 1, 2, 0]);
    const takes = `üç hareket getirdi, ${WORDS[hb.j - start.j]} mafsalı ${WORDS[hb.taken - start.taken]} hareket aldı`;
    expect([hb.brought - start.brought, hw.brought - start.brought].map((value) => WORDS[value])).toEqual(['üç', 'üç']);
    const loose = `${WORDS[hw.motors]} motor ister`;
    const extra = `Halkaya giren çubuk ise ${WORDS[hw.F - start.F]} hareket artırdı, beşli halka ${loose}.`;
    expect(Object.fromEntries(options.map(({ id, feedback }) => [id, squash(feedback)]))).toEqual({
      halkaya: `Tersi oldu. Halkaya giren çubuk mekanizmayı gevşetti, ${loose}. İki kolu bağlayan çubuk ${takes}: kilitleyen odur.`,
      baglayan: `Bu çubuk ${takes}: kalan yok. ${extra}`,
      ikisi: `Halkaya giren çubuk kilitlemedi: üç hareket getirdi, mafsallar yalnızca ${WORDS[hw.j - start.j]} arttı. Beşli halka ${loose}. İki kolu bağlayan çubuğun ${WORDS[hb.j - start.j]} mafsalı ${WORDS[hb.taken - start.taken]} hareket aldı: kilitleyen odur.`,
      hicbiri: `İki kolu bağlayan çubuk kilitledi: ${takes}. ${extra}`,
    });
  });

  it('kilitli kapının altındaki çekirdek iki eklemenin sonucunu söylemez; F canlı değer değildir', () => {
    for (const text of core) expect(text).not.toMatch(/halka|ara çubuk|iki kol|kilit|gevşe|beşli|sağlam|eklen|takıl/iu);
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['links', 'joints']);
    const gated = concept.data.predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : []));
    expect(gated).toEqual(['every-bar-stiffens']);
    // Kapalı "Derinleş" kapısının özeti ilk yanılgının adını yazar.
    expect(concept.data.misconceptions.map(({ id }) => id)).toEqual(['one-pin-one-joint', 'zero-count-means-locked', 'every-bar-stiffens']);
    const card = concept.misconceptions.find(({ id }) => id === gated[0])!;
    for (const { text } of stringsIn(card.data)) expect(squash(text)).not.toMatch(/halka|ara çubuk|iki kol|kilit|gevşe|iki motor/iu);
  });

  it('çekirdeğin her cümlesi, görevlerin ve kapının cümleleri ulaşılabilen her durumda doğrudur; tabloda olmayan cümle yoktur', () => {
    type Hand = ReturnType<typeof hand>;
    type Check = (h: Hand, state: State) => boolean;
    /** Tanım, soru ya da yönerge */
    const always: Check = () => true;
    const generic = (h: Hand) => !h.special;
    const counted: Check = (h) => h.brought === 3 * (h.n - 1) && h.taken === 2 * h.j && h.brought - h.taken === h.F;
    const motorsAreF: Check = (h) => !generic(h) || h.F <= 0 || h.motors === h.F;
    const lockedUnlessSpecial: Check = (h) => h.F > 0 || !generic(h) || h.motors === 0;
    const shape = (state: State) => row(state, 'trace').split(',')[0];
    const traced: Check = (h, state) => shape(state) === ['nokta', 'çizgi', 'leke'][h.motors];
    const alone = mobilityByRank([{ at: [0, 0], links: [0, 1] }]).mobility;
    const hinged: Check = () => alone === 3 - 2;
    const ternary: Check = () => mobilityByRank([{ at: [1, 2], links: [0, 1, 2] }]).joints === 2;
    const blind: Check = () => {
      const [equal, other] = [states.find((s) => s.brace && s.parallel)!, states.find((s) => s.ring === 4 && s.brace && !s.parallel)!].map(hand) as [Hand, Hand];
      return equal.F === other.F && equal.F === 0 && equal.motors === 1 && other.motors === 0;
    };
    const mostly: Check = () => states.filter((s) => Math.max(0, hand(s).F) === hand(s).motors).length === states.length - 1;
    const point_: Check = (h, state) => !holds(state, point) || (h.motors === 0 && h.taken >= h.brought && shape(state) === 'nokta');
    const special_: Check = (h, state) => !holds(state, special) || (h.special && h.F === 0 && shape(state) === 'çizgi');
    const gate: Check = () => hand(defaults).motors === 1 && hand(shown).motors === 2 && hand({ ...defaults, brace: true }).motors === 0;
    const table: ReadonlyArray<[string, Check]> = [
      ['Bir düzeneğin kaç motor istediği çoğu zaman çizimden okunur: çubukları ve mafsalları saymak yeter.', mostly],
      ['Peki bir çubuk daha eklersen ne değişir?', always],
      ['Dört çubuklu bir halkayı tek motor yürütüyor.', gate],
      ['Bir çubuk daha eklenecek; boylarda özel bir eşitlik yok.', gate],
      ['Çubuk ya halkaya girecek, halka beş çubuklu olacak; ya da gövdeye mafsallı iki kolu birbirine bağlayacak.', () => shown.ring === 5 && hand({ ...defaults, brace: true }).n === 5],
      ['Hangisi mekanizmayı kilitler?', always],
      ['Düzlemde serbest duran bir çubuğun üç hareketi vardır: yana kayar, yukarı kayar, döner.', counted],
      ['Başka bir çubuğa mafsalla bağlanınca ona göre yalnızca dönebilir: mafsal iki hareket alır.', hinged],
      ['Mekanizmanın her çubuğuna uzuv denir.', always],
      ['Gövde de uzuv sayılır, ama sabit olduğu için hareket getirmez.', counted],
      ['Şu an gövde dahil {links} uzuv, {joints} mafsal var.', (h, state) => row(state, 'links') === String(h.n) && row(state, 'joints') === String(h.j)],
      ['Çubukların getirdiği hareketten mafsalların aldığını çıkar; kalan, serbestlik derecesidir (F).', counted],
      ['Boylarda özel bir eşitlik yoksa artı F, gereken motor sayısıdır.', motorsAreF],
      ['F = 1 ise tek motor bütün çubukların yerini belirler: biyele bağlı kalem hep aynı çizgiyi çizer.', (h, state) => h.F !== 1 || (h.motors === 1 && shape(state) === 'çizgi')],
      ['F = 2 ise tek motor yetmez, kalemin izi bir lekeye yayılır.', (h, state) => h.F !== 2 || (h.motors === 2 && shape(state) === 'leke')],
      ['F sıfır ya da eksiyse, boylar özel olmadıkça hiçbir çubuk kıpırdamaz: elindeki makine değil, yapıdır.', lockedUnlessSpecial],
      ['Sayarken pimlere dikkat et: üç uzvu birleştiren tek pim iki mafsaldır.', ternary],
      ['Formül yalnızca sayar, boylara bakmaz.', blind],
      ['Öbürlerine eşit ve paralel bir çubuk, onların zaten koyduğu kısıtı yineleyebilir.', blind],
      ['O zaman formül 0 der, mekanizma yine de yürür.', blind],
      ['n gövde dahil uzuv, j mafsal sayısıdır.', counted],
      ['Boylarda özel bir eşitlik yoksa artı F gereken motor sayısıdır, sıfır ya da eksi F yapı demektir.', (h, state) => motorsAreF(h, state) && lockedUnlessSpecial(h, state)],
      ['Her hareketli çubuk üç hareket getirir, her mafsal ikisini alır.', counted],
      ['Boylar özel değilse artan her hareket bir motor ister.', (h) => !generic(h) || Math.max(0, h.brought - h.taken) === h.motors],
      ['Kalemin izine bak: nokta yapı, çizgi tek motor, leke iki motor demektir.', traced],
      ['Formül boylara bakmaz: eşit ve paralel kollarda 0 dediği hâlde mekanizma yürüyebilir.', blind],
      ['Serbestlik derecesi neden gereken motor sayısını söyler?', always],
      ['Kendi kelimelerinle yaz.', always],
      ['Mekanizmayı kilitle: kalemin izi tek nokta olsun.', (h, state) => holds(state, point) === (h.motors === 0 && shape(state) === 'nokta')],
      ['kalemin izi nokta olsun', (h, state) => holds(state, point) === (shape(state) === 'nokta')],
      ['Sayımda boncuk kalmamalı.', (h, state) => !holds(state, point) || h.F <= 0],
      ['Halkadan çubuk çıkar ya da dörtlü halkaya ara çubuk tak.', () => [{ ...defaults, ring: 3 }, { ...defaults, brace: true }].every((state) => holds(state, point))],
      ['Mafsallar getirilen bütün hareketleri aldı.', point_],
      ['Bu artık makine değil, yapı: kafes kirişler böyle kurulur.', point_],
      ['Formül 0 derken kalem yine çizgi çizsin.', (h, state) => holds(state, special) === (h.F <= 0 && h.motors > 0)],
      ['F = 0, kalem çizgide', special_],
      ['Boylar özel olmalı: kolları eşit ve paralel yap, sonra ara çubuğu tak.', special_],
      ['Ara çubuk öbürlerine eşit ve paralel: onların zaten koyduğu kısıtı yineliyor.', special_],
      ['Formül boylara bakmadığı için bunu göremez.', special_],
    ];
    const written = [
      ...sentencesOf(concept.data.hook), ...sentencesOf(concept.data.predict.prompt), ...core.flatMap(sentencesOf),
      ...config.challenges.flatMap((challenge) => [challenge.goal, challenge.short ?? '', challenge.hint, challenge.success].flatMap(sentencesOf)),
    ];
    const checks = new Map(table);
    expect(written.filter((sentence) => !checks.has(sentence))).toEqual([]);
    expect([...checks.keys()].filter((sentence) => !written.includes(sentence))).toEqual([]);
    const wrong = states.flatMap((state) => table.filter(([, check]) => !check(hand(state), state)).map(([sentence]) => `${name(state)}: ${sentence}`));
    expect(wrong).toEqual([]);
  });

  it('görevler: ilkini üç zincir, ikincisini biri tamamlar; gösteri sonundan tek adım yetmez, hazır ayar tamamlamaz', () => {
    expect(states.filter((state) => holds(state, point)).map(name).sort()).toEqual(['3', '3+ara', '4+ara']);
    expect(states.filter((state) => holds(state, special)).map(name)).toEqual(['4+ara paralel']);
    // Koşul, tablonun yazdığıyla aynıdır.
    for (const state of states) {
      const [F, trace] = [Number(row(state, 'mobility').replace('−', '-')), row(state, 'trace')];
      expect([holds(state, point), holds(state, special)], name(state)).toEqual([trace === 'nokta', F <= 0 && trace.startsWith('çizgi')]);
    }
    for (const challenge of config.challenges) {
      for (const start of [defaults, shown]) expect(holds(start, challenge), challenge.id).toBe(false);
      expect(moves(shown).some((state) => holds(state, challenge)), challenge.id).toBe(false);
      for (const preset of config.presets) for (const after of presetStates(sim, { ...defaults }, preset)) expect(holds(after as unknown as State, challenge), preset.id).toBe(false);
    }
    // İkinci görev açılıştan da gösteri sonundan da iki anahtarla tamamlanır.
    for (const start of [defaults, shown]) expect(holds(sim.normalize({ brace: true }, sim.normalize({ parallel: true }, { ...start })) as unknown as State, special)).toBe(true);
    expect(config.challenges.map(({ id, unlocks }) => [id, unlocks])).toEqual([['nokta', 'kafes'], ['ozel', 'lokomotif']]);
  });

  it('hazır ayarların durumu ve açıklaması modelden; üçü de tek motorludur ve hiçbiri uyarı durumunda değildir', () => {
    const at = config.presets.map(({ id, label, description, values }) => {
      const after = sim.normalize(values, { ring: 3, brace: true, parallel: false }) as unknown as State;
      expect(after).toEqual(values);
      expect(hand(after)).toMatchObject({ motors: 1, F: 1, special: false });
      return { id, state: name(after), label: squash(label), text: squash(description!), long: comma(solve(after).traceLength as number, 1) };
    });
    expect(at.map(({ long }) => long)).toEqual(['14,8', '15,4', comma(2 * Math.PI * LENGTHS.input, 1)]);
    expect(at.map(({ id, state, label, text }) => [id, state, label, text])).toEqual([
      ['dortlu', '4', 'Dört çubuk', `Tek motor yeter: kalem ${at[0]!.long} cm'lik bir çizgi çizer.`],
      ['altili', '5+ara', 'Altı uzuv, tek motor', `Beş çubuklu halkaya ara çubuk takıldı: kalem ${at[1]!.long} cm'lik bir çizgi çizer.`],
      ['paralel', '4 paralel', 'Paralel ve eşit kollar', `Karşılıklı çubuklar eşit: kalem ${at[2]!.long} cm'lik bir çember çizer.`],
    ]);
    expect(hand({ ring: 5, brace: true, parallel: false }).n).toBe(6);
  });

  it('quiz: doğru seçenekler elle sayım ve rankla; yerleri farklı, uzunlukları benzer, çekirdekte yazmaz', () => {
    const quiz = concept.cards.quiz.map((item) => {
      if (item.type !== 'choice') throw new Error(`${item.id} seçmeli olmalı`);
      return { ...item, labels: item.options.map((option) => squash(option.label)), right: squash(item.options.find((option) => option.id === item.correct)!.label), ask: squash(item.prompt), why: squash(item.explanation) };
    });
    const [q1, q2, q3] = quiz as [(typeof quiz)[0], (typeof quiz)[0], (typeof quiz)[0]];
    // 1: beş uzuv, dört ikili pim ve bir üçlü pim.
    const frame = mobilityByRank([{ at: [0, 0], links: [0, 1] }, { at: [4, 0], links: [0, 2] }, { at: [1.5, 3], links: [1, 2, 3] }, { at: [6, 3.5], links: [3, 4] }, { at: [7, 0], links: [4, 0] }]);
    const [j, F, naive] = [4 + 2, count(5, 4 + 2), count(5, 4 + 1)];
    expect(frame).toEqual({ links: 5, joints: j, mobility: F });
    expect(q1.ask).toBe('Bir düzenekte gövde dahil beş uzuv var. Dört pim ikişer uzvu, bir pim üç uzvu birleştiriyor; boylarda özel bir eşitlik yok. Sonuç nedir?');
    expect(q1.labels).toEqual(['F = 2, iki motor gerekir', 'F = 1, tek motor yeter', 'F = 0, düzenek yapıdır']);
    expect(q1.right).toMatch(new RegExp(`^F = ${F},`, 'u'));
    expect(q1.why).toBe(`Üç uzuvlu pim iki mafsaldır: j = 4 + 2 = ${j} ve F = 12 − ${2 * j} = ${F}. Onu tek sayan j = 5, F = ${naive} bulur.`);
    // Yanılgıdaki öğrencinin cevabı seçeneklerdedir.
    expect(q1.labels[0]).toMatch(new RegExp(`^F = ${naive},`, 'u'));
    // 2: tek uçtan mafsallı çubuk.
    const four = pinsOf(defaults);
    const dangling = mobilityByRank([...four, { at: [2, 3.7], links: [2, 4] }]);
    expect([mobilityByRank(four).mobility, dangling.mobility]).toEqual([1, count(5, 5)]);
    expect(q2.ask).toBe('F = 1 olan bir mekanizmaya bir çubuk daha takıyorsun: bir ucu mafsallı, öbür ucu boşta. F kaç olur?');
    expect(q2.labels).toEqual(['2 olur', '1 kalır', '0 olur']);
    expect(q2.right).toBe(`${dangling.mobility} olur`);
    expect(q2.why).toBe('Çubuk üç hareket getirdi, tek mafsalı ikisini aldı: F bir arttı. Boştaki çubuk, mekanizma dururken de kendi başına sallanır.');
    // 3: üç ayaklı tabla. Ayaklar eşit ve paralelken yürür; bir ayak farklıysa kilitlidir.
    const table = (third: P) => mobilityByRank([
      ...([[0, 0], [2, 0], [5, 0]] as const).map((at, i): Pin => ({ at, links: [0, i + 1] })),
      ...([[0.4, 3], [2.4, 3], third] as const).map((at, i): Pin => ({ at, links: [i + 1, 4] })),
    ]);
    const [legs, odd] = [table([5.4, 3]), table([5.9, 2.4])];
    expect([legs.joints, count(5, 6), legs.mobility, odd.mobility]).toEqual([6, 0, 1, 0]);
    expect(q3.ask).toBe('Bir tabla yere üç ayakla bağlı. Ayaklar eşit ve paralel, iki uçları da mafsallı; sayım F = 0 veriyor. Tablayı yana itersen ne olur?');
    expect(q3.labels).toEqual(['Hiç kıpırdamaz', 'Yere paralel yürür', 'Bir ucu yere iner']);
    expect(q3.right).toBe(legs.mobility > 0 ? 'Yere paralel yürür' : 'Hiç kıpırdamaz');
    expect(q3.why).toBe('Üçüncü ayak öbür ikisine eşit ve paralel: onların koyduğu kısıtı yineler. Bir ayak farklı boyda olsaydı tabla yürümezdi.');

    expect(quiz.map((item) => item.correct)).toEqual(['c', 'a', 'b']);
    for (const item of quiz) {
      const others = item.labels.filter((label) => label !== item.right).map((label) => [...label].length);
      expect([...item.right].length, item.id).toBeLessThanOrEqual(Math.max(...others) + 1);
      for (const text of core) expect(text, item.id).not.toContain(item.right);
    }
    expect(quiz.map((item) => item.misconception?.id).sort()).toEqual(concept.data.misconceptions.map((entry) => entry.id).sort());
  });

  it('formüllerin metni aynen; yanları gösteri sonunda ve kırıcıda aynı sayıyı verir', () => {
    const { n, j, F } = hand(shown);
    const raw = String.raw;
    const table: ReadonlyArray<[at: string, latex: string, sides: number[]]> = [
      ['formulas[0].latex', raw`F = 3(n - 1) - 2j`, [F, 3 * (n - 1) - 2 * j, solve(shown).mobility as number]],
      ['formulas[1].latex', raw`F = 3(n - 1) - 2j - j_2`, [1, 3 * (3 - 1) - 2 * 2 - 1]],
      ['derivation[0].latex', raw`(x,\ y,\ \theta)`, []],
      ['derivation[1].latex', raw`3(n - 1)`, [3 * (n - 1), solve(shown).brought as number]],
      ['derivation[2].latex', raw`x_1 = x_2, \qquad y_1 = y_2`, []],
      ['derivation[3].latex', raw`F = 3(n - 1) - 2j`, [F, 3 * (n - 1) - 2 * j]],
      ['worked.steps[0].latex', raw`n = 6`, []],
      ['worked.steps[2].latex', raw`j = 5 + 2 = 7`, [7, 5 + 2]],
      ['worked.steps[3].latex', raw`F = 3(6 - 1) - 2 \cdot 7 = 1`, [1, 3 * (6 - 1) - 2 * 7]],
      ['worked.steps[4].latex', raw`F = 3(6 - 1) - 2 \cdot 6 = 3`, [3, 3 * (6 - 1) - 2 * 6]],
    ];
    const written = stringsIn(concept.data).filter(({ at }) => /latex(?:Narrow)?$/u.test(at));
    expect(Object.fromEntries(written.map(({ at, text }) => [at, text]))).toEqual(Object.fromEntries(table.map(([at, latex]) => [at, latex])));
    expect(table.filter(([, , sides]) => sides.some((side) => side !== sides[0])).map(([at]) => at)).toEqual([]);
    // Notlar: çekirdeğinki koşulunu taşır, Derinleş'inki kamı sayar.
    const [main, sliding] = concept.data.formulas.map((entry) => squash(entry.note!));
    expect(main).toBe('n gövde dahil uzuv, j mafsal sayısıdır. Boylarda özel bir eşitlik yoksa artı F gereken motor sayısıdır, sıfır ya da eksi F yapı demektir.');
    expect(sliding).toBe("j₂, birbirine değerek kayan yüzey çiftlerinin sayısıdır (kam ile izleyicisi, iki dişlinin dişleri); her biri tek hareket alır. Kızak iki hareket alır ve j'ye girer. Kam için: gövde, kam, izleyici; 3·2 − 2·2 − 1 = 1.");
  });

  it('çözümlü örnek ve "Sıra sende": sayılar ve cevap anahtarı elle; kırıcı gerçekten tek motorludur', () => {
    const { worked } = concept.data;
    // 0 gövde, 1 krank, 2 biyel, 3 ve 4 iki kol, 5 çene
    const pins: Pin[] = [
      { at: [0, 0], links: [0, 1] }, { at: [0.5, 0.3], links: [1, 2] }, { at: [-0.5, -4], links: [2, 3, 4] },
      { at: [2, -4.6], links: [0, 3] }, { at: [-2.8, -4.7], links: [4, 5] }, { at: [-3, 0.5], links: [5, 0] },
    ];
    const crusher = mobilityByRank(pins);
    expect(crusher).toEqual({ links: 6, joints: 7, mobility: count(6, 7) });
    const binary = pins.filter((pin) => pin.links.length === 2);
    expect(squash(worked.intro)).toBe('Motor bir krankı döndürür, krank biyeli oynatır. Biyelin alt ucundaki tek pimde iki kol daha buluşur: kollardan biri gövdeye, öbürü çeneye bağlıdır. Çene de gövdeye asılıdır. Kırıcı kaç motor ister?');
    expect(worked.steps.map((step) => squash(step.text))).toEqual([
      'Gövde, krank, biyel, iki kol ve çene.',
      `${binary.length === 5 ? 'Beş' : '?'} pim ikişer uzvu birleştirir: gövde ile krank, krank ile biyel, gövde ile kol, kol ile çene, çene ile gövde. Biyelin ucundaki pim üç uzvu birleştirir.`,
      'Üç uzuvlu pim iki mafsaldır.',
      'Tek motor yeter: krank döndükçe çene açılıp kapanır.',
      'Üç motor istiyormuş gibi görünür. Bu yüzden önce pimleri, sonra her pimdeki uzuvları say.',
    ]);
    expect(count(6, pins.length)).toBe(3);

    // Sıra sende: altılı halka ve ara çubuk. n = 6 + 1 = 7, j = 6 + 2 = 8, F = 18 − 16 = 2.
    const { faded } = worked;
    expect(squash(faded.prompt)).toBe('Gövde dahil altı çubuklu bir halkada, gövdeye bağlı iki çubuk bir ara çubukla birbirine bağlanıyor. Boylarda özel bir eşitlik yok. Önce mafsalları say, sonra serbestlik derecesini bul.');
    expect(faded.given).toEqual({ ring: 6, brace: true, parallel: false });
    const solved = solve(faded.given);
    expect(faded.fields.map((field) => [field.label, solved[field.quantity!], squash(field.hint)])).toEqual([
      ['Mafsal sayısı j', 8, 'Halkada çubuk sayısı kadar mafsal vardır. Ara çubuk iki ucunda birer mafsal daha ekler.'],
      ['Serbestlik derecesi F', 2, 'Uzuvları da say: halkadaki altı çubuk (biri gövde) ve ara çubuk.'],
    ]);
    // Aynı düzenek pim pim: altıgen, ilk ve son çubuğu bağlayan ara çubuk.
    const hexagon = ([[0, 0], [-1, 2], [0.5, 4.5], [4, 5], [6.5, 2.5], [5, 0]] as const).map((at, i): Pin => ({ at, links: [i, (i + 1) % 6] }));
    expect(mobilityByRank([...hexagon, { at: [-0.5, 1], links: [1, 6] }, { at: [6.05, 1.75], links: [5, 6] }])).toEqual({ links: 7, joints: 8, mobility: 2 });
  });

  it('bilgi kartları: ön ve arka yüz aynen; cevaplar elle sayımla', () => {
    expect(concept.cards.flashcards.map(({ id, front, back }) => [id, squash(front), squash(back)])).toEqual([
      ['f1', 'Grübler denklemi nedir, n ve j neyi sayar?', 'F = 3(n − 1) − 2j. n gövde dahil uzuvları, j mafsalları sayar.'],
      ['f2', 'Boyları özel olmayan bir mekanizmada F = 2 ne demektir?', 'İki motor gerekir. Tek motorla çubukların yeri belirlenmez.'],
      ['f3', 'Üç uzvu birleştiren tek pim kaç mafsal sayılır?', 'İki: pimdeki uzuv sayısının bir eksiği.'],
      ['f4', 'Formül 0 verdiği hâlde bir mekanizma ne zaman yürüyebilir?', 'Eklenen çubuk öbürlerine eşit ve paralelse: yeni bir kısıt getirmez.'],
    ]);
    for (const state of states.filter((s) => hand(s).F === 2)) expect(hand(state).motors).toBe(2);
    expect(mobilityByRank([{ at: [1, 1], links: [0, 1, 2] }]).joints).toBe(3 - 1);
    expect(states.filter((s) => hand(s).F <= 0 && hand(s).motors > 0).every((s) => s.parallel && s.brace)).toBe(true);
  });

  it('Derinleş: kartların, varsayımların ve sınırların sayıları elle', () => {
    const text = (id: string) => squash(concept.data.applications.find((app) => app.id === id)!.description);
    const triangle = mobilityByRank([{ at: [0, 0], links: [0, 1] }, { at: [1, 3], links: [1, 2] }, { at: [4, 0], links: [2, 0] }]);
    const square = mobilityByRank([{ at: [0, 0], links: [0, 1] }, { at: [0, 3], links: [1, 2] }, { at: [3, 3], links: [2, 3] }, { at: [3, 0], links: [3, 0] }]);
    expect(text('kafes')).toContain(`Pimli bir üçgende F = ${triangle.mobility}'dır; dörtgen bir göz çaprazsız kalırsa F = ${square.mobility} olur ve yana yatar.`);
    // Üç teker (merkezi gövdede), pimlerini bağlayan tek kol.
    const wheel = (x: number, turn: number): Pin[] => [{ at: [3 * x, 0], links: [0, x + 1] }, { at: [3 * x + Math.cos(turn), Math.sin(turn)], links: [x + 1, 4] }];
    const locomotive = mobilityByRank([0, 1, 2].flatMap((x) => wheel(x, 1)));
    expect(locomotive).toEqual({ links: 5, joints: 6, mobility: 1 });
    expect(mobilityByRank([...wheel(0, 1), ...wheel(1, 1), ...wheel(2, 1.6)]).mobility).toBe(0);
    expect(text('lokomotif')).toContain(`gövde, üç teker ve kol ile n = ${locomotive.links}, j = ${locomotive.joints}, sayım ${count(5, 6)}. Tren yine de gider`);
    // Kartın bağlandığı sayfa ötelenmeyi tanımlar; kart kolun ötelendiğini söylemezse bağ havada kalır.
    expect(concept.data.applications.find((app) => app.id === 'lokomotif')!.see).toBe('me.dynamics.rigid-body-kinematics.instantaneous-center');
    expect(text('lokomotif')).toContain('merkezden eşit uzaktadır ve aynı yöndedir: kol dönmez, yalnızca ötelenir.');
    // Düğmesi her durumdan iki tekerli hâli açar (gövde, iki teker, kol). Ara çubuk sayımı 0'a indirir, izi değiştirmez.
    const { values } = config.presets.find(({ id }) => id === 'paralel')!;
    const circle = `çizgi, ${comma(2 * Math.PI * LENGTHS.input, 1)} cm`;
    for (const start of states) {
      const open = sim.normalize(values, { ...start }) as unknown as State;
      const braced = sim.normalize({ brace: true }, { ...open }) as unknown as State;
      expect([open, braced].map((state) => [hand(state).n, hand(state).motors, row(state, 'trace')]), name(start)).toEqual([[4, 1, circle], [5, 1, circle]]);
      expect(text('lokomotif'), name(start)).toContain(`Simülasyonda iki tekerli hâli açılır (sayım ${hand(open).F}); ara çubuğu takınca sayım ${hand(braced).F}'a iner, kalem yine aynı çemberi çizer.`);
    }
    const locked = concept.misconceptions.find(({ id }) => id === 'zero-count-means-locked')!;
    expect(squash(locked.data.correct)).toContain(`üç tekeri bağlayan kolda n = 5, j = 6 ve sayım ${count(5, 6)}'dır; tren yine de gider`);
    const arm = mobilityByRank([{ at: [0, 0], links: [0, 1] }, { at: [2, 1], links: [1, 2] }]);
    expect(arm).toEqual({ links: 3, joints: 2, mobility: 2 });
    expect(text('robot')).toContain(`gövde dahil üç uzuv, iki mafsal vardır: F = ${arm.mobility}.`);
    expect(text('piston')).toContain(`n = 4, j = 4, F = ${count(4, 4)}:`);
    expect(concept.data.applications.map(({ id, verdict, preset }) => [id, verdict, preset ?? null])).toEqual([['kafes', 'genuine', null], ['lokomotif', 'partial', 'paralel'], ['robot', 'genuine', null], ['piston', 'genuine', null]]);

    const pin = concept.misconceptions.find(({ id }) => id === 'one-pin-one-joint')!;
    const jointsAt = (links: number) => WORDS[mobilityByRank([{ at: [1, 1], links: Array.from({ length: links }, (_, i) => i) }]).joints];
    expect(squash(pin.data.correct)).toContain(`iki uzuvda ${jointsAt(2)}, üç uzuvda ${jointsAt(3)}, dört uzuvda ${jointsAt(4)}`);
    const bar = concept.misconceptions.find(({ id }) => id === 'every-bar-stiffens')!;
    expect(squash(bar.data.correct)).toContain('çubuk 3 hareket getirir, eklediği her mafsal 2 hareket alır');

    const { ground, input, coupler, output, fifth, brace } = LENGTHS;
    const [triangleBrace] = [Math.hypot(...([0, 1] as const).map((k) => {
      // Üçgenin tepesi: tabana göre (3² + 7² − 6²)/(2·7); delikler girişte 1, biyelde gövde mafsalından 4 cm uzakta.
      const top = [(9 + 49 - 36) / 14, Math.sqrt(9 - ((9 + 49 - 36) / 14) ** 2)][k]!;
      const base = [7, 0][k]!;
      return top / 3 - (base + ((top - base) * 4) / 6);
    }))];
    const assumptions = concept.data.assumptions.map(squash);
    expect(assumptions[2]).toBe(`Boylar: gövde ${ground} cm, giriş ${input} cm, biyel ${coupler} cm, çıkış ${output} cm, beşinci çubuk ${fifth} cm; ara çubuk ${comma(brace, 1)} cm, üçgende ${comma(triangleBrace!, 1)} cm`);
    expect(assumptions[3]).toBe(`Eşit ve paralel kollar ${input} cm, onları bağlayan çubuklar ${ground} cm'dir`);
    // Türetimin son adımı: ara çubuğun dört denkleminden biri bağımsız değildir.
    const equal = hand({ ring: 4, brace: true, parallel: true });
    expect(equal.motors - equal.F).toBe(1);
    expect(squash(concept.data.derivation[4]!.text)).toBe('Eşit ve paralel kollara takılan ara çubuğun dört denkleminden biri öbür denklemlerin sonucudur. Gerçek serbestlik bu yüzden sayımdan bir fazladır.');
    // Fazladan hareket ölü konumda (yalnızca biyel ile çıkış düz) değil, zincirin tümü düz dizilince belirir.
    const loop = (points: readonly P[]) => mobilityByRank(points.map((at, i): Pin => ({ at, links: [i, (i + 1) % points.length] }))).mobility;
    expect([loop([[0, 0], [1, 2], [4, 1], [7, 0]]), loop([[0, 0], [3, 0], [10, 0], [7, 0]])]).toEqual([1, 2]);
    expect([concept.data.breaks[1]!.condition, concept.data.breaks[1]!.why].map(squash)).toEqual([
      'Bütün çubuklar aynı doğruya gelince',
      'Eşit ve paralel kollar yatınca zincir düz dizilir: o an fazladan bir hareket belirir, mekanizma iki yoldan birine sapabilir. Sayım konuma bakmadığı için bunu göstermez.',
    ]);
    // Uzayda 7 döner mafsallı halka tek serbestliklidir: 6·6 − 5·7 = 1.
    expect(6 * (7 - 1) - 5 * 7).toBe(1);
    expect(squash(concept.data.breaks[2]!.why)).toBe('Uzayda her uzuv altı hareket getirir, her döner mafsal beşini alır: sayım 6(n − 1) − 5j olur.');
  });

  it('metinde sayfa ya da simülasyon sırası geçmez', () => {
    const all = [...stringsIn(concept.data), ...stringsIn(concept.cards), ...concept.misconceptions.flatMap((entry) => stringsIn(entry.data)), { at: 'body', text: concept.body }];
    for (const { at, text } of all) expect(text, at).not.toMatch(/\d+\. (?:sayfa|simülasyon)|(?:ilk|ikinci|üçüncü|önceki|sonraki) (?:sayfa|simülasyon)/iu);
  });
});
