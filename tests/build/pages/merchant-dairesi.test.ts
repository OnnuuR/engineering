import { describe, expect, it } from 'vitest';
import { readoutRows } from '@/components/sims/merchant/text';
import { evaluateConditions } from '@/lib/sim/conditions';
import { getSim } from '@/lib/sim/registry';
import type { SimParams } from '@/lib/sim/types';
import { loadConcepts, stringsIn } from '../support/content';

/**
 * Merchant Dairesi sayfasına özgü iddialar: çekirdek cümleleri, kapı, görevler, hazır ayarlar, quiz ve çözümlü
 * örneğin sayıları. Beklenen değerler burada elle yazılmış formüllerden gelir. Bütün sayfaların ortak kuralları
 * `content.test.ts`tedir.
 */
const concept = loadConcepts().find((entry) => entry.data.canonical_id === 'me.manufacturing.machining.merchant-circle')!;
const config = concept.data.sim!;
const sim = getSim(config.component);
const squash = (text: string) => text.replace(/\s+/g, ' ').trim();
const comma = (value: number, digits: number) => value.toFixed(digits).replace('.', ',');
const sentencesOf = (text: string) => squash(text).split(/(?<=[.!?])\s+(?=[\p{Lu}\p{Script=Greek}\d“])/u).filter(Boolean);

type Strength = '200' | '300' | '400';
interface State { rake: number; mu: number; depth: number; tau: Strength }
const RAD = Math.PI / 180;
const WIDTH = 3;
/** Fiziğin bağımsız karşılığı: Merchant bağıntısı yerine konunca kuvvetler yalnızca φ'ye bağlı kısa biçimlere iner. */
function cut({ rake, mu, depth, tau }: State) {
  const [a, b] = [rake * RAD, Math.atan(mu)];
  const phi = (Math.PI / 2 + a - b) / 2;
  const unit = Number(tau) * depth * WIDTH;
  const resultant = unit / Math.sin(phi) ** 2;
  return {
    phi: phi / RAD, plane: depth / Math.sin(phi), shear: unit / Math.sin(phi), planeNormal: (unit * Math.cos(phi)) / Math.sin(phi) ** 2,
    cutting: (2 * unit) / Math.tan(phi), thrust: resultant * Math.cos(2 * phi), friction: resultant * Math.sin(b), normal: resultant * Math.cos(b), resultant,
    chip: depth * (Math.cos(a) / Math.tan(phi) + Math.sin(a)),
  };
}

const controls = [...config.primary, ...config.secondary];
const defaults = sim.normalize(config.defaults) as unknown as State;
const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, { ...defaults }) as unknown as State;
const grid = (id: 'rake' | 'mu' | 'depth'): number[] => {
  if (!controls.includes(id)) return [defaults[id]];
  const { min, max, step } = sim.range(id, { ...defaults });
  return Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => Math.round((min + i * step) * 1e6) / 1e6);
};
const STRENGTHS: readonly Strength[] = controls.includes('tau') ? ['200', '300', '400'] : [defaults.tau];
const states: State[] = STRENGTHS.flatMap((tau) => grid('rake').flatMap((rake) => grid('mu').flatMap((mu) => grid('depth').map((depth): State => ({ rake, mu, depth, tau })))));
const near = (a: number, b: number, tolerance = 1e-6) => Math.abs(a - b) < tolerance;
const solve = (params: SimParams | State) => sim.solve({ ...params }) as Record<string, number>;
const row = (params: SimParams | State, id: string) => squash(readoutRows(solve(params), false).find((entry) => entry.id === id)!.value);

type Challenge = (typeof config.challenges)[number];
const [forceTask, chipTask] = config.challenges as [Challenge, Challenge];
const holds = (params: SimParams | State, challenge: Challenge) => evaluateConditions(challenge.conditions, { ...params, ...solve(params) });

const body = concept.body
  .trim()
  .split(/\n\s*\n|\n(?=- )/u)
  .map((paragraph) => paragraph.replace(/^- /u, '').replace(/<Canli id="(\w+)" \/>/gu, '{$1}').replaceAll('**', ''));

