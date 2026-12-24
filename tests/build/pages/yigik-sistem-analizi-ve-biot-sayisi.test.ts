import { describe, expect, it } from 'vitest';
import { sectionsOf } from '@/components/sims/lumped/geometry';
import { readoutRows } from '@/components/sims/lumped/text';
import { halfTime, sphereProfile } from '@/lib/physics/lumped';
import { evaluateConditions } from '@/lib/sim/conditions';
import { parseLumpedParams, type LumpedParams } from '@/lib/sim/lumped.sim';
import type { SimParams } from '@/lib/sim/types';
import { stringsIn } from '../support/content';
import { comma, conceptOf, gridOf, simOf, squash } from '../support/page';

/**
 * Yığık Sistem Analizi ve Biot Sayısı sayfasına özgü iddialar: kapı, çekirdek cümleleri, görevler, hazır ayarlar, quiz,
 * formüller, kartlar ve çözümlü örnek, ulaşılabilen bütün durumlarda. Bi ve τ burada elle yeniden hesaplanır; sıcaklıkların
 * bağımsız denetimi (sonlu hacim, enerji dengesi) birim testindedir (`tests/unit/lumped.test.ts`).
 */
const concept = conceptOf('me.heat-transfer.transient-conduction.lumped-capacitance');
const config = concept.data.sim!;
const sim = simOf(concept);
const plain = (text: string) => squash(text.replaceAll('**', ''));
const sentencesOf = (text: string) => plain(text).split(/(?<=[.!?])\s+/u).filter(Boolean);
const number = (text: string) => Number(text.replace(',', '.'));

const K = { cu: 400, ss: 15, po: 0.5 } as const;
const H = { hava: 10, uflenen: 50, su: 1000 } as const;
type Ball = keyof typeof K;
const BALLS = Object.keys(K) as Ball[];
/** Elle: Bi = h·(D/6)/k, τ = ρ·c·(D/6)/h; D cm, ρ·c = 3,6 MJ/(m³·K) */
const biotOf = (h: number, d: number, k: number) => (h * d) / 600 / k;
const tauOf = (h: number, d: number) => (3.6e6 * d) / 600 / h;

const defaults = sim.normalize(config.defaults) as unknown as LumpedParams;
const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, { ...defaults }) as unknown as LumpedParams;
const grid = (id: string): number[] => ([...config.primary, ...config.secondary].includes(id) ? gridOf(sim.range(id, { ...defaults })) : [Number(defaults[id as 'd'])]);
const MEDIA = Object.keys(H) as Array<keyof typeof H>;
const states: LumpedParams[] = MEDIA.flatMap((medium) => grid('d').flatMap((d) => grid('time').map((time) => ({ time, medium, d }))));

interface Solved { s: LumpedParams; q: Record<string, number>; tau: number; balls: Array<{ id: Ball; bi: number; center: number; surface: number }> }
const solve = (s: LumpedParams): Solved => {
  const q = sim.solve({ ...s }) as Record<string, number>;
  return { s, q, tau: tauOf(H[s.medium], s.d), balls: BALLS.map((id) => ({ id, bi: biotOf(H[s.medium], s.d, K[id]), center: q[`${id}Center`]!, surface: q[`${id}Surface`]! })) };
};
const solved = states.map(solve);
const cells = (p: LumpedParams, row: string) => readoutRows(sim.solve({ ...p }), false).find(({ id }) => id === row)!.cells;

type Challenge = (typeof config.challenges)[number];
const [lumpedTask, waitTask] = config.challenges as [Challenge, Challenge];
const holds = (params: SimParams, challenge: Challenge) => evaluateConditions(challenge.conditions, { ...params, ...sim.solve(params) });
const lumpedDone = ({ q }: Solved) => q.poBi! < 0.095;
const waitDone = ({ q }: Solved) => q.cuCenter! < 39.95 && q.poCenter! > 75.05;

const body = concept.body.trim().split(/\n\s*\n/u).map((paragraph) => paragraph.replace(/<Canli id="(\w+)" \/>/gu, '{$1}'));
/** h iki katına çıkınca merkezin yarıya inme süresinin eskisine oranı */
const twiceH = (bi: number) => halfTime(2 * bi) / 2 / halfTime(bi);

