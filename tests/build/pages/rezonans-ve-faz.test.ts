import { describe, expect, it } from 'vitest';
import { readoutRows } from '@/components/sims/resonance/text';
import { amplitudePeak, amplitudeRatio, phaseAngle } from '@/lib/physics/resonance';
import { evaluateConditions } from '@/lib/sim/conditions';
import { getSim } from '@/lib/sim/registry';
import type { SimParams } from '@/lib/sim/types';
import { loadConcepts, stringsIn } from '../support/content';

/**
 * Rezonans ve Faz sayfasına özgü iddialar: çekirdek cümleleri, görevler, hazır ayarlar, quiz ve çözümlü
 * örnek, ulaşılabilen 1311 durumun modeline karşı. Bütün sayfaların ortak kuralları `content.test.ts`tedir.
 */
const concept = loadConcepts().find((entry) => entry.data.canonical_id === 'me.vibrations.forced.resonance-and-phase')!;
const config = concept.data.sim!;
const sim = getSim(config.component);
const squash = (text: string) => text.replace(/\s+/g, ' ').trim();
const comma = (value: number, digits: number) => value.toFixed(digits).replace('.', ',');
const number = (text: string) => Number(text.replace(',', '.'));
const sentencesOf = (text: string) => squash(text).split(/(?<=[.!?])\s+(?=[\p{Lu}“ωr])/u).filter(Boolean);

const controls = new Set([...config.primary, ...config.secondary]);
const defaults = sim.normalize(config.defaults);
const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, defaults);
const grid = (id: string): number[] => {
  if (!controls.has(id)) return [Number(defaults[id])];
  const { min, max, step } = sim.range(id, defaults);
  return Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => Math.round((min + i * step) * 1e6) / 1e6);
};
type State = { r: number; zeta: number };
const states: State[] = grid('zeta').flatMap((zeta) => grid('r').map((r) => ({ r, zeta })));
const M = (r: number, zeta: number) => amplitudeRatio({ r, zeta });
const PHI = (r: number, zeta: number) => (phaseAngle({ r, zeta }) * 180) / Math.PI;
const row = (params: SimParams, id: string) => squash(readoutRows(sim.solve(params), false).find((entry) => entry.id === id)!.value);

type Challenge = (typeof config.challenges)[number];
const [grow, shrink] = config.challenges as [Challenge, Challenge];
const holds = (params: SimParams, challenge: Challenge) => evaluateConditions(challenge.conditions, { ...params, ...sim.solve(params) });

const body = concept.body
  .trim()
  .split(/\n\s*\n/u)
  .map((paragraph) => paragraph.replace(/<Canli id="(\w+)" \/>/gu, '{$1}').replaceAll('**', ''));

