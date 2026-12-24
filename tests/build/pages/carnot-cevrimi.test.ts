import { describe, expect, it } from 'vitest';
import { readoutRows } from '@/components/sims/carnot/text';
import { evaluateConditions } from '@/lib/sim/conditions';
import { getSim } from '@/lib/sim/registry';
import type { SimParams } from '@/lib/sim/types';
import { loadConcepts, stringsIn } from '../support/content';
import { symbolsIn } from '../support/symbols';

/**
 * Carnot Çevrimi ve T-s Diyagramı sayfasına özgü iddialar: kapı, çekirdek cümleleri, görevler, hazır ayarlar, quiz
 * ve çözümlü örnek, ulaşılabilen bütün durumların modeline karşı. Ortak kurallar `content.test.ts`tedir.
 */
const concept = loadConcepts().find((entry) => entry.data.canonical_id === 'me.thermodynamics.second-law.carnot-cycle')!;
const config = concept.data.sim!;
const sim = getSim(config.component);
const squash = (text: string) => text.replace(/\s+/g, ' ').trim();
const comma = (value: number, digits: number) => value.toFixed(digits).replace('.', ',');
const sentencesOf = (text: string) => squash(text.replaceAll('**', '')).split(/(?<=[.!?])\s+(?=[\p{Lu}%0-9])/u).filter(Boolean);
const K = (celsius: number) => celsius + 273;

type State = { th: number; tl: number; qh: number };
type Solved = State & { ql: number; w: number; efficiency: number; ds: number; thC: number; tlC: number };
const controls = new Set([...config.primary, ...config.secondary]);
const defaults = sim.normalize(config.defaults) as State;
const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, defaults) as State;
const grid = (id: string): number[] => {
  if (!controls.has(id)) return [Number(defaults[id as keyof State])];
  const { min, max, step } = sim.range(id, defaults);
  return Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => min + i * step);
};
const states: State[] = grid('th').flatMap((th) => grid('tl').flatMap((tl) => grid('qh').map((qh) => ({ th, tl, qh }))));
const solve = (params: SimParams) => sim.solve(params) as unknown as Solved;
const row = (params: SimParams, id: string) => squash(readoutRows(sim.solve(params), false).find((entry) => entry.id === id)!.value);
/** Ürünün fiziğinden bağımsız ikinci yol. */
const eta = (th: number, tl: number) => 1 - tl / th;

type Challenge = (typeof config.challenges)[number];
const [less, threeQuarters] = config.challenges as [Challenge, Challenge];
const holds = (params: SimParams, challenge: Challenge) => evaluateConditions(challenge.conditions, { ...params, ...sim.solve(params) });

const body = concept.body
  .trim()
  .split(/\n\s*\n/u)
  .map((paragraph) => paragraph.replace(/<Canli id="(\w+)" \/>/gu, '{$1}'));

