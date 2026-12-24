import { describe, expect, it } from 'vitest';
import { readoutRows } from '@/components/sims/boltpreload/text';
import { evaluateConditions } from '@/lib/sim/conditions';
import type { BoltParams } from '@/lib/sim/boltpreload.sim';
import type { SimParams } from '@/lib/sim/types';
import { stringsIn } from '../support/content';
import { comma, conceptOf, gridOf, simOf, squash } from '../support/page';

/**
 * Cıvata Ön Yükü sayfasına özgü iddialar: kapı, çekirdek cümleleri, görevler, hazır ayarlar, quiz, formüller, kartlar ve
 * çözümlü örnek, ulaşılabilen bütün durumlarda. Kuvvetler burada elle yeniden hesaplanır (`joint`); modelin bağımsız
 * denetimi (iki yayın dengesi) birim testindedir (`tests/unit/boltpreload.test.ts`).
 */
const concept = conceptOf('me.machine-design.bolted-joints.bolt-preload');
const config = concept.data.sim!;
const sim = simOf(concept);
const plain = (text: string) => squash(text.replaceAll('**', ''));
const sentencesOf = (text: string) => plain(text).split(/(?<=[.!?])\s+/u).filter(Boolean);
const number = (text: string) => Number(text.replace(/\s.*$/u, '').replace(',', '.'));

/** Elle: Φ = 1/(1 + oran); ayrılana dek F_ön + ΦP ve F_ön − (1 − Φ)P, sonra P ve 0. M12, 8.8: 84,3 mm² × 580 MPa */
interface Joint { p: BoltParams; share: number; separation: number; open: boolean; bolt: number; clamp: number; added: number; relief: number }
function joint(p: BoltParams): Joint {
  const share = 1 / (1 + p.ratio);
  const separation = p.preload / (1 - share);
  const open = p.load > separation + 1e-9;
  const bolt = open ? p.load : p.preload + share * p.load;
  const clamp = open ? 0 : Math.max(0, p.preload - (1 - share) * p.load);
  return { p, share, separation, open, bolt, clamp, added: bolt - p.preload, relief: p.preload - clamp };
}
const LIMIT = (84.3 * 580) / 1000;
const at = (load: number, preload: number, ratio: number): BoltParams => ({ load, preload, ratio });

const defaults = sim.normalize(config.defaults) as unknown as BoltParams;
const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, { ...defaults }) as unknown as BoltParams;
const controls = new Set([...config.primary, ...config.secondary]);
const grid = (id: keyof BoltParams): number[] => (controls.has(id) ? gridOf(sim.range(id, { ...defaults })) : [defaults[id]]);
const joints: Joint[] = grid('ratio').flatMap((ratio) => grid('preload').flatMap((preload) => grid('load').map((load) => joint({ load, preload, ratio }))));

type Challenge = (typeof config.challenges)[number];
const [shareTask, reserveTask] = config.challenges as [Challenge, Challenge];
const holds = (params: SimParams | BoltParams, challenge: Challenge) => evaluateConditions(challenge.conditions, { ...params, ...sim.solve({ ...params }) });
const cell = (p: BoltParams, id: string) => readoutRows(sim.solve({ ...p }), false).find((row) => row.id === id)!.value;

const body = concept.body.trim().split(/\n\s*\n/u).map((paragraph) => paragraph.replace(/<Canli id="(\w+)" \/>/gu, '{$1}'));

