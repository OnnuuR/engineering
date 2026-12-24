import { describe, expect, it } from 'vitest';
import { readoutRows } from '@/components/sims/splane/text';
import { overshoot, settlingTime } from '@/lib/physics/secondorder';
import { bareResponseAt, envelopeAt, responseAt, reversedStart, type PoleZero } from '@/lib/physics/splane';
import { evaluateConditions } from '@/lib/sim/conditions';
import { formatById } from '@/lib/sim/display';
import type { SimParams } from '@/lib/sim/types';
import { stringsIn } from '../support/content';
import { comma, conceptOf, gridOf, simOf, squash } from '../support/page';

/**
 * Kutuplar ve Sıfırlar sayfasına özgü iddialar: çekirdek cümleleri, kapı, görevler, hazır ayarlar, quiz, kartlar,
 * formüller ve çözümlü örnek, ulaşılabilen 8415 durumun modeline karşı. Ortak kurallar `content.test.ts`tedir.
 */
const concept = conceptOf('me.control.response.poles-and-zeros');
const config = concept.data.sim!;
const sim = simOf(concept);
type Solved = Record<'zero' | 'tau' | 'period' | 'settling' | 'dip' | 'final' | 'doubling', number> & { unstable: boolean };
const defaults = sim.normalize(config.defaults) as unknown as PoleZero;
const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, config.defaults) as unknown as PoleZero;
const controls = new Set([...config.primary, ...config.secondary]);
const grid = (id: keyof PoleZero) => (controls.has(id) ? gridOf(sim.range(id, config.defaults)).map((value) => value + 0) : [defaults[id]]);
const states: PoleZero[] = grid('sigma').flatMap((sigma) => grid('omega').flatMap((omega) => grid('inverse').map((inverse) => ({ sigma, omega, inverse }))));
const solve = (params: PoleZero | SimParams) => sim.solve({ ...params }) as unknown as Solved;
const at = (sigma: number, omega: number, inverse = 0): PoleZero => ({ sigma, omega, inverse });
const signed = (value: number, digits = 2) => comma(value, digits).replace('-', '−');

/** Kutup çiftinin elle hesabı: e^(σt)'nin ve sinüsün kendisinden */
const wave = ({ sigma, omega, inverse }: PoleZero, t: number) =>
  1 - Math.exp(sigma * t) * (Math.cos(omega * t) + ((inverse * (sigma ** 2 + omega ** 2) - sigma) / omega) * Math.sin(omega * t));

type Challenge = (typeof config.challenges)[number];
const [settle, reverse] = config.challenges as [Challenge, Challenge];
const holds = (p: PoleZero, challenge: Challenge) => evaluateConditions(challenge.conditions, { ...p, ...sim.solve({ ...p }) });
const row = (p: PoleZero, id: string) => squash(readoutRows(sim.solve({ ...p }), false).find((entry) => entry.id === id)!.value);

const sentencesOf = (text: string) => squash(text).split(/(?<=[.!?])\s+(?=[\p{Lu}\dωs×○])/u).filter(Boolean);
const body = concept.body.trim().split(/\n\s*\n/u).map((paragraph) => paragraph.replace(/<Canli id="(\w+)" \/>/gu, '{$1}').replaceAll('**', ''));