describe('Merchant Dairesi ve Talaş Oluşumu', () => {
  it('çekirdek süresi en çok 420 s', () => {
    expect(concept.time.core.seconds).toBeLessThanOrEqual(420);
  });

  it('kapının tek doğru seçeneği modelden: yüz 15° geriye yatınca kesme kuvveti düşer, kayma açısı büyür', () => {
    expect(defaults).toEqual({ rake: 0, mu: 0.8, depth: 0.5, tau: '400' });
    expect(shown).toEqual({ ...defaults, rake: 15 });
    expect(squash(concept.data.predict.prompt)).toContain("15° geriye yatırıldı (talaş açısı 0°'den 15°'ye çıktı). Malzeme, sürtünme ve kaldırılan 0,50 mm'lik tabaka aynı. Takımı kesme yönünde iten kesme kuvveti");
    const forces = grid('rake').filter((rake) => rake >= defaults.rake && rake <= shown.rake).map((rake) => solve({ ...defaults, rake }).cutting!);
    const changes = forces.slice(1).map((force, i) => Math.sign(force - forces[i]!));
    const trend = changes.every((sign) => sign < 0) ? 'azalir' : changes.every((sign) => sign > 0) ? 'artar' : 'degismez';
    const { options } = concept.data.predict;
    expect(options.filter((option) => option.correct).map(({ id }) => id)).toEqual([trend]);
    expect(options.map(({ id, label }) => [id, label])).toEqual([['artar', 'Artar'], ['azalir', 'Azalır'], ['degismez', 'Değişmez']]);
    const [before, after] = [cut(defaults), cut(shown)];
    const fall = `Kesme kuvveti ${before.cutting.toFixed(0)} N'dan ${after.cutting.toFixed(0)} N'a iner.`;
    expect(Object.fromEntries(options.map(({ id, feedback }) => [id, squash(feedback)]))).toEqual({
      artar: `${fall} Artan kayma açısıdır: ${comma(before.phi, 1)}°'den ${comma(after.phi, 1)}°'ye çıkar.`,
      azalir: `${fall} Kayma açısı ${comma(after.phi, 1)}°'ye çıktı: düzlem kısaldı, onu kaydıran kuvvet küçüldü.`,
      degismez: `${fall} Kaldırılan tabaka aynı, ama kaydığı düzlem kısaldı.`,
    });
    expect([row(defaults, 'cutting'), row(shown, 'cutting'), row(shown, 'phi')]).toEqual(['2497 N', '1836 N', '33,2°']);
  });

  it('kilitli kapının altındaki çekirdek kapının cevabını vermez', () => {
    const locked = [...body, ...concept.cards.sticky.map((entry) => entry.text), ...concept.data.formulas.filter((formula) => !formula.depth).map((formula) => formula.note ?? '')];
    for (const sentence of locked.flatMap(sentencesOf)) {
      expect(sentence).not.toMatch(/azal|düş|küçül|hafifle|iner|değişmez/iu);
      // Kapının değişikliği (talaş açısı) ile sorduğu büyüklük aynı cümlede geçmez.
      if (/talaş açısı/iu.test(sentence)) expect(sentence).not.toMatch(/kuvvet|bileşke/iu);
    }
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['ratio', 'phi']);
    const gated = [...new Set(concept.data.predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : [])))];
    expect(gated).toEqual(['chip-splits-ahead']);
    expect(gated).not.toContain(concept.data.misconceptions[0]!.id);
    for (const entry of concept.misconceptions.filter(({ id }) => gated.includes(id))) {
      for (const { text } of stringsIn(entry.data)) expect(squash(text)).not.toMatch(/kuvvet|talaş açısı/iu);
    }
  });

  it('çekirdeğin her cümlesi ulaşılabilen her durumda doğrudur; tabloda olmayan cümle yoktur', () => {
    expect(states).toHaveLength(3 * 26 * 11 * 7);
    type Check = (s: State) => boolean;
    /** Tanım, soru ya da geometri teoremi: `tests/unit/merchant.test.ts` ve `merchant-view.test.ts` ızgarada sınar. */
    const always: Check = () => true;
    /** Aynı kesmede kayma açısını büyüten iki kaydırıcının birer adımı */
    const steeper = (s: State) => [{ ...s, rake: s.rake + 1 }, { ...s, mu: s.mu - 0.05 }].map((next) => ({ from: cut(s), to: cut(next), q: solve(next) }));
    const gate: Check = () => row(defaults, 'cutting') === '2497 N' && row(shown, 'cutting') === '1836 N';
    const shorter: Check = () => row(shown, 'phi') === '33,2°' && cut(shown).plane < cut(defaults).plane && cut(shown).shear < cut(defaults).shear;
    const pairs: Check = (s) => {
      const [q, c] = [solve(s), cut(s)];
      return [['cutting', 'thrust'], ['shear', 'planeNormal'], ['friction', 'normal']].every(([first, second]) => near(Math.hypot(q[first!]!, q[second!]!), c.resultant)) && near(q.resultant!, c.resultant);
    };
    const same = (s: State, ...ids: Array<keyof ReturnType<typeof cut>>) => ids.every((id) => near(solve(s)[id]!, cut(s)[id]));
    const table: ReadonlyArray<[string, Check]> = [
      ['Takım talaşa tek bir kuvvet uygular.', always],
      ['Onu üç ayrı dik çifte ayırırsın; üçünün de dik köşesi aynı dairede durur.', pairs],
      ['Neden?', always],
      ["Takımın talaşa değen yüzü dikti; 15° geriye yatırıldı (talaş açısı 0°'den 15°'ye çıktı).", () => defaults.rake === 0 && shown.rake === 15],
      ["Malzeme, sürtünme ve kaldırılan 0,50 mm'lik tabaka aynı.", () => shown.mu === defaults.mu && shown.depth === 0.5 && defaults.depth === 0.5 && shown.tau === defaults.tau],
      ['Takımı kesme yönünde iten kesme kuvveti ne olur?', always],
      ["Kesme kuvveti 2497 N'dan 1836 N'a iner.", gate],
      ["Artan kayma açısıdır: 25,7°'den 33,2°'ye çıkar.", shorter],
      ["Kayma açısı 33,2°'ye çıktı: düzlem kısaldı, onu kaydıran kuvvet küçüldü.", shorter],
      ['Kaldırılan tabaka aynı, ama kaydığı düzlem kısaldı.', shorter],
      ['Dik kesmede kesici kenar kesme yönüne diktir; takım, t₀ kalınlığında bir tabaka kaldırır.', always],
      ['Talaşa değen takım yüzünün dikten geriye yatıklığı talaş açısıdır (α).', always],
      ['Tabaka takımın önünde yarılmaz, kayar: kesici kenardan yüzeye çıkan ince kayma düzleminde, iskambil destesi gibi dilim dilim yer değiştirip talaş olur.', always],
      ["Kayarken kalınlaşır: t₀ bölü talaş kalınlığı, yani talaş oranı (şu an {ratio}), 1'den küçüktür.", (s) => same(s, 'chip') && near(solve(s).ratio!, s.depth / cut(s).chip) && solve(s).ratio! < 1],
      ['Düzlemin kesme yönüyle yaptığı açı kayma açısıdır (φ, şu an {phi}).', (s) => same(s, 'phi')],
      ['φ büyüdükçe düzlem kısalır, talaş incelir.', (s) => steeper(s).every(({ from, to }) => to.phi > from.phi && to.plane < from.plane && to.chip < from.chip)],
      ['Takım talaşı tek kuvvetle iter: bileşke R.', always],
      ['Talaş onu kayma düzleminden iş parçasına aynen geçirir.', pairs],
      ['R üç ayrı dik çifte ayrılır:', pairs],
      ['Kesme ve itme kuvveti (F_c, F_t): kesme yönünde ve ona dik.', (s) => same(s, 'cutting', 'thrust')],
      ['Dinamometre bunları ölçer.', always],
      ['F_s ve F_n: kayma düzlemi boyunca ve ona dik.', (s) => same(s, 'shear', 'planeNormal')],
      ["Tabakayı kaydıran F_s'dir.", (s) => near(solve(s).shear! / (cut(s).plane * WIDTH), Number(s.tau))],
      ['F ve N: takım yüzü boyunca sürtünme ve yüze dik kuvvet.', (s) => same(s, 'friction', 'normal')],
      ['F/N = μ = tan β; β sürtünme açısıdır.', (s) => near(solve(s).friction! / solve(s).normal!, s.mu) && near(Math.tan(solve(s).beta! * RAD), s.mu)],
      ['Her çift, hipotenüsü R olan bir dik üçgen kurar.', pairs],
      ['Böyle üçgenlerin dik köşeleri hep çapı R olan dairenin üstündedir: Merchant dairesi.', always],
      ['Talaş açısı büyüdükçe takımın ucu incelir, kolay kırılır.', always],
      ['Keskin takım ve sürekli talaş içindir; eğilimi doğru, sayıyı yaklaşık verir.', always],
      ['τ malzemenin kayma dayanımı, w kesme genişliği; kesir, kayma düzleminin alanıdır.', (s) => near(solve(s).shear!, Number(s.tau) * cut(s).plane * WIDTH)],
      ['Kesme-itme, kayma düzlemi ve takım yüzü çiftleri tek bileşkenin üç ayrışımıdır; dik köşeleri çapı R olan dairededir.', pairs],
      ['t₀ iki katına çıkarsa bütün kuvvetler iki katına çıkar; kayma açısı yerinde kalır.', (s) => {
        const [one, two] = [solve(s), solve({ ...s, depth: 2 * s.depth })];
        return near(two.phi!, one.phi!) && ['cutting', 'thrust', 'shear', 'planeNormal', 'friction', 'normal', 'resultant'].every((id) => near(two[id]!, 2 * one[id]!));
      }],
      ['α = 0°, μ = 0,80 iken talaş, tabakanın yaklaşık iki katı kalındır.', (s) => near(cut({ ...s, rake: 0, mu: 0.8 }).chip / s.depth, 2, 0.1)],
      ['Takım talaşa tek kuvvet uyguluyorsa altı kuvvet adı nereden geliyor?', always],
      ['Daireyi kullanıp kendi kelimelerinle yaz.', always],
      ['τ 400 MPa ve t₀ 0,50 mm iken kesme kuvvetini en çok 1770 N yap.', always],
      ['F_c ≤ 1770 N; t₀ 0,50 mm', always],
      ['Kuvveti kayma düzleminin boyu belirler.', (s) => near(solve(s).shear! / cut(s).plane, Number(s.tau) * WIDTH) && steeper(s).every(({ from, to, q }) => to.plane < from.plane && q.cutting! < from.cutting)],
      ['Düzlemi, kayma açısını büyüterek kısalt; bunu yapan iki kaydırıcı var.', (s) => steeper(s).every(({ from, q }) => q.phi! > from.phi) && near(solve({ ...s, depth: s.depth + 0.05 }).phi!, cut(s).phi)],
      ["Kayma açısı 34°'nin üstünde: düzlem kısa, kuvvet küçük.", (s) => !holds(s, forceTask) || (cut(s).phi > 34 && cut(s).plane < cut(defaults).plane && cut(s).cutting < cut(defaults).cutting)],
      ['Uç kalın kalsın: talaş açısı en çok 5° iken talaş oranını en az 0,58 yap.', always],
      ['α ≤ 5°; r ≥ 0,58', always],
      ['Talaş açısı serbest değil.', always],
      ['Kayma açısını büyüten öbür etkene bak: takım yüzündeki sürtünme.', (s) => steeper(s)[1]!.q.phi! > cut(s).phi],
      ['Sürtünme azalınca kayma açısı büyür, talaş incelir.', (s) => steeper(s)[1]!.q.phi! > cut(s).phi && steeper(s)[1]!.q.chip! < cut(s).chip],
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
      ...config.challenges.flatMap((c) => [c.goal, c.hint, c.success].flatMap(sentencesOf)),
      ...config.challenges.map((c) => squash(c.short ?? '')),
    ];
    const checks = new Map(table.map(([sentence, check]) => [squash(sentence), check]));
    expect(core.filter((sentence) => !checks.has(sentence))).toEqual([]);
    expect([...checks.keys()].filter((sentence) => !core.includes(sentence))).toEqual([]);
    const active = [...checks].filter(([, check]) => check !== always);
    const wrong: string[] = [];
    for (const state of states) for (const [sentence, check] of active) if (!check(state)) wrong.push(`${JSON.stringify(state)}: ${sentence}`);
    expect(wrong.slice(0, 10)).toEqual([]);
  });

  it('formüller: sayfanın yazdığı her bağıntı beklenen metindir ve modelin değerleri ona her durumda uyar', () => {
    const { sin, cos, tan } = Math;
    const w = WIDTH;
    /** α, β ve φ radyan [a, b, f]; kuvvetler, kalınlıklar ve talaş oranı modelin çözümünden */
    const valuesOf = (s: State) => {
      const q = solve(s);
      return {
        a: q.rake! * RAD, b: q.beta! * RAD, f: q.phi! * RAD, tau: Number(s.tau), t0: q.depth!, tc: q.chip!, r: q.ratio!,
        R: q.resultant!, Fs: q.shear!, Fc: q.cutting!, Ft: q.thrust!, F: q.friction!, N: q.normal!,
      };
    };
    type Values = ReturnType<typeof valuesOf>;
    /** Yazılan formül ve onun elle yazılmış karşılığı: eşitliğin iki yanı */
    const table: ReadonlyArray<readonly [latex: string, sides: (v: Values) => ReadonlyArray<readonly [number, number]>]> = [
      [String.raw`\varphi = 45^\circ + \frac{\alpha}{2} - \frac{\beta}{2}`, ({ a, b, f }) => [[f / RAD, 45 + a / RAD / 2 - b / RAD / 2]]],
      [String.raw`F_s = \tau\,\frac{t_0\,w}{\sin\varphi}`, ({ f, tau, t0, Fs }) => [[Fs, tau * ((t0 * w) / sin(f))]]],
      [
        String.raw`\begin{aligned} R &= \frac{F_s}{\cos(\varphi + \beta - \alpha)} \\ F_c &= R\cos(\beta - \alpha) \\ F_t &= R\sin(\beta - \alpha) \end{aligned}`,
        ({ a, b, f, R, Fs, Fc, Ft }) => [[R, Fs / cos(f + b - a)], [Fc, R * cos(b - a)], [Ft, R * sin(b - a)]],
      ],
      [String.raw`\tan\varphi = \frac{r\cos\alpha}{1 - r\sin\alpha},\quad r = \frac{t_0}{t_c}`, ({ a, f, r, t0, tc }) => [[tan(f), (r * cos(a)) / (1 - r * sin(a))], [r, t0 / tc]]],
      // u: kayma düzleminde ve takım yüzünde harcanan iş, kaldırılan hacme bölünür (kayma hızı v·cos α/cos(φ − α), talaşın hızı v·r).
      [String.raw`u = \frac{F_c}{t_0\,w}`, ({ a, f, t0, r, Fs, Fc, F }) => [[((Fs * cos(a)) / cos(f - a) + F * r) / (t0 * w), Fc / (t0 * w)]]],
      // Türetim
      [String.raw`F_c = \frac{\tau\,t_0\,w\,\cos(\beta - \alpha)}{\sin\varphi\,\cos(\varphi + \beta - \alpha)}`, ({ a, b, f, tau, t0, Fc }) => [[Fc, (tau * t0 * w * cos(b - a)) / (sin(f) * cos(f + b - a))]]],
      [String.raw`\cos(2\varphi + \beta - \alpha) = 0`, ({ a, b, f }) => [[cos(2 * f + b - a), 0]]],
      [String.raw`F_c = 2\,\tau\,t_0\,w\,\cot\varphi`, ({ f, tau, t0, Fc }) => [[Fc, (2 * tau * t0 * w) / tan(f)]]],
      [String.raw`\frac{t_0}{\sin\varphi} = \frac{t_c}{\cos(\varphi - \alpha)}`, ({ a, f, t0, tc }) => [[t0 / sin(f), tc / cos(f - a)]]],
      // Çözümlü örnek
      [String.raw`\tan\varphi = \frac{r\cos\alpha}{1 - r\sin\alpha}`, ({ a, f, r }) => [[tan(f), (r * cos(a)) / (1 - r * sin(a))]]],
      [String.raw`F_s = F_c\cos\varphi - F_t\sin\varphi`, ({ f, Fs, Fc, Ft }) => [[Fs, Fc * cos(f) - Ft * sin(f)]]],
      [String.raw`\tau = \frac{F_s\sin\varphi}{t_0\,w}`, ({ f, tau, t0, Fs }) => [[tau, (Fs * sin(f)) / (t0 * w)]]],
      [
        String.raw`\begin{aligned} F &= F_c\sin\alpha + F_t\cos\alpha \\ N &= F_c\cos\alpha - F_t\sin\alpha \end{aligned}`,
        ({ a, Fc, Ft, F, N }) => [[F, Fc * sin(a) + Ft * cos(a)], [N, Fc * cos(a) - Ft * sin(a)]],
      ],
    ];
    const { formulas, derivation, worked } = concept.data;
    expect([...formulas, ...derivation, ...worked.steps].flatMap((entry) => ('latex' in entry && entry.latex ? [entry.latex] : []))).toEqual(table.map(([latex]) => latex));
    const wrong = states.flatMap((s) => {
      const values = valuesOf(s);
      return table.filter(([, sides]) => !sides(values).every(([left, right]) => near(left, right))).map(([latex]) => `${JSON.stringify(s)}: ${latex}`);
    });
    expect(wrong.slice(0, 10)).toEqual([]);
  });

  it('görevler: açılıştan ve gösteri sonundan çözümler; koşul tablonun yazdığıyla aynı', () => {
    const along = (id: 'rake' | 'mu' | 'depth', start: State, challenge: Challenge) => grid(id).filter((value) => holds(sim.normalize({ [id]: value }, { ...start }), challenge));
    for (const start of [defaults, shown]) expect(along('rake', start, forceTask)).toEqual([17, 18, 19, 20]);
    expect(along('mu', shown, forceTask)).toEqual([0.4, 0.45, 0.5, 0.55, 0.6, 0.65, 0.7]);
    // Tabakayı inceltmek ya da yumuşak malzeme seçmek birinci görevi bitirmez.
    for (const start of [defaults, shown]) {
      expect(along('depth', start, forceTask)).toEqual([]);
      for (const tau of STRENGTHS) expect(holds({ ...start, tau, depth: 0.2 }, forceTask)).toBe(false);
    }
    expect(along('mu', defaults, chipTask)).toEqual([0.4, 0.45, 0.5, 0.55]);
    // Gösteri sonunda uç incedir: ikinci görev iki kaydırıcı ister.
    for (const id of ['rake', 'mu', 'depth'] as const) expect(along(id, shown, chipTask), id).toEqual([]);
    const unsolved = grid('rake').filter((rake) => rake <= 5 && along('mu', { ...defaults, rake }, chipTask).length < 3);
    expect(unsolved).toEqual([]);
    const number = (params: State, id: string) => Number(row(params, id).replace(',', '.').replace(/[^\d.]/g, ''));
    const mismatched = states.filter(
      (s) => holds(s, forceTask) !== (s.tau === '400' && s.depth === 0.5 && number(s, 'cutting') <= 1770) || holds(s, chipTask) !== (s.rake <= 5 && number(s, 'ratio') >= 0.58),
    );
    expect(mismatched.slice(0, 5)).toEqual([]);
  });

  it('hazır ayarlar: durum ve açıklamadaki sayılar elle; hiçbiri görev tamamlamaz', () => {
    expect(config.presets.map(({ id, values }) => [id, values])).toEqual([
      ['kuru', { ...defaults, mu: 0.9 }],
      ['kaygan', { ...defaults, mu: 0.6 }],
      ['eksi', { ...defaults, rake: -5 }],
    ]);
    const said = ({ phi, cutting }: ReturnType<typeof cut>) => `kayma açısı ${comma(phi, 1)}°, kesme kuvveti ${cutting.toFixed(0)} N.`;
    const [dry, slick, negative] = config.presets.map((preset) => ({ text: squash(preset.description!), c: cut(preset.values as unknown as State) }));
    expect(dry!.text).toBe(`Sürtünme katsayısı 0,90: ${said(dry!.c)}`);
    expect(slick!.text).toBe(`Sürtünme katsayısı 0,60: ${said(slick!.c)}`);
    expect(negative!.text).toBe(`Takım yüzü 5° öne yatık: ${said(negative!.c)}`);
    // Gerçek dünya kartlarının yön sözcükleri: kesme sıvısı kuvveti düşürür, eksi açı büyütür.
    const card = (id: string) => concept.data.applications.find((entry) => entry.id === id)!;
    expect([card('sivi').preset, card('karbur').preset, card('balta').verdict]).toEqual(['kaygan', 'eksi', 'misattributed']);
    expect(squash(card('sivi').description)).toContain('kayma açısı büyür, talaş incelir, kuvvet düşer');
    expect(slick!.c.phi > cut(defaults).phi && slick!.c.chip < cut(defaults).chip && slick!.c.cutting < cut(defaults).cutting).toBe(true);
    expect(squash(card('karbur').description)).toContain('Bedeli daha büyük kuvvettir');
    expect(negative!.c.cutting).toBeGreaterThan(cut(defaults).cutting);
    const solved = config.presets.flatMap((preset) =>
      states.flatMap((state) => {
        const after = sim.normalize(preset.values, { ...state });
        return config.challenges.filter((c) => !holds(state, c) && holds(after, c)).map((c) => `${preset.id} ${c.id} ${JSON.stringify(state)}`);
      }),
    );
    expect(solved.slice(0, 5)).toEqual([]);
  });

  it('quiz: doğru seçenekler elle hesapla; uzunluğuyla ayrılmaz, çekirdekte aynen yazmaz', () => {
    const quiz = concept.cards.quiz.map((item) => {
      if (item.type !== 'choice') throw new Error(`${item.id} seçmeli olmalı`);
      return { ...item, labels: item.options.map((option) => squash(option.label)), right: squash(item.options.find((option) => option.id === item.correct)!.label), ask: squash(item.prompt), why: squash(item.explanation) };
    });
    const [sum, length, edge] = quiz as [(typeof quiz)[number], (typeof quiz)[number], (typeof quiz)[number]];
    const total = Math.hypot(1200, 500);
    expect(sum.ask).toContain('kesme kuvvetini 1200 N, itme kuvvetini 500 N ölçüyor');
    expect(sum.right).toBe(`${total} N`);
    // Kuvvetleri ayrı sanan toplar.
    expect(sum.labels).toEqual([`${1200 - 500} N`, `${total} N`, `${1200 + 500} N`]);
    expect(sum.why).toContain(`hipotenüs ${total} N`);
    // Hacim: t₀ × w × boy = t_c × w × talaşın boyu.
    const share = 0.3 / 0.6;
    expect(length.ask).toContain('0,30 mm kalınlığında bir tabaka, aynı genişlikte ve 0,60 mm kalınlığında talaş');
    expect(length.right).toBe(share === 0.5 ? 'Yarısı kadardır' : '');
    expect(length.labels).toEqual(['Aynı boydadır', 'İki katı uzundur', 'Yarısı kadardır']);
    expect(length.why).toContain('kalınlık iki katına çıkınca boy yarıya iner');
    // Uç açısı 90° − α − boşluk açısı: küçük talaş açısı ucu kalınlaştırır; kuvvet büyük açıda düşer, kalın tabakada artar.
    const force = (rake: number, depth: number) => cut({ ...defaults, rake, depth }).cutting;
    expect(edge.ask).toContain('Talaş açısı 10° olan gevrek bir takımın ucu');
    expect(edge.right).toBe("Talaş açısını 0°'ye indirmek");
    expect(edge.labels).toContain("Talaş açısını 20°'ye çıkarmak");
    expect(edge.why).toBe("0°'de uç daha kalındır. 20° kesme kuvvetini düşürür ama ucu inceltir; kalın tabaka ise kuvveti büyütür.");
    expect(force(20, 0.3) < force(10, 0.3) && force(10, 0.4) > force(10, 0.3)).toBe(true);
    const core = [...body, ...concept.cards.sticky.map((entry) => entry.text)].map((text) => squash(text).toLocaleLowerCase('tr'));
    for (const item of quiz) {
      const longest = Math.max(...item.options.filter((option) => option.id !== item.correct).map((option) => [...option.label].length));
      expect([...item.right].length, item.id).toBeLessThanOrEqual(longest + 1);
      for (const text of core) expect(text, item.id).not.toContain(item.right.toLocaleLowerCase('tr'));
    }
    expect(quiz.map((item) => item.correct)).toEqual(['b', 'c', 'a']);
    expect(quiz.map((item) => item.misconception?.id)).toEqual(concept.data.misconceptions.map((entry) => entry.id));
  });

  it('çözümlü örnek, "Sıra sende", yanılgı kartı ve varsayımlar elle hesapla tutar', () => {
    const { worked, assumptions } = concept.data;
    expect(squash(worked.intro)).toBe('Talaş açısı 5° olan takım, 2,5 mm genişlikte ve 0,20 mm kalınlıkta bir tabaka kaldırıyor. Talaş 0,40 mm kalınlıkta çıkıyor. Dinamometre kesme kuvvetini 800 N, itme kuvvetini 350 N ölçüyor.');
    const [a, r, width, depth, cutting, thrust] = [5 * RAD, 0.2 / 0.4, 2.5, 0.2, 800, 350];
    const [top, bottom] = [r * Math.cos(a), 1 - r * Math.sin(a)];
    const phi = Math.atan(top / bottom);
    const shear = cutting * Math.cos(phi) - thrust * Math.sin(phi);
    const [friction, normal] = [cutting * Math.sin(a) + thrust * Math.cos(a), cutting * Math.cos(a) - thrust * Math.sin(a)];
    const beta = Math.atan(friction / normal);
    const merchant = 45 + 5 / 2 - beta / RAD / 2;
    expect(worked.steps.map((step) => squash(step.text))).toEqual([
      `r = 0,20 mm / 0,40 mm = ${comma(r, 2)}`,
      `${comma(top, 3)} / ${comma(bottom, 3)} = ${comma(top / bottom, 3)}; φ = ${comma(phi / RAD, 1)}°`,
      `800 N × ${comma(Math.cos(phi), 3)} − 350 N × ${comma(Math.sin(phi), 3)} = ${shear.toFixed(0)} N`,
      `${shear.toFixed(0)} N × ${comma(Math.sin(phi), 3)} / (0,20 mm × 2,5 mm) = ${((shear * Math.sin(phi)) / (depth * width)).toFixed(0)} MPa`,
      `F = ${friction.toFixed(0)} N, N = ${normal.toFixed(0)} N; μ = F/N = ${comma(friction / normal, 2)} ve β = ${comma(beta / RAD, 1)}°`,
      `45° + 5°/2 − ${comma(beta / RAD, 1)}°/2 = ${comma(merchant, 1)}°. Talaştan bulunan açı ${comma(phi / RAD, 1)}° idi: bağıntı sayıyı yaklaşık verir.`,
    ]);
    // "Bağıntı ne derdi?" adımının sözü: sayı farklıdır.
    expect(merchant - phi / RAD).toBeGreaterThan(2);
    expect(squash(worked.faded.prompt)).toBe('Talaş açısı 14° olan takım, 3 mm genişlikte ve 0,40 mm kalınlıkta bir tabaka kaldırıyor. Takım yüzünde sürtünme katsayısı 0,65; malzemenin kayma dayanımı 300 MPa. Merchant bağıntısıyla kayma açısını, sonra kayma kuvvetini bul.');
    expect(worked.faded.given).toEqual({ rake: 14, mu: 0.65, depth: 0.4, tau: '300' });
    const given = solve(worked.faded.given);
    const angle = 45 + 14 / 2 - Math.atan(0.65) / RAD / 2;
    expect(given.phi).toBeCloseTo(angle, 9);
    expect(given.shear).toBeCloseTo((300 * 0.4 * 3) / Math.sin(angle * RAD), 6);
    expect(squash(worked.faded.fields[0]!.hint!)).toContain(`tan β = 0,65 ise β = ${comma(Math.atan(0.65) / RAD, 1)}°`);
    // Kayma işinin kesme işindeki payı: F_s·v_s/(F_c·v), v_s/v = cos α/cos(φ − α).
    const splits = concept.misconceptions.find(({ id }) => id === 'chip-splits-ahead')!;
    expect(squash(splits.data.correct)).toContain('Kesme işinin yarıdan çoğu bu kaymaya gider');
    const work = states.map((s) => (cut(s).shear * Math.cos(s.rake * RAD)) / (cut(s).cutting * Math.cos((cut(s).phi - s.rake) * RAD)));
    expect(Math.min(...work)).toBeGreaterThan(0.5);
    expect(squash(assumptions[0]!)).toContain(`kesme genişliği ${WIDTH} mm'dir ve t₀'ın en az altı katıdır`);
    expect(WIDTH / Math.max(...grid('depth'))).toBeCloseTo(6, 9);
  });
});