describe('Rezonans ve Faz', () => {
  it('çekirdek süresi en çok 420 s', () => {
    expect(concept.time.core.seconds).toBeLessThanOrEqual(420);
  });

  it('çekirdeğin her cümlesi ulaşılabilen her durumda doğrudur; tabloda olmayan cümle yoktur', () => {
    expect(states).toHaveLength(69 * 19);
    type Check = (s: State) => boolean;
    const always: Check = () => true;
    // m = 1, k = 1, X = 1 iken yayın kuvveti 1, ataletinki r²: r = 1'de birbirini götürür.
    const balance: Check = ({ r }) => (r < 1 ? 1 > r * r : r > 1 ? r * r > 1 : 1 - r * r === 0);
    const damperOnly: Check = ({ zeta }) => Math.abs(M(1, zeta) * 2 * zeta - 1) < 1e-12;
    const live: Check = (s) => row(s, 'resonant') === comma(M(1, s.zeta), 2);
    const next = (r: number) => Math.round((r + 0.05) * 100) / 100;
    const phaseGrows: Check = ({ r, zeta }) => PHI(next(r), zeta) > PHI(r, zeta) && Math.abs(PHI(1, zeta) - 90) < 1e-9;
    const peakLeft: Check = ({ zeta }) => {
      const peak = amplitudePeak(zeta);
      return peak === null || (peak.r < 1 && (zeta > 0.1 || 1 - peak.r < 0.02));
    };
    const peakFalls: Check = ({ zeta }) => {
      const [a, b] = [amplitudePeak(zeta), amplitudePeak(zeta + 0.05)];
      return a === null ? zeta > 0.7 : b === null ? zeta < 0.71 && zeta + 0.05 > 0.707 : b.r < a.r && b.ratio < a.ratio;
    };
    const gate: Check = () => row(shown, 'ratio') === '0,12' && row(shown, 'phase') === '176°';
    // Üç kat frekans, her sönümde: genlik açılıştakinden küçük, faz 90°'nin üstünde.
    const past: Check = ({ zeta }) => M(3, zeta) < M(0.5, zeta) && PHI(3, zeta) > 90;
    const table: ReadonlyArray<[string, Check]> = [
      ['Bir salıncağı kendi temposunda itersen hafif itişlerle bile yükselir.', always],
      ['Peki itişler bu tempodan çok daha sık gelirse salıncak ne yapar?', always],
      ['Yay ve sönümleyici üstündeki bir kütleyi, büyüklüğü sabit ama yönü sürekli değişen bir kuvvetle yukarı aşağı zorluyorsun.', always],
      ['Kuvvetin frekansını doğal frekansın üç katına çıkarıyorsun.', () => shown.r === 3],
      ['Kütle nasıl hareket eder?', always],
      ["Kuvvet, kütle çok yol alamadan yön değiştirir: genlik oranı 0,12'ye iner.", (s) => gate(s) && past(s)],
      ['Faz açısı 176° olduğundan kuvvet yukarıyken kütle aşağıdadır.', gate],
      ["Genlik oranı 0,12'ye iner ve faz açısı 176° olur: kuvvet yukarıyken kütle aşağıdadır.", gate],
      ["Genlik oranı 0,12'ye iner, ama kütle kuvveti izlemez: faz açısı 176°'dir, kuvvet yukarıyken kütle aşağıdadır.", gate],
      ['Zorlama başlayınca kütle önce düzensiz sallanır.', always],
      ['Bu geçici hareketi sönüm yok eder; geriye kuvvetin frekansında, genliği sabit bir titreşim kalır.', ({ zeta }) => zeta > 0],
      ['Buna kalıcı rejim denir.', always],
      ['Buradaki okumalar kalıcı rejimindir.', always],
      ['Kütleye üç etki karşı koyar: yayın kuvveti, kütlenin ataleti ve sönümleyicinin kuvveti.', always],
      ['Yay ile atalet zıttır.', always],
      ["Hangisinin ağır bastığını kuvvetin frekansının doğal frekansa oranı söyler (r, şu an {r}): oran 1'in altındaysa yay, üstündeyse atalet ağır basar.", balance],
      ["r = 1'de ikisi birbirini götürür; kuvveti yalnızca sönümleyici dengeler.", (s) => balance({ ...s, r: 1 }) && damperOnly(s)],
      ['Bu yüzden orada genliği sönüm belirler: şu anki sönümle genlik oranı {resonantRatio}.', (s) => damperOnly(s) && live(s)],
      ['Kütle kuvvetin gerisinden gelir.', ({ r, zeta }) => PHI(r, zeta) > 0 && PHI(r, zeta) < 180],
      ['Bu gecikmenin açı olarak karşılığı faz açısıdır (φ): bir tam tur 360° sayılır.', always],
      ["Frekans arttıkça φ büyür ve r = 1'de her sönümde 90° olur.", phaseGrows],
      ['Bu sayfada “rezonans” r = 1 demektir.', always],
      ['Genlik eğrisinin tepesi ise bunun solundadır; hafif sönümde fark çok küçüktür.', peakLeft],
      ["Sönüm büyüdükçe tepe alçalır ve sola kayar; sönüm oranı yaklaşık 0,71'i geçince tepe kalmaz.", peakFalls],
      ['X titreşimin genliği, F₀/k durgun yer değiştirmedir: aynı büyüklükte, yönü değişmeyen bir kuvvetin yayı ne kadar sıkıştıracağı.', always],
      ['ω kuvvetin, ωₙ sistemin doğal açısal frekansıdır; ζ sönüm oranıdır.', always],
      ["r = 1'de yay kuvveti ile kütlenin ataleti birbirini götürür; kuvveti yalnızca sönümleyici dengeler.", damperOnly],
      ["r = 1'de M = 1/(2ζ): ζ = 0,1 iken 5, ζ = 0,05 iken 10.", (s) => damperOnly(s) && Math.abs(M(1, 0.1) - 5) < 1e-9 && Math.abs(M(1, 0.05) - 10) < 1e-9],
      ['Sönüm varken genlik sonsuz olmaz.', ({ r, zeta }) => Number.isFinite(M(r, zeta))],
      ["Faz açısı frekansla büyür; r = 1'de sönüm ne olursa olsun 90°, yani çeyrek turdur.", phaseGrows],
      ['Doğal frekansta genliği neden yalnızca sönüm sınırlar?', damperOnly],
      ['Kendi kelimelerinle yaz.', always],
      ['Genlik oranını en az 3,00 yap.', always],
      ['M ≥ 3,00', always],
      // Sönümü sabit tutup r'yi 1'e, r'yi sabit tutup sönümü küçüğe götürmek genliği büyütür (r = 0,85-1,10).
      ["Frekans oranını 1'e yaklaştır, sönümü küçük tut.", (s) => !holds(s, grow) || (Math.abs(s.r - 1) < 0.16 && s.zeta < 0.17)],
      ['Aynı kuvvet, durgun yer değiştirmenin en az üç katı genlik üretti.', (s) => !holds(s, grow) || M(s.r, s.zeta) > 2.995],
      ['Bunun için hem doğal frekansa yakınlık hem hafif sönüm gerekir.', (s) => !holds(s, grow) || (Math.abs(s.r - 1) < 0.16 && s.zeta < 0.17)],
      ['Frekans oranı 1,00 iken genlik oranını en çok 1,25 yap.', always],
      ['r = 1,00 ve M ≤ 1,25', always],
      ["r = 1'de kuvveti ne dengeliyor?", damperOnly],
      ['Onu büyüt.', ({ zeta }) => M(1, zeta + 0.05) < M(1, zeta)],
      ["Genliği sönüm küçülttü; faz açısı 90°'de kaldı.", (s) => !holds(s, shrink) || (row(s, 'phase') === '90°' && s.zeta >= 0.4)],
      ['Doğal frekansta genlik sönüme bağlıdır, gecikme değildir.', (s) => M(1, s.zeta + 0.05) < M(1, s.zeta) && phaseGrows(s)],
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
    for (const state of states) for (const [sentence, check] of checks) if (!check(state)) wrong.push(`${JSON.stringify(state)}: ${sentence}`);
    expect(wrong.slice(0, 10)).toEqual([]);
  });

  it('kapının tek doğru seçeneği gösteri sonundaki modelin söylediğidir', () => {
    const { r, zeta } = shown as State;
    expect({ r, zeta }).toEqual({ r: 3, zeta: 0.1 });
    expect(M(r, zeta)).toBeLessThan(1);
    expect(PHI(r, zeta)).toBeGreaterThan(150);
    const right = concept.data.predict.options.filter((option) => option.correct);
    expect(right.map(({ id, label }) => [id, label])).toEqual([['zit', 'Küçük genlikle, kuvvete zıt yönde']]);
  });

  it('kilitli kapının altındaki çekirdek kapının cevabını vermez', () => {
    const locked = [...body, ...concept.cards.sticky.map((entry) => entry.text), ...concept.data.formulas.map((formula) => formula.note ?? '')];
    for (const text of locked) expect(squash(text)).not.toMatch(/kuvvete zıt|ters yön|küçük genlik|genlik (?:düşer|azalır|küçülür)|aşağıda|180/iu);
    // Canlı değerler r ve 1/(2ζ); o anki M ve φ gösteri sonunda cevabın kendisi olurdu.
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['r', 'resonantRatio']);
    const gated = concept.data.predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : []));
    expect(gated).toEqual(['faster-forcing-bigger', 'response-in-phase']);
    expect(gated).not.toContain(concept.data.misconceptions[0]!.id);
    for (const entry of concept.misconceptions.filter(({ id }) => gated.includes(id))) {
      for (const { text } of stringsIn(entry.data)) expect(squash(text)).not.toMatch(/zıt|ters yön|küçük genlik/iu);
    }
  });

  it('görevler: açılıştan ve gösteri sonundan altı frekansla ve on üç sönümle; koşul tablonun yazdığıyla aynı', () => {
    const along = (id: 'r' | 'zeta', start: SimParams, challenge: Challenge) => grid(id).filter((value) => holds(sim.normalize({ [id]: value }, start), challenge));
    for (const start of [defaults, shown]) {
      expect(along('r', start, grow)).toEqual([0.85, 0.9, 0.95, 1, 1.05, 1.1]);
      expect(along('zeta', start, grow)).toEqual([]);
      expect([along('r', start, shrink), along('zeta', start, shrink)]).toEqual([[], []]);
      const atOne = sim.normalize({ r: 1 }, start);
      expect(holds(atOne, shrink)).toBe(false);
      expect(along('zeta', atOne, shrink)).toEqual(grid('zeta').filter((zeta) => zeta >= 0.4));
    }
    expect(states.filter((state) => holds(state, grow)).map(({ zeta }) => zeta).filter((zeta) => zeta > 0.15)).toEqual([]);
    const mismatched = states.filter(
      (state) =>
        holds(state, grow) !== number(row(state, 'ratio')) >= 3 ||
        holds(state, shrink) !== (state.r === 1 && number(row(state, 'ratio')) <= 1.25),
    );
    expect(mismatched).toEqual([]);
  });

  it('hiçbir hazır ayar hiçbir durumdan görev tamamlamaz', () => {
    expect(config.presets.map(({ id, values }) => [id, values])).toEqual([
      ['rezonans', { r: 1, zeta: 0.2 }],
      ['yavas', { r: 0.2, zeta: 0.2 }],
      ['tepesiz', { r: 0.5, zeta: 0.8 }],
    ]);
    for (const preset of config.presets) {
      const after = sim.normalize(preset.values, shown);
      for (const challenge of config.challenges) expect(holds(after, challenge), `${preset.id} ${challenge.id}`).toBe(false);
      // Açıklamanın bütün sayıları: r, ζ, M ve φ.
      const text = squash(preset.description!);
      expect(text).toMatch(new RegExp(`^r = ${String(after.r).replace('.', ',')}, ζ = ${String(after.zeta).replace('.', ',')}: genlik oranı ${row(after, 'ratio')}, faz açısı ${row(after, 'phase')}`));
      expect(/tepesi yok/.test(text)).toBe(row(after, 'peak') === 'tepe yok');
    }
  });

  it('quizin sayıları ve doğru seçenekleri modelden gelir; doğru seçenek tek başına en uzun değildir', () => {
    const quiz = concept.cards.quiz.map((item) => {
      if (item.type !== 'choice') throw new Error(`${item.id} seçmeli olmalı`);
      return { ...item, right: squash(item.options.find((option) => option.id === item.correct)!.label), why: squash(item.explanation), ask: squash(item.prompt) };
    });
    const [q1, q2, q3] = quiz as [(typeof quiz)[number], (typeof quiz)[number], (typeof quiz)[number]];
    const zeta = number(/Sönüm oranı (\d+,\d+)/u.exec(q1.ask)![1]!);
    expect(q1.right).toBe(`${comma(M(1, zeta), 1)} katı`);
    expect(q1.why).toContain(`1/(2ζ) = 1/(2 × ${comma(zeta, 2)}) = ${comma(M(1, zeta), 1)}.`);
    // q2: gecikme sönümden bağımsız olarak yalnızca r = 1'de çeyrek turdur.
    expect(q2.right).toBe('Gecikmenin çeyrek tur olduğu frekans');
    for (const s of states) expect(Math.abs(PHI(s.r, s.zeta) - 90) < 1e-9).toBe(s.r === 1);
    // q3: iki kattan dört kata, sönüm yok denecek kadar küçük.
    expect(q3.ask).toContain('doğal frekansın iki katından dört katına');
    expect(M(4, 1e-6) / M(2, 1e-6)).toBeCloseTo(1 / 5, 6);
    expect(q3.right).toBe('Yaklaşık beşte birine düşer');
    expect(q3.why).toContain(`r = 2'de 1/${Math.round(1 / M(2, 1e-6))}, r = 4'te 1/${Math.round(1 / M(4, 1e-6))}`);
    const core = [...body, ...concept.cards.sticky.map((entry) => entry.text)].map((text) => squash(text).toLocaleLowerCase('tr'));
    for (const item of quiz) {
      const longest = Math.max(...item.options.filter((option) => option.id !== item.correct).map((option) => [...option.label].length));
      expect([...item.right].length, item.id).toBeLessThanOrEqual(longest + 1);
      for (const text of core) expect(text, item.id).not.toContain(item.right.toLocaleLowerCase('tr'));
    }
    expect(quiz.map((item) => item.misconception?.id).sort()).toEqual(concept.data.misconceptions.map((entry) => entry.id).sort());
  });

  it('çözümlü örnek ve "Sıra sende" ipuçları elle yapılan hesapla tutar', () => {
    const [m, k, c, f, w] = [...squash(concept.data.worked.intro).matchAll(/\d+/gu)].map((match) => Number(match[0])) as [number, number, number, number, number];
    expect([m, k, c, f, w]).toEqual([2, 800, 8, 4, 18]);
    const natural = Math.sqrt(k / m);
    const zeta = c / (2 * Math.sqrt(k * m));
    const r = w / natural;
    const still = (1000 * f) / k;
    const steps = concept.data.worked.steps.map((step) => squash(step.text));
    expect(steps[0]).toBe(`ωₙ = √(${k}/${m}) = ${natural} rad/s; ζ = ${c}/(2 × √(${k} × ${m})) = ${c}/${2 * Math.sqrt(k * m)} = ${comma(zeta, 2)}`);
    expect(steps[1]).toContain(`r = ${w}/${natural} = ${comma(r, 2)};`);
    expect(steps[1]).toContain(`(1 − ${comma(r * r, 2)})² + (2 × ${comma(zeta, 2)} × ${comma(r, 2)})²`);
    expect(steps[1]).toContain(`√(${comma((1 - r * r) ** 2, 4)} + ${comma((2 * zeta * r) ** 2, 4)}) = ${comma(M(r, zeta), 2)}`);
    expect(steps[2]).toBe(`F₀/k = ${f} N / ${k} N/m = ${still} mm; X = ${comma(M(r, zeta), 2)} × ${still} mm = ${Math.round(M(r, zeta) * still)} mm`);
    expect(steps[3]).toContain(`tan φ = ${comma(2 * zeta * r, 2)}/${comma(1 - r * r, 2)} ve payda artı: φ = ${Math.round(PHI(r, zeta))}°.`);
    expect(Math.abs(PHI(r, zeta) / 360 - 1 / 8)).toBeLessThan(0.01);
    const { faded } = concept.data.worked;
    const given = faded.given as State;
    expect(squash(faded.prompt)).toContain(`Sönüm oranı ${comma(given.zeta, 2)} olan bir sistem, doğal frekansının ${comma(given.r, 1)} katı`);
    expect(squash(faded.fields[0]!.hint)).toBe(`1 − r² = −${comma(given.r ** 2 - 1, 2)} ve 2ζr = ${comma(2 * given.zeta * given.r, 2)}`);
    // Öğrencinin 180° eklemeyi unuttuğu cevap kabul edilmez.
    expect(PHI(given.r, given.zeta)).toBeGreaterThan(90);
  });
});
