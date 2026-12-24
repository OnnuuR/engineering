import { describe, expect, it } from 'vitest';
import { readoutRows } from '@/components/sims/ironcarbon/text';
import { CEMENTITE_IN_PEARLITE, a3, acm, pearliteAt, phasesAt, sharesAt, structureAt, type Alloy } from '@/lib/physics/ironcarbon';
import { evaluateConditions } from '@/lib/sim/conditions';
import { formatById } from '@/lib/sim/display';
import { getSim } from '@/lib/sim/registry';
import type { SimParams } from '@/lib/sim/types';
import { loadConcepts, stringsIn } from '../support/content';
import { quantityOf } from '../support/page';

/**
 * Demir-Karbon Diyagramı sayfasına özgü iddialar: kapı, çekirdek cümleleri, görevler, hazır ayarlar, quiz ve
 * çözümlü örnek, ulaşılabilen bütün durumların modeline karşı. Ortak kurallar `content.test.ts`tedir.
 */
const concept = loadConcepts().find((entry) => entry.data.canonical_id === 'me.materials.phase-diagrams.iron-carbon-lever-rule')!;
const config = concept.data.sim!;
const sim = getSim(config.component);
const squash = (text: string) => text.replace(/\s+/g, ' ').trim();
const comma = (value: number, digits: number) => value.toFixed(digits).replace('.', ',');
const share = (value: number) => `%${comma(100 * value, 1)}`;
const sentencesOf = (text: string) => squash(text.replaceAll('**', '')).split(/(?<=[.!?])\s+(?=[\p{Lu}%0-9])/u).filter(Boolean);

type Solved = Alloy & Record<'left' | 'right' | 'ferrite' | 'austenite' | 'cementite' | 'before' | 'pearlite', number>;
const controls = new Set([...config.primary, ...config.secondary]);
const defaults = sim.normalize(config.defaults) as unknown as Alloy;
const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, { ...defaults }) as unknown as Alloy;
const grid = (id: string): number[] => {
  if (!controls.has(id)) return [defaults[id as keyof Alloy]];
  const { min, max, step } = sim.range(id, { ...defaults });
  return Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => Number((min + i * step).toFixed(2)));
};
const states: Alloy[] = grid('t').flatMap((t) => grid('c').map((c) => ({ c, t })));
const solve = (params: Alloy | SimParams) => sim.solve({ ...params }) as unknown as Solved;
const row = (p: Alloy, id: string) => squash(readoutRows(p, sim.solve({ ...p }), false).find((entry) => entry.id === id)!.value);
const names = (p: Alloy) => phasesAt(p).map(({ phase }) => phase);

type Challenge = (typeof config.challenges)[number];
const [heavy, network] = config.challenges as [Challenge, Challenge];
const holds = (params: Alloy, challenge: Challenge) => evaluateConditions(challenge.conditions, { ...params, ...sim.solve({ ...params }) });

const body = concept.body
  .trim()
  .split(/\n\s*\n/u)
  .map((paragraph) => paragraph.replace(/<Canli id="(\w+)" \/>/gu, '{$1}'));

