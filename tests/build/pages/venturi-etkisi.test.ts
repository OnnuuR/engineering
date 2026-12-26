import { describe, expect, it } from 'vitest';
import { formatById } from '@/lib/sim/display';
import { evaluateConditions } from '@/lib/sim/conditions';
import { modelState } from '@/lib/sim/validity';
import { VENTURI_LOSS_FRACTION, parseVenturiParams, toVenturiInput } from '@/lib/sim/venturi.sim';
import { solveVenturi } from '@/lib/physics/venturi';
import { lossFraction, meterScale } from '@/components/sims/venturi/meter';
import type { SimParams } from '@/lib/sim/types';
import { stringsIn } from '../support/content';
import { bodyProse, comma, conceptOf, gridOf, presetStates, quantityOf, simOf, squash } from '../support/page';

const BERNOULLI = 'me.fluid-mechanics.bernoulli.bernoulli-equation';
const HIDROSTATIK = 'me.fluid-mechanics.fluid-statics.hydrostatic-pressure';
const SUREKLILIK = 'me.fluid-mechanics.kinematics.continuity';
const UC_BASINC = 'me.fluid-mechanics.bernoulli.three-pressures';
const VENTURI = 'me.fluid-mechanics.bernoulli.venturi-effect';

describe('sayfaya özgü iddialar', () => {
  /**
   * Venturi Etkisi sayfasında ulaşılabilen bütün durumlar: giriş hızının her adımı, sayfanın getirebildiği
   * her (p₁, kayıp) çiftiyle. Giriş hızı tek kontroldür; hattın basıncını ve kaybı yalnızca hazır ayarlar
   * (ve varsayılan durum) değiştirir: bu çiftler varsayılandan ve hazır ayarlardan okunur. Hazır ayar
   * giriş hızını atlayabilir (o anki debide kalır); çiftleri bu yüzden onun her değerinde okunur.
   */
  const venturiStates = () => {
    const concept = conceptOf(VENTURI);
    const sim = simOf(concept);
    const config = concept.data.sim!;
    const defaults = sim.normalize(config.defaults);
    const speeds = gridOf(sim.range('v1', defaults));
    const starts = [defaults, ...config.presets.flatMap((preset) => presetStates(sim, defaults, preset))];
    const lines = [...new Map(starts.map((params) => [`${params.p1}/${params.loss}`, { p1: Number(params.p1), loss: params.loss === true }])).values()];
    const states = lines.flatMap((line) => speeds.map((v1) => ({ ...defaults, ...line, v1 })));
    const solve = (params: SimParams) => sim.solve(params) as Record<string, number>;
    const full = meterScale(toVenturiInput(parseVenturiParams(defaults))).full;
    return { concept, sim, config, defaults, speeds, lines, states, solve, full };
  };

  it('Venturi: çekirdekte gaz ve hava yoktur; boşaltma katsayısına sayı verilmez; tek kontrol v₁, göstergeli çizim', () => {
    const { concept, config } = venturiStates();
    const { data, cards } = concept;
    const core = [
      data.hook,
      ...data.story!.map(({ say }) => say),
      ...stringsIn(data.predict).map((entry) => entry.text),
      ...stringsIn(config.challenges).map((entry) => entry.text),
      ...stringsIn(config.presets).map((entry) => entry.text),
      data.formulas[0]!.label,
      data.formulas[0]!.says ?? '',
      data.formulas[0]!.note ?? '',
      bodyProse(concept.body),
      ...stringsIn(cards.quiz).map((entry) => entry.text),
      ...stringsIn(cards.sticky).map((entry) => entry.text),
      cards.selfExplainPrompt,
    ].join('\n');
    // Sayfa yalnızca suyu gösterir; hava yalnızca derinleşte (karbüratör, maske, "Nerede bozulur?") geçer.
    expect(core).not.toMatch(/(?<!\p{L})(?:gaz|hava)/iu);
    expect(data.formulas.filter((formula) => !formula.depth).map((formula) => formula.id)).toEqual(['venturimeter']);
    // Modelde olmayan boşaltma katsayısı adıyla anılır, sayıyla verilmez: onu anan hiçbir cümlede rakam yoktur.
    const all = [
      ...stringsIn(data).map((entry) => entry.text),
      bodyProse(concept.body),
      ...stringsIn(cards).map((entry) => entry.text),
      ...concept.misconceptions.flatMap((entry) => stringsIn(entry.data)).map((entry) => entry.text),
    ];
    const sentences = all.flatMap((text) => squash(text).split(/(?<=[.!?])\s+/u));
    const coefficient = sentences.filter((sentence) => /boşaltma katsayı|debi katsayı|C_d|C_\{?d|\bC\s*=/u.test(sentence));
    expect(coefficient.length).toBeGreaterThan(0);
    expect(coefficient.filter((sentence) => /\d/.test(sentence))).toEqual([]);
    expect(data.formulas.map((formula) => formula.latex).join(' ')).not.toMatch(/C_/);
    // Tek kontrol giriş hızıdır; boğaz ve akışkan göstergenin ölçeği için sabittir, hazır ayarlar da onları değiştirmez.
    expect([...config.primary, ...config.secondary]).toEqual(['v1']);
    expect(config.view?.meter).toBe(true);
    for (const values of [config.defaults, ...config.presets.map((preset) => preset.values)]) {
      expect(values).toMatchObject({ fluid: 'water', a2: 12.5 });
    }
    expect(config.defaults).toMatchObject({ v1: 2, p1: 200000, loss: false });
    const others = [BERNOULLI, SUREKLILIK, HIDROSTATIK, UC_BASINC].flatMap((id) => conceptOf(id).data.sim!.presets);
    for (const preset of config.presets) {
      expect(others.map((other) => other.label), preset.label).not.toContain(preset.label);
      expect(others.map((other) => other.id), preset.id).not.toContain(preset.id);
    }
  });

  it('Venturi: "%10" yalnızca kayıplı ölçerin açıklamasında geçer ve modelin kayıp sabitidir', () => {
    const { concept, config, solve, defaults, sim } = venturiStates();
    const texts = [
      ...stringsIn(concept.data).map((entry) => ({ at: entry.at, text: entry.text })),
      { at: 'body', text: bodyProse(concept.body) },
      ...stringsIn(concept.cards).map((entry) => ({ at: `cards.${entry.at}`, text: entry.text })),
      ...concept.misconceptions.flatMap((entry) => stringsIn(entry.data).map((item) => ({ at: entry.id, text: item.text }))),
    ];
    const percent = texts.filter(({ text }) => /%\s*\d/u.test(text));
    const index = config.presets.findIndex((preset) => preset.id === 'kayipli-olcer');
    expect(percent.map(({ at }) => at)).toEqual([`sim.presets[${index}].description`]);
    const lossy = config.presets[index]!;
    expect(lossy.values.loss).toBe(true);
    expect(squash(lossy.description ?? '')).toContain(`Model kalıcı kaybı farkın %${VENTURI_LOSS_FRACTION * 100}'u sayar`);
    // Açıklamadaki kayıp, modelin o ayarda verdiği farkın aynı kesridir: 120 kPa'nın %10'u, 12 kPa.
    const solved = solve(sim.normalize(lossy.values, defaults));
    expect(solved.lossPressure! / solved.deltaP!).toBeCloseTo(VENTURI_LOSS_FRACTION, 12);
    expect(solved.p1! - solved.p3!).toBeCloseTo(solved.lossPressure!, 9);
    expect(squash(lossy.description ?? '')).toContain('çıkışta basınç girişten yalnızca 12 kPa düşük');
    expect(squash(formatById(sim, solved, 'lossPressure'))).toBe('12,0 kPa');
  });

  it('Venturi: her hazır ayarın hattı ve kaybı, her giriş hızında kavitasyonsuz ve model geçerli', () => {
    const { sim, defaults, lines, states, speeds } = venturiStates();
    // Varsayılan 200 kPa, "Hat basıncı iki katı" 400 kPa, "Kayıplı ölçer" 200 kPa ve kayıp açık.
    expect(lines).toEqual([
      { p1: 200000, loss: false },
      { p1: 400000, loss: false },
      { p1: 200000, loss: true },
    ]);
    expect(states).toHaveLength(lines.length * speeds.length);
    // Sayfada bulunan her hat basıncı kayıp açık da kapalı da sınanır (400 kPa ve kayıp açık bugün
    // ulaşılmaz; bir hazır ayar onu getirirse de güvenli olmalı).
    const pressures = [...new Set(lines.map((line) => line.p1))];
    const covered = pressures.flatMap((p1) => [false, true].flatMap((loss) => speeds.map((v1) => ({ ...defaults, p1, loss, v1 }))));
    expect(pressures).toEqual([200000, 400000]);
    expect(covered).toHaveLength(4 * speeds.length);
    let vacuum = 0;
    for (const params of covered) {
      const solved = sim.solve(params);
      expect([solved.cavitating, solved.unphysical, modelState(sim, solved)], JSON.stringify(params)).toEqual([false, false, 'ok']);
      if (solved.belowAtmosphere) vacuum++;
    }
    // Vakum ulaşılır (200 kPa'lık hatta 5,2 m/s'den başlar); uyarısı kapalı göstergenin okumaya devam ettiğini söyler. Canlı
    // anlatımın beşinci adımı da buna dayanır: su iyice hızlanınca dar yerdeki basınç dışarıdakinin altına iner.
    expect(vacuum).toBeGreaterThan(0);
  });

  it('Venturi: görevler kaydırıcı ızgarasında en az iki komşu adımda tamamlanır; hedef koşulu, onay her çözümü anlatır', () => {
    const { sim, config, defaults, speeds, lines, states, solve, full } = venturiStates();
    const holds = (params: SimParams, challenge: (typeof config.challenges)[number]) =>
      evaluateConditions(challenge.conditions, { ...params, ...sim.solve(params) });
    const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, defaults);
    // Hazır ayar o anki duruma uygulanır: öğrenci bir şey yapmadan durduğu iki durumdan, açılıştan ve gösterinin sonundan.
    const presets = config.presets.flatMap((preset) => [defaults, shown].map((idle) => sim.normalize(preset.values, idle)));
    for (const challenge of config.challenges) {
      for (const params of [defaults, shown, ...presets]) {
        expect(holds(params, challenge), `${challenge.id} ${JSON.stringify(params)}`).toBe(false);
      }
    }
    const [twice, small] = config.challenges;
    const start = solve(defaults);
    const completing = (challenge: (typeof config.challenges)[number]) => states.filter((params) => holds(params, challenge));
    // Her (p₁, kayıp) çiftinde aynı, komşu adımlar: fark ve debi hattın basıncına ve kayba bağlı değildir.
    const stepsOf = (challenge: (typeof config.challenges)[number]) =>
      lines.map((line) => completing(challenge).filter((params) => params.p1 === line.p1 && params.loss === line.loss).map((params) => params.v1));
    const adjacent = (values: unknown[]) => values.every((value, i) => i === 0 || speeds.indexOf(value as number) === speeds.indexOf(values[i - 1] as number) + 1);
    for (const found of stepsOf(twice!)) expect(found).toEqual([2.8, 2.9]);
    for (const found of stepsOf(small!)) expect(found).toEqual([0.5, 0.6, 0.7]);
    for (const challenge of [twice!, small!]) for (const found of stepsOf(challenge)) expect(adjacent(found)).toBe(true);

    // T1: hedef "yaklaşık 60 kPa: açılıştaki 30 kPa'nın iki katı"; 60 kPa açılış farkının iki katıdır ve koşulun
    // ortasındadır. Hedef, ipucu ve onay açılış durumuna göre yazılır, o anki duruma göre değil: gösteri kaydırıcıyı
    // 120 kPa'da bırakır ve oradan görev farkı yarıya indirtir ("iki katına çıkar" o yolda yanlıştı).
    const kpa0 = squash(formatById(sim, start as never, 'deltaP')).replace(/,0 kPa$/u, ' kPa');
    const q0 = `${comma(start.q!, 0)} L/s`;
    expect([kpa0, q0]).toEqual(['30 kPa', '10 L/s']);
    expect(squash(twice!.goal)).toBe(`Göstergeyi yaklaşık 60 kPa'ya getir: açılıştaki ${kpa0}'nın iki katı.`);
    const target = 2 * start.deltaP!;
    expect(target).toBe(60000);
    const bounds = twice!.conditions.map((condition) => Number('value' in condition ? condition.value : NaN));
    expect(bounds).toEqual([55000, 65000]);
    expect((bounds[0]! + bounds[1]!) / 2).toBe(target);
    expect(squash(twice!.hint ?? '')).toBe(`Debi açılıştaki ${q0}'nin √2 ≈ ${Math.SQRT2.toFixed(2).replace('.', ',')} katı olmalı.`);
    for (const text of [twice!.goal, twice!.hint ?? '', twice!.success]) expect(text).not.toMatch(/çıkar|çıktı|artır|indir/u);
    // Onay: fark açılışın yaklaşık iki katı (1,8-2,2), debi yaklaşık 1,4 katı (1,35-1,45), tamamlayan her durumda.
    expect(squash(twice!.success)).toBe(`Fark açılıştaki ${kpa0}'nın yaklaşık iki katı; debi ise açılıştaki ${q0}'nin yalnızca yaklaşık 1,4 katı.`);
    for (const params of completing(twice!)) {
      const solved = solve(params);
      const where = JSON.stringify(params);
      expect(solved.deltaP! / start.deltaP!, where).toBeGreaterThanOrEqual(1.8);
      expect(solved.deltaP! / start.deltaP!, where).toBeLessThanOrEqual(2.2);
      expect(solved.q! / start.q!, where).toBeGreaterThanOrEqual(1.35);
      expect(solved.q! / start.q!, where).toBeLessThanOrEqual(1.45 + 1e-9);
    }

    // T2: en büyük debi giriş hızı aralığının ucundadır; onda biri 3 L/s.
    const largest = solve({ ...defaults, v1: speeds.at(-1)! }).q!;
    expect(largest).toBeCloseTo(30, 9);
    expect(squash(small!.goal)).toBe(`Debiyi en büyük değerin yaklaşık onda birine indir: Q ≈ ${largest / 10} L/s.`);
    expect(small!.conditions.map((condition) => Number('value' in condition ? condition.value : NaN))).toEqual([2.5, 3.5]);
    expect(squash(small!.hint ?? '')).toBe(`Q = A₁v₁ ve A₁ = ${start.a1} cm².`);
    // Onay: debi en büyüğün onda biri dolayında (%8-12), fark tam ölçeğin yaklaşık yüzde biri (%0,5-1,5).
    expect(squash(small!.success)).toContain('Debi en büyüğün onda biri dolayında, fark ise tam ölçeğin yaklaşık yüzde biri');
    expect(full).toBe(300000);
    for (const params of completing(small!)) {
      const solved = solve(params);
      const where = JSON.stringify(params);
      expect(solved.q! / largest, where).toBeGreaterThanOrEqual(0.08);
      expect(solved.q! / largest, where).toBeLessThanOrEqual(0.12);
      expect(solved.deltaP! / full, where).toBeGreaterThanOrEqual(0.005);
      expect(solved.deltaP! / full, where).toBeLessThanOrEqual(0.015);
    }
  });

  it('Venturi: çekirdek cümleleri ulaşılabilen her durumda doğrudur (vakum, iki hat basıncı ve kayıp dahil)', () => {
    const { concept, defaults, states, solve, full, speeds } = venturiStates();
    const body = squash(bodyProse(concept.body));
    // Gövdede elle yazılmış sayı yoktur: iki hızı ve debiyi canlı değerler yazar.
    expect(body).not.toMatch(/\d/);
    for (const phrase of [
      'her saniye giren su kadarı dar yerden de geçer',
      'dar yerde basınç düşüktür',
      'Gösterge iki basıncı değil, farklarını okur',
      'Fark debinin karesiyle büyür: debi yarıya inince fark dörtte bire iner',
      'az su akarken ibre neredeyse kıpırdamaz',
      'basıncın çoğu geri gelir',
    ]) {
      expect(body).toContain(phrase);
    }
    const sticky = concept.cards.sticky.map((entry) => squash(entry.text));
    expect(sticky).toContain('Göstergedeki fark kayıp değildir: boğazdan sonra genişleyen bölümde basıncın çoğu geri gelir.');
    // Kapıdan önceki anlatım ve formül ile kilitli kapının altında görünen metin kapının cevabını yazmaz: ne "iki katı →
    // dört katı" çifti ne de derlemede gösterinin sonuyla yazılan fark (120 kPa, doğru seçeneğin açıklamasındaki sayı).
    // İki kesitin basıncı da canlı yazılmaz: farkları o sayıyı verirdi.
    const before = [...concept.data.story!.map(({ say }) => say), ...concept.data.formulas.flatMap(({ says, note }) => [says ?? '', note ?? ''])].map(squash);
    for (const text of [body, ...sticky, ...before]) expect(text).not.toMatch(/dört kat|120/u);
    expect(Array.from(concept.body.matchAll(/<Canli id="(\w+)"/gu), ([, id]) => id)).toEqual(['v1', 'v2', 'q']);
    const byLine = new Map<string, number>();
    for (const params of states) {
      const n = solve(params);
      const where = JSON.stringify(params);
      // Δp = p₁ − p₂ = ½ρ(v₂² − v₁²): kayıp ve hattın basıncı farkı değiştirmez.
      expect(n.deltaP, where).toBeCloseTo(n.p1! - n.p2!, 6);
      expect(n.deltaP, where).toBeCloseTo(n.dyn2! - n.dyn1!, 6);
      // Aynı su dar yerden de geçer: orada hızlıdır ve basıncı düşüktür.
      expect(n.v2! * n.a2!, where).toBeCloseTo(n.v1! * n.a1!, 9);
      expect(n.v2!, where).toBeGreaterThan(n.v1!);
      expect(n.p2!, where).toBeLessThan(n.p1!);
      const same = byLine.get(String(params.v1));
      if (same === undefined) byLine.set(String(params.v1), n.deltaP!);
      else expect(n.deltaP, where).toBeCloseTo(same, 6);
      // Basıncın çoğu geri gelir: boğazdan çıkışa yükseliş farkın en az yarısı (kayıpla %90, kayıpsız %100).
      expect((n.p3! - n.p2!) / n.deltaP!, where).toBeGreaterThanOrEqual(0.9 - 1e-12);
      // Kırmızı işaret yalnızca kayıp açıkken: kayıplı ölçer ayarı.
      const result = solveVenturi(toVenturiInput(parseVenturiParams(params)));
      expect(lossFraction(result, { full } as never) !== null, where).toBe(params.loss === true);
    }
    // Debi yarıya inince fark dörtte bire: ızgarada yarısı bulunan her hız; kesikli ibre de Δp/4'tedir.
    let halves = 0;
    for (const v1 of speeds) {
      const half = speeds.find((other) => Math.abs(other - v1 / 2) < 1e-9);
      if (half === undefined) continue;
      halves++;
      expect(solve({ ...defaults, v1: half }).deltaP! / solve({ ...defaults, v1 }).deltaP!).toBeCloseTo(0.25, 9);
    }
    expect(halves).toBeGreaterThan(20);
    // Az su akarken ibre neredeyse kıpırdamaz: en küçük debide fark tam ölçeğin binde ikisinden azdır.
    expect(solve({ ...defaults, v1: speeds[0]! }).deltaP! / full).toBeLessThan(0.002);
  });

  it('Venturi: kapının, quizin, kartların, yanılgının ve "Sıra sende"nin sayıları modelden gelir', () => {
    const { concept, sim, config, defaults, solve, speeds } = venturiStates();
    const { cards } = concept;
    const show = (params: SimParams, id: string) => squash(formatById(sim, sim.solve(params), id));
    const kpa = (params: SimParams) => show(params, 'deltaP').replace(/,0 kPa$/u, ' kPa');
    const choice = (item: string) => {
      const entry = cards.quiz.find((quiz) => quiz.id === item);
      if (entry?.type !== 'choice') throw new Error(`${item} seçmeli madde olmalı`);
      return { ...entry, labels: entry.options.map((option) => squash(option.label)), prompt: squash(entry.prompt), explanation: squash(entry.explanation ?? '') };
    };
    // Kapı: 30 kPa okunurken debi iki katına çıkarsa: gösteri giriş hızını, dolayısıyla debiyi iki katına çıkarır.
    const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, defaults);
    expect(solve(shown).q! / solve(defaults).q!).toBe(2);
    expect(squash(concept.data.predict.prompt)).toBe(`Venturimetrenin göstergesi ${kpa(defaults)} fark okuyor. Borudan her saniye geçen su iki katına çıkarsa gösterge ne okur?`);
    // q1: 30 kPa'dan 270 kPa'ya (varsayılan ve en büyük hız): fark 9, debi 3 katı; 81, farkın karesi.
    const fastest = { ...defaults, v1: speeds.at(-1)! };
    const q1 = choice('q1');
    expect(q1.prompt).toBe(`Gösterge ${kpa(defaults)}'dan ${kpa(fastest)}'ya çıktı. Debi kaç katına çıktı?`);
    const dpRatio = solve(fastest).deltaP! / solve(defaults).deltaP!;
    const qRatio = solve(fastest).q! / solve(defaults).q!;
    expect([dpRatio, qRatio]).toEqual([9, 3]);
    expect(q1.labels).toEqual([`${qRatio} katına`, `${dpRatio} katına`, `${dpRatio ** 2} katına`]);
    expect(q1.correct).toBe('a');
    expect(q1.explanation).toBe(`Fark ${dpRatio} katına çıktı; debi farkın karekökü gibi değişir: √${dpRatio} = ${qRatio}.`);
    // q2: iki hat, biri varsayılan hattın (200 kPa), öbürü "Hat basıncı iki katı" ayarının (400 kPa) basıncında;
    // özdeş ölçerlerde aynı fark aynı debidir. Hazır ayar giriş hızına dokunmaz: o anki debide kalır.
    const line = config.presets.find((preset) => preset.id === 'hat-basinci')!;
    expect(Object.keys(line.values)).not.toContain('v1');
    const doubled = sim.normalize(line.values, defaults);
    const [low, high] = [Number(defaults.p1) / 1000, Number(doubled.p1) / 1000];
    expect([low, high]).toEqual([200, 400]);
    const q2 = choice('q2');
    expect(q2.prompt).toBe(
      `Özdeş iki ölçer iki ayrı su hattına takılı ve ikisi de aynı farkı okuyor. Hatlardan birinin basıncı ${low} kPa, ` +
        `öbürününki ${high} kPa. Hangi hatta debi daha büyük?`,
    );
    expect(q2.labels).toEqual(['İkisinde aynı', `${high} kPa'lık hatta`, `${low} kPa'lık hatta`]);
    expect(q2.correct).toBe('a');
    // Hazır ayarın açıklaması: hattın basıncı 400 kPa; her giriş hızında giriş ve boğaz 200 kPa'lık hattakinden
    // aynı kadar yüksek, fark (ibre) ve debi aynı.
    expect(squash(line.description ?? '')).toBe(
      `Hattın basıncı ${high} kPa: tabloda giriş ve boğaz basıncı aynı kadar yüksek okunur. İbre yerinden oynamaz; ` +
        'aynı debide fark hattın basıncından bağımsızdır.',
    );
    for (const v1 of speeds) {
      const before = solve({ ...defaults, v1 });
      const after = solve(sim.normalize(line.values, { ...defaults, v1 }));
      const where = `v₁ = ${v1}`;
      expect(after.v1, where).toBe(v1);
      expect(after.p1! - after.p2!, where).toBeCloseTo(before.p1! - before.p2!, 6);
      expect(after.deltaP, where).toBe(before.deltaP);
      expect(after.q, where).toBe(before.q);
      expect(after.p1! - before.p1!, where).toBeCloseTo((high - low) * 1000, 6);
      expect(after.p2! - before.p2!, where).toBeCloseTo((high - low) * 1000, 6);
    }
    // q3: 120 kPa gösterinin farkı; kayıplı ölçerde çıkış girişten farkın küçük bir kesri (%10) kadar düşük.
    const q3 = choice('q3');
    expect(q3.prompt).toContain(`venturimetre ${kpa(shown)} okuyor`);
    expect(q3.labels[0]).toBe(`${kpa(shown)}'ya yakın`);
    const lossy = solve({ ...shown, loss: true });
    expect((lossy.p1! - lossy.p3!) / lossy.deltaP!).toBeLessThan(0.2);
    expect(lossy.p3!).toBeLessThan(lossy.p1!);
    expect(q3.correct).toBe('b');
    // q4: aynı debide daha dar boğaz: fark da kayıp da büyür.
    const narrow = solve({ ...shown, loss: true, a2: 10 });
    expect(narrow.deltaP!).toBeGreaterThan(lossy.deltaP!);
    expect(narrow.lossPressure!).toBeGreaterThan(lossy.lossPressure!);
    expect(narrow.q).toBe(lossy.q);
    expect(choice('q4').correct).toBe('a');
    // Kartlar: debi üçte birine inince fark dokuzda birine (s2'nin "yarıya → dörtte bire"sinden başka bir oran);
    // fark 4 katına çıkınca debi 2 katına.
    expect(solve({ ...defaults, v1: 1 }).deltaP! / solve({ ...defaults, v1: 3 }).deltaP!).toBeCloseTo(1 / 9, 12);
    expect(solve({ ...defaults, v1: 1 }).q! / solve({ ...defaults, v1: 3 }).q!).toBeCloseTo(1 / 3, 12);
    const card = (id: string) => squash(cards.flashcards.find((entry) => entry.id === id)!.back);
    const front = (id: string) => squash(cards.flashcards.find((entry) => entry.id === id)!.front);
    expect(front('f2')).toBe('Debi üçte birine inerse venturimetrenin farkı ne olur?');
    expect(card('f2')).toBe('Dokuzda birine iner: fark debinin karesiyle büyür.');
    expect(solve(shown).deltaP! / solve(defaults).deltaP!).toBe(4);
    expect(card('f3')).toMatch(/^2 katına/u);
    // Yanılgı: "120 kPa okuyorsa" gösterinin farkıdır.
    const loss = concept.misconceptions.find((entry) => entry.id === 'meter-reading-is-loss')!;
    expect(squash(loss.data.claim)).toContain(`${kpa(shown)} okuyorsa akış, ölçerden geçerken ${kpa(shown)} basınç kaybeder`);
    // "Sıra sende": soru modelin çözdüğü ölçeri ve farkı yazar; cevaplar 3,00 m/s ve 15,00 L/s.
    const { faded } = concept.data.worked;
    const given = sim.normalize(faded.given, defaults);
    const solved = solve(given);
    const prompt = squash(faded.prompt);
    for (const text of [`giriş kesiti ${solved.a1} cm²`, `boğaz ${show(given, 'a2')}`, `göstergesi ${show(given, 'deltaP')} okuyor`]) {
      expect(prompt).toContain(text);
    }
    expect(faded.fields.map((field) => show(given, quantityOf(field)))).toEqual(['3,00 m/s', '15,00 L/s']);
    // Çözümlü örnek ve "Sıra sende" Bernoulli'nin venturimetre durumunu (30 kPa) tekrar etmez.
    expect(solved.deltaP).not.toBe(solve(defaults).deltaP);
    // Çözümlü örneğin sayıları sabittir (canlı değil; açılışta canlı örnek 30 kPa yazardı) ve modelin v₁ = 5 m/s
    // durumundan gelir: 187,5 kPa → 5,00 m/s → 25,00 L/s.
    const worked = concept.data.worked;
    const used = [worked.intro, ...worked.steps.map((step) => step.text)].map(squash);
    expect(used.join(' ')).not.toMatch(/\{\{/u);
    const example = { ...defaults, v1: 5 };
    const ex = solve(example);
    const area1 = ex.a1! / 1e4;
    expect([show(example, 'deltaP'), show(example, 'v1'), show(example, 'q'), show(example, 'rho'), show(example, 'a1'), show(example, 'a2')]).toEqual([
      '187,5 kPa',
      '5,00 m/s',
      '25,00 L/s',
      '1000 kg/m³',
      '50,0 cm²',
      '12,5 cm²',
    ]);
    // Giriş varsayımdır, o anki okuma değil: simülasyondaki gösterge çoğu durumda başka bir sayı okur.
    expect(used[0]).toBe(`Simülasyondakiyle aynı ölçerde gösterge ${show(example, 'deltaP')} okuyor. Debiyi bu farktan geri hesaplayalım.`);
    expect(used[1]).toBe(`ρ = ${show(example, 'rho')}, A₁ = ${ex.a1} cm², A₂ = ${show(example, 'a2')}, göstergenin okuduğu fark Δp = ${show(example, 'deltaP')}.`);
    expect(used[2]).toBe(`A₁/A₂ = ${ex.areaRatio}, (A₁/A₂)² − 1 = ${ex.areaRatio! ** 2 - 1}`);
    const inside = (2 * ex.deltaP!) / (ex.rho! * (ex.areaRatio! ** 2 - 1));
    expect(used[3]).toBe(`v₁ = √(2 × 187 500 Pa / (${ex.rho} kg/m³ × ${ex.areaRatio! ** 2 - 1})) = √${inside} m/s = ${show(example, 'v1')}`);
    expect(ex.deltaP).toBe(187500);
    expect(used[4]).toBe(
      `Q = ${comma(area1, 3)} m² × ${show(example, 'v1')} = ${comma(ex.q! / 1000, 3)} m³/s = ${show(example, 'q')}`,
    );
    expect(squash(faded.fields[0]!.hint ?? '')).toContain(`A₁/A₂ = ${solved.areaRatio}`);
  });
});
