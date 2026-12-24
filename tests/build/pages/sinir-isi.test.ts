import { describe, expect, it } from 'vitest';
import { readoutRows } from '@/components/sims/boundarywork/text';
import { processPath, solveBoundaryWork } from '@/lib/physics/boundarywork';
import { evaluateConditions } from '@/lib/sim/conditions';
import { getSim } from '@/lib/sim/registry';
import type { SimParams } from '@/lib/sim/types';
import { loadConcepts, stringsIn } from '../support/content';
import { comma, conceptOf, gridOf, squash } from '../support/page';

/**
 * Sınır İşi sayfasına özgü iddialar: kapı, çekirdek cümleleri, görevler, hazır ayarlar, quiz ve çözümlü örnek,
 * ulaşılabilen bütün durumların modeline karşı. Ortak kurallar `content.test.ts`tedir.
 */
const concept = loadConcepts().find((entry) => entry.data.canonical_id === 'me.thermodynamics.first-law.boundary-work')!;
const config = concept.data.sim!;
const sim = getSim(config.component);
const sentencesOf = (text: string) => squash(text.replaceAll('**', '')).split(/(?<=[.!?])\s+(?=[\p{Lu}%0-9])/u).filter(Boolean);
const numbers = (text: string, unit: string) => [...squash(text).matchAll(new RegExp(`(\\d+(?:,\\d+)?) ${unit}(?!\\p{L})`, 'gu'))].map((match) => Number(match[1]!.replace(',', '.')));

type State = { f: number; v2: number; p1: number };
type Solved = State & Record<'v1' | 'p2' | 'w' | 'wTop' | 'wIso' | 'wNet', number>;
const controls = new Set([...config.primary, ...config.secondary]);
const defaults = sim.normalize(config.defaults) as State;
const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, defaults) as State;
const grid = (id: string): number[] => (controls.has(id) ? gridOf(sim.range(id, defaults)) : [Number(defaults[id as keyof State])]);
const states: State[] = grid('f').flatMap((f) => grid('v2').flatMap((v2) => grid('p1').map((p1) => ({ f, v2, p1 }))));
const solve = (params: SimParams) => sim.solve(params) as unknown as Solved;
const row = (params: SimParams, id: string) => squash(readoutRows(sim.solve(params), false).find((entry) => entry.id === id)!.value);
const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;

/** Ürünün fiziğinden bağımsız ikinci yol: basamaklı P(V)'nin altındaki iki dikdörtgen. */
const areaUnder = ({ f, v2, p1 }: State) => {
  const drop = 0.1 + (f / 100) * (v2 - 0.1);
  return p1 * (drop - 0.1) + ((p1 * 0.1) / v2) * (v2 - drop);
};

type Challenge = (typeof config.challenges)[number];
const [little, high] = config.challenges as [Challenge, Challenge];
const holds = (params: SimParams, challenge: Challenge) => evaluateConditions(challenge.conditions, { ...params, ...sim.solve(params) });

const body = concept.body
  .trim()
  .split(/\n\s*\n/u)
  .map((paragraph) => paragraph.replace(/<Canli id="(\w+)" \/>/gu, '{$1}'));