describe('Demir-Karbon Diyagramı', () => {
  it('çekirdek süresi en çok 420 s', () => {
    expect(concept.time.core.seconds).toBeLessThanOrEqual(420);
  });

  it('kapının tek doğru seçeneği modelden: %0,4 karbonda perlitin payı', () => {
    const { prompt, options } = concept.data.predict;
    expect(shown).toEqual({ c: 0.4, t: 700 });
    expect(squash(prompt)).toContain(`%${String(shown.c).replace('.', ',')} karbonlu bir çelik kor hâlden ${shown.t} °C'ye yavaşça soğutuldu`);
    const p = pearliteAt(shown);
    // Her seçeneğin anlattığı aralık; etiketler de sabit, yer değiştiren seçenek yakalanır.
    const range = { hic: ['Hiç yok', 0, 0.01], 'yirmide-bir': ['Yaklaşık yirmide biri', 0.04, 0.07], yarisi: ['Yaklaşık yarısı', 0.45, 0.55], tamami: ['Neredeyse tamamı', 0.9, 1] } as const;
    expect(options.map(({ id, label }) => [id, label])).toEqual(Object.entries(range).map(([id, [label]]) => [id, label]));
    const right = Object.entries(range).filter(([, [, low, high]]) => p >= low && p <= high).map(([id]) => id);
    expect(right).toHaveLength(1);
    expect(options.filter((option) => option.correct).map(({ id }) => id)).toEqual(right);
    // Açıklamalardaki sayılar
    const says = Object.fromEntries(options.map(({ id, feedback }) => [id, squash(feedback)]));
    for (const text of Object.values(says)) expect(text).toContain(share(p));
    expect(says['yirmide-bir']).toContain(`sementit fazının ${shown.t} °C'deki payıdır: ${share(sharesAt(shown).sementit)}`);
    expect(sharesAt(shown).sementit > 0.04 && sharesAt(shown).sementit < 0.07).toBe(true);
    expect(says.yarisi).toContain(`${share(1 - p)} kadarı ferrit olarak ayrılmıştır. Kalan ${share(p)} östenittir`);
  });

  it('kilitli kapının altındaki metin cevabı vermez', () => {
    const locked = [...body, ...concept.data.formulas.map((entry) => entry.note ?? ''), ...concept.cards.sticky.map((entry) => entry.text)].map(squash);
    for (const text of locked) expect(text).not.toMatch(/%0,4\b|yarı|yirmi|%5\d|%4\d|tamamı|bütünüyle/iu);
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['c', 't']);
    const gate = new Set(concept.data.predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : [])));
    expect([...gate]).toEqual(['pearlite-is-a-phase']);
    expect(gate.has(concept.data.misconceptions[0]!.id)).toBe(false);
    for (const entry of concept.misconceptions) for (const { text } of stringsIn(entry.data)) expect(text).not.toMatch(/yarı|yirmi|%0,4\b/iu);
  });

  it('çekirdeğin her cümlesi, kapının açıklamaları ve görev cümleleri ulaşılabilen her durumda doğrudur', () => {
    type Check = (q: Solved) => boolean;
    const sabit: Check = () => true;
    const close = (a: number, b: number) => Math.abs(a - b) < 1e-9;
    const two = (q: Solved) => phasesAt(q).length === 2;
    const phaseShare: Check = (q) => {
      const [first, second] = phasesAt(q);
      const s = sharesAt(q);
      return !second || (close(s[first.phase], (second.c - q.c) / (second.c - first.c)) && close(s[second.phase], (q.c - first.c) / (second.c - first.c)));
    };
    const heavyNear: Check = (q) => !two(q) || (q.c - q.left < q.right - q.c) === (sharesAt(q)[names(q)[0]!] > 0.5) || Math.abs(sharesAt(q)[names(q)[0]!] - 0.5) < 1e-9;
    const pearl: Check = () => share(pearliteAt(shown)) === '%51,2';
    const eutectoid: Check = () => close(a3(727), 0.76) && close(acm(727), 0.76);
    // Dönüşümün iki yanındaki en yakın adımlar: fark 1 °C'lik eğimden gelir.
    const inherits: Check = (q) => q.c <= 0.022 || Math.abs(sharesAt({ c: q.c, t: 728 }).östenit - pearliteAt({ c: q.c, t: 726 })) < 0.012;
    const first: Check = (q) => {
      if (q.t < 727) return true;
      const got = names(q);
      return q.c < 0.76 ? !got.includes('sementit') : !got.includes('ferrit');
    };
    const table: ReadonlyArray<[string, Check]> = [
      ['Çoğu çelikte karbon yüzde birin altındadır; yine de soğuyan çeliğin içinde neyin ne kadar oluşacağını o belirler.', sabit],
      ['Bu miktarlar bir diyagramdan nasıl okunur?', sabit],
      ['Perlit, soğuyan çelikte iki fazın ince katmanlar hâlinde dizildiği yapıdır.', sabit],
      ["%0,4 karbonlu bir çelik kor hâlden 700 °C'ye yavaşça soğutuldu.", sabit],
      ['Yapısının ne kadarı perlittir?', sabit],
      ["Perlit var: 727 °C'ye inildiğinde kalan östenit perlite dönüşür.", inherits],
      ['Kaldıraç kuralı bu payı %51,2 verir.', pearl],
      ["Bu, sementit fazının 700 °C'deki payıdır: %5,7.", () => share(sharesAt(shown).sementit) === '%5,7'],
      ["Perlit ise sementiti ferritle birlikte içerir; payı %51,2'dir.", pearl],
      ["727 °C'ye inildiğinde çeliğin %48,8 kadarı ferrit olarak ayrılmıştır.", () => share(1 - pearliteAt(shown)) === '%48,8'],
      ['Kalan %51,2 östenittir ve perlite dönüşür.', pearl],
      ['Bunun için karbonun %0,76 dolayında olması gerekirdi.', (q) => q.pearlite < 95 || Math.abs(q.c - 0.76) < 0.32],
      ["Burada 727 °C'ye varmadan ferrit ayrılır; perlitin payı %51,2'de kalır.", () => pearl(solve(shown)) && names({ c: 0.4, t: 728 })[0] === 'ferrit'],
      ['Faz diyagramı, verilen karbon yüzdesinde ve sıcaklıkta dengede hangi fazların bulunduğunu söyler.', (q) => names(q).length > 0],
      ['Faz, yapısı ve bileşimi her yerinde aynı olan bölümdür.', sabit],
      [
        "Çelikte üç faz göreceksin: neredeyse saf demir olan ferrit (α), sıcakta kararlı olan ve daha çok karbon çözen östenit (γ), ağırlıkça %6,70'i karbon olan sementit (Fe₃C).",
        (q) => phasesAt(q).every(({ phase, c }) => (phase === 'ferrit' ? c <= 0.022 : phase === 'sementit' ? c === 6.7 : q.t > 727)),
      ],
      ['Şu an nokta {c} karbonda ve {t} sıcaklıkta.', sabit],
      ['İki fazlı bölgede noktadan yatay bir çizgi çek: bağ çizgisi.', sabit],
      ['Uçları iki fazın bileşimini, kolları miktarlarını söyler.', phaseShare],
      ['Bir fazın payı, karşı kolun bütün çizgiye oranıdır.', phaseShare],
      ['Tahterevalli gibi düşün: ağır olan, dayanağa yakın oturur.', heavyNear],
      ["Ötektoid nokta %0,76 karbon ve 727 °C'dir.", eutectoid],
      ['Yavaşça soğuyan östenit orada ferrit ve sementite ayrışır; iki faz ince katmanlar hâlinde dizilir.', () => names({ c: 0.76, t: 728 }).join() === 'östenit' && names({ c: 0.76, t: 726 }).join() === 'ferrit,sementit'],
      ['Bu yapının adı perlittir.', sabit],
      ['Perlit bir faz değildir.', sabit],
      ["Karbonu %0,76'dan az olan ötektoid altı çelikte önce ferrit, çok olan ötektoid üstü çelikte önce sementit ayrılır.", first],
      ["Kalan östenitin karbonu 727 °C'de %0,76'ya varır ve perlite dönüşür.", eutectoid],
      ['Dönüşümden hemen önceki östenitin payı bu yüzden, hemen sonraki perlitin payıdır.', inherits],
      ['Çizimdeki sınırlar, ders kitaplarının verdiği noktalar arasına çekilmiş doğrulardır; gerçek sınırlar biraz eğridir.', () => close(a3(819.5), 0.38) && close(acm(937), 1.45)],
      ['Mikroyapı çizimi bir şemadır, gerçek fotoğraf değil; yalnızca alan oranları modeldendir.', sabit],
      ['Diyagram yavaş soğumayı anlatır; hızlı soğuma başka sayfanın konusudur.', sabit],
      ['C0 alaşımın, C1 ve C2 iki fazın karbonudur; W1 ve W2 fazların ağırlıkça payıdır.', phaseShare],
      ['Yalnızca dengede geçerlidir.', sabit],
      ['Bağ çizgisinin uçları fazların bileşimidir; bir fazın payı karşı kolun bütün çizgiye oranıdır.', phaseShare],
      ['Ötektoid nokta: 727 °C ve %0,76 karbon.', eutectoid],
      ['Perlit, östenitin ayrışmasıyla oluşan ferrit ve sementit katmanlarıdır; bir faz değil, bir yapıdır.', sabit],
      ['Bir fazın payı neden karşı uca uzanan kolla ölçülür?', phaseShare],
      ['Tahterevalliyi kullanarak yaz.', sabit],
      ['740 °C ya da üstünde, östenitle dengede duran ferritin payını %60 ile %80 arasına getir.', (q) => !holds(q, heavy) || names(q).join() === 'ferrit,östenit'],
      ['T ≥ 740 °C, ferrit %60-%80', sabit],
      ['Önce α+γ bölgesine gir.', sabit],
      ['Ferritin payını hangi kol verir?', sabit],
      ['Dayanağı kaydıran, karbon kaydırıcısıdır.', sabit],
      ['Dayanak ferritin ucuna yakın duruyor.', (q) => !holds(q, heavy) || q.c - q.left < q.right - q.c],
      ['Ferritin payı, karşı uca uzanan uzun kolun payıdır.', (q) => !holds(q, heavy) || (close(q.ferrite / 100, (q.right - q.c) / (q.right - q.left)) && q.ferrite > 50)],
      ["727 °C'nin üstünde sementitin payını en az %15 yap.", sabit],
      ['T > 727 °C, sementit ≥ %15', sabit],
      ['Sementitin payı, östenitin ucuna uzanan koldur.', (q) => q.t < 727 || !names(q).includes('sementit') || (names(q)[0] === 'östenit' && close(q.cementite / 100, (q.c - q.left) / (q.right - q.left)))],
      // Cevabı: sola, %0,76'ya doğru.
      ['Soğudukça o uç hangi yana kayar?', (q) => q.t < 730 || acm(q.t - 2) < acm(q.t)],
      ["Karbon %2,14'ü geçmezken sementit %15'i buldu: ağırlığının yalnızca %6,70'i karbondur.", (q) => !holds(q, network) || (q.c <= 2.14 && row(q, 'cementite') >= '%15,0' && q.right === 6.7)],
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
    expect(states).toHaveLength(301 * 108);
    const wrong = new Set<string>();
    const active = table.filter(([, check]) => check !== sabit);
    // Durumdan bağımsız denetimler (parametresiz) yalnızca ilk durumda koşar.
    for (const [i, state] of states.entries()) {
      const q = solve(state);
      for (const [sentence, check] of active) if (check.length > 0 || i === 0) if (!check(q)) wrong.add(`${sentence} ${JSON.stringify(state)}`);
    }
    expect([...wrong].slice(0, 5)).toEqual([]);
  });

  it('görevler: çok çözüm var, koşul tabloyla aynı; açılış, gösteri sonu, tek dokunuş ve hazır ayar tamamlamaz', () => {
    const number = (text: string) => Number(/\d+,\d+/.exec(text)![0].replace(',', '.'));
    const mismatched = states.filter((state) => {
      const [ferrite, cementite] = [number(row(state, 'ferrite')), number(row(state, 'cementite'))];
      return holds(state, heavy) !== (state.t >= 740 && ferrite >= 60 && ferrite <= 80) || holds(state, network) !== (state.t > 727 && cementite >= 15);
    });
    expect(mismatched).toEqual([]);
    expect(states.filter((state) => holds(state, heavy)).length).toBeGreaterThan(200);
    expect(states.filter((state) => holds(state, network)).length).toBeGreaterThan(500);
    // Sıcaklık bir kez doğru yere gelince karbonun beşten çok değeri yeter.
    for (const t of [740, 760, 780]) expect(grid('c').filter((c) => holds({ c, t }, heavy)).length, `${t}`).toBeGreaterThanOrEqual(5);
    for (const t of [728, 780, 820]) expect(grid('c').filter((c) => holds({ c, t }, network)).length, `${t}`).toBeGreaterThanOrEqual(5);
    for (const start of [defaults, shown])
      for (const challenge of config.challenges) {
        expect(holds(start, challenge)).toBe(false);
        for (const id of controls)
          for (const value of grid(id)) expect(holds(sim.normalize({ [id]: value }, { ...start }) as unknown as Alloy, challenge), `${challenge.id} ${id} ${value}`).toBe(false);
      }
  });

  it('hazır ayarlar: üç çelik, 727 °C\'nin hemen üstünde ve altında; açıklamalar modelden', () => {
    const kinds = { 0.4: 'Ötektoid altı', 0.76: 'Ötektoid', 1.2: 'Ötektoid üstü' } as const;
    expect(config.presets.map(({ values }) => values)).toEqual([0.4, 0.76, 1.2].flatMap((c) => [728, 726].map((t) => ({ t, c }))));
    for (const preset of config.presets) {
      const p = sim.normalize(preset.values, { ...shown }) as unknown as Alloy;
      expect(p).toEqual(preset.values);
      expect(Object.keys(preset.values).sort()).toEqual([...controls].sort());
      for (const challenge of config.challenges) expect(holds(p, challenge), preset.id).toBe(false);
      expect(squash(preset.label)).toBe(`%${comma(p.c, 2)} C, ${p.t} °C`);
      const s = sharesAt(p);
      const { shell, core } = structureAt(p);
      const what =
        p.t > 727
          ? names(p).map((phase) => `${phase} ${share(s[phase])}`).join(', ')
          : core === 1
            ? `perlit ${share(1)}; içinde ferrit ${share(s.ferrit)}, sementit ${share(s.sementit)}`
            : `önce ayrılan ${shell} ${share(1 - core)}, perlit ${share(core)}`;
      expect(squash(preset.description!)).toBe(`${kinds[p.c as keyof typeof kinds]} çelik ${p.t} °C'de, dönüşümden hemen ${p.t > 727 ? 'önce' : 'sonra'}: ${what}.`);
    }
  });

  it('quiz maddeleri modelden: doğru seçenekler, harfleri ve açıklamaları', () => {
    const quiz = concept.cards.quiz.map((item) => {
      if (item.type !== 'choice') throw new Error(`${item.id} seçmeli olmalı`);
      return { ...item, right: squash(item.options.find((option) => option.id === item.correct)!.label), why: squash(item.explanation) };
    });
    const [q1, q2, q3] = quiz as [(typeof quiz)[0], (typeof quiz)[0], (typeof quiz)[0]];
    expect(new Set(quiz.map((item) => item.correct)).size).toBe(3);
    // 1: A'nın payı karşı koldur; yakın kolu seçen %25 der.
    expect(squash(q1.prompt)).toContain("A'nın ucuna uzanan kol 1 cm, B'nin ucuna uzanan kol 3 cm");
    expect([q1.right, q1.options[0]!.label]).toEqual([`%${(100 * 3) / (1 + 3)}`, `%${100 / (1 + 3)}`]);
    expect(q1.why).toContain('karşı koldur: 3/4');
    // 2: oda sıcaklığında ferritin karbonu sıfırdır.
    const cold = { c: 0.8, t: 20 };
    expect(squash(q2.prompt)).toContain(`%${comma(cold.c, 2)} karbonlu çelik oda sıcaklığına`);
    expect(q2.right).toBe(`Yaklaşık %${Math.round(100 * sharesAt(cold).sementit)}`);
    expect(q2.options.map(({ label }) => label)).toContain(`Yaklaşık %${comma(cold.c, 1)}`);
    expect(q2.why).toContain(`0,80 / 6,70 = ${comma(0.8 / 6.7, 3)}`);
    // 3: perlitli çelikte uçlar iki fazın bileşimidir.
    const pearlitic = { c: 0.76, t: 600 };
    const [ferrite, cementite] = phasesAt(pearlitic);
    expect(pearliteAt(pearlitic)).toBe(1);
    expect([ferrite.phase, cementite!.phase]).toEqual(['ferrit', 'sementit']);
    expect(q3.right).toBe('Ferritin ve sementitin karbonu');
    expect(q3.why).toContain(`yaklaşık %${comma(ferrite.c, 2)} karbonlu ferrit, sağda %${comma(cementite!.c, 2)} karbonlu sementit`);
    for (const item of quiz) {
      const longest = Math.max(...item.options.filter((option) => option.id !== item.correct).map((option) => option.label.length));
      expect(item.right.length, item.id).toBeLessThanOrEqual(longest + 2);
      for (const text of body) expect(squash(text)).not.toContain(item.right);
    }
    expect(quiz.map((item) => item.misconception?.id).sort()).toEqual(concept.data.misconceptions.map((entry) => entry.id).sort());
  });

  it('çözümlü örnek, yanılgı ve gerçek dünya kartlarının sayıları elle hesapla ve modelle tutar', () => {
    const { worked, applications } = concept.data;
    const steps = worked.steps.map((step) => squash(step.text));
    const [ferrite, total] = [Number((0.56 / 0.738).toFixed(3)), Number((6.5 / 6.678).toFixed(3))];
    expect(steps[0]).toBe(`(0,76 − 0,20) / 0,738 = ${comma(ferrite, 3)}. Bu ferrit, perlit oluşmadan önce östenitten ayrılmıştır.`);
    expect(steps[1]).toContain(`1 − ${comma(ferrite, 3)} = ${comma(1 - ferrite, 3)}, yani yapının ${share(1 - ferrite)} kadarı`);
    expect(steps[2]).toContain(`(6,70 − 0,20) / 6,678 = ${comma(total, 3)}. Sementit 1 − ${comma(total, 3)} = ${comma(1 - total, 3)}`);
    expect(steps[3]).toContain(`${comma(total, 3)} − ${comma(ferrite, 3)} = ${comma(total - ferrite, 3)}'tür. Perlitin ${comma(total - ferrite, 3)} / ${comma(1 - ferrite, 3)} = ${comma((total - ferrite) / (1 - ferrite), 2)}'u ferrittir; %0,76 karbonda kaldıraç da ${comma(1 - CEMENTITE_IN_PEARLITE, 2)} verir`);
    const model = { c: 0.2, t: 726 };
    expect([pearliteAt(model), sharesAt(model).ferrit].map((x) => Number(x.toFixed(3)))).toEqual([Number((1 - ferrite).toFixed(3)), total]);
    // İki ferrit payı iki ayrı simgedir.
    expect(worked.steps.flatMap(({ latex }) => (latex ? [latex.split(' = ')[0]] : []))).toEqual(['W_{\\text{ilk ferrit}}', 'W_{\\text{toplam ferrit}}']);
    expect(Math.round(pearliteAt(model) * 4)).toBe(1);
    const structural = applications.find(({ id }) => id === 'yapi-celigi')!;
    expect(squash(structural.description)).toContain('kabaca dörtte biri perlit');
    // Kaynağa uygunluğu yavaş soğumuş yapıya bağlamaz: bağlandığı ITAB sayfasında dikişin yanı çabuk soğur, belirleyen karbondur.
    expect(structural.see).toBe('me.manufacturing.welding.heat-affected-zone');
    expect(squash(structural.description)).toContain('bu yüzden kolay bükülür. Kaynağa uygunluğu ise karbonunun azlığından gelir.');
    const carbon = concept.misconceptions.find(({ id }) => id === 'carbon-percent-is-cementite-percent')!.data;
    expect(squash(carbon.whyWrong)).toContain(`yaklaşık ${Math.round(1 / 0.067)} birim sementit`);
    expect(squash(carbon.correct)).toContain(`%1 karbonda bu yaklaşık %${Math.round(100 * sharesAt({ c: 1, t: 20 }).sementit)} eder`);
  });

  it('"Sıra sende" cevapları elle hesapla tutar: %0,60 karbonda perlit %78,3, sementit %8,7', () => {
    const { prompt, given, fields } = concept.data.worked.faded;
    expect(given).toEqual({ t: 726, c: 0.6 });
    expect(squash(prompt)).toBe("%0,60 karbonlu çelik 727 °C'nin hemen altına yavaşça soğutuldu. Perlitin payını ve sementitin toplam payını bul.");
    // Kâğıtta, 727 °C'nin uçlarıyla: iki payın da üstünde 0,60 − 0,022 durur.
    const byHand = { perlit: (0.6 - 0.022) / 0.738, sementit: (0.6 - 0.022) / 6.678 };
    expect(Object.values(byHand).map(share)).toEqual(['%78,3', '%8,7']);
    const solved = sim.solve({ ...given });
    expect(fields.map((field) => [field.id, field.label, squash(formatById(sim, solved, quantityOf(field)))])).toEqual([
      ['perlit', 'Perlitin payı', share(byHand.perlit)],
      ['sementit', 'Sementitin payı', share(byHand.sementit)],
    ]);
  });

  it('önce ayrılan faz perlite göre anlatılır: ferrit ya da sementit östenitin içinden, perlitten önce ayrılır', () => {
    // "Östenitten önce ayrılan" iki türlü okunur; doğal okuması (östenit ayrılmadan önce) yanlış fiziktir.
    const texts = [
      concept.body, ...[concept.data, concept.cards, concept.misconceptions].flatMap((entry) => stringsIn(entry)).map(({ text }) => text),
      ...readoutRows(shown, sim.solve({ ...shown }), false).map(({ label }) => label),
    ].map(squash);
    expect(texts.filter((text) => /östenitten önce/iu.test(text))).toEqual([]);
    const card = concept.cards.flashcards.find(({ id }) => id === 'f3')!;
    expect(squash(card.front)).toBe('Ötektoid altı ve ötektoid üstü çelikte, perlit oluşmadan önce östenitten hangi faz ayrılır?');
    // 728 °C'de perlit yoktur, önce ayrılan faz östenitin yanındadır; 726 °C'de aynı faz perliti sarar.
    const early = [0.4, 1.2].map((c) => {
      const phase = names({ c, t: 728 }).filter((name) => name !== 'östenit').join();
      expect([pearliteAt({ c, t: 728 }), structureAt({ c, t: 726 }).shell]).toEqual([0, phase]);
      return phase;
    });
    expect(squash(card.back)).toBe(`Ötektoid altında ${early[0]}, ötektoid üstünde ${early[1]}. Kalan östenit 727 °C'de perlite dönüşür.`);
  });

  it('ağırlıkça karbon yazımı bağlıdır: yüzde ile C arasına sıradan boşluk girmez', () => {
    // "C" ortak birim listesinde yoktur; bağı bu sayfanın yazarı kurar (U+202F).
    const texts = [concept.data, concept.cards].flatMap((entry) => stringsIn(entry)).map(({ text }) => text);
    expect(texts.filter((text) => /%\d+(?:,\d+)? C(?!\p{L})/u.test(text))).toEqual([]);
    expect(texts.filter((text) => /%\d+,\d+\u202fC(?!\p{L})/u.test(text))).toHaveLength(6);
  });
});