describe('Carnot Çevrimi ve T-s Diyagramı', () => {
  it('çekirdek süresi en çok 420 s', () => {
    expect(concept.time.core.seconds).toBeLessThanOrEqual(420);
  });

  it('kapının tek doğru seçeneği modelden: 327 °C ve 27 °C gösteri sonudur, sınır yarıdır', () => {
    const { prompt, options } = concept.data.predict;
    const [hot, cold] = [...squash(prompt).matchAll(/(\d+) °C/gu)].map((match) => Number(match[1])) as [number, number];
    expect([K(hot), K(cold)]).toEqual([shown.th, shown.tl]);
    // Her seçeneğin anlattığı pay; doğru olan modelin verimine eşit olandır.
    const share: Record<string, number> = { 'onda-dokuz': 1 - cold / hot, yarisi: 1 / 2, tamami: 1 };
    expect(options.map(({ id, label }) => [id, label])).toEqual([
      ['onda-dokuz', 'Yaklaşık onda dokuzunu'], ['yarisi', 'Yaklaşık yarısını'], ['tamami', 'Sürtünme yoksa tamamını'],
    ]);
    expect(share['onda-dokuz']).toBeCloseTo(0.9, 1);
    for (const option of options) expect(Boolean(option.correct), option.id).toBe(Math.abs(share[option.id]! - solve(shown).efficiency / 100) < 1e-9);
    expect([row(shown, 'w'), row(shown, 'ql'), row(shown, 'qh')]).toEqual(['500 kJ', '500 kJ', '1000 kJ']);
  });

  it('kilitli kapının altındaki metin cevabı vermez', () => {
    const locked = [...body, ...concept.data.formulas.map((entry) => entry.note ?? ''), ...concept.cards.sticky.map((entry) => entry.text)].map(squash);
    for (const text of locked) expect(text).not.toMatch(/yarı|%50|0,5|327|600|sürtünme|onda/iu);
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['ds', 'tl', 'tlC']);
    const gate = new Set(concept.data.predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : [])));
    expect([...gate].sort()).toEqual(['efficiency-in-celsius', 'friction-is-only-loss']);
    expect(gate.has(concept.data.misconceptions[0]!.id)).toBe(false);
    for (const entry of concept.data.misconceptions) for (const { text } of stringsIn(entry)) expect(text).not.toMatch(/yarısı|%50/u);
  });

  it('çekirdeğin her cümlesi, kapının açıklamaları ve görev cümleleri ulaşılabilen her durumda doğrudur', () => {
    type Check = (q: Solved) => boolean;
    const sabit: Check = () => true;
    const near = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b));
    const split: Check = (q) => q.w > 0 && q.ql > 0 && near(q.w + q.ql, q.qh);
    const strip: Check = (q) => near(q.ql, q.tl * q.ds) && near(q.ds, q.qh / q.th);
    const law: Check = (q) => near(q.efficiency / 100, eta(q.th, q.tl));
    // Verim ısının miktarından bağımsız; T_H büyüyünce ve T_L küçülünce artar.
    const twoWays: Check = (q) => law(q) && solve({ ...q, th: q.th + 10 }).efficiency > q.efficiency && solve({ ...q, tl: q.tl - 10 }).efficiency > q.efficiency && near(solve({ ...q, qh: q.qh / 2 }).efficiency, q.efficiency);
    const shrink: Check = (q) => solve({ ...q, tl: q.tl - 10 }).ql < q.ql && solve({ ...q, qh: q.qh - 100 }).ql < q.ql && strip(q);
    const gate: Check = () => near(eta(600, 300), 0.5) && solve(shown).ql === 500;
    const table: ReadonlyArray<[string, Check]> = [
      ['Bir otomobil motorunda yakıtın verdiği ısının büyük bölümü egzozdan ve radyatörden havaya gider.', sabit],
      ['Kusursuz bir tasarım bu ısının ne kadarını kurtarabilirdi?', sabit],
      ["Bir ısı makinesi 327 °C'deki kaynaktan ısı alıyor, 27 °C'deki çevreye ısı atıyor.", sabit],
      ['Aldığı ısının en çok ne kadarını işe çevirebilir?', sabit],
      ['1 − 27/327 bu sonucu verir, ama oran °C ile alınmaz.', () => Math.abs(1 - 27 / 327 - 0.9) < 0.05],
      ['Kelvinle 600 K ve 300 K: sınır 1 − 300/600, yani yarısı.', gate],
      ['Kalan 500 kJ atılır.', gate],
      ['Kelvinle 600 K ve 300 K: 1 − 300/600 = 0,5.', gate],
      ["Alınan 1000 kJ'nin 500 kJ'si iş olur, 500 kJ'si atılır.", gate],
      ['Sürtünmesiz makine de ısı atmak zorundadır.', split],
      ["600 K ile 300 K arasında en iyisi bile aldığı 1000 kJ'nin yarısını atar.", gate],
      ['Isı makinesi sıcak kaynaktan ısı alır, bir bölümünü işe çevirir, kalanını soğuk kaynağa atar.', split],
      ['Carnot çevrimi bunu dört tersinir adımla yapar.', sabit],
      ['Gaz sıcak kaynağa değerken genişler, yalıtılınca genişleyerek soğur.', sabit],
      ['Soğuk kaynağa değerken sıkışır, yalıtılınca sıkışarak ısınır.', sabit],
      ['Entropi (S) değişimi, tersinir bir süreçte alınan ısının mutlak sıcaklığa bölümüdür: gaz ısı alınca entropisi artar, ısı verince azalır.', strip],
      ['Bu yüzden sıcaklık-entropi (T-s) diyagramında tersinir sürecin altındaki alan ısıdır.', strip],
      ['Çevrim bu diyagramda bir dikdörtgendir.', sabit],
      ['Gaz sıcak kaynaktan ısı alırken entropisi artar (şu an {ds}).', (q) => q.ds > 0],
      ['Başa dönmek için aynı entropiyi soğuk kaynağa vermelidir; bunun ısı karşılığı alttaki şerittir.', strip],
      ["Oranlar mutlak sıcaklıkla alınır; dikey eksen bu yüzden 0 K'den başlar.", law],
      ['Soğuk kaynak şu an {tl}, yani {tlC}.', (q) => Math.round(q.tlC) === q.tl - 273],
      ['Aynı iki kaynak arasında hiçbir makine Carnot veriminin üstüne çıkamaz; gazın cinsi bu sınırı değiştirmez.', law],
      ['Sınıra varmak için gaz, kaynakla aynı sıcaklıkta ısı alıp vermelidir.', sabit],
      ['O zaman ısı sonsuz yavaş geçer ve makinenin gücü sıfıra gider.', sabit],
      ['T_H ve T_L sıcak ve soğuk kaynağın mutlak sıcaklığı (kelvin), Q_H alınan ısı, Q_L atılan ısı, W iştir.', law],
      ['T-s diyagramında tersinir bir sürecin altındaki alan ısıdır; Carnot çevriminin içinde kalan alan iştir.', (q) => near((q.th - q.tl) * q.ds, q.w)],
      ['En yüksek verim 1 − T_L/T_H, sıcaklıklar kelvin.', law],
      ["Yükseltmenin iki yolu var: T_H'yi artırmak, T_L'yi düşürmek.", twoWays],
      ['Bu bir üst sınırdır.', sabit],
      ['Ona varan makinenin gücü sıfıra gider.', sabit],
      ['Soğuk kaynak soğudukça makine neden daha az ısı atar?', shrink],
      ['Entropiyi kullanarak kendi kelimelerinle yaz.', sabit],
      ['Yalnızca 800 kJ ısı alarak en az 500 kJ iş çıkar.', sabit],
      ['Q_H = 800 kJ, W ≥ 500 kJ', sabit],
      ['Isıyı azaltmak verimi değiştirmez.', twoWays],
      ['Çevrimi uzat: hangi kenarı kaydırabilirsin?', sabit],
      // 500 kJ iş için gereken en az ısı, açılıştaki ve gösteri sonundaki sıcaklıklarla 800 kJ'den çoktur.
      ["Sıcaklıkların arası açılınca bu iş için daha az ısı yetti; atılan ısı da 300 kJ'yi aşmıyor.", (q) => !holds(q, less) || (q.th - q.tl > shown.th - shown.tl && Math.round(q.ql) <= 300)],
      ['Carnot verimini en az %75 yap.', sabit],
      ['η_C ≥ %75', sabit],
      ['Tek kaynak yetmez.', () => grid('th').every((th) => !holds({ ...shown, th }, threeQuarters)) && grid('tl').every((tl) => !holds({ ...shown, tl }, threeQuarters))],
      ["T_L, T_H'nin dörtte biri kadar olmalı.", (q) => !holds(q, threeQuarters) || q.tl / q.th < 0.256],
      ['Alttaki şerit dikdörtgenin yaklaşık dörtte birine ya da altına indi.', (q) => !holds(q, threeQuarters) || q.ql / q.qh < 0.256],
      ["%100 için T_L'nin 0 K olması gerekirdi.", (q) => eta(q.th, 0) === 1 && q.efficiency < 100],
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
    expect(states).toHaveLength(46 * 26 * 7);
    const wrong = new Set<string>();
    const active = table.filter(([, check]) => check !== sabit);
    // Durumdan bağımsız üç ağır denetim (`holds` ızgarası) da ilk durumda bir kez koşar.
    for (const [i, state] of states.entries()) {
      const q = solve(state);
      for (const [sentence, check] of active) if (check.length > 0 || i === 0) if (!check(q)) wrong.add(`${sentence} ${JSON.stringify(state)}`);
    }
    expect([...wrong].slice(0, 5)).toEqual([]);
  });

  it('görevler: çok çözüm var, koşul tabloyla aynı; açılış, gösteri sonu, tek dokunuş ve hazır ayar tamamlamaz', () => {
    const number = (text: string) => Number(/\d+/.exec(text)![0]);
    const mismatched = states.filter((state) => {
      const [efficiency, w] = [number(row(state, 'efficiency')), number(row(state, 'w'))];
      return holds(state, less) !== (state.qh === 800 && w >= 500) || holds(state, threeQuarters) !== efficiency >= 75;
    });
    expect(mismatched).toEqual([]);
    // Isı 800 kJ'ye indirildikten sonra gösteri sonunun soğuk kaynağıyla 21, sıcak kaynağıyla 3 çözüm.
    expect(grid('th').filter((th) => holds({ ...shown, qh: 800, th }, less))).toEqual(grid('th').filter((th) => th >= 800));
    expect(grid('tl').filter((tl) => holds({ ...shown, qh: 800, tl }, less))).toEqual([200, 210, 220]);
    expect(grid('tl').filter((tl) => holds({ ...shown, th: 1000, tl }, threeQuarters))).toEqual([200, 210, 220, 230, 240, 250]);
    for (const start of [defaults, shown]) {
      for (const challenge of config.challenges) {
        expect(holds(start, challenge)).toBe(false);
        for (const id of controls) for (const value of grid(id)) expect(holds(sim.normalize({ [id]: value }, start), challenge), `${challenge.id} ${id} ${value}`).toBe(false);
      }
    }
    for (const preset of config.presets) {
      const after = sim.normalize(preset.values, shown) as State;
      // Hazır ayar üç kontrolü de yazar: sonuç başlangıca bağlı değildir.
      expect(Object.keys(preset.values).sort()).toEqual([...controls].sort());
      for (const challenge of config.challenges) expect(holds(after, challenge), preset.id).toBe(false);
      expect(squash(preset.description!)).toBe(`T_H = ${after.th} K, T_L = ${after.tl} K: Carnot verimi %${Math.round(100 * eta(after.th, after.tl))}, iş ${Math.round(after.qh * eta(after.th, after.tl))} kJ.`);
    }
  });

  it('tablo ve tanım Carnot verimini formüldeki simgesiyle yazar (η_C); yalın η herhangi bir makinenin verimidir', () => {
    // Sitenin ortak yargısı bunu göremez: tabloda yalın η, bitişik yazım değildir.
    const { formulas, derivation } = concept.data;
    const [efficiency] = symbolsIn(formulas.find((entry) => entry.id === 'verim')!.latex);
    expect(efficiency!.written).toBe('η_C');
    expect(readoutRows(sim.solve(shown), false).find((entry) => entry.id === 'efficiency')!.symbol).toBe(efficiency!.written);
    expect(sim.quantities.efficiency!.symbol).toBe(efficiency!.written);
    expect(derivation.find((step) => step.title === 'Neden üst sınır?')!.latex).toContain('\\eta \\le 1 -');
  });

  it('quiz, çözümlü örnek ve kartların sayıları elle hesapla tutar', () => {
    const quiz = concept.cards.quiz.map((item) => {
      if (item.type !== 'choice') throw new Error(`${item.id} seçmeli olmalı`);
      return { ...item, right: squash(item.options.find((option) => option.id === item.correct)!.label) };
    });
    const percent = (value: number) => Math.round(100 * value);
    const [q1] = quiz;
    const [cold, from, to] = [...squash(q1!.prompt).matchAll(/(\d+) °C/gu)].map((match) => Number(match[1])) as [number, number, number];
    expect([cold, from, to]).toEqual([20, 100, 200]);
    const [a, b] = [eta(K(from), K(cold)), eta(K(to), K(cold))];
    expect(q1!.right).toBe(`%${percent(a)}'den %${percent(b)}'e çıkar`);
    expect(squash(q1!.options.find((option) => option.id === 'a')!.label)).toBe(`%${percent(eta(from, cold))}'den %${percent(eta(to, cold))}'a çıkar`);
    expect(squash(q1!.explanation)).toContain(`1 − 293/373 = ${comma(a, 2)} ve 1 − 293/473 = ${comma(b, 2)}. °C ile hesaplayan ${comma(eta(from, cold), 2)} ve ${comma(eta(to, cold), 2)} bulur`);
    expect(squash(q1!.explanation)).toContain(`yaklaşık ${comma(K(to) / K(from), 1)} katına`);
    expect(quiz.slice(1).map((item) => item.right)).toEqual(['Olamaz: aldığı entropi içinde birikirdi', "B: A'nın gücü çok küçüktür"]);
    for (const item of quiz) {
      const longest = Math.max(...item.options.filter((option) => option.id !== item.correct).map((option) => option.label.length));
      expect(item.right.length, item.id).toBeLessThanOrEqual(longest + 1);
      for (const text of body) expect(squash(text)).not.toContain(item.right);
    }
    expect(quiz.map((item) => item.misconception?.id).sort()).toEqual(concept.data.misconceptions.map((entry) => entry.id).sort());

    const { worked, applications } = concept.data;
    const [th, tl, qh] = [K(527), K(47), 1200];
    expect(squash(worked.intro)).toMatch(/527 °C'deki kaynaktan 1200 kJ ısı alıyor, 47 °C'deki/u);
    const steps = worked.steps.map((step) => squash(step.text));
    const w = qh * eta(th, tl);
    expect(steps[0]).toBe(`T_H = 527 + 273 = ${th} K; T_L = 47 + 273 = ${tl} K`);
    expect(steps[1]).toBe(`1 − ${tl}/${th} = 1 − ${comma(tl / th, 2)} = ${comma(eta(th, tl), 2)}; yani %${percent(eta(th, tl))}`);
    expect(steps[2]).toBe(`W = ${comma(eta(th, tl), 2)} × ${qh} kJ = ${Math.round(w)} kJ; Q_L = ${qh} kJ − ${Math.round(w)} kJ = ${Math.round(qh - w)} kJ`);
    expect(steps[3]).toContain(`${qh} kJ / ${th} K = ${comma(qh / th, 1)} kJ/K ve ${Math.round(qh - w)} kJ / ${tl} K = ${comma((qh - w) / tl, 1)} kJ/K`);
    expect(worked.faded.given).toEqual({ th: K(477), tl: K(57), qh: 900 });
    expect(squash(worked.faded.prompt)).toContain('Kaynak 477 °C, çevre 57 °C. Makine her çevrimde 900 kJ');

    const card = (id: string) => squash(applications.find((entry) => entry.id === id)!.description);
    expect(card('santral')).toContain(`560 °C, çevre 27 °C ise Carnot verimi %${percent(eta(830, 300))}`);
    expect(percent(eta(K(560), K(27)))).toBe(64);
    expect(card('jeotermal')).toContain(`150 °C'lik sıcak su ile 27 °C'lik çevre arasında sınır yalnızca %${percent(eta(K(150), K(27)))}`);
  });
});