describe('Cıvata Ön Yükü', () => {
  it('çekirdek süresi en çok 420 s', () => {
    expect(concept.time.core.seconds).toBeLessThanOrEqual(420);
  });

  it('modelin kuvvetleri elle hesapla bütün ızgarada aynıdır', () => {
    expect(joints).toHaveLength(41 * 41 * 9);
    const wrong = joints.filter((j) => {
      const q = sim.solve({ ...j.p }) as Record<string, number>;
      return ['share', 'separation', 'bolt', 'clamp', 'added', 'relief'].some((id) => Math.abs(q[id]! - (j[id as keyof Joint] as number)) > 1e-9) || Boolean(q.open) !== j.open || Boolean(q.yields) !== j.bolt > LIMIT;
    });
    expect(wrong.map(({ p }) => p).slice(0, 5)).toEqual([]);
  });

  it('kapının tek doğru seçeneği modelden: dış yükün beşte biri eklenir, çekme 22 kN olur; öbür seçenekler hiçbiri, ters pay ve toplamdır', () => {
    expect([defaults, shown]).toEqual([at(0, 20, 4), at(10, 20, 4)]);
    const { load, preload, ratio } = shown;
    const right = sim.solve({ ...shown }).bolt as number;
    const { options, prompt } = concept.data.predict;
    const want = { hicbiri: preload, azi: preload + load / (1 + ratio), cogu: preload + (load * ratio) / (1 + ratio), tamami: preload + load };
    expect(options.map(({ id, label }) => [id, squash(label)])).toEqual([
      ['hicbiri', 'Hiçbiri: 20 kN'], ['azi', 'Küçük kısmı: 22 kN'], ['cogu', 'Büyük kısmı: 28 kN'], ['tamami', 'Tamamı: 30 kN'],
    ]);
    for (const { id, label } of options) expect(number(squash(label).split(': ')[1]!), id).toBe(want[id as keyof typeof want]);
    expect(options.filter((option) => option.correct).map(({ id }) => id)).toEqual(Object.entries(want).filter(([, value]) => Math.abs(value - right) < 1e-9).map(([id]) => id));
    // Kapı düzeneği: ön yük, oran, yükün ekseni ve bindiği yüzeyler, parçaların ayrılmadığı.
    expect(squash(prompt)).toBe(
      `Cıvata iki parçayı ${preload} kN ön yükle sıkıyor: cıvatada ${preload} kN çekme, parçalarda ${preload} kN basma var. Parçalar cıvatadan dört kat rijit. ` +
        `Eksen boyunca ${load} kN'luk dış yük, baş ile somunun altından parçaları ayırmaya çalışıyor; ayıramıyor. Yükün ne kadarı cıvataya eklenir, çekme kaç kN olur?`,
    );
    expect(joint(shown).open).toBe(false);
  });

  it('kilitli kapının altındaki çekirdek kapının cevabını vermez', () => {
    const locked = [...body, ...concept.cards.sticky.map((entry) => entry.text), ...concept.data.formulas.filter(({ depth }) => !depth).map((entry) => entry.note ?? '')];
    for (const text of locked) expect(plain(text)).not.toMatch(/dört kat|4 kat|beşte bir|\b(?:10|20|22|28|30) kN|0,20/iu);
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['load', 'separation']);
    const gated = concept.data.predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : []));
    expect(gated).toEqual(['preload-and-load-add']);
    expect(gated).not.toContain(concept.data.misconceptions[0]!.id);
    for (const entry of concept.misconceptions) {
      for (const { text } of stringsIn(entry.data)) expect(plain(text)).not.toMatch(/\d|dört kat|beşte bir|küçük kısm/iu);
    }
  });

  it('çekirdeğin her cümlesi, kapının açıklamaları ve görev cümleleri ulaşılabilen her durumda doğrudur', () => {
    type Check = (state: Joint) => boolean;
    const always: Check = () => true;
    const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;
    const gate = joint(shown);
    /** Ek uzama, cıvatanın rijitliği 1 iken: cıvata ve parçalar */
    const stretch = ({ added, relief, p }: Joint) => ({ bolt: added, parts: relief / p.ratio });
    const equal: Check = ({ p, bolt, clamp, separation }) => p.load > 0 || separation === 0 || (near(bolt, clamp) && near(bolt, p.preload));
    const together: Check = (state) => state.open || near(stretch(state).bolt, stretch(state).parts);
    const trend: Check = (state) => state.p.load === 0 || state.open || (state.bolt > state.p.preload && state.clamp < state.p.preload);
    const stiffer: Check = (state) => state.open || state.p.load === 0 || (state.p.ratio === 1 ? near(state.relief, state.added) : state.relief > state.added);
    const share: Check = ({ p, open, added, share: part }) => open || near(added, part * p.load);
    /** Pay rijitlikle değişir, ön yükle değişmez. */
    const onlyStiffness: Check = ({ p, share: part }) => near(part, joint({ ...p, preload: 40 - p.preload }).share) && (p.ratio === 9 || joint({ ...p, ratio: p.ratio + 1 }).share < part);
    const apart: Check = ({ p, open, bolt, clamp, separation }) => (open ? bolt === p.load && clamp === 0 : p.load <= separation + 1e-9) && (clamp > 1e-9 || p.load >= separation - 1e-9);
    const delays: Check = ({ p, separation }) => near(joint({ ...p, preload: p.preload + 1 }).separation - separation, (1 + p.ratio) / p.ratio);
    /** Dış yük 0 ile P arasında gidip gelirken çekmenin en büyük ve en küçük değerinin farkı */
    const swing: Check = ({ p, open, bolt, share: part }) => near(joint({ ...p, preload: 0 }).bolt - joint({ ...p, preload: 0, load: 0 }).bolt, p.load) && (open || near(bolt - joint({ ...p, load: 0 }).bolt, part * p.load));
    const limit: Check = ({ p, bolt }) => Boolean(sim.solve({ ...p }).yields) === bolt > 48.894;
    const table: ReadonlyArray<[string, Check]> = [
      // Sınır cıvatanın kendisinden: M12, 8.8 bile 48,9 kN, yani yaklaşık 5 ton-kuvvet taşır.
      ['Bir motorun kapağını tutan cıvatalar, daha motor çalışmadan tonlarca kuvvetle gerilir.', () => LIMIT / 9.81 > 4],
      ['Gaz basıncı kapağı kaldırmaya çalışınca onlara ne olur?', always],
      ['Cıvata iki parçayı 20 kN ön yükle sıkıyor: cıvatada 20 kN çekme, parçalarda 20 kN basma var.', () => joint(defaults).bolt === 20 && joint(defaults).clamp === 20],
      ['Parçalar cıvatadan dört kat rijit.', () => defaults.ratio === 4],
      ["Eksen boyunca 10 kN'luk dış yük, baş ile somunun altından parçaları ayırmaya çalışıyor; ayıramıyor.", () => shown.load === 10 && !gate.open],
      ['Yükün ne kadarı cıvataya eklenir, çekme kaç kN olur?', always],
      ['22 kN olur.', () => near(gate.bolt, 22)],
      ['Cıvata da biraz uzar: yükün beşte biri, 2 kN, ona eklenir.', () => near(gate.added, 2) && near(gate.added, shown.load / 5)],
      ['Yükün beşte biri, 2 kN, cıvataya eklenir.', () => near(gate.added, 2) && near(gate.added, shown.load / 5)],
      ["Kalan 8 kN, parçalardaki basmayı 12 kN'a indirir.", () => near(gate.relief, 8) && near(gate.clamp, 12)],
      ['Paylar ters: rijit parçaların basması 8 kN azalır, cıvataya 2 kN eklenir.', () => near(gate.relief, 8) && near(gate.added, 2) && shown.ratio > 1],
      ["Dış yük basmayı da azaltır: 8 kN'u oraya gider, cıvataya 2 kN eklenir.", () => near(gate.relief, 8) && near(gate.added, 2)],
      ['Somunu sıkınca cıvata yay gibi uzar, parçalar yastık gibi ezilir.', equal],
      ['Dış yük yokken cıvatadaki çekme (F_c) ile parçalardaki basma (F_p) eşittir; bu kuvvet ön yüktür (F_ön).', equal],
      ['Dış yük (P, şu an {load}) parçaları ayırmaya çalışır.', ({ p }) => sim.solve({ ...p }).load === p.load],
      ['Parçalar sıkılı kaldıkça cıvata ne kadar uzarsa yastık da o kadar kabarır: çekme artar, basma azalır.', (state) => together(state) && trend(state)],
      ['Aynı uzamada rijit olanın kuvveti daha çok değişir.', stiffer],
      ['Ayrılmadan önce dış yükün cıvataya eklenen kesri yük payıdır (Φ); yalnızca rijitliklere bağlıdır.', (state) => share(state) && onlyStiffness(state)],
      ['Parçalar cıvatadan ne kadar rijitse pay o kadar küçüktür; kalanı parçaları gevşetir.', (state) => onlyStiffness(state) && near(state.added + state.relief, state.p.load)],
      ['Basma bitince parçalar ayrılır (bu ayarda {separation} dış yükte): arada boşluk açılır, dış yükün tamamı cıvataya biner.', (state) => apart(state) && near(sim.solve({ ...state.p }).separation as number, state.separation)],
      ['Ön yük, payı değiştirmez; ayrılmayı geciktirir.', (state) => onlyStiffness(state) && delays(state)],
      ["Yorulmayı en çok, çekmenin dalgalanması besler: dış yük 0 ile P arasında oynarken ön yüksüz cıvatada P, sıkılıda Φ·P'dir.", swing],
      ['Fazla sıkmak da zararlıdır: sınırını aşan cıvata kalıcı uzar.', limit],
      ['Parçalar ayrılmadıkça geçerlidir; ayrılınca basma sıfır, çekme P olur.', (state) => share(state) && apart(state)],
      ['k_c cıvatanın, k_p parçaların rijitliğidir: boyu 1 mm değiştiren kuvvet.', always],
      ['Sıkılı bağlantıda dış yük cıvatayı ve parçaları aynı miktarda uzatır; rijit olanın kuvveti daha çok değişir.', (state) => together(state) && stiffer(state)],
      ['Parçalar cıvatadan 9 kat rijitse, ayrılmadıkça dış yükün yalnızca onda biri cıvataya eklenir.', ({ p, open, added }) => p.ratio !== 9 || open || near(added, p.load / 10)],
      ["Dış yük F_ön/(1 − Φ)'yi geçince parçalar ayrılır, yükün tamamı cıvatada kalır.", (state) => apart(state) && near(state.separation, state.p.preload / (1 - state.share))],
      ['Sıkılı cıvatanın çekmesi, dış yük değişirken neden az değişir?', swing],
      ['Yay ve yastıkla, kendi kelimelerinle yaz.', always],
      ['Dış yük en az 10 kN iken cıvataya en çok 1,5 kN çekme eklensin.', always],
      ['P ≥ 10, eklenen ≤ 1,5 kN', always],
      ['Önce ön yükü, sonra rijitlik oranını oynat; parçalar ayrılmasın.', () => controls.has('preload') && controls.has('ratio')],
      ['Tablodaki eklenen çekmeyi hangisi değiştiriyor?', always],
      ['Payı ön yük değil, rijitlik oranı küçülttü.', ({ p }) => !holds(p, shareTask) || p.ratio > defaults.ratio],
      ["Dış yük en az 30 kN iken parçalarda en az 3 kN basma kalsın; çekme 40 kN'u aşmasın.", always],
      ['P ≥ 30, F_p ≥ 3, F_c ≤ 40', always],
      ['Dış yük arttıkça yastık boşalır.', (state) => state.p.load === 40 || state.clamp === 0 || joint({ ...state.p, load: state.p.load + 1 }).clamp < state.clamp],
      ['Ona ön yükle yedek basma ver; fazlası cıvatayı zorlar.', ({ p, clamp, bolt }) => joint({ ...p, preload: p.preload + 1 }).clamp >= clamp && joint({ ...p, preload: p.preload + 1 }).bolt >= bolt],
      ['Ön yük, dış yüke karşı yedekte tutulan basmadır.', ({ p, relief }) => !holds(p, reserveTask) || p.preload > relief],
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
    const wrong = [...checks].flatMap(([sentence, check]) => {
      const bad = joints.find((state) => !check(state));
      return bad ? [`${JSON.stringify(bad.p)}: ${sentence}`] : [];
    });
    expect(wrong).toEqual([]);
  });

  it('görevler: açılıştan ve gösteri sonundan çok çözüm var, koşul tablonun yazdığıyla aynı; ikincisi tek kaydırıcıyla bitmez', () => {
    const along = (id: keyof BoltParams, start: BoltParams, challenge: Challenge) => grid(id).filter((value) => holds(sim.normalize({ [id]: value }, { ...start }), challenge));
    // Pay: gösteri sonunda yalnızca oran yeter (6 ile 9 arası); ön yük hiçbir değerinde yetmez.
    expect([along('ratio', shown, shareTask), along('preload', shown, shareTask), along('load', shown, shareTask)]).toEqual([[6, 7, 8, 9], [], []]);
    expect(along('ratio', { ...defaults, load: 12 }, shareTask)).toEqual([7, 8, 9]);
    for (const start of [defaults, shown]) for (const id of ['load', 'preload', 'ratio'] as const) expect(along(id, start, reserveTask), id).toEqual([]);
    expect(along('preload', { ...shown, load: 30 }, reserveTask)).toEqual([27, 28, 29, 30, 31, 32, 33, 34]);
    for (const ratio of grid('ratio')) expect(along('preload', { load: 30, preload: 20, ratio }, reserveTask).length, `${ratio}`).toBeGreaterThanOrEqual(7);
    const mismatched = joints.filter(({ p, bolt, clamp, added }) => {
      const read = (id: string) => number(cell(p, id));
      const [first, second] = [holds(p, shareTask), holds(p, reserveTask)];
      return first !== (p.load >= 10 && added <= 1.5 + 1e-9) || first !== (p.load >= 10 && read('added') <= 1.5)
        || second !== (p.load >= 30 && clamp >= 3 - 1e-9 && bolt <= 40 + 1e-9) || second !== (p.load >= 30 && read('clamp') >= 3 && read('bolt') <= 40);
    });
    expect(mismatched.map(({ p }) => p).slice(0, 5)).toEqual([]);
    // Tamamlanan her durum modelin geçerli bölgesindedir: parçalar ayrılmamış, cıvata sınırının altında.
    const done = joints.filter(({ p }) => holds(p, shareTask) || holds(p, reserveTask));
    expect(done.filter(({ open, bolt }) => open || bolt > LIMIT)).toEqual([]);
    expect(config.challenges.map(({ id, unlocks }) => [id, unlocks])).toEqual([['pay', 'flans'], ['yedek', 'beton']]);
  });

  it('hazır ayarlar: değerleri ve açıklamaları modelden, cıvata sınırının altında; hiçbiri görev tamamlamaz, kapının durumu listede yok', () => {
    expect(config.presets.map(({ id, label, values }) => [id, label, values])).toEqual([
      ['iyi', 'İyi sıkılmış', at(10, 30, 4)], ['gevsek', 'Az sıkılmış', at(10, 5, 4)], ['esik', 'Ayrılmanın eşiğinde', at(24, 20, 4)], ['conta', 'Yumuşak conta', at(10, 20, 1)],
    ]);
    const kn = (value: number) => `${comma(value, 1)} kN`;
    const text = (id: string) => plain(config.presets.find((preset) => preset.id === id)!.description!);
    const [good, loose, edge, soft] = config.presets.map(({ values }) => joint(values as unknown as BoltParams)) as [Joint, Joint, Joint, Joint];
    expect(text('iyi')).toBe(`Ön yük 30 kN, dış yük 10 kN: cıvatada ${kn(good.bolt)} çekme, parçalarda ${kn(good.clamp)} basma.`);
    expect(text('gevsek')).toBe(`Ön yük 5 kN, dış yük 10 kN: parçalar ${loose.open ? 'ayrıldı' : 'sıkılı'}, cıvatada ${kn(loose.bolt)} çekme.`);
    expect(text('esik')).toBe(`Dış yük 24 kN: parçalarda ${kn(edge.clamp)} basma kaldı. ${kn(edge.separation)}'da biter.`);
    expect(text('conta')).toBe(`Rijitlik oranı 1: 10 kN dış yükün ${kn(soft.added)}'u cıvataya, ${kn(soft.relief)}'u parçalara düşer.`);
    for (const state of [good, loose, edge, soft]) {
      expect(state.bolt).toBeLessThan(LIMIT);
      expect(state.p).not.toEqual(shown);
      for (const challenge of config.challenges) expect(holds(state.p, challenge), JSON.stringify(state.p)).toBe(false);
    }
    expect([good.open, edge.open, soft.open]).toEqual([false, false, false]);
  });

  it('quiz: soruların ve seçeneklerin metni aynen, doğru seçenekler ve açıklamaların sayıları modelden; doğru seçenek biçimiyle ayrılmaz', () => {
    const quiz = concept.cards.quiz.map((item) => {
      if (item.type !== 'choice') throw new Error(`${item.id} seçmeli olmalı`);
      return { ...item, labels: item.options.map((option) => squash(option.label)), right: squash(item.options.find((option) => option.id === item.correct)!.label), why: squash(item.explanation), ask: squash(item.prompt) };
    });
    const [q1, q2, q3] = quiz as [(typeof quiz)[0], (typeof quiz)[0], (typeof quiz)[0]];
    // q1: oran ne olursa olsun 26 kN'da ayrılmıştır (oran 1'de bile sınır 20 kN).
    expect(q1.ask).toBe("Ön yük 10 kN. Dış yük 26 kN'a çıkmış, parçalar ayrılmış. Cıvatadaki çekme kaç kN?");
    const apart = grid('ratio').map((ratio) => joint(at(26, 10, ratio)));
    expect(apart.every(({ open, bolt }) => open && bolt === 26)).toBe(true);
    expect([q1.labels, q1.right]).toEqual([['16 kN', '26 kN', '36 kN'], `${apart[0]!.bolt} kN`]);
    expect(q1.why).toBe('Ayrılan parçalarda basma kalmaz: cıvata dış yükü tek başına taşır, ön yük eklenmez.');
    // q2: gevşek (5 kN, her seferinde ayrılır) ve sıkı (30 kN) bağlantıda çekme, dış yük 0 ile 10 kN arasında gidip gelirken
    expect(q2.ask).toBe('İki özdeş bağlantıya aynı dış yük gidip geliyor: gevşek olan her seferinde ayrılıyor, sıkı olan ayrılmıyor. Önce hangisinin cıvatasının yorulması beklenir?');
    const swing = (preload: number) => joint(at(10, preload, 4)).bolt - preload;
    expect(q2.labels).toEqual(['Gevşek olanın', 'Sıkı olanın', 'İkisinin birden']);
    expect(q2.right).toBe(swing(5) > 2 * swing(30) ? 'Gevşek olanın' : 'Sıkı olanın');
    expect(q2.why).toBe('Ayrılınca dış yükün tamamı cıvataya biner, çekme çok dalgalanır. Sıkı cıvatada çekme büyüktür ama az dalgalanır.');
    expect([joint(at(10, 5, 4)).open, joint(at(10, 30, 4)).open, joint(at(0, 30, 4)).bolt > joint(at(10, 5, 4)).bolt]).toEqual([true, false, true]);
    // q3: ön yükü büyük olanın payı da büyüktür.
    expect(q3.ask).toBe("A'nın ön yükü 10 kN, parçaları cıvatasından 6 kat rijit. B'nin ön yükü 30 kN, parçaları 2 kat rijit. İkisine de 6 kN dış yük geliyor, ayrılan yok. Hangi cıvataya daha çok çekme eklenir?");
    const [a, b] = [joint(at(6, 10, 6)), joint(at(6, 30, 2))];
    expect([a.open, b.open]).toEqual([false, false]);
    expect(q3.labels).toEqual(["A'nınkine", 'İkisine eşit', "B'ninkine"]);
    expect(q3.right).toBe(b.added > a.added + 0.5 ? "B'ninkine" : a.added > b.added + 0.5 ? "A'nınkine" : 'İkisine eşit');
    expect(q3.why).toBe(`Payı rijitlik belirler: A'da 1/${Math.round(1 / a.share)}, B'de 1/${Math.round(1 / b.share)}. A'ya ${comma(a.added, 1)} kN, B'ye ${b.added.toFixed(0)} kN eklenir.`);
    for (const item of quiz) {
      const longest = Math.max(...item.options.filter((option) => option.id !== item.correct).map((option) => option.label.length));
      expect(item.right.length, item.id).toBeLessThanOrEqual(longest);
      for (const text of [...body, ...concept.cards.sticky.map((entry) => entry.text), ...config.challenges.map(({ hint }) => hint), ...config.presets.map(({ description }) => description ?? '')]) expect(plain(text)).not.toContain(item.right);
    }
    expect(quiz.map((item) => item.correct)).toEqual(['b', 'a', 'c']);
    expect(quiz.map((item) => item.misconception?.id)).toEqual(['preload-and-load-add', 'loose-bolt-lasts-longer', 'more-preload-smaller-share']);
  });

  it('formüllerin metni aynen; aynı bağıntılar modelin sayılarını verir', () => {
    const raw = String.raw;
    // Oran 3, ön yük 24 kN, dış yük 16 kN: Φ = 0,25; k_c = 300, k_p = 900 kN/mm iken Δ = 16/1200 mm
    const j = joint(at(16, 24, 3));
    const q = sim.solve({ ...j.p }) as Record<string, number>;
    const [kc, kp, delta] = [300, 900, 16 / 1200];
    const table: ReadonlyArray<[at: string, latex: string, sides: Array<[number, number]>]> = [
      ['formulas[0].latex', raw`\begin{gathered} F_c = F_\text{ön} + \Phi P \\[4pt] F_p = F_\text{ön} - (1 - \Phi) P \end{gathered}`, [[q.bolt!, 24 + 0.25 * 16], [q.clamp!, 24 - 0.75 * 16]]],
      ['formulas[1].latex', raw`\Phi = \frac{k_c}{k_c + k_p}`, [[q.share!, kc / (kc + kp)]]],
      ['formulas[2].latex', raw`P_\text{ayr} = \frac{F_\text{ön}}{1 - \Phi}`, [[q.separation!, 24 / 0.75]]],
      ['formulas[3].latex', raw`T \approx 0{,}2\,F_\text{ön}\,d`, [[48, 0.2 * 20 * 12]]],
      ['derivation[0].latex', raw`F_\text{ön} = k_c\,\delta_c = k_p\,\delta_p`, [[kc * (24 / 300), kp * (24 / 900)]]],
      ['derivation[1].latex', raw`F_c = F_\text{ön} + k_c\,\Delta \quad F_p = F_\text{ön} - k_p\,\Delta`, [[q.bolt!, 24 + kc * delta], [q.clamp!, 24 - kp * delta]]],
      ['derivation[1].latexNarrow', raw`\begin{aligned} F_c &= F_\text{ön} + k_c\,\Delta \\ F_p &= F_\text{ön} - k_p\,\Delta \end{aligned}`, [[q.bolt!, 28]]],
      ['derivation[2].latex', raw`F_c = F_p + P \quad \Delta = \frac{P}{k_c + k_p}`, [[q.bolt!, q.clamp! + 16], [delta, 16 / (kc + kp)]]],
      ['derivation[3].latex', raw`F_c = F_\text{ön} + \frac{k_c}{k_c + k_p}\,P`, [[q.bolt!, 24 + (kc / (kc + kp)) * 16]]],
      ['derivation[4].latex', raw`F_p = 0 \quad P = \frac{F_\text{ön}}{1 - \Phi}`, [[(sim.solve({ load: q.separation!, preload: 24, ratio: 3 }) as Record<string, number>).clamp!, 0]]],
      ['worked.steps[0].latex', raw`\Phi = \frac{300}{300 + 900} = 0{,}25`, [[300 / 1200, 0.25]]],
    ];
    const written = stringsIn(concept.data).filter(({ at: where }) => /latex(?:Narrow)?$/u.test(where));
    expect(Object.fromEntries(written.map(({ at: where, text }) => [where, text]))).toEqual(Object.fromEntries(table.map(([where, latex]) => [where, latex])));
    expect(table.filter(([, , sides]) => sides.some(([left, right]) => Math.abs(left - right) > 1e-9)).map(([where, , sides]) => [where, sides])).toEqual([]);
    expect(concept.data.formulas.map(({ id, depth }) => [id, depth])).toEqual([['kuvvetler', false], ['pay', false], ['ayrilma', true], ['moment', true]]);
    // Moment notundaki örnek: 0,2 × 20 kN × 12 mm = 48 N·m. Ayrılma notu: Φ küçükken sınır ön yükten biraz büyüktür.
    expect(squash(concept.data.formulas[3]!.note!)).toBe('T anahtarın momenti, d cıvatanın anma çapıdır. M12 cıvatada 20 kN için yaklaşık 48 N·m eder. 0,2 kaba bir değerdir; yağ ve kaplama onu değiştirir.');
    expect(squash(concept.data.formulas[2]!.note!)).toBe('Basmanın (kitaplarda sıkma kuvveti) sıfırlandığı dış yüktür. Φ küçükse ön yükten biraz büyüktür.');
    expect([joint(at(0, 20, 9)).separation / 20 < 1.12, joint(at(0, 20, 1)).separation / 20]).toEqual([true, 2]);
  });

  it('bilgi kartları: ön ve arka yüz aynen', () => {
    expect(concept.cards.flashcards.map(({ id, front, back }) => [id, squash(front), squash(back)])).toEqual([
      ['f1', 'Ön yüklü bir cıvataya dış yükün ne kadarı eklenir?', 'Parçalar ayrılmadıkça Φ·P kadarı. Φ = k_c/(k_c + k_p): parçalar cıvatadan ne kadar rijitse o kadar küçüktür.'],
      ['f2', 'Cıvatayla sıkılmış parçalar hangi dış yükte ayrılır?', "P = F_ön/(1 − Φ) olunca basma sıfırlanır. Daha büyük dış yükte cıvatadaki çekme P'nin kendisidir."],
      ['f3', 'Gidip gelen yükün altındaki cıvata neden iyi sıkılır?', 'Çekmesi P yerine yalnızca Φ·P kadar dalgalansın diye; yorulmayı en çok dalgalanma besler.'],
    ]);
    expect(concept.cards.sticky.map(({ id, kind }) => [id, kind])).toEqual([['s1', 'mechanism'], ['s2', 'scaling'], ['s3', 'limit']]);
  });

  it('çözümlü örnek ve "Sıra sende" elle yapılan hesapla tutar', () => {
    const { intro, steps, faded } = concept.data.worked;
    expect(squash(intro)).toBe('Cıvatanın rijitliği 300 kN/mm, parçalarınki 900 kN/mm. Cıvata 24 kN ön yükle sıkılmış. Flanşı açmaya çalışan dış yük 0 ile 16 kN arasında gidip geliyor.');
    // Elle: Φ = 300/1200 = 0,25; 24 + 4 = 28; 24 − 12 = 12; 24/0,75 = 32; genlik 2 kN / 84,3 mm² = 23,7 MPa
    const [top, low] = [24 + 0.25 * 16, 24 - 0.75 * 16];
    const stress = (kn: number) => comma((1000 * kn) / 84.3, 1);
    expect([top, low, 24 / 0.75]).toEqual([28, 12, 32]);
    expect(sim.solve({ load: 16, preload: 24, ratio: 900 / 300 })).toMatchObject({ bolt: top, clamp: low, separation: 32 });
    expect(steps.map(({ title, text }) => [title, squash(text)])).toEqual([
      ['Cıvatanın yük payı', 'Dış yükün dörtte biri cıvataya düşer.'],
      ['En büyük çekme', `24 kN + 0,25 × 16 kN = ${top} kN`],
      ['En küçük basma', `24 kN − 0,75 × 16 kN = ${low} kN. Parçalar sıkılı kalır.`],
      ['Parçaları ayıran dış yük', `24 kN / 0,75 = 32 kN. En büyük dış yükün ${32 / 16 === 2 ? 'iki' : '?'} katıdır.`],
      ['Dalgalanma', `Çekme 24 kN ile ${top} kN arasında gidip gelir; genliği ${(top - 24) / 2} kN, M12 cıvatada ${stress((top - 24) / 2)} MPa'dır. Ön yük olmasaydı genlik ${16 / 2} kN, yani ${stress(8)} MPa olurdu. ` +
        `Buna karşılık ortalama gerilme ${stress(8)} MPa'dan ${stress((24 + top) / 2)} MPa'ya çıkar; ikisini birlikte Goodman diyagramı tartar.`],
    ]);
    expect(faded.given).toEqual({ load: 12, preload: 18, ratio: 5 });
    expect(squash(faded.prompt)).toBe('Bir cıvata 18 kN ön yükle sıkılmış; parçalar cıvatadan 5 kat rijit. Dış yük 12 kN. Cıvatadaki çekmeyi ve parçaları ayıracak dış yükü bul.');
    // Elle: Φ = 1/6; 18 + 12/6 = 20 kN; 18 × 6/5 = 21,6 kN
    const answers = sim.solve(faded.given);
    expect(faded.fields.map(({ id, quantity, unit, hint }) => [id, quantity, unit, answers[quantity!], squash(hint)])).toEqual([
      ['cekme', 'bolt', 'kN', expect.closeTo(20, 9), "Φ = 1/(1 + 5). Ön yüke Φ·P'yi ekle."],
      ['ayrilma', 'separation', 'kN', expect.closeTo(21.6, 9), "Ön yükü 1 − Φ'ye böl."],
    ]);
    // Toplam (30), ters pay (28) ve ön yükün kendisi (18) kabul payının dışındadır.
    for (const wrong of [30, 28]) expect(Math.abs(wrong - 20) / 20).toBeGreaterThan(faded.fields[0]!.tolerance);
    expect(Math.abs(18 - 21.6) / 21.6).toBeGreaterThan(faded.fields[1]!.tolerance);
  });

  it('Derinleş: varsayımın sınırı, bozulma yönleri, kartların hükmü ve yanılgı kartları', () => {
    const { assumptions, breaks, applications } = concept.data;
    expect(assumptions.map(squash)).toContain(`Uyarı sınırı M12, 8.8 kalite bir cıvatanındır: 84,3 mm² × 580 MPa = ${comma(LIMIT, 1)} kN`);
    expect(breaks.map(({ condition, why }) => [squash(condition), squash(why)])).toEqual([
      ['Dış yük parçaların içinden biniyorsa', "Kuvvet yolu cıvata başının altından değil, parçaların kalınlığının içinden geçer. Cıvatanın payı Φ'den de küçük olur."],
      ['Cıvata kalıcı uzama sınırını aşarsa', 'Cıvata artık doğrusal bir yay değildir. Yük kalkınca eski boyuna dönmez, ön yükün bir bölümü kaybolur.'],
      ['Bağlantı zamanla gevşerse', 'Temas yüzeylerindeki pürüzler ezilir, conta oturur, titreşim somunu döndürebilir. Ön yük azalır, parçalar daha küçük dış yükte ayrılır.'],
      ['Dış yük eksenden kaçıksa', "Kaçık yük parçaları kaldıraç gibi açar; cıvataya Φ·P'den çok yük biner ve cıvata eğilir."],
    ]);
    expect(applications.map(({ id, verdict, preset, see }) => [id, verdict, preset, see])).toEqual([
      ['silindir', 'genuine', 'iyi', undefined],
      ['flans', 'partial', 'conta', undefined],
      ['bijon', 'partial', undefined, 'me.statics.friction.belt-wedge-screw'],
      ['beton', 'genuine', undefined, 'me.mechanics-of-materials.bending.flexure-neutral-axis'],
    ]);
    // Yumuşak conta: parçaların rijitliği düşer, cıvatanın payı büyür.
    expect(squash(applications[1]!.description)).toContain('Yumuşak conta parçaların rijitliğini düşürür, cıvatanın payı büyür.');
    expect(joint(at(10, 20, 1)).share).toBeGreaterThan(joint(at(10, 20, 4)).share);
    // Ön gerilmeli kiriş, elle (30 x 60 cm kesit, 1500 kN eksenel ön germe, alt yüzü çeken 100 kN·m): 8,3 MPa ön basma altta azalır, üstte artar.
    const [squeeze, bend] = [1500e3 / (300 * 600), 100e6 / ((300 * 600 ** 2) / 6)];
    expect([squeeze, squeeze - bend, squeeze + bend].map((stress) => comma(stress, 1))).toEqual(['8,3', '2,8', '13,9']);
    expect(squash(applications[3]!.description)).toBe('Gergin çelik halatlar betonu ezer. İki ucundan desteklenen kirişe yük binince alt yüzde önce bu basma azalır; o bitmeden orada çekme başlamaz. Yük burada eğilmeyle gelir: üst yüzde basma azalmaz, artar.');
    const card = (id: string) => concept.misconceptions.find((entry) => entry.id === id)!.data;
    expect(concept.data.misconceptions.map(({ id }) => id)).toEqual(['loose-bolt-lasts-longer', 'more-preload-smaller-share', 'preload-and-load-add']);
    expect(squash(card('more-preload-smaller-share').correct)).toBe('Ön yük, payı değil ayrılmayı değiştirir: iki katı ön yükle parçalar iki katı dış yükte ayrılır. Payı küçülten, rijit parçalar ya da ince ve uzun bir cıvatadır.');
    expect(joints.filter(({ p, separation }) => Math.abs(joint({ ...p, preload: 2 * p.preload }).separation - 2 * separation) > 1e-9)).toEqual([]);
    expect(squash(card('preload-and-load-add').correct)).toBe("Parçalar sıkılı kaldıkça cıvataya dış yükün yalnızca Φ kadarı eklenir. Ayrıldıktan sonra da toplam yoktur: cıvatadaki çekme dış yükün kendisidir.");
    expect(squash(card('loose-bolt-lasts-longer').correct)).toBe('İyi sıkılmış cıvatada çekme büyüktür ama az dalgalanır. Üst sınırı cıvatanın dayanımı koyar: ön yük ile cıvataya eklenen çekmenin toplamı kalıcı uzama sınırının altında kalmalıdır.');
    // Az sıkılan cıvatada ayrılmadan sonraki her kN olduğu gibi cıvataya biner.
    expect(squash(card('loose-bolt-lasts-longer').whyWrong)).toContain('o andan sonra dış yükteki her artış olduğu gibi cıvataya biner');
    expect(joints.filter(({ p, open, bolt }) => open && Math.abs(joint({ ...p, load: p.load + 1 }).bolt - bolt - 1) > 1e-9)).toEqual([]);
  });

  it('bijon kartı, bağlandığı Sürtünme sayfasının anlattığı şeyi anar: vida, yükün altında geri dönmez', () => {
    const card = concept.data.applications.find(({ id }) => id === 'bijon')!;
    expect(card.see).toBe('me.statics.friction.belt-wedge-screw');
    // O sayfa, bastırılan iki yüzeyin ne kadar yük taşıyacağını anlatmaz; vidanın neden kendinden kilitlendiğini anlatır.
    expect(plain(conceptOf(card.see!).body)).toContain('Eğim açısı sürtünme açısından φ (tan φ = μ) küçükse yük kaydıramaz; buna kendinden kilitlenme denir. Vida, silindire sarılmış bir eğik düzlemdir.');
    // Elle: M12 bijonun adımı 1,5 mm, dişlerinin ortalama çapı 11,03 mm: eğim açısı 2,5°. Yağlı dişte bile (μ = 0,1) sürtünme açısı 5,7°'dir.
    const [slope, friction] = [Math.atan(1.5 / (Math.PI * 11.03)), Math.atan(0.1)];
    expect([slope, friction].map((angle) => comma((angle * 180) / Math.PI, 1))).toEqual(['2,5', '5,7']);
    expect(squash(card.description)).toBe(
      'Burada da ön yük gerekir, ama işi başkadır: jantı göbeğe bastırır. Arabanın ağırlığını ve freni bu basmanın doğurduğu sürtünme aktarır. Yük cıvatanın eksenine diktir; Φ hesabı onu anlatmaz. ' +
        `Bijonun kendiliğinden gevşemesine ise vida dişlerindeki sürtünme ${slope < friction ? 'karşı koyar' : 'yetmez'}.`,
    );
  });
});