describe('Kutuplar ve Sıfırlar', () => {
  it('çekirdek süresi en çok 420 s', () => {
    expect(concept.time.core.seconds).toBeLessThanOrEqual(420);
  });

  it('çekirdeğin her cümlesi ulaşılabilen her durumda doğrudur; tabloda olmayan cümle yoktur', () => {
    expect(states).toHaveLength(15 * 11 * 51);
    type Check = (p: PoleZero, q: Solved) => boolean;
    const always: Check = () => true;
    const near = (a: number, b: number, tolerance = 1e-9) => Math.abs(a - b) <= tolerance;
    const stable = (p: PoleZero) => p.sigma < 0;
    const dip = reversedStart(shown)!;
    // Kapının hikâyesi: açılışta salınarak 1'e oturur, ilk hareketi yukarıdır; gösteri sonunda önce aşağı iner.
    const opening: Check = () => wave(defaults, 0) === 0 && wave(defaults, 0.05) > 0 && wave(defaults, 0.6) > 1.5 && wave(defaults, 1.6) < 1 && near(wave(defaults, 20), 1, 1e-6) && defaults.sigma < 0;
    const moved: Check = () => near(1 / defaults.inverse, -2) && near(1 / shown.inverse, 2) && defaults.sigma === shown.sigma && defaults.omega === shown.omega;
    const settled = [4.7, 4.8, 5.2, 6, 7].every((t) => Math.abs(wave(shown, t) - 1) < 0.02) && Math.abs(wave(shown, 4.6) - 1) > 0.02;
    const turned: Check = () => signed(wave(shown, dip.time)) === '−0,63' && wave(shown, 1.3) > 1 && settled && near(wave(shown, 20), 1, 1e-6);
    const timed: Check = (p, q) => turned(p, q) && comma(dip.time, 2) === '0,26';
    const sameEnd: Check = () => near(wave(defaults, 20), wave(shown, 20), 1e-6) && near(envelopeAt(defaults, 2) / envelopeAt(defaults, 1), envelopeAt(shown, 2) / envelopeAt(shown, 1));
    // Son değeri ×'ler değil kazanç tutar: K(s − z)/((s − σ)² + ωd²) s = 0'da −Kz/ωₙ² eder. K açılıştaki 5'te kalsaydı, ×'ler
    // yerindeyken ○ sağa geçince son değer 1'den −1'e giderdi.
    const endAt = (gain: number, p: PoleZero) => (-gain * (1 / p.inverse)) / (p.sigma ** 2 + p.omega ** 2);
    const held: Check = (p, q) => sameEnd(p, q) && moved(p, q) && near(endAt(5, defaults), 1) && near(endAt(5, shown), -1);
    const reshaped: Check = () => Math.abs(wave(defaults, 0.42) - wave(shown, 0.42)) > 2;
    // σ yalnızca zarfın üssündedir: solda daralır, sağda açılır, eksende sabittir; ne ωd'ye ne sıfıra bağlıdır.
    const factor = (p: PoleZero) => envelopeAt(p, 3) / envelopeAt(p, 2);
    const fate: Check = (p) => near(factor(p), Math.exp(p.sigma), 1e-9) && factor(p) < 1 === stable(p) && factor(p) > 1 === p.sigma > 0;
    const inside: Check = (p) => [0.2, 0.7, 1.9, 4.1].every((t) => Math.abs(responseAt(p, t) - 1) <= envelopeAt(p, t) + 1e-9) && fate(p, solve(shown));
    const shrinks: Check = (p, q) => !stable(p) || (near(envelopeAt(p, 1 + 1 / -p.sigma) / envelopeAt(p, 1), 0.3679, 1e-4) && near(q.tau, 1 / -p.sigma) && (p.sigma === -3 || 1 / (0.25 - p.sigma) < q.tau));
    const twice: Check = (p) => !stable(p) || near(Math.log(factor({ ...p, sigma: 2 * p.sigma })) / Math.log(factor(p)), 2, 1e-6);
    const settles: Check = (p) => (stable(p) ? near(responseAt(p, 80), 1, 1e-6) : Math.max(...[0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9].map((x) => Math.abs(responseAt(p, 30 + (2 * Math.PI * x) / p.omega) - 1))) > 0.9);
    const escapes: Check = (p) => p.sigma <= 0 || (envelopeAt(p, 30) > 1000 && settles(p, solve(shown)));
    const edge: Check = (p, q) => fate(p, q) && settles(p, q) && q.unstable === p.sigma >= 0;
    const denser: Check = (p, q) => near(q.period, (2 * Math.PI) / p.omega) && (p.omega === 4 || (2 * Math.PI) / (p.omega + 0.25) < q.period) && near(factor(p), factor({ ...p, omega: 4 }), 1e-9);
    const live = (id: 'tau' | 'period'): Check => (p, q) => Number.isNaN(q[id]) || squash(formatById(sim, sim.solve({ ...p }), id)) === `${comma(q[id], 2)} s`;
    // G'nin payı 1 − s/z, paydası (s − σ)² + ωd²; karmaşık sayılarla elle: s = σ + jωd, (jωd)² = −ωd²
    const roots: Check = (p, q) => (p.inverse === 0 ? Number.isNaN(q.zero) : near(1 - q.zero * p.inverse, 0)) && -p.omega * p.omega + p.omega ** 2 === 0;
    const none: Check = (p, q) => (p.inverse === 0) === (row(p, 'zero') === 'sıfır yok') && roots(p, q);
    const closeness: Check = (p, q) => none(p, q) && squash(formatById(sim, sim.solve({ ...p }), 'inverse')) === `${signed(p.inverse)} s` && (p.inverse === 0 || near(Math.abs(q.zero * p.inverse), 1));
    const distance: Check = (p) => near(p.sigma ** 2 + p.omega ** 2, Math.hypot(p.sigma, p.omega) ** 2);
    const quicker: Check = (p, q) => !holds(p, settle) || (q.tau < solve(defaults).tau && denser(p, q) && [1.5, 2.25, 3, 4].every((omega) => solve({ ...p, omega }).tau === q.tau));
    const upFirst: Check = () => [3, 3.25, 3.5, 3.75, 4].every((omega) => [defaults, shown].every((from) => solve({ ...from, omega }).settling > 3.5)) && [defaults, shown].every((from) => solve({ ...from, sigma: -2.5 }).settling < 2.05);
    const farther: Check = (p, q) => p.inverse <= 0 || p.inverse === 0.5 || (solve({ ...p, inverse: p.inverse + 0.02 }).dip > q.dip && (p.inverse > 0.02 || Math.max(...[0.2, 0.6, 1.2].map((t) => Math.abs(responseAt(p, t) - bareResponseAt(p, t)) / Math.max(1, envelopeAt(p, t)))) < 0.09));
    const magnitudes: Check = () => near(envelopeAt(at(-1, 3), 1) / envelopeAt(at(-1, 3), 0), 0.37, 0.003) && comma((2 * Math.PI) / 3, 1) === '2,1';
    const table: ReadonlyArray<[string, Check]> = [
      ['Kontrol mühendisi bir sistemin nasıl davranacağını, eğrisini hiç çizmeden, birkaç işaretli bir haritadan okur.', always],
      ['Peki haritadaki yer neyi söyler?', always],
      ['Bir sistemin haritasında × kutup, ○ sıfırdır.', always],
      ['Bir × düşey eksenin sağına geçerse cevap büyüyüp kaçar.', escapes],
      ["İki × da solda: basamak cevabı 0'dan çıkıyor, salınarak 1'e oturuyor.", opening],
      ["×'lere dokunmadan tek ○'yı −2'den +2 rad/s'ye, sağ yarıya taşıyorsun.", moved],
      ["Kazanç, kararlı sistem hep 1'e otursun diye ayarlı.", settles],
      ['Yeni cevap ne yapar?', always],
      ['Büyümeyi yalnızca × getirir; iki × da solda kaldı, salınım yine söner.', (p, q) => fate(p, q) && sameEnd(p, q)],
      ["Sağdaki ○ eğriyi önce aşağı, −0,63'e indirir; cevap sonra döner ve 4,7 s'de 1'e oturur.", turned],
      ["Eğri 0,26 s'de −0,63'e iner, sonra döner ve 4,7 s'de 1'e oturur.", timed],
      ['Bu ilk harekete ters başlangıç denir.', always],
      ["Sönüp sönmeyeceğini ×'ler söyler; ○ eğrinin biçimini değiştirir.", (p, q) => fate(p, q) && reshaped(p, q)],
      ["Son değeri kazanç, sönme hızını ×'ler korur.", held],
      ["Ama biçim değişir: eğri önce aşağı, −0,63'e iner, sonra 4,7 s'de 1'e oturur.", (p, q) => turned(p, q) && reshaped(p, q)],
      ["Doğrusal bir sistemin girişten çıkışa davranışını s'ye bağlı bir kesir özetler: transfer fonksiyonu.", always],
      ['Paydayı sıfır yapan s değerlerine kutup (×), payı sıfır yapanlara sıfır (○) denir.', roots],
      ["s'nin gerçek kısmını yatay, sanal kısmını düşey eksene koyan harita s düzlemidir.", always],
      ['Salınan sistemin kutupları çift gelir: biri gerçek eksenin üstünde, eşi altında.', roots],
      ["Kutbun yatay yeri σ'dır: düşey eksenin solunda eksi, sağında artı.", always],
      ['Salınım, e^(σt) ile değişen bir zarfın içinde kalır.', inside],
      ["Kutup soldaysa zarf daralır: her 1/|σ| sürede %37'sine iner, yani düşey eksenden uzaklaştıkça daha çabuk.", shrinks],
      ['Şu anki kutuplarla bu süre {tau}.', live('tau')],
      ['Bütün kutupları solda olan sistem kararlıdır: cevap bir değere oturur.', edge],
      ['Bir kutup bile sağa geçerse zarf açılır, cevap kaçar; sistem kararsızdır.', (p, q) => escapes(p, q) && edge(p, q)],
      ["Kutbun düşey yeri ω_d'dir: salınımın açısal frekansı.", denser],
      ['Kutup düz yukarı çıktıkça cevap daha sık salınır, ama zarfın daralma hızı değişmez.', denser],
      ['Şu anki periyot {period}.', live('period')],
      ["Sıfırın düşey eksene yakınlığı 1/z'dir, şu an {inverse}; 0 ise ○ yoktur.", closeness],
      ['Ne yaptığını haritada dene.', always],
      ["Pay s = z'de, payda s = σ ± jω_d'de sıfır olur.", roots],
      ['ωₙ kutupların merkeze uzaklığıdır: ωₙ² = σ² + ω_d².', distance],
      ['Doğrusal ve katsayıları sabit sistemde geçerlidir.', always],
      ['Düşey eksen uçurumun kenarıdır: bütün kutuplar solundaysa salınım söner, biri bile sağındaysa büyür.', edge],
      ['Sol yarıda, kutbun düşey eksene uzaklığı iki katına çıkarsa zarf iki kat çabuk daralır.', twice],
      ["Kutuplar −1 ± j3 iken zarf 1 s'de %37'sine iner, salınımın periyodu 2,1 s'dir.", magnitudes],
      ['Kutbun yatay ve düşey yeri cevapta neden ayrı işler görür?', (p, q) => fate(p, q) && denser(p, q)],
      ['Kendi kelimelerinle yaz.', always],
      ["Cevabı en geç 2,0 s'de oturt.", always],
      ['oturma ≤ 2,0 s', always],
      ['Önce kutbu yukarı taşı ve oturma süresine bak.', upFirst],
      ['Sonra aynı denemeyi sola doğru yap.', upFirst],
      ['Zarfı çabuk daraltan, kutbun düşey eksene uzaklığıdır.', quicker],
      ['Yukarı taşımak salınımı sıklaştırır, zarfın daralma hızını değiştirmez.', quicker],
      ['Kararlı kal, sıfırı sağ yarıda tut ve ilk hareketi en çok 0,20 aşağı yap.', always],
      ['○ sağda, ilk hareket ≤ 0,20', always],
      ["○'yı düşey eksenden uzaklaştır: yakınlık kaydırıcısını sağ uçtan ortaya doğru çek, ama ortayı geçme.", farther],
      ['Kutuplar yerindeyken sıfır düşey eksenden uzaklaştıkça ters başlangıç küçülür; çok uzaktaki sıfır yok gibidir.', farther],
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
    // Duruma bağlı olmayan iddialar bir kez, öbürleri her durumda sınanır.
    const once = new Set([opening, moved, turned, timed, sameEnd, held, reshaped, upFirst, magnitudes, always]);
    const wrong: string[] = [];
    for (const [sentence, check] of checks) if (once.has(check) && !check(shown, solve(shown))) wrong.push(sentence);
    const varying = [...checks].filter(([, check]) => !once.has(check));
    for (const p of states) {
      const q = solve(p);
      for (const [sentence, check] of varying) if (!check(p, q)) wrong.push(`${JSON.stringify(p)}: ${sentence}`);
    }
    expect(wrong.slice(0, 10)).toEqual([]);
  });

  it('kapının tek doğru seçeneği modelden: ×’ler yerindeyken ○ sağa geçince cevap önce iner, sonra 1’e oturur', () => {
    const { prompt, options } = concept.data.predict;
    expect([defaults, shown]).toEqual([at(-1, 3, -0.5), at(-1, 3, 0.5)]);
    expect(squash(prompt)).toContain(`tek ○'yı ${signed(1 / defaults.inverse, 0)}'den +${1 / shown.inverse} rad/s'ye, sağ yarıya taşıyorsun.`);
    const late = Math.abs(wave(shown, 15) - 1);
    const early = Math.min(...Array.from({ length: 100 }, (_, i) => wave(shown, i / 100)));
    const unchanged = Math.abs(wave(shown, 0.3) - wave(defaults, 0.3)) < 0.01;
    const id = late > 0.02 ? 'kacar' : unchanged ? 'ayni' : early < -0.1 ? 'ters' : '?';
    expect(options.filter((option) => option.correct).map((option) => option.id)).toEqual([id]);
    expect(options.map((option) => [option.id, squash(option.label)])).toEqual([
      ['kacar', 'Salınarak büyür, hiç oturmaz'],
      ['ters', 'Önce aşağı iner, sonra oturur'],
      ['ayni', 'Hiç değişmez, yine öyle oturur'],
    ]);
    const lengths = options.map((option) => option.label.length);
    expect(Math.max(...lengths) - Math.min(...lengths)).toBeLessThanOrEqual(4);
  });

  it('kilitli kapının altındaki çekirdek kapının cevabını vermez', () => {
    const locked = [...body, ...concept.cards.sticky.map((entry) => entry.text), ...concept.data.formulas.filter((f) => !f.depth).map((f) => f.note ?? ''), concept.cards.selfExplainPrompt];
    for (const text of locked) {
      expect(squash(text)).not.toMatch(/aşağı|ters|0,63|biçim|dibe|önce/iu);
      // Sıfırın cevaba ne yaptığı hiçbir cümlede söylenmez: ○ ya da "sıfır" ile cevabın sonucu yan yana gelmez.
      for (const sentence of sentencesOf(text)) if (/○|sıfır[ıi]n|Sıfır /u.test(sentence)) expect(sentence).not.toMatch(/kararl|kararsız|söner|büyür|kaçar|oturur|son değer|eğri|salın/iu);
    }
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['tau', 'period', 'inverse']);
    // Gösterinin oynattığı tek canlı değer sıfırın yerinin kendisidir; kapının sorusu onu zaten söyler.
    for (const id of ['tau', 'period'] as const) expect(solve(defaults)[id]).toBe(solve(shown)[id]);
    const gated = concept.data.predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : []));
    expect(gated).toEqual(['every-right-half-mark-is-unstable']);
    expect(gated).not.toContain(concept.data.misconceptions[0]!.id);
    for (const entry of concept.misconceptions.filter(({ id }) => gated.includes(id)))
      for (const { text } of stringsIn(entry.data)) expect(squash(text)).not.toMatch(/aşağı|ters|iner|oturur|biçim|1'e/iu);
    // Görünümün kilitliyken de duran adları yönü sezdirmez.
    for (const name of [...sim.params, ...Object.values(sim.quantities)].map((entry) => entry.label)) expect(name).not.toMatch(/ters|aşağı|dip/iu);
  });

  it('görevler: açılıştan ve gösteri sonundan tamamlayan değerler, ızgaradaki sayıları; hazır ayar bitirmez; koşul tabloyla aynı', () => {
    const done = (challenge: Challenge) => states.filter((p) => holds(p, challenge));
    const single = (start: PoleZero, id: keyof PoleZero, challenge: Challenge) => grid(id).filter((value) => holds({ ...start, [id]: value }, challenge));
    // Oturma: açılıştan σ'nın beş, gösteri sonundan dört değeri; kutbu yukarı ya da sıfırı uzağa taşımak bitirmez.
    expect([single(defaults, 'sigma', settle), single(shown, 'sigma', settle)]).toEqual([[-3, -2.75, -2.5, -2.25, -2], [-3, -2.75, -2.5, -2.25]]);
    for (const start of [defaults, shown]) {
      expect(single(start, 'omega', settle)).toEqual([]);
      expect(single(start, 'inverse', settle)).toEqual([]);
      // Ters başlangıç: iki başlangıçtan da 1/z'nin on iki değeri (0,02-0,24); kutbu taşımak sıfır en yakınken yetmez.
      expect(single(start, 'inverse', reverse)).toEqual(Array.from({ length: 12 }, (_, i) => (i + 1) / 50));
      for (const id of ['sigma', 'omega'] as const) expect(single(start, id, reverse)).toEqual([]);
    }
    expect(Math.max(...done(settle).map((p) => p.sigma))).toBe(-1.5);
    // Kutupların her kararlı yerinden görev biter; kararsızken hiç bitmez.
    const solvable = new Set(done(reverse).map((p) => `${p.sigma}/${p.omega}`));
    expect(solvable.size).toBe(12 * 11);
    expect(done(reverse).every((p) => p.sigma < 0 && p.inverse > 0)).toBe(true);
    for (const challenge of config.challenges)
      for (const preset of config.presets) for (const start of states.filter((_, i) => i % 97 === 0)) expect(holds(sim.normalize(preset.values, { ...start }) as unknown as PoleZero, challenge), `${preset.id} ${challenge.id}`).toBe(false);
    const read = (p: PoleZero, id: string) => Number(row(p, id).replace(/[^\d,]/g, '').replace(',', '.'));
    const mismatched = states.filter((p) => {
      const calm = row(p, 'final') === '1,00';
      const down = row(p, 'start').endsWith('aşağı');
      return holds(p, settle) !== (calm && read(p, 'settling') <= 2) || holds(p, reverse) !== (calm && down && read(p, 'start') <= 0.2);
    });
    expect(mismatched.slice(0, 5)).toEqual([]);
  });

  it('hazır ayarlar: hepsi sıfırsız, durumu ve açıklaması modelden; biri yatay, biri düşey yeri değiştirir', () => {
    expect(config.presets.map(({ id, label, values }) => [id, label, values])).toEqual([
      ['temel', 'Sıfırsız −1 ± j2', { sigma: -1, omega: 2, inverse: 0 }],
      ['daha-solda', 'Sıfırsız −2 ± j2', { sigma: -2, omega: 2, inverse: 0 }],
      ['daha-yukarida', 'Sıfırsız −1 ± j4', { sigma: -1, omega: 4, inverse: 0 }],
      ['sagda', 'Sıfırsız +0,25 ± j2', { sigma: 0.25, omega: 2, inverse: 0 }],
    ]);
    for (const { label, values, description } of config.presets) {
      const p = values as unknown as PoleZero;
      const real = p.sigma > 0 ? `+${comma(p.sigma, 2)}` : `−${-p.sigma}`;
      expect(label).toBe(`Sıfırsız ${real} ± j${p.omega}`);
      const period = `salınımın periyodu ${comma((2 * Math.PI) / p.omega, 2)} s.`;
      expect(squash(description!)).toBe(p.sigma < 0 ? `Zarfın zaman sabiti ${comma(1 / -p.sigma, 2)} s, ${period}` : `Kararsız: zarf ${comma(Math.log(2) / p.sigma, 1)} s'de iki katına çıkar, ${period}`);
    }
    // Elle: kararlı üçünün oturma süresi 3,7, 2,1 ve 3,4 s; aşımları %21, %4 ve %46
    const calm = config.presets.slice(0, 3).map(({ values }) => values as unknown as PoleZero);
    expect(calm.map((p) => comma(solve(p).settling, 1))).toEqual(['3,7', '2,1', '3,4']);
    expect(calm.map((p) => Math.round(100 * overshoot(-p.sigma / Math.hypot(p.sigma, p.omega))))).toEqual([21, 4, 46]);
  });

  it('quiz: doğru seçenekler ve sayılar modelden; harfleri farklı; seçenekler aynı biçimde', () => {
    const quiz = concept.cards.quiz.map((item) => {
      if (item.type !== 'choice') throw new Error(`${item.id} seçmeli olmalı`);
      return { ...item, labels: item.options.map((option) => squash(option.label)), right: squash(item.options.find((option) => option.id === item.correct)!.label), ask: squash(item.prompt), why: squash(item.explanation) };
    });
    type Item = (typeof quiz)[number];
    const [q1, q2, q3] = quiz as [Item, Item, Item];
    // q1: çabuk sönen, düşey eksene uzak olandır; merkeze uzak olan yanıltır.
    const [arm, crane] = [at(-4, 3), at(-1, 9)];
    expect(q1.ask).toContain('Bir robot kolunun kutupları −4 ± j3, bir vincinki −1 ± j9 rad/s.');
    const sooner = envelopeAt(arm, 1) / envelopeAt(arm, 0) < envelopeAt(crane, 1) / envelopeAt(crane, 0);
    expect(Math.hypot(crane.sigma, crane.omega)).toBeGreaterThan(Math.hypot(arm.sigma, arm.omega));
    expect([q1.labels, q1.correct]).toEqual([['Robotunki: düşey eksenden uzak', 'Vincinki: merkezden daha uzak', 'Aynı anda: ikisi de sol yarıda'], sooner ? 'a' : 'b']);
    expect(q1.why).toBe('Zarfı düşey eksene uzaklık daraltır: robotta 4, vinçte 1 rad/s. Vinci merkezden uzaklaştıran düşey yeri yalnızca sık sallandığını söyler.');
    // q2: σ aynı, ωd üç kat; yarıya inme süresi ln 2/2
    expect(q2.ask).toContain("kutupları −2 ± j5'ten −2 ± j15 rad/s'ye çıkıyor.");
    const half = (p: PoleZero) => Math.log(2) / -Math.log(envelopeAt(p, 1) / envelopeAt(p, 0));
    const [soft, stiff] = [half(at(-2, 5)), half(at(-2, 15))];
    expect([comma(soft, 2), comma(stiff, 2)]).toEqual(['0,35', '0,35']);
    expect([q2.labels, q2.correct]).toEqual([['Üç kat geç', 'Üç kat erken', 'Aynı sürede'], Math.abs(soft - stiff) < 1e-9 ? 'c' : '?']);
    expect(q2.why).toBe("Zarf e^(−2t) idi, yine e^(−2t): iki durumda da 0,35 s'de yarıya iner. O sürede yalnızca üç kat çok salınır.");
    // q3: seçeneklerin yazdığı sistemlerden hangisinin zarfı açılır?
    const systems = q3.labels.map((label) => {
      const [, real, imaginary, zero] = /^× ([−+][\d,]+) ± j([\d,]+) ve ○ ([−+][\d,]+)$/u.exec(label)!.map((part) => Number(part.replace('−', '-').replace(',', '.')));
      return at(real!, imaginary!, 1 / zero!);
    });
    expect(systems).toEqual([at(-0.1, 3, 1 / 5), at(0.2, 1, -1 / 4), at(-2, 8, 1)]);
    const growing = systems.flatMap((p, i) => (Math.abs(responseAt(p, 60) - 1) > 100 ? ['abc'[i]] : []));
    expect(growing).toEqual([q3.correct]);
    expect(q3.why).toBe("Kararlılığı yalnızca ×'ler söyler: sağ yarıda ×'i olan tek sistem budur. ○'nın hangi yanda olduğu buna karışmaz.");
    expect(quiz.map((item) => item.correct)).toEqual(['a', 'c', 'b']);
    for (const item of quiz) {
      const lengths = item.labels.map((label) => label.length);
      expect(Math.max(...lengths) - Math.min(...lengths), item.id).toBeLessThanOrEqual(3);
      for (const text of [...body, ...concept.cards.sticky.map((entry) => entry.text)]) expect(squash(text), item.id).not.toContain(item.right);
      expect(config.presets.map((preset) => preset.label)).not.toContain(item.right);
    }
    expect(quiz.map((item) => item.misconception?.id).sort()).toEqual(concept.data.misconceptions.map((entry) => entry.id).sort());
  });

  it('tekrar kartlarının cevapları tam metniyle ve modelden', () => {
    expect(concept.cards.flashcards.map(({ front, back }) => [squash(front), squash(back)])).toEqual([
      ['Kutup ve sıfır, transfer fonksiyonunun neresinden okunur?', 'Kutup paydayı, sıfır payı sıfır yapan s değeridir.'],
      ['Kutuplar −2 ± j5 rad/s. Salınım söner mi? Zarfın zaman sabiti ve salınımın açısal frekansı kaçtır?', `Söner. Zaman sabiti 1/2 = ${comma(solve(at(-2, 5)).tau, 1)} s, açısal frekans ${comma((2 * Math.PI) / solve(at(-2, 5)).period, 0)} rad/s.`],
      ['Sağ yarıdaki sıfır basamak cevabına ne yapar, neyi değiştirmez?', "Eğriyi önce ters yöne yollar. Kararlılığı değiştirmez; kazanç son değeri 1'de tutuyorsa onu da değiştirmez."],
      ['Kutup düz yukarı taşınırsa cevapta ne değişir, ne aynı kalır?', 'Salınım sıklaşır; zarfın daralma hızı aynı kalır.'],
    ]);
    expect(solve(at(-2, 5)).tau).toBe(0.5);
    for (const p of [at(-2, 2, 0.5), at(-0.5, 4, 0.3)]) expect([wave(p, 0.02) < 0, Math.abs(wave(p, 60) - 1) < 1e-6]).toEqual([true, true]);
  });

  it('formüller ve türetim tam metniyle; bağıntılar modeldekidir', () => {
    const { formulas, derivation } = concept.data;
    expect(formulas.map(({ id, latex, depth }) => [id, latex, depth])).toEqual([
      ['transfer', 'G(s) = \\frac{\\omega_n^2\\,(1 - s/z)}{(s - \\sigma)^2 + \\omega_d^2}', false],
      ['cevap', '\\begin{aligned} y &= 1 - e^{\\sigma t}\\,\\bigl(\\cos\\omega_d t \\\\ &\\qquad\\quad {}+ B\\sin\\omega_d t\\bigr) \\\\ B &= \\frac{\\omega_n^2/z - \\sigma}{\\omega_d} \\end{aligned}', true],
      ['kopru', '\\begin{gathered} \\sigma = -\\zeta\\,\\omega_n \\\\ \\omega_d = \\omega_n\\sqrt{1 - \\zeta^2} \\end{gathered}', true],
    ]);
    // İlk formülden: G(0) = 1 son değerdir; G(s)/s'nin ters dönüşümü ikinci formüldür (birim testi RK4 ile karşılaştırır).
    for (const p of [defaults, shown, at(-2, 4), at(0.25, 2, 0.3)]) for (const t of [0, 0.3, 1.7, 5]) expect(responseAt(p, t)).toBeCloseTo(wave(p, t), 12);
    const notes = formulas.map((formula) => squash(formula.note ?? ''));
    expect(notes[1]).toBe("Başta her şey durgundur. z yalnızca B'dedir: eğrinin biçimini değiştirir, e^(σt)'yi ve son değeri değiştirmez.");
    const share = (p: PoleZero) => Math.round(100 * overshoot(-p.sigma / Math.hypot(p.sigma, p.omega)));
    expect(notes[2]).toBe(`ω_d sönümlü açısal frekanstır. Merkezden çıkan bir ışının üstündeki bütün kutupların ζ'si aynıdır. Sıfır yoksa aşımları da aynıdır: −1 ± j2 ve −1,5 ± j3 ikisi de %${share(at(-1, 2))} aşar.`);
    expect([share(at(-1, 2)), share(at(-1.5, 3))]).toEqual([21, 21]);
    expect(derivation.map(({ title, latex, text }) => [title, latex, squash(text)])).toEqual([
      ['Kutup neden üstel verir', '\\ddot{y} - 2\\sigma\\dot{y} + \\omega_n^2 y = 0', "Girişin sustuğu denklemdir; katsayıları G'nin paydasındandır. e^(st) denenince s'ye paydanın kökleri kalır: s = σ ± jω_d."],
      ['Yatay ve düşey yerin işi', 'e^{(\\sigma + j\\omega_d)t} = e^{\\sigma t}\\left(\\cos\\omega_d t + j\\sin\\omega_d t\\right)', "Boyu e^(σt)'dir, parantez yalnızca döner. Eşlenik çiftin katkıları toplanınca sanal kısımlar birbirini götürür."],
      ['Sıfırın katkısı', 'y = y_0 - \\frac{1}{z}\\,\\dot{y}_0', "y₀ aynı kutupların sıfırsız cevabıdır. s ile çarpmak türev almaktır: sıfırın cevaba katkısı y₀'ın eğiminden gelir. Kararlı sistemde eğim sonunda söner, son değer değişmez."],
      ['Ters başlangıç', '\\dot{y}(0) = -\\frac{\\omega_n^2}{z}', "y₀'ın eğimi başta sıfırdır ve saniyede ωₙ² kadar artmaya başlar. z > 0 ise sıfırın katkısı eksiye düşer, eğri aşağı doğru yola çıkar."],
    ]);
    const h = 1e-5;
    for (const p of [defaults, shown, at(-2, 1.5, 0.3)]) {
      const square = p.sigma ** 2 + p.omega ** 2;
      const slope = (f: (t: number) => number, t: number) => (f(t + h) - f(t - h)) / (2 * h);
      const plain = (t: number) => bareResponseAt(p, t);
      for (const t of [0.4, 1.7]) {
        // Üçüncü adım, eğrilerin kendisinden; birinci adım, sapmanın türevlerinden
        expect(responseAt(p, t)).toBeCloseTo(plain(t) - p.inverse * slope(plain, t), 6);
        const gap = (x: number) => responseAt(p, x) - 1;
        const bend = (gap(t + 1e-4) - 2 * gap(t) + gap(t - 1e-4)) / 1e-8;
        expect(bend - 2 * p.sigma * slope(gap, t) + square * gap(t)).toBeCloseTo(0, 4);
      }
      expect((responseAt(p, h) - responseAt(p, 0)) / h).toBeCloseTo(-square * p.inverse, 2);
      expect((plain(2 * h) - 2 * plain(h) + plain(0)) / h ** 2).toBeCloseTo(square, 2);
      // Sıfırın katkısı (y − y₀) 0'dan başlar; z > 0 ise eksiye düşer.
      expect([responseAt(p, 0) === plain(0), responseAt(p, 0.1) < plain(0.1)]).toEqual([true, p.inverse > 0]);
    }
  });

  it('"Nerede bozulur?" ve varsayımlar: baskın kutbun süreleri modelden', () => {
    // Gerçek kutuplar −a ve −b: ωₙ² = ab, 2ζωₙ = a + b
    const real = (a: number, b: number) => settlingTime({ zeta: (a + b) / (2 * Math.sqrt(a * b)), omega: Math.sqrt(a * b) });
    expect([real(1, 10), real(1, 20)].map((time) => comma(time, 2))).toEqual(['4,02', '3,96']);
    expect(concept.data.breaks.map(({ condition, why }) => [condition, squash(why)])).toEqual([
      ['Kutupla sıfır neredeyse üst üsteyse', 'Kutbun cevaba katkısı çok küçülür, eğride görünmez. Sağ yarıdaki kutbu böyle silmeye kalkmak işe yaramaz: katsayıdaki küçük bir hata bile geriye bir katkı bırakır ve o katkı büyür.'],
      ['Başka kutuplar da varsa', "Her kutup kendi katkısını ekler. En geç sönen katkı, düşey eksene en yakın kutbunkidir: baskın kutup. Kutuplar −1 ve −10 rad/s iken oturma süresi 4,02 s'dir; −10 yerine −20 olsa 3,96 s. Süreyi yavaş olan belirler."],
      ['Cevap çok büyürse', 'Sağ yarıdaki kutup modelde sınırsız büyüme demektir. Gerçek sistem bir yerde doyar ya da kırılır; doğrusal denklem orada biter.'],
      ['Araya ölü zaman girerse', "Gecikme, s'li iki çokterimlinin oranı olarak yazılamaz; harita onu ancak yaklaşık gösterir."],
    ]);
    expect(concept.data.assumptions.map(squash)).toEqual([
      'Sistem doğrusaldır ve katsayıları zamanla değişmez',
      'İki kutup birbirinin eşleniğidir; sıfır en çok bir tanedir ve gerçek eksendedir',
      "Başta her şey durgundur; giriş t = 0'da birden 0'dan 1'e çıkar",
      'Kazanç, kararlı sistemin son değeri 1 olacak biçimde seçilmiştir',
    ]);
  });

  it('çözümlü örnek ve "Sıra sende" elle yapılan hesapla tutar', () => {
    const { worked } = concept.data;
    // Payda s² + 2s + 10: kökler −1 ± √(1 − 10)
    const [b, c] = [2, 10];
    const motor = at(-b / 2, Math.sqrt(c - (b / 2) ** 2));
    expect(motor).toEqual(at(-1, 3));
    expect(squash(worked.intro)).toBe('Bir servo motorun açı cevabının transfer fonksiyonu G(s) = 10/(s² + 2s + 10). Motorun birim basamağa nasıl cevap vereceğini eğriyi çizmeden söyle.');
    expect(worked.steps.map(({ title, latex, text }) => [title, latex, squash(text)])).toEqual([
      ['Sıfır', undefined, "Pay sabit 10'dur; hiçbir s onu sıfır yapmaz. Haritada ○ yoktur."],
      ['Kutuplar', 's = \\frac{-2 \\pm \\sqrt{4 - 40}}{2} = -1 \\pm j3', `Paydanın kökleridir; karekökün içi ${signed(b * b - 4 * c, 0)}, kökü j${Math.sqrt(4 * c - b * b)}'dır.`],
      ['Sönme', undefined, `σ = −1 rad/s eksidir: sistem kararlıdır. Zarfın zaman sabiti 1/1 = ${comma(solve(motor).tau, 2)} s'dir; 3 s sonra zarfın %${Math.round((100 * envelopeAt(motor, 3)) / envelopeAt(motor, 0))}'i kalır.`],
      ['Salınım', undefined, `ω_d = 3 rad/s: periyot 6,28/3 = ${comma(solve(motor).period, 2)} s. Zarf %2'sine ${comma(Math.log(50), 1)} s'de iner; o ana dek iki salınım bile tamamlanmaz.`],
    ]);
    expect(Math.log(50) / solve(motor).period).toBeLessThan(2);

    const { faded } = worked;
    expect(squash(faded.prompt)).toBe('Transfer fonksiyonu G(s) = 18,5/(s² + 5s + 18,5) olan sistemin zarfının zaman sabitini ve salınımının periyodunu bul.');
    // Kökün düşey yeri (3,5) çözümlü örneğinkinden (3) ve s'li terimin katsayısından (5) başkadır: ikisinden birini yazan doğru sayılmaz.
    expect(faded.given).toEqual({ sigma: -5 / 2, omega: Math.sqrt(18.5 - (5 / 2) ** 2), inverse: 0 });
    expect(faded.fields.map(({ id, unit, quantity, hint }) => [id, unit, quantity, squash(hint)])).toEqual([
      ['sabit', 's', 'tau', "Paydanın kökleri −2,5 ± √(6,25 − 18,5)'tir. Zaman sabiti, yatay yerin büyüklüğünün tersidir."],
      ['periyot', 's', 'period', "√(−12,25) = j3,5: kutbun düşey yeri 3,5 rad/s'dir. Periyot 2π'nin ona bölümüdür."],
    ]);
    // Elle: 1/2,5 = 0,40 s ve 6,2832/3,5 = 1,7952 s; ikisi de artıdır.
    const key = solve(faded.given);
    expect(key.tau).toBe(0.4);
    expect(key.period).toBeCloseTo(1.7952, 4);
    // Merkeze uzaklığı (√18,5) kullanan ve çözümlü örneğin sayısını yazan cevap ikisinde de kabul edilmez.
    for (const [tau, period] of [[1 / Math.sqrt(18.5), (2 * Math.PI) / Math.sqrt(18.5)], [solve(motor).tau, solve(motor).period]] as const) {
      expect(Math.abs(tau - key.tau) / key.tau).toBeGreaterThan(faded.fields[0]!.tolerance);
      expect(Math.abs(period - key.period) / key.period).toBeGreaterThan(faded.fields[1]!.tolerance);
    }
  });

  it('yanılgı ve gerçek dünya kartlarının sayıları, yönleri ve bağları', () => {
    const card = (id: string) => Object.fromEntries(Object.entries(concept.misconceptions.find((entry) => entry.id === id)!.data).filter(([, value]) => typeof value === 'string').map(([key, value]) => [key, squash(value as string)]));
    const [far, close] = [at(-1, 4), at(-2, 2)];
    expect(Math.hypot(far.sigma, far.omega)).toBeGreaterThan(Math.hypot(close.sigma, close.omega));
    expect(solve(far).tau / solve(close).tau).toBe(2);
    expect(card('pole-far-from-origin-settles-sooner')).toEqual({
      title: 'Merkezden uzak kutup daha çabuk söner',
      claim: 'Kutup merkezden ne kadar uzaksa sistem o kadar hızlıdır; salınımı da o kadar çabuk söner.',
      whyWrong: 'Merkeze uzaklık (ωₙ), yatay ve düşey uzaklığı birlikte sayar. Zarfı yalnızca yatay olanı daraltır.',
      correct: `Düşey eksene uzaklığa bak. −1 ± j4, merkeze −2 ± j2'den uzaktır, ama zarfının zaman sabiti onun iki katıdır: ${comma(solve(close).tau, 2)} s'ye karşı ${comma(solve(far).tau, 2)} s.`,
    });
    expect(card('higher-pole-dies-later')).toEqual({
      title: 'Sık salınan cevap daha geç söner',
      claim: 'Kutup yukarı çıkınca cevap daha sert sallanır; öyleyse durulması da daha uzun sürer.',
      whyWrong: "Salınımın sıklığı ile zarfın daralması haritanın ayrı eksenlerindedir. Düz yukarı çıkan kutbun σ'sı değişmez.",
      correct: `Zarf e^(σt) ile daralır; ω_d bu üste girmez. Kutuplar −1 ± j2 de olsa −1 ± j4 de olsa zarf ${comma(solve(at(-1, 2)).tau, 2)} s'de %37'sine iner.`,
    });
    expect(card('every-right-half-mark-is-unstable')).toEqual({
      title: 'Sağ yarıdaki her işaret kararsızlıktır',
      claim: 'Haritanın sağ yarısı tehlikelidir: orada kutup da olsa sıfır da olsa cevap büyüyüp kaçar.',
      whyWrong: 'Büyüyen e^(σt), paydanın köklerinden gelir. Payın kökü olan sıfır, cevaba böyle bir terim katmaz.',
      correct: "Kararlılığı sorarken yalnızca ×'lere bak; ○ başka bir soruyu cevaplar.",
    });
    expect(concept.data.applications.map(({ id, verdict, preset, see }) => [id, verdict, preset, see])).toEqual([
      ['diyapazon', 'genuine', undefined, undefined],
      ['mikrofon', 'genuine', 'sagda', undefined],
      ['ucak', 'partial', undefined, undefined],
    ]);
    expect(config.challenges.map(({ id, unlocks }) => [id, unlocks])).toEqual([['cabuk-oturt', 'diyapazon'], ['tersini-kucult', 'ucak']]);
    const story = (id: string) => squash(concept.data.applications.find((entry) => entry.id === id)!.description);
    // 440 Hz: ωd = 2π·440; σ ≥ −1 rad/s iken merkeze uzaklık aynı sayıdır, zarf bir saniyeden geç daralır.
    expect(story('diyapazon')).toContain(`440 Hz'lik diyapazonun kutupları merkezden yaklaşık ${Math.round(Math.hypot(1, 2 * Math.PI * 440))} rad/s uzaktadır, ama sesi saniyelerce sürer`);
    expect(story('mikrofon')).toContain('kutup çifti sağa kayar; düşey ekseni geçince tek bir ton kendiliğinden büyür.');
    expect(story('ucak')).toMatch(/uçak önce biraz alçalır, .* yükselir\..*sıfırı sağ yarıdadır\..*bir değere oturmaz/);
  });
});