describe('Yığık Sistem Analizi ve Biot Sayısı', () => {
  it('çekirdek süresi en çok 420 s', () => {
    expect(concept.time.core.seconds).toBeLessThanOrEqual(420);
  });

  it('modelin Bi ve τ değerleri elle hesapla bütün ızgarada aynıdır; üç kürenin τ’su ortaktır', () => {
    expect(states).toHaveLength(3 * 19 * 41);
    const wrong = solved.filter(({ s, q, tau, balls }) => {
      const near = (a: number, b: number) => Math.abs(a / b - 1) < 1e-9;
      return !(balls.every(({ id, bi }) => near(q[`${id}Bi`]!, bi)) && near(q.tauSec!, tau) && near(q.tauMin!, tau / 60) && Math.abs(q.seconds! - s.time * tau) < 1e-9);
    });
    expect(wrong.map(({ s }) => s).slice(0, 5)).toEqual([]);
  });

  it('kapının tek doğru seçeneği modelden: iki bilyenin farkı neredeyse aynı anda yarıya iner', () => {
    expect([defaults, shown]).toEqual([{ time: 0, medium: 'hava', d: 4 }, { time: 0.7, medium: 'hava', d: 4 }]);
    const q = solve(defaults).q;
    const ratio = q.cuHalfMin! / q.ssHalfMin!;
    const answer = ratio > 0.9 ? 'ayni' : ratio > 0.3 ? 'yari' : 'onlarca';
    const { options, prompt } = concept.data.predict;
    expect(options.filter((option) => option.correct).map(({ id, label }) => [id, label])).toEqual([[answer, 'İkisi, neredeyse aynı anda']]);
    expect(options.map(({ id, label }) => [id, label])).toEqual([
      ['onlarca', 'Bakırınki, onlarca kat çabuk'], ['yari', 'Bakırınki, kabaca yarı sürede'], ['ayni', 'İkisi, neredeyse aynı anda'],
    ]);
    // Elle: iki Bi de 0,1'in çok altında, süre τ·ln 2 = 2400 × 0,693 s ≈ 27,7 dk
    expect(q.cuHalfMin! / ((tauOf(10, 4) * Math.LN2) / 60)).toBeCloseTo(1, 3);
    for (const { feedback } of options) expect(plain(feedback)).toContain(`Fark bakırda ${comma(q.cuHalfMin!, 1)} dk, çelikte ${comma(q.ssHalfMin!, 1)} dk sonra yarıya iner.`);
    expect(plain(prompt)).toContain(`yaklaşık ${Math.round(K.cu / K.ss)} kat iyi iletir`);
    // Gösteri sonu tam o andır: iki merkezin de farkı 60 °C'den 30 °C'ye inmiştir.
    expect([solve(shown).q.cuCenter!, solve(shown).q.ssCenter!].map((t) => Math.abs(t - 50) < 0.3)).toEqual([true, true]);
    // Durgun havada her çapta iki süre en çok %2,1 ayrılır.
    const gaps = grid('d').map((d) => solve({ ...defaults, d }).q).map((at) => at.ssHalfMin! / at.cuHalfMin! - 1);
    expect([Math.min(...gaps) > 0, Math.max(...gaps) < 0.021]).toEqual([true, true]);
  });

  it('kilitli kapının altındaki çekirdek kapının cevabını vermez', () => {
    const locked = [...body, ...concept.cards.sticky.map((entry) => entry.text), ...concept.data.formulas.filter(({ depth }) => !depth).map((entry) => entry.note ?? '')];
    for (const text of locked) expect(plain(text)).not.toMatch(/bilye|bakır|çelik|aynı anda|onlarca|yarı süre|27|28/iu);
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['poBi', 'poCenter', 'poSurface']);
    const gated = concept.data.predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : []));
    expect(gated).toEqual(['good-conductor-cools-faster']);
    expect(gated).not.toContain(concept.data.misconceptions[0]!.id);
    for (const entry of concept.misconceptions.filter(({ id }) => gated.includes(id))) {
      for (const { text } of stringsIn(entry.data)) expect(plain(text)).not.toMatch(/aynı anda|bilye|çelik|bakır|birlikte/iu);
    }
  });

  it('çekirdeğin her cümlesi, kapının açıklamaları ve görev cümleleri ulaşılabilen her durumda doğrudur', () => {
    type Check = (state: Solved) => boolean;
    const always: Check = () => true;
    const small = ({ balls }: Solved) => balls.filter(({ bi }) => bi < 0.0999);
    const large = ({ balls }: Solved) => balls.filter(({ bi }) => bi > 1);
    const outward: Check = ({ s, balls }) => s.time === 0 || balls.every(({ center, surface }) => center > surface && surface > 20);
    const ratio: Check = ({ s, q, balls }) => balls.every(({ id }) => Math.abs((q.lc! / 1000 / K[id] / (1 / H[s.medium])) / q[`${id}Bi`]! - 1) < 1e-9);
    const uniform: Check = (state) => small(state).every(({ center, surface }) => center - surface < 0.123 * 60);
    const gate: Check = () => {
      const at = solve(defaults);
      return at.balls[0]!.bi < 0.01 && at.balls[1]!.bi < 0.01 && comma(at.q.cuHalfMin!, 1) === '27,7' && comma(at.q.ssHalfMin!, 1) === '28,0';
    };
    /** Büyük Bi'de sıcaklık farkının çoğu içeride kalır (ilk τ dolduktan sonra). */
    const inside: Check = (state) => state.s.time < 1 || large(state).every(({ center, surface }) => center - surface > surface - 20);
    const rings: Check = ({ s, balls }) => {
      const counts = sectionsOf(s).map((section) => section.rings.length);
      return balls.every(({ center, surface }, i) => counts[i] === [1, 2, 3, 4, 5, 6].filter((n) => center - 10 * n > surface).length);
    };
    /** Yüzeyin ortamla farkı: bir ve üç τ sonra kalan pay */
    const decay: Check = (state) =>
      small(state).every(({ bi }) => {
        const [now, one, three] = [0, 1, 3].map((more) => sphereProfile(bi, Math.max(0.2, state.s.time) + more)(1)) as [number, number, number];
        return Math.abs(one / now - 0.37) < 0.025 && Math.abs(three / now - 0.05) < 0.012;
      });
    const exponential: Check = (state) => small(state).every(({ center, surface }) => Math.abs((center + surface) / 2 - (20 + 60 * Math.exp(-state.s.time))) < 2);
    const common: Check = ({ s, q, tau }) => Math.abs(q.tauSec! - tau) < 1e-9 && Math.abs(tau - (3.6e6 * (s.d / 600)) / H[s.medium]) < 1e-9;
    // Yığık kürelerde oran 0,50 ile 0,57 arasındadır: "neredeyse" bunu söyler.
    const speeds: Check = (state) => small(state).every(({ bi }) => twiceH(bi) >= 0.5 && twiceH(bi) < 0.575);
    /** Büyük Bi: h iki katına çıkınca süre en çok %20 kısalır; çap yarıya inince (Bi/2, τ/2) yarıdan aza iner. */
    const shrink: Check = (state) => large(state).every(({ bi }) => twiceH(bi) > 0.8 && halfTime(bi / 2) / 2 / halfTime(bi) < 0.5);
    const table: ReadonlyArray<[string, Check]> = [
      ['Fırından çıkan cismin ısısı önce içeriden yüzeye, sonra yüzeyden havaya geçer.', outward],
      ['Onu hangi adım bekletir?', always],
      ['Bakır ısıyı paslanmaz çelikten yaklaşık 27 kat iyi iletir.', () => Math.round(400 / 15) === 27],
      ["Aynı sıcaklıktaki 4 cm'lik iki bilye, biri bakır, biri çelik, durgun havada soğuyor; hacimce ısı sığaları ve yüzeydeki h eşit.", (state) => common(state) && defaults.d === 4 && defaults.medium === 'hava' && solve(defaults).q.cuCenter === solve(defaults).q.ssCenter],
      ['Hangisinin merkezi ile hava arasındaki fark önce yarıya iner?', always],
      ['Fark bakırda 27,7 dk, çelikte 28,0 dk sonra yarıya iner.', gate],
      ['İletkenlik yalnızca içerideki yolu kolaylaştırır; ısı ise yüzeyde bekler.', gate],
      ['İkisinde de ısı yüzeydeki hava filminde bekler; film ikisinde aynıdır.', gate],
      ['Soğurken ısı art arda iki dirençten geçer: içeride iletim (L_c/k), yüzeyde film (1/h).', (state) => outward(state) && ratio(state)],
      ['Karakteristik uzunluk (L_c), hacmin yüzey alanına bölümüdür.', ({ s, q }) => Math.abs(q.lc! - (10 * ((Math.PI * s.d ** 3) / 6)) / (Math.PI * s.d ** 2)) < 1e-9],
      ['İlkinin ikincisine oranı Biot sayısıdır (Bi); patatesinki şu an {poBi}.', (state) => ratio(state) && Math.abs(state.q.poBi! / state.balls[2]!.bi - 1) < 1e-9],
      ['Bi < 0,1 ise ısı kapıda bekler, içerisi neredeyse tek sıcaklıktadır: yığık sistem.', uniform],
      ['Bi büyükse ısı içeride, yolda bekler.', inside],
      ["Kesitte her halka 10 °C'lik düşüştür: halkasız küre misket, çok halkalısı soğan gibidir.", rings],
      ['Patatesin merkezi şu an {poCenter}, yüzeyi {poSurface}.', ({ q, balls }) => q.poCenter === balls[2]!.center && q.poSurface === balls[2]!.surface && q.poCenter! >= q.poSurface! - 1e-9],
      ["Yığık sistem üstel soğur: ortamla farkı her zaman sabitinde (τ) yaklaşık %37'sine iner, 3τ'da yaklaşık %5'i kalır.", (state) => exponential(state) && decay(state)],
      ["τ'yu ısı sığası, L_c ve h belirler; k belirlemez.", common],
      ['Soğumayı hızlandırmak için dar boğazı genişlet.', always],
      ['Bi küçükken h iki katına çıkarsa süre neredeyse yarıya iner.', speeds],
      ["Bi büyükken h'nin etkisi azalır; cismi küçültmek gerekir.", shrink],
      ['Bi, hızı değil, içerinin tek sıcaklığa yakınlığını söyler.', ({ balls }) => balls[0]!.center - balls[0]!.surface <= balls[1]!.center - balls[1]!.surface + 1e-9],
      ['V hacim, A yüzey alanı, k ısı iletim katsayısı, h yüzeydeki ısı taşınım katsayısıdır; kürede L_c çapın altıda biridir.', ({ s, q }) => Math.abs(q.lc! - (10 * s.d) / 6) < 1e-9],
      ['h bütün yüzeyde aynıyken geçerlidir.', always],
      ['Yalnızca Bi < 0,1 iken geçerlidir.', exponential],
      ['ρ·c hacimce ısı sığasıdır: bir metreküpü 1 °C ısıtan ısı.', always],
      ['Biot sayısı, ısının içeride mi yüzeyde mi beklediğini söyler: iletim direncinin film direncine oranıdır.', (state) => ratio(state) && uniform(state) && inside(state)],
      ['Bi < 0,1 ise cismin içi neredeyse tek sıcaklıktadır: yığık sistem.', uniform],
      ["Yığık sistemin ortamla farkı her τ'da yaklaşık %37'sine iner; 3τ'da yaklaşık %5'i kalır.", decay],
      ['Bir cismi suya daldırmak neden bazen yalnızca kabuğunu soğutur?', always],
      ['Kendi kelimelerinle yaz.', always],
      ["Patatesi yığık sistem yap: Bi'si 0,1'in altına insin.", always],
      ['Patateste Bi < 0,1', always],
      ['Bi = h·L_c/k.', ratio],
      ["Patatesin k'si değişmez; ortamı ve çapı sen seçiyorsun.", () => config.primary.includes('medium') && config.primary.includes('d')],
      ["Küçük patates durgun havada yığık sistemdir: içindeki fark 7 °C'yi hiç geçmez.", (state) => !lumpedDone(state) || (state.s.medium === 'hava' && state.s.d <= 2.5 && state.balls[2]!.center - state.balls[2]!.surface < 7)],
      ["Bakırın merkezi 40 °C'nin altındayken patatesinki 75 °C'nin üstünde olsun.", always],
      ['Bakır < 40, patates > 75 °C', always],
      ['Yüzeydeki direnci küçültürsen hangisinin içi ayak uydurur?', always],
      ['Önce ortamı değiştir, sonra süreyi ilerlet.', (state) => !waitDone(state) || (state.s.medium !== 'hava' && state.s.time > shown.time)],
      ['Aynı sürede bakırın ısısı yüzeye yetişti, patatesinki içeride kaldı.', (state) => !waitDone(state) || (state.balls[0]!.center - state.balls[0]!.surface < 3 && state.balls[2]!.center - state.balls[2]!.surface > 30)],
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
      const bad = solved.find((state) => !check(state));
      return bad ? [`${JSON.stringify(bad.s)}: ${sentence}`] : [];
    });
    expect(wrong).toEqual([]);
  });

  it('görevler: çok çözüm var, koşul tablonun yazdığıyla aynı; tek dokunuşla ikinci görev bitmez', () => {
    const along = (id: string, start: LumpedParams, challenge: Challenge) => grid(id).filter((value) => holds(sim.normalize({ [id]: value }, { ...start }), challenge));
    const media = (start: LumpedParams, challenge: Challenge) => MEDIA.filter((medium) => holds({ ...start, medium }, challenge));
    for (const start of [defaults, shown]) {
      expect(along('d', start, lumpedTask)).toEqual([1, 1.5, 2, 2.5]);
      expect([along('time', start, lumpedTask), media(start, lumpedTask)]).toEqual([[], []]);
      expect([along('d', start, waitTask), along('time', start, waitTask), media(start, waitTask)]).toEqual([[], [], []]);
      const water: LumpedParams = { ...start, medium: 'su' };
      expect(along('time', water, waitTask)).toEqual(grid('time').filter((time) => time >= 1.15));
    }
    for (const d of grid('d')) expect(along('time', { ...defaults, medium: 'su', d }, waitTask).length, `${d}`).toBeGreaterThanOrEqual(17);
    const mismatched = solved.filter((state) => {
      const shownBi = number(cells(state.s, 'biot')[2]!);
      const [cu, , po] = cells(state.s, 'center').map(number) as [number, number, number];
      return holds({ ...state.s }, lumpedTask) !== shownBi < 0.1 || holds({ ...state.s }, waitTask) !== (cu < 40 && po > 75) || holds({ ...state.s }, lumpedTask) !== lumpedDone(state) || holds({ ...state.s }, waitTask) !== waitDone(state);
    });
    expect(mismatched.map(({ s }) => s).slice(0, 5)).toEqual([]);
    expect(config.challenges.map(({ id, unlocks }) => [id, unlocks])).toEqual([['yigik-patates', 'kup'], ['bekleyen-isi', 'su-verme']]);
  });

  it('hazır ayarlar yalnızca ortamda ayrılır; açıklamaları modelden, hiçbiri görev tamamlamaz', () => {
    expect(config.presets.map(({ id, label, values }) => [id, label, values])).toEqual([
      ['havada', 'Durgun havada yarım τ', { time: 0.5, medium: 'hava', d: 4 }],
      ['suda', 'Akan suda yarım τ', { time: 0.5, medium: 'su', d: 4 }],
    ]);
    const words = ['yok', 'bir', 'iki', 'üç', 'dört', 'beş'];
    for (const preset of config.presets) {
      const p = parseLumpedParams(preset.values);
      const { q, tau } = solve(p);
      const [cu, ss, po] = sectionsOf(p).map(({ rings }) => rings.length) as [number, number, number];
      const clock = p.medium === 'su' ? `${0.5 * tau} s` : `${(0.5 * tau) / 60} dk`;
      const rings = cu + ss + po === 0 ? 'Hiçbirinde halka yok.' : `Bakırda halka ${words[cu]}, çelikte ${words[ss]}, patateste ${words[po]}.`;
      expect(plain(preset.description!)).toBe(`${clock} sonra merkezler: bakır ${comma(q.cuCenter!, 1)} °C, çelik ${comma(q.ssCenter!, 1)} °C, patates ${comma(q.poCenter!, 1)} °C. ${rings}`);
      for (const challenge of config.challenges) expect(holds(sim.normalize(preset.values, { ...shown }), challenge), `${preset.id} ${challenge.id}`).toBe(false);
    }
  });

  it('quiz: soruların metni aynen, doğru seçenekler ve açıklamaların sayıları modelden; seçenekler benzer uzunlukta, metinde aynen geçmez', () => {
    const quiz = concept.cards.quiz.map((item) => {
      if (item.type !== 'choice') throw new Error(`${item.id} seçmeli olmalı`);
      return { ...item, right: squash(item.options.find((option) => option.id === item.correct)!.label), why: squash(item.explanation), ask: squash(item.prompt) };
    });
    const [q1, q2, q3] = quiz as [(typeof quiz)[0], (typeof quiz)[0], (typeof quiz)[0]];
    // Soru aynen eşitlenir: yön sözcüğü ("çok", "çabuk") ters dönerse işaretli cevap yanlış olur.
    // q1: Bi = 0,001. Alaşım k'yi (Bi'yi yarıya), fan h'yi iki katına çıkarır; süreyi çok kısaltan, oranı küçük olandır.
    expect(q1.ask).toBe('İnce bir alüminyum levha durgun havada soğuyor; Bi = 0,001. Hangisi süreyi daha çok kısaltır?');
    const [alloy, fan] = [halfTime(0.0005) / halfTime(0.001), twiceH(0.001)];
    expect([alloy > 0.99, fan < 0.51]).toEqual([true, true]);
    expect(q1.options.map(({ id, label }) => [id, label])).toEqual([['a', 'Isıyı iki kat iyi ileten alaşım'], ['b', 'Yüzeye hava üfleyen bir fan'], ['c', 'İkisi de aynı ölçüde']]);
    expect(q1.correct).toBe(fan < alloy - 0.1 ? 'b' : alloy < fan - 0.1 ? 'a' : 'c');
    expect(q1.why).toBe(`Film direnci içeridekinin ${1 / 0.001} katıdır. Fan h'yi büyütür, süre neredeyse aynı oranda kısalır. Alaşım zaten küçük olan direnci küçültür.`);
    // q2: Bi = 8 iken h iki katına çıkıyor.
    expect(q2.ask).toBe("Bir karpuz durgun suda soğuyor; Bi = 8. Suyu karıştırıp h'yi iki katına çıkarırsan göbeğin soğuma süresi ne olur?");
    const left = twiceH(8);
    expect(q2.right).toBe(left < 0.6 ? 'Yarıya iner' : left > 0.995 ? 'Hiç değişmez' : 'Az kısalır');
    expect(q2.why).toContain(`yalnızca %${Math.round(100 * (1 - left))} kadar kısalır`);
    // Dilimlemek: L_c üçte bire inse süre beşte birden aza iner.
    expect(halfTime(8 / 3) / 3 / halfTime(8)).toBeLessThan(0.2);
    // q3: eşit Bi, 27 kat ayrı τ; çabuk soğuyan, τ'su küçük olandır.
    const [ball, big] = [[0.3, K.ss], [8, K.cu]].map(([d, k]) => ({ bi: biotOf(10, d!, k!), tau: tauOf(10, d!) })) as [{ bi: number; tau: number }, { bi: number; tau: number }];
    expect(ball.bi / big.bi).toBeCloseTo(1, 9);
    expect(q3.ask).toBe(`3 mm'lik çelik bilye ile 8 cm'lik bakır küre aynı h ile soğuyor; hacimce ısı sığaları ve Bi sayıları (yaklaşık ${comma(ball.bi, 4)}) eşit. Hangisi daha çabuk soğur?`);
    expect(q3.right).toBe(ball.tau < 0.9 * big.tau ? 'Çelik bilye' : 'İkisi birlikte');
    expect(q3.why).toContain(`yaklaşık ${Math.round(big.tau / ball.tau)} katıdır`);
    for (const item of quiz) {
      const longest = Math.max(...item.options.filter((option) => option.id !== item.correct).map((option) => option.label.length));
      expect(item.right.length, item.id).toBeLessThanOrEqual(longest);
      for (const text of [...body, ...concept.cards.sticky.map((entry) => entry.text), ...config.challenges.map(({ hint }) => hint)]) expect(plain(text)).not.toContain(item.right);
    }
    expect(new Set(quiz.map((item) => item.correct)).size).toBe(3);
    expect(quiz.map((item) => item.misconception?.id).sort()).toEqual(concept.data.misconceptions.map((entry) => entry.id).sort());
  });

  it('formüllerin metni aynen; aynı bağıntılar modelin sayılarını verir', () => {
    const raw = String.raw;
    // Üflenen havada 9 cm'lik çelik küre, bir τ sonra: h = 50, L_c = 0,015 m, k = 15.
    const p: LumpedParams = { time: 1, medium: 'uflenen', d: 9 };
    const { q } = solve(p);
    const theta = (t: number) => (t - 20) / 60;
    const [volume, area] = [(Math.PI * 0.09 ** 3) / 6, Math.PI * 0.09 ** 2];
    /** Serinin elle toplamı: r = R'de; kökler burada ζ·cot ζ = 1 − hR/k denkleminden ayrıca bulunur. */
    const series = () => {
      const x = (50 * 0.045) / 15;
      const fourier = ((15 / 3.6e6) * q.tauSec!) / 0.045 ** 2;
      let sum = 0;
      for (let n = 1; n <= 40; n++) {
        let [low, high] = [(n - 1) * Math.PI + 1e-9, n * Math.PI - 1e-9];
        for (let i = 0; i < 80; i++) {
          const z = (low + high) / 2;
          if (z / Math.tan(z) > 1 - x) low = z;
          else high = z;
        }
        sum += ((4 * (Math.sin(low) - low * Math.cos(low))) / (2 * low - Math.sin(2 * low))) * Math.exp(-(low ** 2) * fourier) * (Math.sin(low) / low);
      }
      return sum;
    };
    const lumped = theta(q.ssSurface!);
    // İkinci bağıntı alt satırdadır: tek satır telefonda kesilir. `latexNarrow` 320 px'ten dar kutuda görünür; 390 px'lik telefonda
    // kutu 324 px'tir, o yüzden zaman sabitinin iki satırı her genişliktedir.
    const table: ReadonlyArray<[at: string, latex: string, sides: number[], slack?: number]> = [
      ['formulas[0].latex', raw`\begin{gathered} \mathrm{Bi} = \frac{L_c/k}{1/h} = \frac{h L_c}{k} \\[10pt] L_c = \frac{V}{A} \end{gathered}`, [q.ssBi!, volume / area / 15 / (1 / 50), (50 * volume) / area / 15, 0.05]],
      ['formulas[1].latex', raw`\begin{gathered} \frac{T - T_\text{ortam}}{T_\text{ilk} - T_\text{ortam}} = e^{-\text{süre}/\tau} \\[10pt] \tau = \frac{\rho c L_c}{h} \end{gathered}`, [lumped, Math.exp(-q.seconds! / ((3.6e6 * 0.015) / 50))], 0.01],
      ['formulas[2].latex', raw`\begin{gathered} \frac{T - T_\text{ortam}}{T_\text{ilk} - T_\text{ortam}} = {} \\[4pt] \sum_{n=1}^{\infty} C_n\, e^{-\zeta_n^2\,\alpha\,\text{süre}/R^2}\, \frac{\sin(\zeta_n r/R)}{\zeta_n r/R} \\[10pt] \zeta_n \cot \zeta_n = 1 - \frac{hR}{k} \end{gathered}`, [lumped, series()]],
      ['derivation[0].latex', raw`\rho c V\,\Delta T = -h A\,(T - T_\text{ortam})\,\Delta\text{süre}`, [1]],
      ['derivation[0].latexNarrow', raw`\begin{gathered} \rho c V\,\Delta T \\ {} = -h A\,(T - T_\text{ortam})\,\Delta\text{süre} \end{gathered}`, [1]],
      ['derivation[1].latex', raw`\begin{gathered} \frac{\Delta T}{\Delta\text{süre}} = -\frac{T - T_\text{ortam}}{\tau} \\[10pt] \tau = \frac{\rho c V}{h A} = \frac{\rho c L_c}{h} \end{gathered}`, [q.tauSec!, (3.6e6 * volume) / (50 * area), (3.6e6 * 0.015) / 50, 1080]],
      ['derivation[2].latex', raw`\frac{T - T_\text{ortam}}{T_\text{ilk} - T_\text{ortam}} = e^{-\text{süre}/\tau}`, [lumped, Math.exp(-1)], 0.01],
      // Sıra mertebe bildirir; küçük Bi'li kürede çarpan 1,5'tir.
      ['derivation[3].latex', raw`\frac{T_\text{merkez} - T_\text{yüzey}}{T_\text{yüzey} - T_\text{ortam}} \sim \frac{L_c/k}{1/h} = \mathrm{Bi}`, [(q.ssCenter! - q.ssSurface!) / (q.ssSurface! - 20) / 1.5, q.ssBi!], 0.04],
      ['worked.steps[0].latex', raw`L_c = \frac{1{,}2\ \text{mm}}{6} = 0{,}2\ \text{mm}`, [1.2 / 6, 0.2]],
      ['worked.steps[1].latex', raw`\mathrm{Bi} = \frac{150 \times 0{,}0002}{25} = 0{,}0012`, [(150 * 0.0002) / 25, 0.0012]],
      ['worked.steps[2].latex', raw`\tau = \frac{3 \times 10^{6} \times 0{,}0002}{150} = 4\ \text{s}`, [(3e6 * 0.0002) / 150, 4]],
    ];
    const written = stringsIn(concept.data).filter(({ at }) => /latex(?:Narrow)?$/u.test(at));
    expect(Object.fromEntries(written.map(({ at, text }) => [at, text]))).toEqual(Object.fromEntries(table.map(([at, latex]) => [at, latex])));
    expect(table.filter(([, , sides, slack = 1e-9]) => sides.some((side) => Math.abs(side / sides[0]! - 1) > slack)).map(([at, , sides]) => [at, sides])).toEqual([]);
  });

  it('bilgi kartları: ön ve arka yüz aynen; sayılar Bi = 0,1’in altındaki kürelerden', () => {
    const lumped = [0.0001, 0.01, 0.05].map((bi) => [1, 3].map((x) => sphereProfile(bi, x)(1)));
    const [one, three] = [0, 1].map((i) => lumped.map((row) => row[i]!)) as [number[], number[]];
    expect([one, three].map((values) => new Set(values.map((value) => Math.round(100 * value))))).toEqual([new Set([37]), new Set([5])]);
    expect(concept.cards.flashcards.map(({ id, front, back }) => [id, squash(front), squash(back)])).toEqual([
      ['f1', 'Biot sayısı hangi iki direncin oranıdır?', 'İçerideki iletim direncinin (L_c/k) yüzeydeki film direncine (1/h) oranıdır: Bi = h·L_c/k.'],
      ['f2', 'Bir cisim ne zaman yığık sistem sayılır?', 'Bi < 0,1 iken. İçi neredeyse tek sıcaklıktadır; tek bir T ile anlatılır.'],
      ['f3', 'Yığık sistemin zaman sabiti nedir, ne anlatır?', "τ = ρ·c·L_c/h. Ortamla fark her τ'da yaklaşık %37'sine iner; 3τ sonra yaklaşık %5'i kalır."],
    ]);
  });

  it('çözümlü örnek ve "Sıra sende" elle yapılan hesapla tutar', () => {
    const { intro, steps, faded } = concept.data.worked;
    expect(squash(intro)).toBe("Çapı 1,2 mm olan küresel uç 20 °C'den 120 °C'deki gaza giriyor. k = 25 W/(m·K), ρ·c = 3 MJ/(m³·K), h = 150 W/(m²·K).");
    const lc = 0.0012 / 6;
    const [bi, tau] = [(150 * lc) / 25, (3e6 * lc) / 150];
    expect([bi, tau]).toEqual([expect.closeTo(0.0012, 12), expect.closeTo(4, 12)]);
    const rest = 100 * Math.exp(-3);
    expect(squash(steps[3]!.text)).toBe(`Isınan uç da aynı yasayla yaklaşır. 3τ = ${Math.round(3 * tau)} s sonra 100 °C'lik farkın yaklaşık ${Math.round(rest)} °C'si kalır: termoçift ${Math.round(120 - rest)} °C gösterir.`);
    expect(faded.given).toEqual({ time: 0, medium: 'uflenen', d: 9 });
    expect(squash(faded.prompt)).toBe('9 cm çapında bir çelik küre üflenen havada soğuyor. k = 15 W/(m·K), ρ·c = 3,6 MJ/(m³·K), h = 50 W/(m²·K). Biot sayısını ve zaman sabitini bul.');
    // Elle: L_c = 0,09/6 = 0,015 m; Bi = 50 × 0,015/15 = 0,05; τ = 3,6e6 × 0,015/50 = 1080 s = 18 dk
    const answers = sim.solve(faded.given);
    expect(faded.fields.map(({ id, quantity, unit }) => [id, quantity, unit, answers[quantity!]])).toEqual([
      ['bi', 'ssBi', undefined, expect.closeTo(0.05, 12)], ['tau', 'tauMin', 'dk', expect.closeTo(18, 9)],
    ]);
    // L_c yerine yarıçapı ya da çapı koyan cevap kabul payının dışındadır.
    expect(faded.fields[0]!.tolerance).toBeLessThan(0.1);
  });

  it('Derinleş: türetimin payları, varsayımın sabiti, kartların hükmü ve yanılgı kartının koşulu', () => {
    const { derivation, assumptions, applications, breaks } = concept.data;
    expect(squash(derivation[2]!.text)).toContain(`Bir τ sonra farkın %${comma(100 * Math.exp(-1), 1)}'i, iki τ sonra %${comma(100 * Math.exp(-2), 1)}'i, üç τ sonra %${comma(100 * Math.exp(-3), 1)}'ı kalır.`);
    expect(squash(derivation[3]!.text)).toContain("küçük Bi'li kürede yaklaşık 1,5·Bi'dir");
    const at = sphereProfile(0.01, 1);
    expect((at(0) - at(1)) / at(1) / 0.01).toBeCloseTo(1.5, 1);
    expect(assumptions.map(squash)).toContain('k ve ρ·c sıcaklıkla değişmez; üç kürede de ρ·c = 3,6 MJ/(m³·K) alınır');
    expect(squash(breaks[0]!.condition)).toBe("Bi 0,1'den büyükse");
    expect(applications.map(({ id, verdict, see }) => [id, verdict, see])).toEqual([
      ['kup', 'genuine', undefined], ['termocift', 'genuine', undefined],
      ['su-verme', 'partial', 'me.heat-transfer.boiling-condensation.boiling-curve'], ['metal-soguk', 'misattributed', undefined],
    ]);
    // Yanılgı kartı: τ hızı yalnızca yığık sistemde tek başına söyler. Bi < 0,1 iken yarıya inme süresi 0,69-0,83 τ'dur; akan
    // sudaki 4 cm'lik patateste 17 τ'yu aşar, bir τ sonra merkez hâlâ 80,0 °C'dir.
    const fast = concept.misconceptions.find(({ id }) => id === 'small-biot-means-fast')!;
    expect(squash(fast.data.correct)).toBe(
      "Bi, cismin içinin tek sıcaklığa ne kadar yakın olduğunu söyler. Yığık sistemde hız için zaman sabitine bakılır: τ = ρ·c·L_c/h. Bi büyükse τ yetmez; içerideki yol da süreyi uzatır. Kocaman bir metal külçenin Bi'si küçük, τ'su büyük olabilir.",
    );
    expect([1e-4, 0.01, 0.0999].filter((bi) => halfTime(bi) < 0.69 || halfTime(bi) > 0.83)).toEqual([]);
    const potato = solve({ time: 1, medium: 'su', d: 4 }).balls[2]!;
    expect([halfTime(potato.bi) > 17, comma(potato.center, 1)]).toEqual([true, '80,0']);
    // Kartın örneği: 10 cm'lik bakır külçe durgun havada küçük Bi'li ama yavaştır.
    const ingot = solve({ time: 0, medium: 'hava', d: 10 });
    expect([ingot.balls[0]!.bi < 0.001, ingot.q.tauMin! > 60]).toEqual([true, true]);
  });
});