describe('Sınır İşi', () => {
  it('çekirdek süresi en çok 420 s', () => {
    expect(concept.time.core.seconds).toBeLessThanOrEqual(420);
  });

  it('kapının tek doğru seçeneği modelden: aynı iki uç, açılış ve gösteri sonu iki silindirdir', () => {
    const { prompt, options } = concept.data.predict;
    // Sorunun iki ucu iki durumda da aynıdır; durumlar yalnızca yolda ayrılır.
    for (const state of [defaults, shown]) {
      const { p1, v1, p2, v2 } = solve(state);
      expect(numbers(prompt, 'kPa')).toEqual([p1, Math.round(p2)]);
      expect(numbers(prompt, 'm³')).toEqual([v1, v2]);
    }
    // Birincisi önce genişler (yol önce sağa), ikincisi önce soğur (yol önce aşağı).
    expect(squash(prompt)).toMatch(/Birincisi önce sabit basınçta genişliyor.*İkincisi önce sabit hacimde soğuyor/u);
    const firstMove = ({ f, v2, p1 }: State) => {
      const [a, b, c] = processPath({ f: f / 100, v2, p1 });
      return b[0] > a[0] ? 'genişler' : c[1] < b[1] ? 'soğur' : 'yok';
    };
    expect([firstMove(defaults), firstMove(shown)]).toEqual(['genişler', 'soğur']);
    const [first, second] = [solve(defaults).w, solve(shown).w];
    const says: Record<string, boolean> = { 'once-genisleyen': first > second + 1e-9, 'once-soguyan': second > first + 1e-9, esit: near(first, second) };
    expect(options.map(({ id, label }) => [id, label])).toEqual([
      ['once-genisleyen', 'Önce genişleyen silindir'], ['once-soguyan', 'Önce soğuyan silindir'], ['esit', 'İkisi eşit iş yapar'],
    ]);
    expect(options.filter((option) => option.correct).map(({ id }) => id)).toEqual(Object.keys(says).filter((id) => says[id]));
    // Her açıklama 300 kPa'yı 60 kJ'ye, 100 kPa'yı 20 kJ'ye bağlar.
    for (const { feedback } of options) {
      const pairs = numbers(feedback, 'kPa').map((p, i) => [p, numbers(feedback, 'kJ')[i]]);
      expect(pairs.sort((a, b) => b[0]! - a[0]!)).toEqual([[300, Math.round(first)], [100, Math.round(second)]]);
    }
  });

  it('kilitli kapının altındaki metin cevabı vermez', () => {
    const locked = [...body, ...concept.data.formulas.map((entry) => entry.note ?? ''), ...concept.cards.sticky.map((entry) => entry.text), concept.cards.selfExplainPrompt].map(squash);
    for (const text of locked) expect(text).not.toMatch(/yola bağlı|yol fonksiyonu|eşit|farklı|aynı (?:iki|durum|uç)|önce (?:genişle|soğu)|daha (?:çok|az)|yüksek tut|60 kJ|20 kJ/iu);
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['p1', 'p2', 'f']);
    const gate = new Set(concept.data.predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : [])));
    expect([...gate]).toEqual(['same-ends-same-work']);
    expect(gate.has(concept.data.misconceptions[0]!.id)).toBe(false);
    for (const entry of concept.misconceptions) for (const { text } of stringsIn(entry.data)) expect(text).not.toMatch(/önce (?:genişle|soğu)|yüksek basınç|60\s?kJ|20\s?kJ/iu);
  });

  it('çekirdeğin her cümlesi, kapının açıklamaları ve görev cümleleri ulaşılabilen her durumda doğrudur', () => {
    type Check = (q: Solved) => boolean;
    const sabit: Check = () => true;
    const area: Check = (q) => near(q.w, areaUnder(q));
    const sign: Check = (q) => q.v2 > q.v1 && q.w > 0;
    // Aynı iki uç arasında payı değiştirmek işi değiştirir, uçları değiştirmez.
    const path: Check = (q) => solve({ ...q, f: 100 }).w > solve({ ...q, f: 0 }).w + 1 && near(solve({ ...q, f: 0 }).p2, solve({ ...q, f: 100 }).p2);
    // Hacim artışı sıfıra giderken iş de sıfıra gider; basınç düşerken geçen parçada hacim değişmez.
    const zero: Check = (q) => {
      const [, top, bottom] = processPath({ ...q, f: q.f / 100 });
      return solveBoundaryWork({ p1: q.p1, v2: 0.1 + 1e-9, f: q.f / 100 }).w < 1e-5 && top[0] === bottom[0];
    };
    const loop: Check = (q) => near(q.wNet, (1 - q.f / 100) * (q.p1 - q.p2) * (q.v2 - q.v1)) && near(q.wNet, areaUnder({ ...q, f: 100 }) - areaUnder(q));
    const tile: Check = () => near(100 * 0.1, 10);
    const gate: Check = () => near(solve(defaults).w, 60) && near(solve(shown).w, 20) && defaults.p1 === 300 && near(solve(shown).p2, 100);
    const table: ReadonlyArray<[string, Check]> = [
      ['Isınan gaz pistonu iter, piston da bir yükü kaldırır.', sabit],
      ['Gazın başlangıçtaki ve sondaki basıncını ve hacmini bilen biri, yapılan işi hesaplayabilir mi?', sabit],
      ["İki silindirde aynı gaz, 300 kPa ve 0,1 m³'ten yavaşça 100 kPa ve 0,3 m³'e gidiyor.", gate],
      ['Birincisi önce sabit basınçta genişliyor, sonra sabit hacimde soğuyor.', sabit],
      ['İkincisi önce sabit hacimde soğuyor, sonra sabit basınçta genişliyor.', sabit],
      ['Hangisi pistona daha çok iş yapar?', sabit],
      ['İş yola bağlıdır.', path],
      ["Bu gaz genişlerken 300 kPa'da kalır: 60 kJ.", gate],
      ['Öbürü aynı hacmi 100 kPa ile kazanır: 20 kJ.', gate],
      ["Soğuyunca basıncı 100 kPa'ya düşer, pistonu bununla iter: 20 kJ.", gate],
      ['Öbürü 300 kPa ile iter: 60 kJ.', gate],
      ['Uçlar aynı, yollar değil: iş yola bağlıdır.', path],
      ['Birincisi 300 kPa ile iter: 60 kJ.', gate],
      ['İkincisi 100 kPa ile iter: 20 kJ.', gate],
      ['Gaz pistonu iterken sınır işi yapar: enerji, gazın pistona değen sınırından dışarı geçer.', sign],
      ['Piston biraz ilerleyince iş, gazın basıncı ile hacmindeki artışın çarpımıdır.', area],
      ['Genişleme boyunca bu işlerin toplamı, P-V diyagramında gazın geçtiği yolun altında kalan alandır.', area],
      ['İki çivi başlangıç ve bitiş durumudur: şu an {p1} ve {p2}.', (q) => near(q.p1 * q.v1, q.p2 * q.v2) && q.p2 < q.p1],
      ['Yüksek basınçta genişleme payı ({f}) yalnızca aradaki yolu değiştirir.', path],
      ["Alanı 10 kJ'lik karolarla say.", tile],
      ['Hacim değişmiyorsa yol dikey bir çizgidir ve altında alan yoktur.', zero],
      ['Basınç ne olursa olsun sınır işi sıfırdır.', zero],
      ['Genişleyen gaz iş yapar: W artıdır.', sign],
      ['Sıkışan gaza iş yapılır: W eksidir.', sabit],
      ['Gaz başladığı duruma başka bir yoldan dönerse net iş, iki yolun arasında kalan alandır; motorlar bununla çalışır.', loop],
      ['İş gazın içinde durmaz.', sabit],
      ['Gazın basıncı, hacmi, sıcaklığı ve iç enerjisi vardır; iş yalnızca sınırdan geçerken görünür.', sabit],
      ['W iş (kJ), P gazın mutlak basıncı (kPa), V hacmidir (m³).', area],
      ['Süreç yavaştır: basınç gazın her yerinde aynıdır.', sabit],
      ['Sınır işi, P-V diyagramında gazın geçtiği yolun altında kalan alandır.', area],
      ['Hacim değişmiyorsa sınır işi sıfırdır; basıncın yüksek olması bunu değiştirmez.', zero],
      ["100 kPa'da 0,1 m³ genişleyen gaz 10 kJ iş yapar: bir karo.", tile],
      ['Genişleyen gaz iş yapar, sıkışan gaza iş yapılır.', sign],
      ['Çevrimin net işi, içinde kalan alandır.', loop],
      ['Kilitli pistona basan gaz neden sınır işi yapmaz?', zero],
      ['Alanı kullanarak kendi kelimelerinle yaz.', sabit],
      ["Gazı yalnızca 0,20 m³'e dek genişleterek en az 50 kJ iş al.", sabit],
      ['V₂ = 0,20 m³, W ≥ 50 kJ', sabit],
      ["0,10'dan 0,20 m³'e tek bir karo sütunu sığar.", tile],
      ['50 kJ için kaç karo üst üste gelmeli, basınç kaçta kalmalı?', () => near(solve({ f: 100, v2: 0.2, p1: 500 }).w, 50)],
      ['Hacim az arttı; işi, genişlemenin büyük bölümünde yüksek kalan basınç verdi.', (q) => !holds(q, little) || (q.f >= 70 && q.p1 >= 500 && q.v2 === 0.2)],
      ["Başlangıç basıncı 600 kPa iken işi en çok 30 kJ'de tut.", sabit],
      ['P₁ = 600 kPa, W ≤ 30 kJ', sabit],
      [
        'Karoları azaltmanın iki yolu var: basıncı genişlemeden önce düşürmek ya da pistonu az ilerletmek.',
        (q) => (q.f === 0 || solve({ ...q, f: q.f - 5 }).w < q.w) && (q.v2 === 0.15 || solve({ ...q, v2: q.v2 - 0.01 }).w < q.w),
      ],
      ["Başlangıç basıncı yüksek, iş az: gaz 600 kPa'dayken en çok 0,05 m³ genişledi.", (q) => !holds(q, high) || (q.p1 === 600 && (q.f / 100) * (q.v2 - q.v1) < 0.055)],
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
    expect(states).toHaveLength(21 * 16 * 9);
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
    const work = (state: State) => Number(/[\d,]+/u.exec(row(state, 'w'))![0].replace(',', '.'));
    const mismatched = states.filter((state) => holds(state, little) !== (state.v2 === 0.2 && work(state) >= 50) || holds(state, high) !== (state.p1 === 600 && work(state) <= 30));
    expect(mismatched).toEqual([]);
    // Bitiş hacmi 0,20 m³ iken 600 ve 550 kPa'nın, 600 kPa iken (gösteri sonunun payıyla) bitiş hacminin çözümleri.
    expect(grid('f').filter((f) => holds({ f, v2: 0.2, p1: 600 }, little))).toEqual([70, 75, 80, 85, 90, 95, 100]);
    expect(grid('f').filter((f) => holds({ f, v2: 0.2, p1: 550 }, little))).toEqual([85, 90, 95, 100]);
    expect(grid('v2').filter((v2) => holds({ ...shown, p1: 600, v2 }, high))).toEqual([0.15, 0.16, 0.17, 0.18, 0.19, 0.2]);
    for (const start of [defaults, shown])
      for (const challenge of config.challenges) {
        expect(holds(start, challenge)).toBe(false);
        for (const id of controls) for (const value of grid(id)) expect(holds(sim.normalize({ [id]: value }, start), challenge), `${challenge.id} ${id} ${value}`).toBe(false);
      }
    const texts: Record<string, (w: string, s: Solved) => string> = {
      'once-genisle': (w, s) => `${s.p1} kPa'da ${comma(s.v2, 2)} m³'e genişler, sonra ${Math.round(s.p2)} kPa'ya soğur: ${w} kJ.`,
      'once-sogut': (w, s) => `Önce ${Math.round(s.p2)} kPa'ya soğur, sonra ${comma(s.v2, 2)} m³'e genişler: ${w} kJ.`,
      'kisa-kurs': (w, s) => `${s.p1} kPa'dan ${comma(s.v2, 2)} m³'e genişler; genişlemenin yarısı yüksek basınçtadır: ${w} kJ.`,
    };
    expect(config.presets.map(({ id }) => id)).toEqual(Object.keys(texts));
    for (const preset of config.presets) {
      // Hazır ayar üç kontrolü de yazar: sonuç başlangıca bağlı değildir.
      expect(Object.keys(preset.values).sort()).toEqual([...controls].sort());
      const after = sim.normalize(preset.values, shown) as State;
      expect(after).toEqual(preset.values);
      for (const challenge of config.challenges) expect(holds(after, challenge), preset.id).toBe(false);
      expect(squash(preset.description!)).toBe(texts[preset.id]!(areaUnder(after).toFixed(0), solve(after)));
    }
    // Adların söylediği: ilki en üst, ikincisi en alt yoldur; "yarısı" paydır.
    expect(config.presets.map(({ values }) => values.f)).toEqual([100, 0, 50]);
  });

  it('quizin sayıları ve yön sözcükleri elle hesapla tutar; doğru seçenek uzunluğuyla ve gövdeden seçilmez', () => {
    const quiz = concept.cards.quiz.map((item) => {
      if (item.type !== 'choice') throw new Error(`${item.id} seçmeli olmalı`);
      return { ...item, labels: item.options.map((option) => squash(option.label)), right: squash(item.options.find((option) => option.id === item.correct)!.label), why: squash(item.explanation) };
    });
    const [q1, q2, q3] = quiz as [(typeof quiz)[0], (typeof quiz)[0], (typeof quiz)[0]];
    // Birinci madde: kilitli piston 0, ötekinin işi basınç × hacim artışı.
    expect([numbers(q1.prompt, 'kPa'), numbers(q1.prompt, 'm³')]).toEqual([[500, 100], [0.2, 0.3]]);
    expect(squash(q1.prompt)).toMatch(/A silindirinde gaz 500 kPa'da, piston kilitli\. B silindirinde/u);
    expect(q1.labels[0]).toBe("A: basıncı B'ninkinin beş katı");
    expect(q1.right).toBe('B: yalnızca onun pistonu ilerliyor');
    expect(q1.why).toBe(`A'nın hacmi değişmez, işi 0 kJ'dir. B'nin işi 100 kPa × 0,1 m³ = ${Math.round(100 * (0.3 - 0.2))} kJ'dir; sıcaklık hesaba girmez.`);
    // İkinci madde: iki yolun farkı; seçenekler sıfır, fark ve toplam.
    const [hot, cold] = numbers(q2.prompt, 'kPa') as [number, number];
    const [from, to] = numbers(q2.prompt, 'm³') as [number, number];
    const [out, back] = [Math.round(hot * (to - from)), Math.round(cold * (to - from))];
    expect(squash(q2.prompt)).toMatch(/genişliyor.*sabit hacimde 100 kPa'ya iniyor.*sıkışıyor.*sabit hacimde ısınıp başladığı duruma dönüyor/u);
    expect(q2.labels).toEqual(['0 kJ', `${out - back} kJ`, `${out + back} kJ`]);
    expect(q2.right).toBe(`${out - back} kJ`);
    expect(q2.why).toBe(`Giderken ${hot} kPa × 0,3 m³ = ${out} kJ yapar, dönerken ${cold} kPa × 0,3 m³ = ${back} kJ alır; net iş ${out - back} kJ'dir. Başa dönmek işi sıfırlamaz.`);
    // Üçüncü madde: iş sınırdan dışarı geçer, gazda kalan iç enerjidir.
    expect(q3.right).toBe('Yükte ve itilen havada: dışarı geçti');
    expect(q3.why).toMatch(/sınırdan geçen enerjidir: yükü yükseltti ve havayı itti\. Gazda kalan, iş değil iç enerjidir\.$/u);
    for (const item of quiz) {
      const longest = Math.max(...item.labels.filter((label) => label !== item.right).map((label) => label.length));
      expect(item.right.length, item.id).toBeLessThanOrEqual(longest + 2);
      for (const text of [...body, ...concept.cards.sticky.map((entry) => entry.text)]) expect(squash(text)).not.toContain(item.right);
    }
    expect(new Set(quiz.map((item) => item.correct)).size).toBe(quiz.length);
    expect(quiz.map((item) => item.misconception?.id).sort()).toEqual(concept.data.misconceptions.map((entry) => entry.id).sort());
  });

  it('çözümlü örnek, "Sıra sende" ve varsayımların sayıları elle hesapla tutar', () => {
    const { worked, assumptions } = concept.data;
    const [p1] = numbers(worked.intro, 'kPa') as [number];
    const [from, to] = numbers(worked.intro, 'm³') as [number, number];
    expect([p1, from, to]).toEqual([450, 0.1, 0.25]);
    const steps = worked.steps.map((step) => squash(step.text));
    const [end, dv, heat] = [(p1 * from) / to, to - from, p1 * from * Math.log(to / from)];
    expect(steps[0]).toBe(`450 kPa × 0,10 m³ / 0,25 m³ = ${Math.round(end)} kPa`);
    expect(steps[1]).toBe(`En üst yolun işi 450 kPa × ${comma(dv, 2)} m³ = ${comma(p1 * dv, 1)} kJ, en alt yolun işi ${Math.round(end)} kPa × ${comma(dv, 2)} m³ = ${Math.round(end * dv)} kJ. Cevap ikisinin arasında olmalı.`);
    expect(steps[2]).toBe(`450 kPa × 0,10 m³ = ${Math.round(p1 * from)} kJ ve ln(2,5) = ${comma(Math.log(to / from), 4)}; W = 45 kJ × ${comma(Math.log(to / from), 4)} = ${comma(heat, 1)} kJ`);
    expect(steps[3]).toMatch(new RegExp(`\\(ΔU = 0\\)\\. Aldığı ısı, yaptığı iş kadardır: ${comma(heat, 1)} kJ\\.$`, 'u'));
    expect(p1 * dv > heat && heat > end * dv).toBe(true);
    // Elle çarpılan yuvarlanmış logaritma da aynı sonucu verir.
    expect(comma(45 * 0.9163, 1)).toBe(comma(heat, 1));

    const given = worked.faded.given as unknown as Pick<State, 'p1' | 'v2'>;
    expect([numbers(worked.faded.prompt, 'kPa'), numbers(worked.faded.prompt, 'm³')]).toEqual([[given.p1], [0.1, given.v2]]);
    expect(worked.faded.fields.map(({ quantity }) => solve(given)[quantity as keyof Solved])).toEqual([expect.closeTo(200, 9), expect.closeTo(60 * Math.log(3), 9)]);
    expect(worked.faded.fields[1]!.hint).toContain(`ln(3) = ${comma(Math.log(3), 3)}`.replace(' = ', '\u00a0=\u00a0'));

    // Sıcaklık yolda PV ile orantılıdır: üçte bir ve üç kat, ızgaranın uçlarıdır.
    const ratios = states.flatMap(({ f, v2, p1: start }) => processPath({ f: f / 100, v2, p1: start }).map(([v, p]) => (p * v) / (start * 0.1)));
    expect([Math.min(...ratios), Math.max(...ratios)]).toEqual([expect.closeTo(1 / 3, 9), expect.closeTo(3, 9)]);
    expect(assumptions.join(' ')).toMatch(/üçte birine inebilir ya da üç katına çıkabilir/u);
  });

  it('türetim yolu hacmin işlevi diye anlatmaz: ulaşılabilen her yolda basınç, hacim dururken düşer', () => {
    // Yavaş süreçte her AN tek bir basınç vardır, her HACİMDE değil: gösteri sonunda hacim 0,10 m³'te dururken basınç 300 kPa'dan 100 kPa'ya iner.
    const drops = ({ f, v2, p1 }: State) => {
      const [, top, bottom] = processPath({ f: f / 100, v2, p1 });
      return top[0] === bottom[0] && top[1] > bottom[1] + 1;
    };
    expect(states.filter((state) => !drops(state))).toEqual([]);
    expect(processPath({ ...shown, f: 0 }).filter(([v]) => v === 0.1).map(([, p]) => Math.round(p))).toEqual([300, 300, 100]);
    const step = concept.data.derivation.find(({ title }) => title === 'Küçük işlerin toplamı')!;
    expect(squash(step.text!)).toBe('Süreç yavaşsa gazın her an tek bir basıncı vardır. Yol, gazın geçtiği durumları birleştiren çizgidir; toplam, onun altındaki alandır.');
  });

  it('motor kartı, bağlandığı sayfayla çelişmez: basıncı yükselten yanma benzinli motorundur', () => {
    const card = concept.data.applications.find(({ id }) => id === 'motor')!;
    expect(card.see).toBe('me.thermodynamics.power-cycles.otto-diesel-cycles');
    // O sayfada dizel motorun ideali ısıyı sabit basınçta alır: orada yanma basıncı yükseltmez.
    expect(squash(conceptOf(card.see!).body)).toContain('**Diesel** sabit basınçta alır');
    expect(squash(card.description)).toMatch(/^Benzinli motorda yanma, basıncı yükseltir;/u);
  });
});
