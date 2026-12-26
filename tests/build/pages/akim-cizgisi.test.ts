import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { readoutRows } from '@/components/sims/streakline/text';
import { pathline, streakline, windDirection, type Point } from '@/lib/physics/streakline';
import { evaluateConditions } from '@/lib/sim/conditions';
import { parseStreaklineParams } from '@/lib/sim/streakline.sim';
import type { SimParams } from '@/lib/sim/types';
import { CONTENT, stringsIn, yaml } from '../support/content';
import { comma, conceptOf, gridOf, presetStates, readingCore, simOf, squash } from '../support/page';

/**
 * Akım Çizgisi sayfasına özgü iddialar: çekirdek cümleleri, kapı, görevler, hazır ayarlar, quiz, kartlar, çözümlü örnek
 * ve formüller. Beklenen değerler burada elle yazılmış modelden gelir: rüzgâr 2 m/s, 10 s doğuya, sonra θ dönmüş yöne.
 * Bütün sayfaların ortak kuralları `content.test.ts`tedir.
 */
const concept = conceptOf('me.fluid-mechanics.kinematics.streamlines');
const config = concept.data.sim!;
const sim = simOf(concept);
const sentencesOf = (text: string) => squash(text).split(/(?<=[.!?])\s+/u).filter(Boolean);

interface State { t: number; turn: number }
const defaults = sim.normalize(config.defaults);
const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, defaults);
const END = shown as unknown as State;
const grid = (id: string): number[] => (config.primary.includes(id) ? gridOf(sim.range(id, defaults)) : [Number(defaults[id])]);
const states: State[] = grid('t').flatMap((t) => grid('turn').map((turn) => ({ t, turn })));

/** Ürün kodundan bağımsız: `released` anında çıkan topun `time` anındaki yeri [m], x doğuya, y kuzeye */
const place = (released: number, time: number, turn: number): [number, number] => {
  const [east, bent] = [2 * Math.max(0, Math.min(time, 10) - released), 2 * Math.max(0, time - Math.max(released, 10))];
  return [east + bent * Math.cos((turn * Math.PI) / 180), bent * Math.sin((turn * Math.PI) / 180)];
};
const gap = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const near = (a: number, b: number, eps = 1e-9) => Math.abs(a - b) < eps;
const solve = (params: SimParams | State) => sim.solve({ ...params });
const row = (params: SimParams | State, id: string) =>
  squash(readoutRows(parseStreaklineParams({ ...params }), solve(params), false).find((entry) => entry.id === id)!.value);
const number = (params: SimParams | State, id: string) => Number(row(params, id).split(' ')[0]!.replace(',', '.'));

type Challenge = (typeof config.challenges)[number];
const [photo, steady] = config.challenges as [Challenge, Challenge];
const holds = (params: SimParams | State, challenge: Challenge) => evaluateConditions(challenge.conditions, { ...params, ...solve(params) });

const body = concept.body
  .trim()
  .split(/\n\s*\n/u)
  .map((paragraph) => paragraph.replace(/<Canli id="(\w+)" \/>/gu, '{$1}').replaceAll('**', ''));

/** Kırık çizginin parçalarının yönü, kapının sözcükleriyle: "kuzeye ↑" */
const legs = (line: readonly Point[]): string[] =>
  line.slice(1).map((to, i) => {
    const [x, y] = [Math.round(to[0] - line[i]![0]), Math.round(to[1] - line[i]![1])];
    if (x > 0 && y === 0) return 'doğuya →';
    if (x === 0 && y > 0) return 'kuzeye ↑';
    return x > 0 && y > 0 ? 'kuzeydoğuya ↗' : 'başka';
  });

