import { describe, expect, it } from 'vitest';
import { readoutRows, rowTexts } from '@/components/sims/couple/text';
import { armOf, forcesOn, momentAbout, type Force } from '@/lib/physics/couple';
import { parseCoupleParams } from '@/lib/sim/couple.sim';
import { evaluateConditions } from '@/lib/sim/conditions';
import type { SimParams } from '@/lib/sim/types';
import { stringsIn } from '../support/content';
import { bodyProse, CARD_KEY, comma, conceptOf, gridOf, PROSE_KEY, simOf, squash } from '../support/page';

const MOMENT = 'me.statics.force-systems.moment-and-couple';

describe('Moment ve kuvvet çifti', () => {
  const concept = conceptOf(MOMENT);
  const config = concept.data.sim!;
  const sim = simOf(concept);
  const controls = new Set([...config.primary, ...config.secondary]);
  const open = sim.normalize(config.defaults);
  const demoEnd = sim.normalize({ [config.demo!.param]: config.demo!.to }, open);
  const values = (id: string): Array<number | boolean> => (!controls.has(id) ? [open[id] as number] : id === 'pair' ? [true, false] : gridOf(sim.range(id, open)));
  /** Sayfadaki kontrollerin ulaşabildiği bütün durumlar */
  const grid = values('x').flatMap((x) => values('d').flatMap((d) => values('pair').map((pair) => ({ x, d, pair }) as { x: number; d: number; pair: boolean })));
  const solve = (params: SimParams) => sim.solve(params) as Record<string, number>;
  const met = (id: string, params: SimParams): boolean =>
    evaluateConditions(config.challenges.find((task) => task.id === id)!.conditions, { ...params, ...sim.solve(params) });
  const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;
  const sentencesOf = (text: string) => squash(text).split(/(?<=[.!?])\s+/u);

  it('kapının tek doğru seçeneği gösteri sonundaki modelin söylediğidir; açıklamalar modelin yönünü ve sayılarını yazar', () => {
    const [before, after] = [solve(open), solve(demoEnd)];
    const change = Math.abs(after.m!) - Math.abs(before.m!);
    const { options, prompt } = concept.data.predict;
    expect(options.filter((option) => option.correct).map((option) => option.id)).toEqual([near(change, 0) ? 'degismez' : change > 0 ? 'buyur' : 'kuculur']);
    expect(options.map((option) => option.id)).toEqual(['buyur', 'degismez', 'kuculur']);
    expect(options.map((option) => option.label.split(':')[0])).toEqual(['Büyür', 'Değişmez', 'Küçülür']);
    // Soru: tam ortadan, ikisinin de dışına, 0,6 m sağa.
    expect([open.x, open.pair, after.x]).toEqual([0, true, 0.6]);
    expect(after.x!).toBeGreaterThan(after.d! / 2);
    expect(squash(prompt)).toContain(`tam ortasından söküp ${comma(after.x!, 1)} m sağa, ikisinin de dışına`);
    // Sayılar: soldakinin yeni momenti, sağdakinin düşürdüğü, baştaki iki eşit pay ve toplam.
    expect([before.mRight, before.mLeft, before.m]).toEqual([10, 10, 20]);
    expect([after.mRight, after.mLeft, after.m]).toEqual([-20, 40, 20]);
    const [grows, same, shrinks] = options.map((option) => squash(option.feedback));
    expect(grows).toContain('Soldakinin momenti gerçekten büyür: 40 N·m olur. Ama sağdaki artık levhayı ters yöne döndürür ve bundan 20 N·m düşürür. Toplam baştaki gibi 20 N·m.');
    expect(same).toContain('Baştaki toplam 10 + 10 = 20 N·m idi. Şimdi soldaki 40 N·m verir, sağdaki ters yöne döndürüp 20 N·m düşürür: toplam yine 20 N·m.');
    expect(shrinks).toContain('40 N·m eksi 20 N·m. Toplam baştaki gibi 20 N·m.');
    expect(after.armLeft! - after.armRight!).toBeCloseTo(after.d!, 9);
  });

  it('hazır ayarlar: yalnızca açıklamalarının söylediği şeyi değiştirir; hiçbiri hiçbir durumda bitmemiş bir görevi bitirmez', () => {
    const presets = Object.fromEntries(config.presets.map((preset) => [preset.id, preset]));
    expect(config.presets.map((preset) => preset.label)).toEqual(['Cıvata ortada', 'Cıvata dışarıda', 'Tek kuvvet']);
    for (const start of grid) {
      const after = (id: string) => sim.normalize(presets[id]!.values, start);
      expect(after('ortada')).toEqual({ ...start, x: 0 });
      expect(after('disarida')).toEqual({ ...start, x: 0.6 });
      expect(after('tek-kuvvet')).toEqual({ ...start, x: 0, pair: false });
      // "dışarıda": her kolda iki çizginin de sağında. "bir kuvvet de karşılar": bileşke 50 N.
      expect(0.6).toBeGreaterThan(start.d / 2);
      expect(solve(after('tek-kuvvet')).resultant).toBe(50);
      for (const task of config.challenges) for (const id of Object.keys(presets)) expect(met(task.id, after(id)) && !met(task.id, start), `${id} ${task.id} ${JSON.stringify(start)}`).toBe(false);
    }
    expect(squash(presets.disarida!.description!)).toBe('Cıvatayı ortadan 0,6 m sağa alır; başka hiçbir şeyi oynatmaz.');
    expect(squash(presets.ortada!.description!)).toBe('Cıvatayı levhanın ortasına alır; başka hiçbir şeyi oynatmaz.');
    expect(squash(presets['tek-kuvvet']!.description!)).toBe('Soldaki kuvveti kaldırır, cıvatayı ortaya alır. Cıvata artık bir kuvvet de karşılar.');
  });

  it('görevler: tamamlayan durumlar sayılır; ilkini yalnızca kol, ikincisini yalnızca cıvatanın çizgide durması bitirir; tablo aynı kararı verir', () => {
    expect(grid).toHaveLength(250);
    const done = (id: string) => grid.filter((state) => met(id, state));
    // 0,6 m'lik kol, cıvatanın 25 yerinin hepsinde.
    expect(done('kol')).toEqual(grid.filter((state) => state.pair && state.d === 0.6));
    expect(done('kol')).toHaveLength(25);
    // Her kolda tek yer: sağdaki çizginin üstü.
    expect(done('cizgi').map(({ x, d }) => [d, x]).sort((a, b) => a[0]! - b[0]!)).toEqual([[0.2, 0.1], [0.3, 0.15], [0.4, 0.2], [0.5, 0.25], [0.6, 0.3]]);
    for (const state of [open, demoEnd]) {
      for (const task of config.challenges) expect(met(task.id, state), task.id).toBe(false);
      // Hiçbir görev tek bir adımla ya da yalnızca anahtarla bitmez.
      expect(met('kol', sim.normalize({ d: 0.5 }, state)) || met('kol', sim.normalize({ pair: false }, state)) || met('cizgi', sim.normalize({ pair: false }, state))).toBe(false);
      expect(gridOf(sim.range('d', state)).filter((d) => met('kol', sim.normalize({ d }, state)))).toEqual([0.6]);
      expect(gridOf(sim.range('x', state)).filter((x) => met('cizgi', sim.normalize({ x, pair: false }, state)))).toEqual([0.2]);
    }
    for (const state of grid) {
      // Tablonun ve çizimin yazdığı (yuvarlanmış) toplam da aynı kararı verir.
      const shown = Number(readoutRows(parseCoupleParams(state), sim.solve(state), false).at(-1)!.moment.replace(/\s?N·m$/u, '').replace('−', '-').replace(',', '.'));
      expect(met('kol', state), JSON.stringify(state)).toBe(state.pair && shown >= 30);
      expect(met('cizgi', state), JSON.stringify(state)).toBe(!state.pair && shown === 0);
      expect(squash(rowTexts(sim.solve(state)).total[0])).toMatch(new RegExp(`= ${String(shown).replace('.', ',').replace('-', '−')} N·m$`));
    }
  });

  it('çekirdeğin her cümlesi ulaşılabilen her durumda doğrudur; kilitli metin kapının cevabını söylemez', () => {
    type Check = () => boolean;
    const sabit: Check = () => true;
    const every = (test: (state: (typeof grid)[number], q: Record<string, number>) => boolean): Check => () => grid.every((state) => test(state, solve(state)));
    const pairs = (test: (state: (typeof grid)[number], q: Record<string, number>) => boolean) => every((state, q) => !state.pair || test(state, q));
    const singles = (test: (state: (typeof grid)[number], q: Record<string, number>) => boolean) => every((state, q) => state.pair || test(state, q));
    const product = every((state, q) => near(Math.abs(q.mRight!), 50 * q.armRight!) && (!state.pair || near(Math.abs(q.mLeft!), 50 * q.armLeft!)));
    const onLine = every((state, q) => (q.armRight === 0) === (q.mRight === 0) && (q.mRight === 0) === near(state.x, state.d / 2));
    const flips = every((state, q) => Math.sign(q.mRight!) === Math.sign(Math.round((state.d / 2 - state.x) * 1e6)));
    const slide: Check = () => {
      const force = forcesOn({ x: 0, d: 0.4, pair: true }).right;
      return [-3, 0, 2].every((y) => near(momentAbout({ ...force, y }, { x: 0.1, y: 0.5 }), momentAbout(force, { x: 0.1, y: 0.5 })));
    };
    const couple = pairs((state, q) => q.resultant === 0 && near(q.m!, 50 * state.d) && q.m! > 0);
    const twoLoads = singles((_state, q) => q.resultant === 50);
    const single = singles((state, q) => near(q.m!, 50 * (state.d / 2 - state.x)));
    const outside: Check = () => demoEnd.x === 0.6 && solve(demoEnd).x! > solve(demoEnd).d! / 2;
    const gate: Check = () => near(solve(open).m!, 20) && near(solve(demoEnd).m!, 20) && near(solve(demoEnd).mLeft!, 40) && near(solve(demoEnd).mRight!, -20);
    const taskArm: Check = () => grid.filter((state) => met('kol', state)).every((state) => near(50 * state.d, 30) && near(solve(state).m!, 30));
    const taskLine: Check = () => grid.filter((state) => met('cizgi', state)).every((state) => solve(state).armRight === 0 && solve(state).m === 0 && solve(state).resultant === 50);

    const table: Array<[string, Check]> = [
      ['Direksiyonu iki elinle karşılıklı da çevirebilirsin, tek elinle bir yanından da.', sabit],
      ['İkisinde de döner; peki onu tutan mil için arada ne fark var?', () => couple() && single()],
      // Kapı
      ['Ağırlıksız bir levhayı duvarda tek cıvata tutuyor; kaymayı da dönmeyi de o önlüyor.', sabit],
      ['Levhaya eşit ve zıt iki düşey kuvvet etkiyor.', couple],
      ['Cıvatayı iki kuvvetin tam ortasından söküp 0,6 m sağa, ikisinin de dışına takıyorsun; kuvvetler yerinde.', outside],
      ['Cıvatanın karşıladığı moment ne olur?', sabit],
      ['Soldakinin momenti gerçekten büyür: 40 N·m olur.', gate],
      ['Ama sağdaki artık levhayı ters yöne döndürür ve bundan 20 N·m düşürür.', gate],
      ['Toplam baştaki gibi 20 N·m.', gate],
      ['Baştaki toplam 10 + 10 = 20 N·m idi.', () => near(solve(open).mRight!, 10) && near(solve(open).mLeft!, 10)],
      ['Şimdi soldaki 40 N·m verir, sağdaki ters yöne döndürüp 20 N·m düşürür: toplam yine 20 N·m.', gate],
      ['Dışarıda iki kolun farkı hep iki çizginin arasıdır.', pairs((state, q) => Math.abs(state.x) < state.d / 2 - 1e-9 || near(Math.abs(q.armLeft! - q.armRight!), state.d))],
      ['Aynı yanda kalınca levhayı ters yönlere döndürürler, doğru.', pairs((state, q) => Math.abs(state.x) <= state.d / 2 + 1e-9 || q.mRight! * q.mLeft! < 0)],
      ['Ama uzaktaki daha çok döndürür: 40 N·m eksi 20 N·m.', () => gate() && pairs((_state, q) => near(q.armLeft!, q.armRight!) || q.armLeft! > q.armRight! === Math.abs(q.mLeft!) > Math.abs(q.mRight!))()],
      // "Ne oluyor?"
      ['Moment, bir kuvvetin bir nokta çevresinde döndürme etkisidir: kuvvet çarpı moment kolu.', product],
      ['Kol, noktanın kuvvetin etki çizgisine dik uzaklığıdır.', every((state, q) => near(q.armRight!, Math.abs(state.d / 2 - state.x)))],
      ['Etki çizgisi, kuvvetin iki yana uzatılmış doğrusudur; kuvvetin nereye uygulandığı değil, çizginin nereden geçtiği önemlidir.', slide],
      ['Nokta çizginin üstündeyse kol da moment de sıfırdır, öbür yanına geçerse kuvvet ters yöne döndürür.', () => onLine() && flips()],
      ['Çizimde sağdaki kuvvetin cıvataya göre kolu şu an .', sabit],
      ['Eşit ve zıt iki kuvvet ayrı çizgilerde etkirse bir kuvvet çifti oluşturur.', pairs((state) => state.d > 0)],
      ["Bileşkeleri sıfırdır, ama cismi döndürürler: momentleri F·d'dir.", couple],
      ['Burada d iki çizginin arası, yani çiftin kolu; moment aldığın noktanın yeri bu çarpımda geçmez.', couple],
      ['Demek ki denge için momentlerin toplamı da sıfır olmalıdır.', couple],
      ['Tek kuvvet, cismi tutan yere iki şey yükler: bir kuvvet ve bir moment.', () => twoLoads() && single()],
      ['Çift yalnızca moment yükler.', couple],
      ['Direksiyonu tek elle çevirince mil, elinin kuvvetini de karşılar.', twoLoads],
      // Formülün notu
      ['d_⊥: noktanın etki çizgisine dik uzaklığı.', product],
      ['d: çiftin iki çizgisinin arası.', couple],
      ['Kuvvetler tek bir düzlemdedir.', sabit],
      // "Akılda kalsın"
      ['Moment, kuvvet çarpı moment koludur.', product],
      ['Kol etki çizgisine dik uzaklıktır; çizginin üstünde sıfırdır.', onLine],
      ['Kuvvet çifti eşit, zıt ve paralel iki kuvvettir.', couple],
      ["Bileşkesi sıfır, momenti her noktaya göre F·d'dir.", couple],
      ['Tek elle çevrilen direksiyon mile bir kuvvet ve bir moment yükler; iki elle, çift olarak çevrilen yalnızca moment.', () => twoLoads() && couple()],
      ['Direksiyonu tek elle ve iki elle çevirmenin mile etkisini kendi kelimelerinle karşılaştır.', sabit],
      // Görevler
      ["İki kuvvet de etkirken toplam momenti 30 N·m'ye çıkar.", taskArm],
      ['Çiftle M = 30 N·m', taskArm],
      ["Önce cıvatayı gezdir ve M'ye bak.", sabit],
      ['M kıpırdamıyorsa öbür kaydırıcıyı dene.', couple],
      ['50 N × 0,6 m = 30 N·m.', taskArm],
      ['Bu hesapta cıvatanın yeri yok.', () => taskArm() && couple()],
      ['Soldaki kuvveti kaldır.', sabit],
      ['Kalan kuvvetin cıvataya göre momentini sıfır yap.', taskLine],
      ['Tek kuvvetle M = 0', taskLine],
      ['Kol, cıvatanın etki çizgisine dik uzaklığıdır.', product],
      ['Bu uzaklık nerede biter?', onLine],
      ['Cıvata etki çizgisinin üstünde: kol sıfır, moment de sıfır.', taskLine],
      ["Ama 50 N'luk kuvveti yine cıvata karşılıyor.", taskLine],
    ];
    const { predict } = concept.data;
    const core = [
      ...sentencesOf(concept.data.hook),
      ...sentencesOf(predict.prompt),
      ...predict.options.flatMap((option) => sentencesOf(option.feedback)),
      ...sentencesOf(bodyProse(concept.body).replaceAll('**', '')),
      ...concept.data.formulas.filter((formula) => !formula.depth).flatMap((formula) => sentencesOf(formula.note ?? '')),
      ...concept.cards.sticky.flatMap((entry) => sentencesOf(entry.text)),
      ...sentencesOf(concept.cards.selfExplainPrompt),
      ...config.challenges.flatMap((task) => [task.goal, task.short ?? '', task.hint ?? '', task.success].flatMap(sentencesOf)),
    ].map(squash);
    const checks = new Map(table.map(([sentence, check]) => [squash(sentence), check]));
    expect(core.filter((sentence) => !checks.has(sentence))).toEqual([]);
    expect([...checks.keys()].filter((sentence) => !core.includes(sentence))).toEqual([]);
    expect([...checks].filter(([, check]) => !check()).map(([sentence]) => sentence)).toEqual([]);

    // Kapının cevabı toplam momenttir: canlı yazılmaz, kilidin altındaki metin cıvatayı taşımaktan söz etmez.
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['armRight']);
    const lockedText = [squash(bodyProse(concept.body)), ...concept.data.formulas.map((formula) => formula.note ?? ''), ...concept.cards.sticky.map((entry) => entry.text)].join(' ');
    expect(lockedText).not.toMatch(/değişmez|aynı kalır|cıvata\p{L}*\s+(?:taşı|gez|sök|kay|uzak|yakın|dışarı|ortada)|\d N·m/iu);
    // Kapıya bağlı yanılgı ilk sırada (kapalı kapının özetinde) durmaz ve kartı cevabı yazmaz.
    const own = predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : []));
    expect(own).toEqual(['couple-moment-depends-on-point']);
    expect(concept.data.misconceptions.map((ref) => ref.id)).toEqual(['zero-resultant-is-equilibrium', 'arm-to-application-point', own[0]]);
    const card = concept.misconceptions.find((entry) => entry.id === own[0])!.data;
    expect(`${card.whyWrong} ${card.correct}`).not.toMatch(/değişmez|aynı kalır|aynıdır|eşittir|F·d/iu);
    expect(concept.time.core.seconds, 'çekirdek süresi en çok 420 s').toBeLessThanOrEqual(420);
  });

  it('quiz: doğru seçenekler modelden çıkar, yerleri değişir, en uzun seçenek değildir; yanılgının cevabı seçeneklerdedir', () => {
    type Item = { id: string; prompt: string; options: Array<{ id: string; label: string }>; correct: string; explanation: string };
    const items = concept.cards.quiz as Item[];
    const [ice, wall, rod] = items as [Item, Item, Item];
    expect(items.map((item) => item.correct)).toEqual(['b', 'c', 'a']);
    for (const item of items) {
      const right = item.options.find((option) => option.id === item.correct)!;
      expect(Math.max(...item.options.filter((option) => option !== right).map((option) => option.label.length)), item.id).toBeGreaterThanOrEqual(right.label.length);
    }
    const label = (item: Item, id = item.correct) => squash(item.options.find((option) => option.id === id)!.label);

    // Buzdaki çubuk: bileşke sıfır (orta yerinde), moment sıfır değil (döner).
    const { right, left } = forcesOn({ x: 0, d: 0.4, pair: true });
    expect([right.fy + left!.fy, momentAbout(right, { x: 0, y: 0 }) + momentAbout(left!, { x: 0, y: 0 }) !== 0]).toEqual([0, true]);
    expect(label(ice)).toBe('Olduğu yerde döner');
    expect(label(ice, 'a')).toBe('Kıpırdamaz');

    // Duvardaki çubuk: aynı çift dipte ve uçta; tek kuvvette uçtaki daha büyüktür.
    const wallMoment = (at: number, forces: Force[]) => forces.reduce((sum, force) => sum + momentAbout({ ...force, x: force.x + at }, { x: 0, y: 0 }), 0);
    expect(wallMoment(0.3, [right, left!])).toBeCloseTo(wallMoment(2, [right, left!]), 9);
    expect(wallMoment(2, [right])).toBeGreaterThan(wallMoment(0.3, [right]));
    expect(label(wall)).toBe('İkisinde eşit');
    expect(label(wall, 'a')).toBe('Boştaki uçta');
    expect(squash(wall.explanation)).toContain("Çiftin momenti F·d'dir; duvara uzaklık bu çarpımda yok. Tek bir kuvvet olsaydı uçta daha büyük olurdu.");

    // Kendi boyunca çekilen çubuk: çizgi cıvatadan geçer; yanılgı uygulama yerine uzaklıkla çarpar.
    const pull: Force = { x: 0.5, y: 0, fx: 80, fy: 0 };
    expect(squash(rod.prompt)).toMatch(/cıvatadan 0,5 m uzaktaki ucundan, kendi boyunca 80 N ile/u);
    const moment = momentAbout(pull, { x: 0, y: 0 });
    expect(rod.options.map((option) => squash(option.label))).toEqual([Math.abs(moment), 80 * 0.5, 80 / 0.5].map((value) => `${value} N·m`));
    expect([moment, armOf(pull, { x: 0, y: 0 })].map(Math.abs)).toEqual([0, 0]);
    expect(label(rod)).toBe('0 N·m');

    // Doğru seçenek çekirdekte aynen yazmaz; seçenek bir hazır ayar düğmesinin adını taşımaz.
    const coreText = squash([bodyProse(concept.body), ...concept.cards.sticky.map((entry) => entry.text)].join(' ')).toLocaleLowerCase('tr');
    for (const item of [ice, wall]) expect(coreText).not.toContain(label(item).toLocaleLowerCase('tr'));
    const names = config.presets.map((preset) => preset.label);
    for (const option of items.flatMap((item) => item.options)) expect(names).not.toContain(option.label);
  });

  it('çözümlü örnek, "Sıra sende" ve bozulma örneği elle hesapla aynıdır; sayfadaki her sayının kaynağı vardır', () => {
    const { worked, breaks } = concept.data;
    // 0,3 m'lik anahtar, 200 N; açı kuvvet ile anahtar arasında.
    const wrench = (degrees: number) => ({ arm: 0.3 * Math.sin((degrees * Math.PI) / 180), moment: 200 * 0.3 * Math.sin((degrees * Math.PI) / 180) });
    expect([comma(wrench(60).arm, 2), wrench(60).moment.toFixed(0), wrench(90).moment.toFixed(0), comma(wrench(30).arm, 2), wrench(30).moment.toFixed(0)]).toEqual(['0,26', '52', '60', '0,15', '30']);
    const force = (degrees: number): Force => ({ x: 0.3, y: 0, fx: 200 * Math.cos((degrees * Math.PI) / 180), fy: 200 * Math.sin((degrees * Math.PI) / 180) });
    for (const degrees of [30, 60, 90]) expect(momentAbout(force(degrees), { x: 0, y: 0 })).toBeCloseTo(wrench(degrees).moment, 9);
    expect(squash(worked.intro)).toContain('0,3 m uzunluğundaki bir anahtarın ucuna 200 N uyguluyorsun. Kuvvet anahtara dik değil, onunla 60° açı yapıyor.');
    expect(worked.steps.map((step) => step.latex)).toEqual([undefined, 'd_\\perp = 0{,}3 \\cdot \\sin 60^\\circ = 0{,}26\\ \\text{m}', 'M = 200 \\cdot 0{,}26 = 52\\ \\text{N·m}']);
    expect(squash(worked.steps[2]!.text)).toBe("Aynı kuvvet dik uygulansa 60 N·m verir. Açı 30° olsa kol 0,15 m'ye, moment 30 N·m'ye iner.");

    // Sıra sende: cıvata −0,45 m, çizgiler ±0,25 m: sağdaki 50 × 0,7; soldaki ters yönde 50 × 0,2, toplamdan düşülür.
    // Sorulan iki sayı da artıdır: telefonun ondalık tuş takımında eksi tuşu olmayabilir.
    const faded = solve(worked.faded.given);
    expect(worked.faded.fields.map((field) => [squash(field.label), faded[field.quantity!]])).toEqual([['Sağdaki kuvvetin momenti', 35], ['Toplam moment', 35 - 10]]);
    expect(faded.mLeft).toBe(-10);
    expect(worked.faded.given).toEqual({ x: -0.45, d: 0.5, pair: true });
    // İşaret yalnızca sorunun metninden bulunabilir: iki kuvvetin yönü de yazar.
    const { right, left } = forcesOn({ x: -0.45, d: 0.5, pair: true });
    const way = ({ fy }: Force) => (fy > 0 ? 'yukarı' : 'aşağı');
    expect(squash(worked.faded.prompt)).toBe(
      `Levhada iki kuvvet de 50 N; sağdaki ${way(right)}, soldaki ${way(left!)}. Çiftin kolu 0,5 m, cıvata ortanın 0,45 m solunda. ` +
        'Cıvataya göre önce sağdaki kuvvetin momentini, sonra toplam momenti bul; saat yönünün tersi artı.',
    );
    expect(squash(worked.faded.fields[0]!.hint)).toContain('Sağdaki çizgi ortadan 0,25 m sağda.');
    expect(squash(breaks[1]!.why)).toContain(`50 N ile 40 N etkirse ${50 - 40} N'luk bir bileşke kalır.`);

    const known = new Map([
      ['0', 'M = 0, q3: 0 N·m'],
      ['10', 'baştaki iki pay ve eşit olmayan kuvvetlerin bileşkesi'],
      ['20', 'toplam ve sağdakinin düşürdüğü [N·m]'],
      ['30', 'görev [N·m]; örnekte açı ve momenti'],
      ['40', 'soldakinin momenti [N·m], q3 çeldiricisi, eşit olmayan kuvvet [N]'],
      ['50', 'her kuvvet [N]'],
      ['52', 'örnek: moment [N·m]'],
      ['60', 'örnek: açı (°) ve dik kuvvetin momenti [N·m]'],
      ['80', 'q3: kuvvet [N]'],
      ['160', 'q3 çeldiricisi [N·m]'],
      ['200', 'örnek: kuvvet [N]'],
      ['0,15', 'örnek: 30° iken kol [m]'],
      ['0,25', '"Sıra sende": çizginin yeri [m]'],
      ['0,3', 'anahtarın boyu [m]'],
      ['0,45', '"Sıra sende": cıvatanın yeri [m]'],
      ['0,5', '"Sıra sende": çiftin kolu; q3 uzaklık [m]'],
      ['0,6', 'cıvatanın yeri, görevdeki kol [m]'],
    ]);
    const texts = [
      ...stringsIn(concept.data).filter((entry) => PROSE_KEY.test(entry.at)),
      ...stringsIn(concept.cards).filter((entry) => !CARD_KEY.test(entry.at)),
      ...concept.misconceptions.flatMap((entry) => stringsIn(entry.data)),
      { at: 'gövde', text: bodyProse(concept.body) },
    ];
    const unknown = texts.flatMap(({ at, text }) => [...squash(text).matchAll(/\d+(?:,\d+)?/gu)].filter((match) => !known.has(match[0])).map((match) => `${at}: ${match[0]}`));
    expect(unknown).toEqual([]);
  });

  it('türetimin, ipuçlarının ve tekrar kartlarının yön sözcükleri modelden çıkar', () => {
    const { derivation, worked } = concept.data;
    const text = (index: number) => squash(derivation[index]!.text);
    const signWord = (value: number) => (value > 0 ? 'artı' : 'eksi');
    const turnWord = (value: number) => (value > 0 ? 'saat yönünün tersine' : 'saat yönünde');
    expect(derivation.map((step) => step.title)).toEqual(['Sağdaki kuvvet', 'Soldaki kuvvet', 'Toplam', 'Tek kuvvetin bıraktığı']);
    // d/2 − x ve d/2 + x, elle: cıvata sağdaki çizginin 0,1 m sağında.
    expect([solve({ x: 0.3, d: 0.4 }).mRight, solve({ x: 0.3, d: 0.4 }).mLeft]).toEqual([50 * (0.2 - 0.3), 50 * (0.2 + 0.3)].map((value) => Math.round(value * 1e6) / 1e6));
    expect(derivation[0]!.latex).toContain('F\\left(\\tfrac{d}{2} - x\\right)');
    expect(derivation[1]!.latex).toContain('F\\left(\\tfrac{d}{2} + x\\right)');
    expect(text(0)).toContain(`Cıvata çizginin sağına geçince parantez, onunla da moment ${signWord(solve({ x: 0.3, d: 0.4 }).mRight!)} olur.`);
    expect(text(1)).toBe(`Bu kuvvet aşağı bakar. Cıvata onun sağındayken levhayı ${turnWord(solve({ x: 0, d: 0.4 }).mLeft!)} döndürür.`);
    expect(forcesOn({ x: 0, d: 0.4, pair: true }).left!.fy).toBeLessThan(0);
    const { x, d } = worked.faded.given as { x: number; d: number };
    expect(squash(worked.faded.fields[1]!.hint)).toContain(`Soldaki çizgi cıvatanın ${-d / 2 > x ? 'sağında' : 'solunda'} kalır`);
    const backs = Object.fromEntries(concept.cards.flashcards.map((entry) => [entry.id, squash(entry.back)]));
    expect(backs.f1).toBe('Moment aldığın noktanın, kuvvetin etki çizgisine dik uzaklığı. Kuvvetin uygulandığı yere uzaklık değildir.');
    expect(backs.f2).toBe('Etki çizgisinin üstündeki bütün noktalara göre: orada kol sıfırdır.');
    expect(backs.f3).toBe("Bileşkesi sıfırdır. Momenti F·d'dir (d, iki etki çizgisinin arası) ve her noktaya göre aynıdır.");
    // Öteleme uzaklığı a: formülde, notunda ve kartta aynı harf. x cıvatanın yeridir; onunla yazılan F·x, çiftin momentini noktaya bağlardı.
    const shift = concept.data.formulas.find((formula) => formula.id === 'oteleme')!;
    expect(shift.latex).toBe('M_{\\text{çift}} = F\\,a');
    expect(squash(shift.note!)).toContain('çizgisine dik yönde a kadar ötelersen');
    expect(squash(concept.cards.flashcards.find((entry) => entry.id === 'f4')!.front)).toContain('çizgisine dik yönde a kadar öteleyince');
    expect(backs.f4).toBe('Momenti F·a olan bir kuvvet çifti.');
    expect(Object.values(sim.quantities).map((quantity) => quantity.symbol)).not.toContain('a');
    // Ötelenen kuvvetin eksik kalan momenti her noktaya göre F·a'dır.
    const { right } = forcesOn({ x: 0, d: 0.4, pair: true });
    for (const at of [{ x: 0, y: 0 }, { x: 0.6, y: 0 }, { x: -3, y: 2 }]) expect(momentAbout(right, at) - momentAbout({ ...right, x: right.x - 0.7 }, at)).toBeCloseTo(50 * 0.7, 9);
  });

  it('"Tek elle çevrilen direksiyon" kartı tek kuvveti gösterir: o durumda cıvata bir kuvvet de karşılar', () => {
    const card = concept.data.applications.find((entry) => entry.id === 'direksiyon')!;
    const preset = config.presets.find((entry) => entry.id === card.preset)!;
    const shown = solve(sim.normalize(preset.values, open));
    expect([shown.resultant, shown.m]).toEqual([50, 10]);
    expect(squash(card.description)).toContain('mil o elin kuvvetini de yana doğru karşılar');
  });
});