describe('Akım Çizgisi', () => {
  it('okunan çekirdek en çok 420 s; konu listesindeki satır sayfanın adı ve katmanıdır; Bernoulli bu sayfayı ön koşul sayar', () => {
    expect(readingCore(concept)).toBeLessThanOrEqual(420);
    const topic = yaml.parse(readFileSync(path.join(CONTENT, 'topics', `${String((concept.raw as { topic: string }).topic)}.yaml`), 'utf8')) as {
      concepts: Array<{ canonical_id: string; title: string; tier: string }>;
    };
    expect(topic.concepts.find((entry) => entry.canonical_id === concept.data.canonical_id)).toMatchObject({ title: concept.data.title, tier: concept.data.tier });
    expect(conceptOf('me.fluid-mechanics.bernoulli.bernoulli-equation').data.requires).toContain(concept.data.canonical_id);
  });

  it('kapının tek doğru seçeneği modelden: duman bacadan ucuna önce kuzeye, sonra doğuya uzanır', () => {
    expect([defaults, shown]).toEqual([{ t: 0, turn: 90 }, { t: 20, turn: 90 }]);
    const { options, prompt } = concept.data.predict;
    expect(options.filter((option) => option.correct).map(({ id }) => id)).toEqual(['kuzey-dogu']);
    // Doğru seçenek dumanın, yanılgının seçeneği ilk topun yolunun parçalarını sırasıyla yazar.
    const written = (line: readonly Point[]) => `Önce ${legs(line).join(', sonra ')}`;
    const byId = Object.fromEntries(options.map(({ id, label }) => [id, squash(label)]));
    const smoke = streakline(END.t, END.turn);
    const path_ = pathline(0, END.t, END.turn);
    expect(byId).toEqual({ 'dogu-kuzey': written(path_), 'kuzey-dogu': written(smoke), duz: 'Dümdüz kuzeydoğu ↗' });
    expect([byId['dogu-kuzey'], byId['kuzey-dogu']]).toEqual(['Önce doğuya →, sonra kuzeye ↑', 'Önce kuzeye ↑, sonra doğuya →']);
    // Ürünün çizgisi, topların bağımsız hesaplanan yerlerinden geçer: bacadaki, dönerken çıkan ve ilk top.
    [20, 10, 0].forEach((released, i) => expect(gap(smoke[i]!, place(released, 20, 90))).toBeLessThan(1e-9));
    expect(gap(smoke[2]!, [20, 20])).toBeLessThan(1e-9);
    expect(options.find(({ id }) => id === 'dogu-kuzey')!.misconception?.id).toBe('smoke-is-particle-path');
    expect(squash(prompt)).toContain(`Baca ${END.t} saniyedir tütüyor. ${solve(END).speed as number} m/s'lik rüzgâr önce 10 saniye doğuya, sonra ${END.t - 10} saniye kuzeye esti.`);
    for (const { feedback, id } of options) expect(squash(feedback), id).toContain('20 m');
  });

  it('kilitli kapının altındaki çekirdek kapının cevabını vermez', () => {
    const locked = [...body, ...concept.cards.sticky.map((entry) => entry.text), ...concept.data.formulas.map((formula) => formula.note ?? '')];
    for (const sentence of locked.flatMap(sentencesOf)) {
      expect(sentence).not.toMatch(/köşe|(?<!\p{L})ters|kıvr|bükül|önce .*sonra|kuzeydoğu/iu);
      // Duman ile yön aynı cümlede anılmaz.
      if (/duman|iz çizgisi/iu.test(sentence)) expect(sentence).not.toMatch(/kuzey|güney|doğuya|batı/iu);
    }
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['length']);
    const gated = concept.data.predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : []));
    expect(gated).toEqual(['smoke-is-particle-path']);
    expect(gated).not.toContain(concept.data.misconceptions[0]!.id);
    for (const entry of concept.misconceptions.filter(({ id }) => gated.includes(id))) {
      for (const { text } of stringsIn(entry.data)) expect(squash(text)).not.toMatch(/kuzey|doğuya|köşe|(?<!\p{L})ters|önce .*sonra/iu);
    }
  });

  it('çekirdeğin her cümlesi ulaşılabilen her durumda doğrudur; tabloda olmayan cümle yoktur', () => {
    expect(states).toHaveLength(201 * 13);
    type Check = (state: State, q: ReturnType<typeof solve>) => boolean;
    const always: Check = () => true;
    const once = (value: boolean): Check => () => value;
    /** Son 10 saniyede çıkanlar x = 0 üstünde ve 20 m'ye dek; eskiler y = 20 m'de, doğuya doğru */
    const fresh = [10, 12, 15, 19].every((released) => gap(place(released, 20, 90), [0, 2 * (20 - released)]) < 1e-9);
    const old = [0, 3, 9].every((released) => gap(place(released, 20, 90), [2 * (10 - released), 20]) < 1e-9);
    const scenario = once(solve(shown).speed === 2 && END.turn === 90 && END.t === 20);
    const smokeShape = once(fresh && old && row(shown, 'corner') === '20,0 m kuzeye');
    const steadyOverlap: Check = ({ t, turn }, q) => t === 0 || turn !== 0 || q.together === true;
    /** Bacaya değen parça o anki rüzgâra koşuttur ve onun yönündedir. */
    const base: Check = ({ t, turn }) => {
      if (t === 0) return true;
      const [x, y] = streakline(t, turn)[1]!;
      const angle = t > 10 ? (turn * Math.PI) / 180 : 0;
      return near(x * Math.sin(angle) - y * Math.cos(angle), 0) && x * Math.cos(angle) + y * Math.sin(angle) > 0;
    };
    const cornerIs: Check = ({ t, turn }, q) => t <= 10 || (near(q.corner as number, Math.hypot(...place(10, t, turn))) && near(q.corner as number, 2 * (t - 10)) && gap(streakline(t, turn)[1]!, place(10, t, turn)) < 1e-9);
    const redrawn: Check = ({ turn }) => gap(windDirection(10, turn), [1, 0]) < 1e-12 && gap(windDirection(10.1, turn), [Math.cos((turn * Math.PI) / 180), Math.sin((turn * Math.PI) / 180)]) < 1e-12;
    /** Bacadan uca: ürünün çizgisi en yeni topla başlar, ilk topla biter. */
    const older: Check = ({ t, turn }) => gap(streakline(t, turn)[0]!, place(t, t, turn)) < 1e-9 && gap(streakline(t, turn).at(-1)!, place(0, t, turn)) < 1e-9;
    const travelled: Check = ({ t }, q) => near(q.length as number, 2 * t);
    const table: ReadonlyArray<[string, Check]> = [
      ['Akım çizgisi, suyun ya da havanın tam şu anda hangi yöne aktığını gösteren çizgidir.', always],
      ['Nehirdeki akıntı da rüzgâr da böyle çizilir.', always],
      // Canlı anlatım: nehir ve bacalı ev. Çizimin hesabı sahnenin kendisindedir; rüzgâr cümleleri modelle de tutar.
      ['Bir nehre kuş bakışı bakıyorsun.', always],
      ['Suya düşen yapraklar, su nereye giderse oraya gidiyor.', always],
      ['Nehrin her yerine küçük bir ok koyalım.', always],
      ['Ok, suyun tam orada, şu anda hangi yöne aktığını gösterir.', always],
      ['Okları birleştiren çizgiye akım çizgisi denir.', always],
      ['Çizgi oklara teğettir: her noktada onlarla aynı yöne gider.', always],
      ['Nehir daralınca çizgiler sıklaşır.', always],
      ['Aynı su daha dar yerden geçtiği için orada hızlanır.', always],
      ['Rüzgârın da akım çizgileri vardır.', always],
      ['Rüzgâr hep aynı yöne eserse bacanın dumanı çizginin üstünde uzanır.', steadyOverlap],
      ['Rüzgâr dönünce akım çizgileri hemen döner: yalnızca şu anı gösterirler.', redrawn],
      ['Duman ise eski rüzgârın izini de taşır.', ({ t, turn }, q) => t <= 10 || turn === 0 || q.together === false],
      ['Formül de bunu söyler: çizginin eğimi, hızın yukarı payının (V_y) sağa payına (V_x) oranıdır.', always],
      ['Çizgi hep akışın yönünde gider.', always],
      ['Haritada kuzey yukarıda, doğu sağda.', always],
      ['Baca 20 saniyedir tütüyor.', scenario],
      ["2 m/s'lik rüzgâr önce 10 saniye doğuya, sonra 10 saniye kuzeye esti.", scenario],
      ['Dumanı bacadan ucuna doğru izlersen hangi şekli görürsün?', always],
      ['Bu, ilk topun geçtiği yoldur.', once(gap(place(0, 10, 90), [20, 0]) < 1e-9 && gap(place(0, 20, 90), [20, 20]) < 1e-9)],
      ['Duman, farklı anlarda çıkmış topların şu anki yeridir: son 10 saniyede çıkanlar yalnızca kuzeye gitti (20 m), eskiler oradan doğuya uzanır.', smokeShape],
      ['Son 10 saniyede çıkan toplar yalnızca kuzeye gitti: bacadan 20 m kuzeye onlar dizilir.', smokeShape],
      ['Daha önce çıkanlar doğuya açılmıştı; ikinci rüzgâr hepsini birlikte kuzeye taşıdı.', once([0, 3, 9].every((released) => gap(place(released, 10, 90), [2 * (10 - released), 0]) < 1e-9) && old)],
      ['Rüzgâr hiçbir anda kuzeydoğuya esmedi.', once([5, 15].every((time) => Math.min(...windDirection(time, 90).map(Math.abs)) < 1e-9))],
      ['Son 10 saniyede çıkan toplar yalnızca kuzeye gitti (20 m), eskiler oradan doğuya uzanır: duman köşelidir.', smokeShape],
      ['Simülasyondaki her top, bacadan çıkmış bir duman parçasıdır; rüzgâr onu nereye iterse oraya gider.', ({ t, turn }) => gap(pathline(0, t, turn).at(-1)!, place(0, t, turn)) < 1e-9],
      ['İşaretli top bacadan ilk çıkandır; şu an {length} yol almış.', travelled],
      ['Onun geçtiği yola yörünge denir.', always],
      ['Aynı bacadan çıkmış bütün topların şu anki yerini birleştirirsen iz çizgisini bulursun: gördüğün duman budur.', older],
      ['Akım çizgisi ise yalnızca şu anki rüzgârı gösterir; rüzgâr dönünce hemen yeniden çizilir.', redrawn],
      ['Rüzgârın estiği yerde iki akım çizgisi kesişmez; kesişselerdi rüzgâr orada aynı anda iki yöne eserdi.', always],
      ['Rüzgâr hiç değişmezse üç çizgi üst üste gelir ve dumanın fotoğrafı akım çizgisini gösterir.', steadyOverlap],
      ['Böyle akışa daimi akış denir: hiçbir noktada hız zamanla değişmez.', always],
      ['Bernoulli denklemi de daimi akışta, aynı akım çizgisi boyunca geçerlidir.', always],
      ['Çizginin bir noktadaki eğimi, hızın kuzeye giden payının doğuya giden payına oranıdır.', always],
      ['Yani çizgi her noktada akışın yönünde gider.', always],
      ['Her akışta geçerlidir.', always],
      ['Hızlar zamanla değişiyorsa çizgi her an yeniden çizilir.', redrawn],
      ['V_x sıfırsa çizgi tam kuzeye ya da güneye uzanır.', once(near(windDirection(20, 90)[0], 0) && near(windDirection(20, 90)[1], 1))],
      ['Akım çizgisi şu anın, yörünge tek bir topun geçmişinin, iz çizgisi aynı yerden çıkmış bütün topların resmidir.', always],
      ['Akış daimiyse üç çizgi üst üste gelir; yönü değişen rüzgârda duman akım çizgisi değildir.', (state, q) => steadyOverlap(state, q) && (state.t <= 10 || state.turn === 0 || q.together === false)],
      [
        "2 m/s'lik rüzgârda bacadan 20 m uzaktaki duman en az 10 saniye önce çıkmıştır: eski rüzgârı da taşır.",
        ({ t, turn }) => Array.from({ length: 21 }, (_, i) => (i * t) / 20).every((released) => Math.hypot(...place(released, t, turn)) < 20 - 1e-9 || t - released >= 10 - 1e-9),
      ],
      ['Baca dumanının fotoğrafı ne zaman akım çizgisini gösterir, ne zaman göstermez?', always],
      ['Kendi kelimelerinle yaz.', always],
      ['Dumanın köşesini bacadan 10-14 m uzağa, kuzey ile batı arasına getir.', always],
      ['Köşe, rüzgâr dönerken bacadan çıkan toptur.', cornerIs],
      ['Yönünü ikinci rüzgâr, uzaklığını dönüşten sonra geçen süre belirler.', cornerIs],
      ['Köşenin yeri ikinci rüzgârın yönünü ve süresini söyler.', cornerIs],
      ['Şimdiki rüzgâr, dumanın bacaya değen ucundan okunur.', base],
      ['Duman 25-35 m uzunken üç çizgiyi üst üste getir.', always],
      ['Rüzgâr dönene dek üçü zaten üst üste, ama duman en çok 20 m.', ({ t }, q) => t === 0 || t > 10 || (q.together === true && (q.length as number) <= 20)],
      ['Daha uzun dumanda da ayrılmamaları için rüzgâr ne yapmalı?', ({ t, turn }, q) => t <= 10 || q.together === (turn === 0)],
      ['Rüzgâr hiç değişmedi: akış daimi.', (state) => !holds(state, steady) || state.turn === 0],
      ['Böyle bir akışta dumanın fotoğrafı akım çizgisini de, topların yolunu da gösterir.', steadyOverlap],
      ['köşe 10-14 m kuzeybatıda', always],
      ['duman 25-35 m, üst üste', always],
    ];
    const { predict } = concept.data;
    const core = [
      ...sentencesOf(concept.data.hook),
      ...concept.data.story!.flatMap(({ say }) => sentencesOf(say)),
      ...sentencesOf(predict.prompt),
      ...predict.options.flatMap((option) => sentencesOf(option.feedback)),
      ...body.flatMap(sentencesOf),
      ...concept.data.formulas.filter((formula) => !formula.depth).flatMap(({ says, note }) => [says ?? '', note ?? ''].flatMap(sentencesOf)),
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
    for (const state of states) {
      const q = solve(state);
      for (const [sentence, check] of active) if (!check(state, q)) wrong.push(`${JSON.stringify(state)}: ${sentence}`);
    }
    expect(wrong.slice(0, 10)).toEqual([]);
  });

  it('görevler: açılıştan ve gösteri sonundan çözümler; tek kaydırıcı yetmez; koşul tablonun yazdığıyla aynı', () => {
    const along = (id: string, start: SimParams, challenge: Challenge) => grid(id).filter((value) => holds(sim.normalize({ [id]: value }, start), challenge));
    for (const start of [defaults, shown]) for (const challenge of [photo, steady]) for (const id of ['t', 'turn']) expect(along(id, start, challenge), id).toEqual([]);
    for (const start of [defaults, shown]) {
      const from = (patch: SimParams) => sim.normalize(patch, start);
      expect(along('t', from({ turn: 135 }), photo)).toEqual(gridOf({ min: 15, max: 17, step: 0.1 }));
      expect(along('turn', from({ t: 16 }), photo)).toEqual([105, 120, 135, 150, 165]);
      expect(along('t', from({ turn: 0 }), steady)).toEqual(gridOf({ min: 12.5, max: 17.5, step: 0.1 }));
      expect(along('turn', from({ t: 15 }), steady)).toEqual([0]);
    }
    expect(states.filter((state) => holds(state, photo))).toHaveLength(21 * 5);
    // Bilinçli: rüzgârın dönmediği tek açı 0°'dir; görevin öğrettiği de odur.
    expect(states.filter((state) => holds(state, steady))).toHaveLength(51);
    const mismatched = states.filter((state) => {
      const corner = row(state, 'corner') === 'köşe yok' ? 0 : number(state, 'corner');
      const [length, together] = [number(state, 'length'), row(state, 'together')];
      const between = /batı/.test(row(state, 'corner')) && /kuzey/.test(row(state, 'corner'));
      return holds(state, photo) !== (corner >= 10 && corner <= 14 && between) || holds(state, steady) !== (together === 'üst üste' && length >= 25 && length <= 35);
    });
    expect(mismatched.slice(0, 5)).toEqual([]);
    expect(config.challenges.map(({ id, unlocks }) => [id, unlocks])).toEqual([['fotograf', 'yangin'], ['ust-uste', 'tunel']]);
  });

  it('hazır ayarlar: durum, açıklamadaki sayılar ve yönler elle; hiçbiri hiçbir durumdan görev tamamlamaz', () => {
    expect(config.presets.map(({ id, values }) => [id, values])).toEqual([
      ['sabit', { t: 20, turn: 0 }],
      ['hafif', { t: 20, turn: 45 }],
      ['geri', { t: 20, turn: 180 }],
    ]);
    const [still, slight, back] = config.presets.map((preset) => squash(preset.description!)) as [string, string, string];
    const ball = (turn: number) => Math.hypot(...place(0, 20, turn));
    expect(still).toBe(`Rüzgâr hiç dönmüyor: ${ball(0)} m'lik duman, topun yolu ve akım çizgisi üst üste.`);
    expect(row({ t: 20, turn: 0 }, 'together')).toBe('üst üste');
    expect(slight).toBe(`İkinci rüzgâr kuzeydoğuya esiyor: ilk top bacadan ${comma(ball(45), 1)} m, dumanın köşesi ${Math.round(Math.hypot(...place(10, 20, 45)))} m uzakta.`);
    expect(place(10, 20, 45).map(Math.sign)).toEqual([1, 1]);
    expect(back).toBe('İlk top 40 m yol alıp bacaya döndü; duman 20 m batıya uzandı ve kendi üstüne katlandı.');
    expect([ball(180), 2 * 20, ...place(10, 20, 180)].map((value) => Math.round(value * 1e6) / 1e6 + 0)).toEqual([0, 40, -20, 0]);
    for (const preset of config.presets) {
      const reached = [defaults, shown, ...states.filter((_, i) => i % 97 === 0)].flatMap((start) => presetStates(sim, sim.normalize({ ...start }, defaults), preset));
      expect(new Set(reached.map((state) => JSON.stringify(state))).size, preset.id).toBe(1);
      for (const challenge of config.challenges) expect(holds(reached[0]!, challenge), `${preset.id} ${challenge.id}`).toBe(false);
    }
  });

  it('quiz: sorular, seçenekler ve açıklamalar tam metinle; doğru olan uzunluğuyla ayrılmaz, yeri değişir, çekirdekte aynen yazmaz', () => {
    const quiz = concept.cards.quiz.map((item) => {
      if (item.type !== 'choice') throw new Error(`${item.id} seçmeli olmalı`);
      return { ...item, right: squash(item.options.find((option) => option.id === item.correct)!.label) };
    });
    expect(quiz.map((item) => [item.correct, item.right, item.misconception?.id])).toEqual([
      ['b', 'Boya çizgisinden ayrı bir yoldan', 'smoke-is-particle-path'],
      ['c', 'Suyun öğlen hangi yöne aktığını', 'streamlines-are-fixed'],
      ['a', 'Rüzgâr orada yön değiştirdi', 'streamlines-can-cross'],
    ]);
    expect(quiz.map((item) => squash(item.prompt))).toEqual([
      'Koydaki akıntı sabah batıya aktı, şimdi güneye akıyor. Bir borudan sabahtan beri boya çıkıyor. Boya çizgisinin ucundaki damla oraya nasıl vardı?',
      'Bir körfezin akım çizgileri öğlen ölçülen hızlarla çizildi. Akşam akıntının yönü değişmişken bu harita ne gösterir?',
      'Aynı yükseklikte rüzgârla sürüklenen iki balonun yolları haritada kesişti. Bundan ne anlarsın?',
    ]);
    // Yanılgıyı taşıyan öğrencinin cevabı seçeneklerdedir.
    expect(quiz.map((item) => item.options.filter(({ id }) => id !== item.correct).map(({ label }) => squash(label)))).toEqual([
      ['Boya çizgisi boyunca ilerleyerek', 'Şu anki akım çizgisi boyunca'],
      ['Suyun akşam hangi yöne aktığını', 'Suyun öğleden akşama aldığı yolu'],
      ['Akım çizgileri orada kesişiyor', 'Balonlar oradan birlikte geçti'],
    ]);
    expect(quiz.map((item) => squash(item.explanation))).toEqual([
      'Boya çizgisindeki damlalar borudan farklı anlarda çıktı. Uçtaki damla, çıktığından beri akıntının değişen yönünü izledi: kendi yörüngesinden geldi.',
      'Akım çizgileri hızların ölçüldüğü ana aittir; akşamınkiler akşamın hızlarıyla yeniden çizilir.',
      'Balonlar oradan farklı anlarda geçti, arada rüzgâr döndü. Yörüngeler bu yüzden kesişebilir; rüzgâr eserken aynı ana ait iki akım çizgisi ise kesişmez.',
    ]);
    // İlk maddenin tek doğru seçeneği, sorunun söylediği iki yönden: ilk damlanın yolu ne boyaya ne de borudan geçen şu anki
    // akım çizgisine değer. Akıntı geri dönseydi (180°) yolun tamamı o akım çizgisinin üstünde kalırdı.
    const COMPASS = ['doğuya', 'kuzeye', 'batıya', 'güneye'];
    const [morning, now] = /sabah (\p{L}+) aktı, şimdi (\p{L}+) akıyor/u.exec(squash(quiz[0]!.prompt))!.slice(1).map((word) => COMPASS.indexOf(word)) as [number, number];
    const bend = 90 * ((now - morning + 4) % 4);
    /** Yolun, iki ucu dışında, boyanın ve o akım çizgisinin üstünde kalan payı */
    const shared = (t: number, turn: number): [dye: number, streamline: number] => {
      const [corner, tip] = [place(10, t, turn), place(0, t, turn)];
      const route = Array.from({ length: 99 }, (_, i) => place(0, ((i + 1) * t) / 100, turn));
      const share = (on: (point: Point) => boolean) => route.filter(on).length / route.length;
      const between = (point: Point, a: Point, b: Point) => near(gap(point, a) + gap(point, b), gap(a, b));
      return [share((point) => between(point, [0, 0], corner) || between(point, corner, tip)), share(([x, y]) => near(x * corner[1], y * corner[0]))];
    };
    for (const t of [12, 15, 20, 40]) expect(shared(t, bend), `t${t} θ${bend}`).toEqual([0, 0]);
    expect(states.filter(({ t, turn }) => t > 10 && turn > 0 && turn < 180 && shared(t, turn).some((share) => share > 0))).toEqual([]);
    expect(shared(15, 180)).toEqual([1 / 3, 1]);
    const core = [...body, ...concept.cards.sticky.map((entry) => entry.text)].map((text) => squash(text).toLocaleLowerCase('tr'));
    for (const item of quiz) {
      const longest = Math.max(...item.options.filter((option) => option.id !== item.correct).map((option) => [...option.label].length));
      expect([...item.right].length, item.id).toBeLessThanOrEqual(longest + 1);
      for (const text of core) expect(text, item.id).not.toContain(item.right.toLocaleLowerCase('tr'));
    }
    expect(quiz.map((item) => item.misconception?.id).sort()).toEqual(concept.data.misconceptions.map((entry) => entry.id).sort());
  });

  it('formüller, türetim, tekrar kartları ve yanılgıların doğrusu harfi harfine', () => {
    const { formulas, derivation, worked } = concept.data;
    expect(formulas.map(({ id, latex }) => [id, latex])).toEqual([
      ['streamline', String.raw`\frac{dy}{dx} = \frac{V_y}{V_x}`],
      ['puff', String.raw`\vec r(t_0, t) = \int_{t_0}^{t} \vec V(t')\,dt'`],
    ]);
    // Ana bağıntı modelin rüzgârında: dumanın bacaya değen parçasının eğimi V_y / V_x'tir.
    for (const turn of [15, 45, 60, 120, 165]) {
      const [x, y] = streakline(20, turn)[1]!;
      const [vx, vy] = windDirection(20, turn);
      expect(y / x).toBeCloseTo(vy / vx, 9);
    }
    // t₀ sabit kalıp t değişirse yörünge, t sabit kalıp t₀ değişirse iz çizgisi.
    expect(squash(formulas[1]!.note!)).toContain('t₀ sabit kalıp t değişirse yörünge, t sabit kalıp t₀ değişirse iz çizgisi çizilir.');
    expect(derivation.map(({ latex }) => latex)).toEqual([
      String.raw`\frac{dx}{V_x} = \frac{dy}{V_y}`,
      String.raw`\frac{d\vec r}{dt} = \vec V`,
      String.raw`\vec r(t_0) = \int_{t_0}^{t} \vec V(t')\,dt'`,
      String.raw`\frac{\partial \vec V}{\partial t} = 0`,
    ]);
    // A doğuya, B yeni yöne: topun yolu A sonra B, iz çizgisi B sonra A.
    expect(squash(derivation[1]!.text)).toContain("ilk topun yolu önce A, sonra B'dir.");
    expect(squash(derivation[2]!.text)).toMatch(/Çizgi bu yüzden önce B, sonra A'dır\.$/);
    expect(worked.steps.map(({ latex }) => latex)).toEqual([undefined, undefined, undefined, String.raw`\sqrt{30^2 + 40^2} = 50`, undefined]);
    expect(concept.cards.flashcards.map(({ front, back }) => [squash(front), squash(back)])).toEqual([
      ['Akım çizgisi (streamline) nedir, hangi anı gösterir?', 'Her noktada hıza teğet olan çizgidir; tek bir anı gösterir. Hızların yönü değişince yeniden çizilir.'],
      ['Yörünge (pathline) ile iz çizgisi (streakline) arasındaki fark nedir?', 'Yörünge tek bir parçacığın zaman içinde geçtiği yoldur. İz çizgisi, aynı noktadan geçmiş bütün parçacıkların şu anki yeridir.'],
      ['Akım çizgisi, yörünge ve iz çizgisi hangi akışta üst üste gelir?', 'Daimi akışta: hiçbir noktadaki hız zamanla değişmiyorsa.'],
      ['İki akım çizgisi neden kesişmez?', 'Kesişselerdi o noktada hızın aynı anda iki yönü olurdu. Yalnızca hızın sıfır olduğu noktada birleşebilirler.'],
      ['Kıvrılmış bir baca dumanında şimdiki rüzgârın yönünü nereden okursun?', 'Bacanın hemen yanından: oradaki duman en yenidir. Uzaktaki duman eski rüzgârları da taşır.'],
    ]);
    expect(concept.misconceptions.map(({ id, data }) => [id, squash(data.correct)])).toEqual([
      ['streamlines-are-fixed', 'Akım çizgileri tek bir anın resmidir. Yalnızca daimi akışta yerlerinde kalırlar; hızların yönü zamanla değişiyorsa her an yeniden çizilirler.'],
      ['streamlines-can-cross', 'Aynı ana ait akım çizgileri kesişmez; yalnızca hızın sıfır olduğu bir durma noktasında birleşebilirler. Yörüngeler ise kesişebilir: iki parçacık aynı noktadan farklı anlarda, farklı yönlere geçebilir.'],
      ['smoke-is-particle-path', 'Duman bir iz çizgisidir: aynı noktadan geçmiş parçacıkların şu anki yerleri. Bir parçacığın yolu ise yörüngesidir. İkisi, akış zamanla değişmiyorsa aynıdır.'],
    ]);
  });

  it('çözümlü örnek ve "Sıra sende" elle hesapla tutar; sabitler varsayımlarda ve ipuçlarında yazar', () => {
    const { worked, assumptions, applications } = concept.data;
    // İki rüzgâr: 5 m/s ile 6 s doğuya, 4 m/s ile 10 s kuzeye.
    const [east, north] = [5 * 6, 4 * 10];
    expect(squash(worked.intro)).toContain("Bir baca 16 s'dir tütüyor. Rüzgâr önce 5 m/s ile 6 s doğuya, sonra 4 m/s ile 10 s kuzeye esti.");
    expect(worked.steps.map(({ text }) => squash(text))).toEqual([
      `Önce 5 m/s × 6 s = ${east} m doğuya, sonra 4 m/s × 10 s = ${north} m kuzeye gitti. Yörüngesi bu iki parçadır.`,
      `Rüzgâr dönerken çıkan top yalnızca ikinci rüzgârla gitti: şimdi bacanın ${north} m kuzeyindedir.`,
      `Bacadan ${north} m kuzeye, köşeden ${east} m doğuya uzanır. Ucu ilk toptur. İz çizgisi ile yörünge aynı iki parçadan, ters sırayla kurulur.`,
      `İlk top bacadan ${Math.hypot(east, north)} m uzaktadır, ama ${east} m + ${north} m = ${east + north} m yol almıştır. Dumanın boyu da ${east + north} m'dir.`,
      'Şimdi rüzgâr kuzeye estiği için hepsi kuzeye bakan doğrulardır. Dönüşten önce doğuya bakıyorlardı.',
    ]);
    const { faded } = worked;
    expect(faded.given).toEqual({ t: 14, turn: 90 });
    expect(squash(faded.prompt)).toBe("Bir baca 14 s'dir tütüyor. 2 m/s'lik rüzgâr önce 10 s doğuya, sonra 4 s kuzeye esti. Dumanın köşesi ve ilk çıkan top bacadan ne kadar uzaktadır?");
    const solved = solve(faded.given);
    expect(faded.fields.map(({ id, quantity, unit }) => [id, quantity, unit])).toEqual([['kose', 'corner', 'm'], ['top', 'distance', 'm']]);
    expect([solved.corner, solved.distance]).toEqual([2 * 4, expect.closeTo(Math.hypot(20, 8), 9)]);
    expect(Math.hypot(20, 8)).toBeCloseTo(21.54, 2);
    expect(assumptions.map(squash)).toContain("Rüzgâr her an haritanın her yerinde aynıdır; hızı hep 2 m/s'dir, yönünü yalnızca bir kez ve bir anda değiştirir");
    expect(sim.params.map(({ hint }) => squash(hint!))).toEqual([
      'Rüzgârın hızı hep 2 m/s; yönünü yalnızca 10. saniyede değiştirir.',
      'İlk rüzgâr doğuya eser. 0° hiç dönmez, 90° kuzeye, 180° geri eser.',
    ]);
    expect(applications.map(({ id, verdict, see, preset }) => [id, verdict, see, preset])).toEqual([
      ['tunel', 'genuine', 'me.fluid-mechanics.bernoulli.airfoil-lift', 'sabit'],
      ['yangin', 'genuine', undefined, undefined],
      ['ucak', 'partial', undefined, undefined],
      ['nehir', 'genuine', 'me.fluid-mechanics.kinematics.continuity', undefined],
    ]);
    const card = (id: string) => squash(applications.find((entry) => entry.id === id)!.description);
    expect(card('yangin')).toContain('Şimdiki rüzgâr yalnızca ateşin hemen yanındaki dumandan okunur.');
    expect(card('nehir')).toContain('çizgiler sıklaşır, aradan geçen debi aynı kalır ve su hızlanır. "Sık çizgi, hızlı akış" yalnızca iki boyutlu ve sıkışmayan akışta doğrudur.');
    expect(card('ucak')).toContain('Rüzgâr yoksa iz uçağın yoludur.');
  });
});
