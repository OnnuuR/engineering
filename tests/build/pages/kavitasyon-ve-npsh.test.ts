import { describe, expect, it } from 'vitest';
import { readoutRows } from '@/components/sims/npsh/text';
import steam from '@/data/steam-table.json' with { type: 'json' };
import { isa } from '@/lib/physics/atmosphere';
import { evaluateConditions } from '@/lib/sim/conditions';
import type { SimParams } from '@/lib/sim/types';
import { stringsIn } from '../support/content';
import { comma, conceptOf, gridOf, simOf, squash, readingCore } from '../support/page';

/**
 * Kavitasyon ve NPSH sayfasına özgü iddialar: çekirdek cümleleri, kapı, görevler, hazır ayarlar, formüller, quiz, tekrar
 * kartları, çözümlü örnek ve Derinleş'in sayıları. Beklenen değerler burada elle yazılmış formüllerden gelir. Bütün
 * sayfaların ortak kuralları `content.test.ts`tedir.
 */
const concept = conceptOf('me.fluid-mechanics.pumps.cavitation-npsh');
const config = concept.data.sim!;
const sim = simOf(concept);
const sentencesOf = (text: string) => squash(text).split(/(?<=[.!?])\s+(?=[\p{Lu}\d]|z )/u).filter(Boolean);

interface State { t: number; z: number }
const G = 9.81;
const AIR = 101325;
/** Elle: suyun buhar basıncı [Pa], modelinkinden ayrı bir bağıntıyla (Wagner ve Pruss'un doyma denklemi) */
const vaporOf = (celsius: number): number => {
  const [t, critical] = [celsius + 273.15, 647.096];
  const x = 1 - t / critical;
  const sum = -7.85951783 * x + 1.84408259 * x ** 1.5 - 11.7866497 * x ** 3 + 22.6807411 * x ** 3.5 - 15.9618719 * x ** 4 + 1.80122502 * x ** 7.5;
  return 22.064e6 * Math.exp((critical / t) * sum);
};
/** Kayıpsız emme sınırı ve eldeki NPSH [m]; boruda 1 m kayıp, su 1000 kg/m³ */
const limitOf = (t: number, air = AIR) => (air - vaporOf(t)) / (1000 * G);
const availableOf = ({ t, z }: State, loss = 1) => limitOf(t) - z - loss;
/** Pompa girişinde kalacak mutlak durma basıncı [kPa] */
const inletOf = ({ z }: State) => AIR / 1000 - G * (z + 1);

const controls = [...config.primary, ...config.secondary];
const defaults = sim.normalize(config.defaults) as unknown as State;
const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, { ...defaults }) as unknown as State;
const grid = (id: keyof State): number[] => (controls.includes(id) ? gridOf(sim.range(id, { ...defaults })) : [defaults[id]]);
const states: State[] = grid('t').flatMap((t) => grid('z').map((z) => ({ t, z })));
const solve = (params: SimParams | State) => sim.solve({ ...params });
const near = (a: number, b: number, slack = 0.002) => Math.abs(a - b) < slack;
const cell = (params: SimParams | State, id: string) => squash(readoutRows(solve(params), false).find((row) => row.id === id)!.value);

type Challenge = (typeof config.challenges)[number];
const [hotTask, coldTask] = config.challenges as [Challenge, Challenge];
const holds = (params: SimParams | State, challenge: Challenge) => evaluateConditions(challenge.conditions, { ...params, ...solve(params) });

const body = concept.body
  .trim()
  .split(/\n\s*\n/u)
  .map((paragraph) => paragraph.replace(/<Canli id="(\w+)" \/>/gu, '{$1}').replaceAll('**', ''));
const cardText = (id: string) => stringsIn(concept.misconceptions.find((entry) => entry.id === id)!.data).map(({ text }) => squash(text)).join(' ');

describe('Kavitasyon ve NPSH', () => {
  it('çekirdek süresi, canlı anlatım dışında en çok 420 s', () => {
    expect(readingCore(concept)).toBeLessThanOrEqual(420);
  });

  it('kapının tek doğru seçeneği modelden: 90 °C’lik su 4 m yukarıdaki pompaya varmadan, boruda kaynar', () => {
    expect([defaults, shown]).toEqual([{ t: 20, z: 4 }, { t: 90, z: 4 }]);
    expect(squash(concept.data.predict.prompt)).toBe(
      "Bir pompa, 4 m aşağıdaki açık depodan 20 °C'lik suyu rahatça basıyor. Su 90 °C'ye ısıtılırsa pompa yine basar mı?",
    );
    // Sorunun düzeneği açılış ile gösterinin sonudur: soğukta sağlam, sıcakta eldeki NPSH elle hesapta da eksi.
    expect([solve(defaults).sound, solve(shown).starved]).toEqual([true, true]);
    expect([comma(availableOf(defaults), 2), comma(availableOf(shown), 2)]).toEqual(['5,09', '-1,83']);
    const { options } = concept.data.predict;
    expect(options.map(({ id, label }) => [id, squash(label)])).toEqual([
      ['sinir', "Basar: emme sınırı yine yaklaşık 10 m'dir"],
      ['akici', 'Basar, daha da kolay: sıcak su daha akıcıdır'],
      ['guc', 'Basmaz: motorun gücü sıcak suya yetmez'],
      ['kaynar', 'Basmaz: su daha emme borusunda kaynar'],
    ]);
    // Doğru seçenek modelin bölgesinden çıkar: su boruda kaynıyorsa pompa basamaz, nedeni kaynamadır.
    const verdict = solve(shown).starved ? ['kaynar'] : ['sinir', 'akici'];
    expect(options.filter((option) => option.correct).map(({ id }) => id)).toEqual(verdict);
    // Akıcılık kurtarmaz: kayıp sıfır olsa da, gerçek (90 °C'deki 965 kg/m³) yoğunlukla da sınır 4 m'nin altındadır.
    expect(availableOf(shown, 0)).toBeLessThan(0);
    expect(comma((AIR - vaporOf(90)) / (965.3 * G), 2)).toBe('3,29');
    const [inlet, boiling] = [comma(inletOf(shown), 1), comma(vaporOf(90) / 1000, 1)];
    expect([inlet, boiling]).toEqual(['52,3', '70,2']);
    const reason = `Su kaynamasaydı pompa girişinde ${inlet} kPa mutlak basınç kalırdı; oysa 90 °C'lik su ${boiling} kPa'da kaynar.`;
    expect(Object.fromEntries(options.map(({ id, feedback }) => [id, squash(feedback)]))).toEqual({
      sinir: `10 m soğuk suyun sınırıdır. ${reason}`,
      akici: `Akıcılık yalnızca borudaki kaybı azaltır, bu yetmez. ${reason}`,
      guc: `Suyu pompaya motor değil, hava basıncı iter. ${reason}`,
      kaynar: `${reason} Pompaya su yerine buhar gelir.`,
    });
    expect(options.map((option) => option.misconception?.id)).toEqual(['suction-limit-always-ten', undefined, 'stronger-pump-lifts-higher', undefined]);
  });

  it('kapıdan önceki anlatım ile kilitli kapının altındaki çekirdek kapının cevabını vermez', () => {
    const locked = [
      ...concept.data.story!.map(({ say }) => say),
      ...body,
      ...concept.cards.sticky.map((entry) => entry.text),
      ...concept.data.formulas.flatMap((formula) => [formula.says ?? '', formula.note ?? '']),
      concept.cards.selfExplainPrompt,
      ...sim.params.map((param) => param.hint ?? ''),
    ];
    // 90 °C ve ona yakın durumlar, pompanın sıcak suyu basamaması ve suyun boruda kaynaması çekirdekte geçmez.
    for (const text of locked) expect(squash(text)).not.toMatch(/9\d °C|85 °C|basamaz|basmaz|boruda kayna|borusunda kayna|varmadan|sıcak su|ısın/iu);
    // Canlı yazılan tek değer buhar basıncıdır; eldeki NPSH ve durum canlı yazılmaz.
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['pv']);
    const gated = [...new Set(concept.data.predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : [])))];
    expect(gated).not.toContain(concept.data.misconceptions[0]!.id);
    for (const id of gated) expect(cardText(id), id).not.toMatch(/90 °C|basamaz|boruda kayna|borusunda kayna|varmadan|kaynar/iu);
  });

  it('çekirdeğin her cümlesi ulaşılabilen her durumda doğrudur; tabloda olmayan cümle yoktur', () => {
    expect(states).toHaveLength(86 * 25);
    type Quantities = ReturnType<typeof solve>;
    type Check = (s: State, q: Quantities) => boolean;
    /** Tanım, soru, istek ya da duruma bağlı olmayan olgu */
    const always: Check = () => true;
    /** Suyun mutlak basıncı kendi buhar basıncına inince kaynadığı: 1 atm'de 100 °C dolayında */
    const vapor: Check = (s, q) => near(q.pv as number, vaporOf(s.t) / 1000, 0.01) && near(vaporOf(99.974) / 1000, 101.325, 0.05);
    const growth: Check = (s) => comma(vaporOf(20) / 1000, 1) === '2,3' && comma(vaporOf(80) / 1000, 1) === '47,4' && (s.t === 95 || vaporOf(s.t + 1) > vaporOf(s.t) * 1.03);
    const available: Check = (s, q) => (q.starved ? Number.isNaN(q.npsha) && availableOf(s) < 0 : near(q.npsha as number, availableOf(s)) && near(q.npsha as number, ((q.inlet as number) - (q.pv as number)) / G));
    /** Yükselince ve kayıp büyüyünce girişteki basınç, onunla eldeki NPSH azalır. */
    const falls: Check = (s, q) => near(q.inlet as number, inletOf(s)) && (s.z <= 0 || (q.inlet as number) < AIR / 1000 - G) && availableOf({ ...s, z: s.z + 1 }) < availableOf(s) && availableOf(s, 2) < availableOf(s);
    /** Üç bölge: eldeki gerekliden küçükse kavitasyon, eksiyse su boruda kaynar; karar iki basamakla. */
    const written = (s: State) => Math.round(availableOf(s) * 100) / 100;
    const border = (s: State) => Math.min(Math.abs(availableOf(s) - 2.995), Math.abs(availableOf(s) + 0.005)) < 0.0015;
    const regions: Check = (s, q) => border(s) || (q.sound === written(s) >= 3 && q.cavitating === (written(s) >= 0 && written(s) < 3) && q.starved === written(s) < 0);
    const required: Check = (_s, q) => q.npshr === 3;
    const loss: Check = (_s, q) => q.loss === 1;
    const margin: Check = (_s, q) => q.starved === true || near(q.margin as number, (q.npsha as number) - 3, 1e-9);
    const cold: Check = () => solve(defaults).sound === true && (solve(defaults).margin as number) > 2;
    const gate: Check = () => comma(inletOf(shown), 1) === '52,3' && comma(vaporOf(90) / 1000, 1) === '70,2' && inletOf(shown) < vaporOf(90) / 1000 && solve(shown).starved === true;
    const hotDone: Check = (s) => !holds(s, hotTask) || (s.z < 0 && near(availableOf({ ...s, z: s.z - 1 }) - availableOf(s), 1, 1e-9));
    const hotHint: Check = (s) => !holds(s, hotTask) || inletOf(s) > vaporOf(s.t) / 1000 + G * 2.99;
    const coldDone: Check = (s, q) => !holds(s, coldTask) || (q.cavitating === true && s.t <= 20 && s.z > 6);
    /** Ağrı Dağı'nın tepesinde (5137 m, standart atmosfer) su 83 °C'de kaynar; kıyıda 100 °C'de */
    const summit: Check = () => vaporOf(82.5) < isa(5.137).pressure && isa(5.137).pressure < vaporOf(83.5) && near(vaporOf(99.974) / 1000, 101.325, 0.05);
    /** Anlatımın çizdiği pompa: 20 °C'lik suda 4 m'de sağlam, 8 m'de çarkında kabarcık var */
    const tooHigh: Check = () => solve({ t: 20, z: 4 }).sound === true && solve({ t: 20, z: 8 }).cavitating === true;
    /** Pompayı alçaltmak, kaybı azaltmak ve suyu soğutmak eldeki NPSH'yi büyütür. */
    const remedies: Check = (s) => availableOf({ ...s, z: s.z - 1 }) > availableOf(s) && availableOf(s, 0.2) > availableOf(s) && availableOf({ ...s, t: s.t - 5 }) > availableOf(s);
    const table: ReadonlyArray<[string, Check]> = [
      ['Basınç çok düşerse su soğukken bile kaynar; çöken kabarcıklar pompanın metalini oyar.', tooHigh],
      ['Buna kavitasyon denir; NPSH da ona ne kadar pay kaldığını söyler.', available],
      // Canlı anlatım
      ["Su deniz kenarında 100 °C'de kaynar.", summit],
      ["Ağrı Dağı'nın tepesinde 83 °C yeter: orada hava suya daha az bastırır.", summit],
      ['Basınç düştükçe su daha kolay kaynar.', growth],
      ['Bu pompa da çalışırken girişindeki basıncı düşürür; suyu boruya dışarıdaki hava iter.', falls],
      ['Pompa çok yukarıdaysa girişteki basınç çok düşer.', falls],
      ['Su soğukken bile kaynar, buhar kabarcıkları doğar: buna kavitasyon denir.', tooHigh],
      ['Dönen çarkın kenarına doğru basınç yeniden artar, kabarcıklar bir anda çöker.', always],
      ['Boşluğa dolan su metale çekiç gibi vurur, onu oyar.', always],
      ['Çözüm, girişteki basıncı yüksek tutmak.', available],
      ['Pompayı suya yakın koy, gelen boruyu kısa ve geniş yap, suyu serin tut.', remedies],
      ["Havanın itişinden buhar basıncını, yüksekliği ve boru kaybını çıkar: kalan pay NPSH'dir.", available],
      ['Pay azsa su pompanın içinde kaynar.', regions],
      // Kapı
      ["Bir pompa, 4 m aşağıdaki açık depodan 20 °C'lik suyu rahatça basıyor.", cold],
      ["Su 90 °C'ye ısıtılırsa pompa yine basar mı?", always],
      ['10 m soğuk suyun sınırıdır.', () => limitOf(20).toFixed(0) === '10' && limitOf(90) < 4],
      ["Su kaynamasaydı pompa girişinde 52,3 kPa mutlak basınç kalırdı; oysa 90 °C'lik su 70,2 kPa'da kaynar.", gate],
      ['Akıcılık yalnızca borudaki kaybı azaltır, bu yetmez.', () => availableOf(shown, 0) < 0],
      ['Suyu pompaya motor değil, hava basıncı iter.', always],
      ['Pompaya su yerine buhar gelir.', gate],
      ['Suyu kaynatmanın iki yolu vardır: ısıtmak ya da basıncını düşürmek.', growth],
      ['Suyun kaynadığı basınca buhar basıncı ($p_v$) denir; sıcaklıkla hızla büyür, şu an {pv}.', (s, q) => vapor(s, q) && growth(s, q)],
      ['Soğuk suda küçüktür, ama sıfır değildir.', () => vaporOf(20) > 0 && vaporOf(20) < 0.03 * AIR],
      ['Pompa suyu çekmez: girişindeki basıncı düşürür, suyu ona dışarıdaki hava iter.', always],
      ['Su yükseldikçe ($z$) ve boruda sürtündükçe ($h_L$) basıncı azalır.', falls],
      ['Girişteki basınç, hız payıyla birlikte, buhar basıncını ne kadar aşıyorsa o kadar pay vardır.', available],
      ['Bu paya eldeki NPSH (net pozitif emme yükü) denir.', available],
      ['Su çarkın girişinde, çark gözünde hızlanır; basıncı bir vadiye iner.', always],
      ['Vadinin derinliği, pompanın istediği en az paydır: gerekli NPSH.', required],
      ['Eldeki ondan küçükse vadide kabarcıklar doğar: kavitasyon.', regions],
      ['İleride basınç yeniden yükselince kabarcıklar bir anda çöker; boşluğa dolan su metale çarpar, onu oyar.', always],
      // Formüllerin cümlesi ve notu
      ['Suyun kaynamasına kaç metrelik pay kaldığını verir: havanın itişinden buhar basıncını, yüksekliği ve boru kaybını çıkar.', (s, q) => available(s, q) && near(q.limit as number, limitOf(s.t))],
      ['Üstü açık depo içindir.', always],
      ['Basınçlar mutlaktır: sıfırı, hiç hava olmayan boşluktur.', (_s, q) => (q.pv as number) > 0 && (q.inlet as number) > 0],
      ['Pompa su yüzeyinin altındaysa z eksidir; simülasyonda h_L 1 m.', (s, q) => q.z === s.z && loss(s, q)],
      ['Suyun elindeki pay, pompanın istediği paydan küçük olmamalı; yoksa çarkta kabarcıklar doğar.', regions],
      ['NPSH_r pompanın kataloğunda yazar; simülasyonda 3 m.', required],
      ['İkisini eşitlemek yetmez, arada pay bırak: ilk kabarcıklar daha önce başlar.', margin],
      ["20 °C'lik su 2,3 kPa mutlak basınçta, 80 °C'lik su 47,4 kPa'da kaynar.", growth],
      ["Eldeki NPSH, gerekli NPSH'den küçük olmamalı.", regions],
      ['Pompa yükseldikçe ve emme borusunda kayıp arttıkça eldeki azalır.', falls],
      ['Kabarcık basıncın düştüğü yerde doğar, yeniden yükseldiği yerde çöker.', always],
      ['Metali oyan çökmedir.', always],
      ['Kabarcık neden doğduğu yeri değil, biraz ilerisini oyar?', always],
      ['Kendi kelimelerinle yaz.', always],
      ['Su en az 90 °C iken pompayı kavitasyonsuz çalıştır.', always],
      ['T ≥ 90 °C, kavitasyon yok', always],
      ['Sıcak suyun buhar basıncı büyük; girişteki basınç daha da büyük olmalı.', hotHint],
      ['Onu hangi kontrol artırır?', always],
      ["Pompa su yüzeyinin altında: indiği her metre eldeki NPSH'ye 1 m ekliyor.", hotDone],
      ['Su en çok 20 °C iken çark gözünde kavitasyon başlat.', always],
      ['T ≤ 20 °C, kavitasyon', always],
      ['Soğuk suyun buhar basıncı küçüktür, ama sıfır değildir.', () => vaporOf(20) > 0 && vaporOf(20) < 0.03 * AIR],
      ['Girişteki basıncı ona yaklaştır.', (s) => !holds(s, coldTask) || inletOf(s) - vaporOf(s.t) / 1000 < 3 * G],
      ['Soğuk suda da kavitasyon olur.', coldDone],
      ['Kabarcıklar vadide doğuyor, basıncın yükseldiği yamaçta çöküyor.', coldDone],
    ];
    const { predict } = concept.data;
    const core = [
      ...sentencesOf(concept.data.hook),
      ...concept.data.story!.flatMap(({ say }) => sentencesOf(say)),
      ...sentencesOf(predict.prompt),
      ...predict.options.flatMap((option) => sentencesOf(option.feedback)),
      ...body.flatMap(sentencesOf),
      ...concept.data.formulas.filter((formula) => !formula.depth).flatMap((formula) => [formula.says ?? '', formula.note ?? ''].flatMap(sentencesOf)),
      ...concept.cards.sticky.flatMap((entry) => sentencesOf(entry.text)),
      ...sentencesOf(concept.cards.selfExplainPrompt),
      ...config.challenges.flatMap((c) => [c.goal, c.hint, c.success].flatMap(sentencesOf)),
      ...config.challenges.map((c) => squash(c.short ?? '')),
    ];
    const checks = new Map(table.map(([sentence, check]) => [squash(sentence), check]));
    expect(core.filter((sentence) => !checks.has(sentence))).toEqual([]);
    expect([...checks.keys()].filter((sentence) => !core.includes(sentence))).toEqual([]);
    const wrong: string[] = [];
    for (const state of states) {
      const q = solve(state);
      for (const [sentence, check] of checks) if (!check(state, q)) wrong.push(`${JSON.stringify(state)}: ${sentence}`);
    }
    expect(wrong.slice(0, 10)).toEqual([]);
  });

  it('görevler: her başlangıçtan en az dört değer tamamlar; koşul tablonun yazdığıyla aynıdır', () => {
    const along = (id: keyof State, start: State, challenge: Challenge) => grid(id).filter((value) => holds(sim.normalize({ [id]: value }, { ...start }), challenge));
    // Gösteri sonunda yalnızca pompa iner, açılışta yalnızca pompa çıkar; öbür görev iki kontrolü de ister.
    expect(along('z', shown, hotTask)).toEqual([-4, -3.5, -3, -2.5, -2, -1.5, -1]);
    expect(along('z', defaults, coldTask)).toEqual([6.5, 7, 7.5, 8]);
    for (const [start, challenge] of [[defaults, hotTask], [shown, coldTask]] as const) {
      expect([...along('t', start, challenge), ...along('z', start, challenge)]).toEqual([]);
    }
    for (const [t, first] of [[90, -1], [93, -2], [95, -2.5]] as const) expect(along('z', { t, z: 4 }, hotTask).at(-1), String(t)).toBe(first);
    for (const t of [10, 15, 20]) expect(along('z', { t, z: 0 }, coldTask), String(t)).toEqual([6.5, 7, 7.5, 8]);
    const mismatched: string[] = [];
    for (const state of states) {
      const verdict = cell(state, 'region');
      if (holds(state, hotTask) !== (state.t >= 90 && verdict === 'Kavitasyon yok')) mismatched.push(`sıcak ${JSON.stringify(state)}`);
      if (holds(state, coldTask) !== (state.t <= 20 && verdict === 'Çark gözünde kavitasyon')) mismatched.push(`soğuk ${JSON.stringify(state)}`);
      const available = cell(state, 'npsha');
      const number = Number(available.replace(' m', '').replace(',', '.'));
      if (verdict !== (available === '—' ? 'Su pompaya varmadan kaynıyor' : number < 3 ? 'Çark gözünde kavitasyon' : 'Kavitasyon yok')) mismatched.push(`durum ${JSON.stringify(state)}: ${available}`);
    }
    expect(mismatched).toEqual([]);
  });

  it('hazır ayarlar: durum ve sayılar elle; hiçbiri görev tamamlamaz', () => {
    expect(config.presets.map(({ id, label, values }) => [id, label, values])).toEqual([
      ['sinirda', 'Pay çok az', { t: 60, z: 4 }],
      ['yukarida', 'Pompa çok yukarıda', { t: 30, z: 8 }],
      ['alcakta', 'Sıcak su, pompa yüzeyin altında', { t: 85, z: -3 }],
    ]);
    const [edge, high, low] = config.presets.map(({ values }) => availableOf(values as unknown as State)) as [number, number, number];
    expect(config.presets.map((preset) => squash(preset.description!))).toEqual([
      `Su 60 °C, pompa 4 m yukarıda: eldeki NPSH ${comma(edge, 2)} m, pay ${comma(edge - 3, 2)} m.`,
      `Su 30 °C, pompa 8 m yukarıda: eldeki NPSH ${comma(high, 2)} m. Kabarcıklar çark gözünde doğar.`,
      `Su 85 °C, pompa su yüzeyinin 3 m altında: eldeki NPSH ${comma(low, 2)} m, pay ${comma(low - 3, 2)} m.`,
    ]);
    expect(config.presets.map(({ values }) => cell(values, 'region'))).toEqual(['Kavitasyon yok', 'Çark gözünde kavitasyon', 'Kavitasyon yok']);
    for (const preset of config.presets) {
      // İki parametreyi de verir: başlangıç durumu sonucu değiştirmez.
      expect(Object.keys(preset.values).sort()).toEqual(['t', 'z']);
      for (const challenge of config.challenges) expect(holds(preset.values, challenge), `${preset.id} ${challenge.id}`).toBe(false);
    }
  });

  it('formüller, tekrar kartları ve türetim tam metniyle; bağıntılar modelle aynı sayıyı verir', () => {
    const difference = '\\frac{p_\\text{atm} - p_v}{\\rho g}';
    // Koşulun adı "kavitasyonsuz" demez: ilk kabarcıklar pay bitmeden başlar.
    expect(concept.data.formulas.map(({ id, label, latex, depth }) => [id, label, latex, depth])).toEqual([
      ['eldeki', 'Eldeki NPSH', `\\begin{aligned} \\mathrm{NPSH}_a &= ${difference} \\\\[4pt] &\\quad - z - h_L \\end{aligned}`, false],
      ['kosul', 'Çalışma koşulu', '\\mathrm{NPSH}_a \\ge \\mathrm{NPSH}_r', false],
      ['yukseklik', 'Pompanın en büyük yüksekliği', `\\begin{aligned} z_\\text{en çok} &= ${difference} \\\\[4pt] &\\quad - h_L - \\mathrm{NPSH}_r \\end{aligned}`, true],
    ]);
    expect(squash(concept.data.formulas[2]!.note!)).toBe(`Hiç pay bırakmayan sınırdır. Simülasyondaki pompada 20 °C'lik su için ${comma(limitOf(20) - 1 - 3, 2)} m, 80 °C'lik su için ${comma(limitOf(80) - 1 - 3, 2)} m.`);
    for (const state of states) {
      const q = solve(state) as Record<string, number>;
      if (!near(q.highest!, limitOf(state.t) - 1 - 3) || (!q.starved && !near(q.npsha!, (AIR - vaporOf(state.t)) / (1000 * G) - state.z - 1))) throw new Error(JSON.stringify(state));
    }
    expect(concept.data.derivation.map(({ title, latex }) => [title, latex])).toEqual([
      ['Su yüzeyinden pompa girişine', '\\frac{p_\\text{atm}}{\\rho g} = \\frac{p}{\\rho g} + \\frac{V^2}{2g} + z + h_L'],
      ['Girişteki durma basıncı', '\\frac{p_0}{\\rho g} = \\frac{p}{\\rho g} + \\frac{V^2}{2g} = \\frac{p_\\text{atm}}{\\rho g} - z - h_L'],
      ['Buhar basıncını çıkar', '\\mathrm{NPSH}_a = \\frac{p_0 - p_v}{\\rho g}'],
      ['Kapalı depo', '\\mathrm{NPSH}_a = \\frac{p_\\text{depo} - p_v}{\\rho g} - z - h_L'],
    ]);
    expect(squash(concept.data.derivation[3]!.text)).toBe("Yüzeyde hava basıncı yerine deponun basıncı vardır. Depodaki su kaynama noktasındaysa ilk terim sıfırdır: eldeki NPSH'yi yalnızca pompayı su yüzeyinin altına indirmek sağlar.");
    expect(concept.data.worked.faded.fields.map(({ hint }) => squash(hint))).toEqual(["Önce (p_atm − p_v)/(ρg): kPa farkını 9,81'e böl. Sonra z ile h_L'yi çıkar.", "NPSH_a'yı 3 m'ye eşitle, z'yi çöz."]);
    // Türetimin adımları sayıyla: girişte 2 m/s, 20 °C, z = 4 m. Hız durma basıncının içinde kalır ve sadeleşir.
    const p = AIR - 1000 * G * (4 + 1) - 500 * 2 ** 2;
    expect(solve({ t: 20, z: 4 }).inlet as number).toBeCloseTo((p + 500 * 2 ** 2) / 1000, 9);
    expect((p + 500 * 2 ** 2 - vaporOf(20)) / (1000 * G)).toBeCloseTo(solve({ t: 20, z: 4 }).npsha as number, 3);
    // Dar ekranın yazımı aynı eşitliklerdir.
    for (const { latex, latexNarrow } of [...concept.data.derivation, ...concept.data.worked.steps]) {
      if (latexNarrow) expect(latexNarrow.replace(/\\begin\{aligned\} | \\end\{aligned\}| \\\\\[4pt\]|&/g, '').replace(/ +/g, ' ')).toBe(latex);
    }

    expect(concept.cards.flashcards.map(({ front, back }) => [squash(front), squash(back)])).toEqual([
      ['Su hangi koşulda kaynar?', `Mutlak basıncı, o sıcaklıktaki buhar basıncına inince: 20 °C'de ${comma(vaporOf(20) / 1000, 1)} kPa, 80 °C'de ${comma(vaporOf(80) / 1000, 1)} kPa.`],
      ['Açık depodan emen pompada eldeki NPSH nasıl bulunur?', 'NPSH_a = (p_atm − p_v)/(ρg) − z − h_L. Basınçlar mutlaktır; pompa su yüzeyinin altındaysa z eksidir.'],
      ['Kavitasyonda metali ne oyar?', 'Kabarcıkların çökmesi: basınç yeniden buhar basıncını aşınca buhar bir anda suya döner, dolan su metale çarpar.'],
      ['Pompanın debisi neden emme vanasıyla kısılmaz?', "Kısılan vana emme tarafında yük kaybını büyütür, eldeki NPSH'yi küçültür. Debi, pompadan sonraki basma vanasıyla kısılır."],
    ]);
  });

  it('quiz: doğru seçenekler elle hesapla; yerleri farklı, uzunluğuyla ayrılmaz, çekirdekte aynen yazmaz', () => {
    const quiz = concept.cards.quiz.map((item) => {
      if (item.type !== 'choice') throw new Error(`${item.id} seçmeli olmalı`);
      return { ...item, labels: item.options.map((option) => squash(option.label)), right: squash(item.options.find((option) => option.id === item.correct)!.label), ask: squash(item.prompt), why: squash(item.explanation) };
    });
    const [valve, plateau, remedy] = quiz as [(typeof quiz)[number], (typeof quiz)[number], (typeof quiz)[number]];
    expect(quiz.map((item) => item.correct)).toEqual(['c', 'a', 'b']);

    expect(valve.ask).toBe('Yarı kapalı bir vananın dar aralığında basınç buhar basıncına iniyor, vananın çıkışında yeniden yükseliyor. Metal en çok nerede oyulur?');
    expect(valve.labels).toEqual(['Vananın girişinde', 'Dar aralıkta', 'Vananın çıkışında']);
    // Oyuk, soruda basıncın yeniden yükseldiği yerdedir.
    expect(valve.right.toLocaleLowerCase('tr')).toBe(/, (.+) yeniden yükseliyor/.exec(valve.ask)![1]);
    expect(valve.why).toBe('Kabarcıklar dar aralıkta doğar, çıkışta basınç yükselince çöker. Oyan, çökmeleridir.');

    expect(plateau.ask).toBe(`Deniz seviyesinde 20 °C'lik suyun kayıpsız emme sınırı ${comma(limitOf(20), 1)} m'dir. 2000 m yükseklikteki bir yaylada aynı suyun sınırı ne olur?`);
    const air = isa(2).pressure;
    const there = limitOf(20, air);
    expect(plateau.labels).toEqual(['Küçülür', 'Aynı kalır', 'Büyür']);
    expect(plateau.right).toBe(there < limitOf(20) ? 'Küçülür' : 'Büyür');
    expect(plateau.why).toBe(`Suyu iten hava basıncıdır: yaylada ${comma(AIR / 1000, 1)} kPa yerine ${comma(air / 1000, 1)} kPa. Sınır ${comma(there, 1)} m'ye iner.`);

    expect(remedy.ask).toBe('Kavitasyon yapan bir pompanın yeri de debisi de değiştirilemiyor. Hangisi kavitasyonu azaltır?');
    expect(remedy.labels).toEqual(['Motorunu daha güçlüsüyle değiştirmek', 'Emme borusunu daha kalınıyla değiştirmek', 'Emme borusuna yarı kapalı bir vana koymak']);
    // Yer ve debi sabitken eldeki NPSH'yi yalnızca kayıp değiştirir: kalın boru azaltır, vana artırır, motor ona girmez.
    const lossAfter = [1, 0.4, 2];
    const gains = lossAfter.map((loss) => availableOf({ t: 70, z: 4 }, loss) - availableOf({ t: 70, z: 4 }));
    expect(remedy.right).toBe(remedy.labels[gains.indexOf(Math.max(...gains))]);
    expect(remedy.why).toBe('Kalın boruda yük kaybı küçülür, eldeki NPSH artar. Motorun gücü ona girmez; vana kaybı büyütür.');

    const core = [...body, ...concept.cards.sticky.map((entry) => entry.text)].map(squash);
    for (const item of quiz) {
      const longest = Math.max(...item.options.filter((option) => option.id !== item.correct).map((option) => [...option.label].length));
      expect([...item.right].length, item.id).toBeLessThanOrEqual(longest + 2);
      for (const text of core) expect(text, item.id).not.toContain(item.right);
    }
    expect(quiz.map((item) => item.misconception?.id).sort()).toEqual(concept.data.misconceptions.map((entry) => entry.id).sort());
  });

  it('çözümlü örnek ve "Sıra sende" elle hesapla tutar', () => {
    const { worked } = concept.data;
    expect(squash(worked.intro)).toBe("Deniz seviyesindeki açık bir depoda 70 °C'lik su var. Pompa, su yüzeyinin 2 m üstüne konacak. Emme borusunun yük kaybı 1,5 m, katalogda gerekli NPSH 3 m. Çalışma koşulu sağlanır mı, pay kaç metredir?");
    const [air, vapor] = [101.3, Math.round(vaporOf(70) / 100) / 10];
    const limit = (air - vapor) / G;
    const available = limit - 2 - 1.5;
    expect(worked.steps.map((step) => squash(step.text))).toEqual([
      `p_atm = ${comma(air, 1)} kPa ve buhar tablosundan p_v = ${comma(vapor, 1)} kPa; ikisi de mutlak. ρg = 9,81 kN/m³.`,
      `20 °C'lik suda ${comma(limitOf(20), 2)} m olurdu.`,
      `NPSH_a = ${comma(limit, 2)} m − 2 m − 1,5 m = ${comma(available, 2)} m`,
      `${comma(available, 2)} m, gerekli 3 m'den büyük: koşul sağlanır, ama pay yalnızca ${comma(available - 3, 2)} m. Pompa 1 m alçaltılırsa ya da daha kalın boruyla kayıp 1 m azaltılırsa pay ${comma(available - 3 + 1, 2)} m olur.`,
    ]);
    const tex = (value: number, digits: number) => comma(value, digits).replace(',', '{,}');
    expect(worked.steps[1]!.latex).toBe(`\\frac{p_\\text{atm} - p_v}{\\rho g} = \\frac{${tex(air, 1)} - ${tex(vapor, 1)}}{9{,}81} = ${tex(limit, 2)}\\ \\text{m}`);
    const { faded } = worked;
    expect(squash(faded.prompt)).toBe(
      `Deniz seviyesindeki açık bir depodan 55 °C'lik su (p_v = ${comma(vaporOf(55) / 1000, 1)} kPa), su yüzeyinin 3,5 m üstündeki bir pompayla basılıyor. Emme borusunun yük kaybı 1 m, pompanın gerekli NPSH'si 3 m. Eldeki NPSH'yi ve çalışma koşulu bozulmadan pompanın su yüzeyinin en çok kaç metre üstüne konabileceğini bul.`,
    );
    // z + h_L = 4,5 m, gerekli NPSH'den (3 m) de iki cevaptan (4,22 ve 4,72 m) da başkadır: birini öbürünün yerine koyan aynı sayıyı bulamaz.
    expect(faded.given).toEqual({ t: 55, z: 3.5 });
    const answers = Object.fromEntries(faded.fields.map((field) => [field.id, solve(faded.given)[field.quantity!] as number]));
    expect(answers.eldeki).toBeCloseTo(limitOf(55) - 3.5 - 1, 2);
    expect(answers.yukseklik).toBeCloseTo(limitOf(55) - 1 - 3, 2);
    // İki cevap da artıdır: ondalık tuş takımında eksi yoktur. Sorudaki yuvarlanmış basınçla bulan da doğru sayılır.
    for (const [id, expected] of [['eldeki', (101.3 - 15.8) / G - 4.5], ['yukseklik', (101.3 - 15.8) / G - 4]] as const) {
      const field = faded.fields.find((entry) => entry.id === id)!;
      expect(answers[id]).toBeGreaterThan(1);
      expect(Math.abs(expected - answers[id]!) / answers[id]!).toBeLessThan(field.tolerance);
      expect(Math.abs(3.5 + 1 - answers[id]!) / answers[id]!).toBeGreaterThan(field.tolerance);
    }
  });

  it('Derinleş’teki sayılar ve hükümler elle hesapla tutar', () => {
    const { assumptions, breaks, applications } = concept.data;
    expect(assumptions.map(squash)).toEqual([
      'Bütün basınçlar mutlaktır; depo açıktır ve deniz seviyesindedir',
      "Debi tektir: emme borusunun yük kaybı hep 1 m, pompanın gerekli NPSH'si hep 3 m",
      'Simülasyonda kabarcıklar pay eksiye düşünce başlar. Gerçekte ilk kabarcıklar daha önce başlar',
      'Suyun yoğunluğu 1000 kg/m³ alınır. Sıcak su biraz daha hafif olduğundan gerçek sınır en çok 0,17 m daha yüksektir',
      'Suda çözünmüş gaz yoktur',
      'Çizgi girişe kadar hız yükünü de içerir. Vadinin derinliği ölçeklidir ve gerekli NPSH kadardır; genişliği ile yamacı şematiktir',
    ]);
    // Simülasyonda kabarcık, su pompaya ulaşıyorken yalnızca tablo payı eksi yazınca vardır; pay 0,00 m iken yoktur.
    const mismatched = states.filter((state) => {
      const { sound, starved } = solve(state);
      return !starved && sound === cell(state, 'margin').startsWith('−');
    });
    expect(mismatched).toEqual([]);
    expect([cell({ t: 80, z: 1.5 }, 'margin'), cell({ t: 80, z: 1.5 }, 'region')]).toEqual(['0,00 m', 'Kavitasyon yok']);
    // Sabit yoğunluğun payı, buhar tablosundaki doymuş suyun özgül hacmiyle: en çok 0,17 m, hep eksik yönde.
    const volumeOf = (t: number) => {
      const i = steam.saturation.findIndex((row) => row[1]! >= t);
      const [a, b] = [steam.saturation[i - 1]!, steam.saturation[i]!];
      return a[2]! + ((t - a[1]!) / (b[1]! - a[1]!)) * (b[2]! - a[2]!);
    };
    const gaps = grid('t').map((t) => limitOf(t) * (volumeOf(t) * 1000 - 1));
    expect(Math.min(...gaps)).toBeGreaterThan(0);
    expect(comma(Math.max(...gaps), 2)).toBe('0,17');
    const why = Object.fromEntries(breaks.map((entry) => [squash(entry.condition), squash(entry.why)]));
    expect(why['Pompa deniz seviyesinde değilse']).toBe(`Hava basıncı azalır: 2000 m yükseklikte eldeki NPSH ${comma((AIR - isa(2).pressure) / (1000 * G), 1)} m küçülür.`);
    expect(why['Debi değişirse']).toBe('Türbülanslı akışta yük kaybı debinin karesine yakın büyür, gerekli NPSH de çoğunlukla debiyle artar. Simülasyon tek bir debiyi gösterir.');
    expect(why['Eldeki NPSH gerekliye yakınsa']).toBe('Gerekli NPSH, basılan yükün kavitasyon yüzünden %3 düştüğü değerdir. İlk kabarcıklar daha önce başlar; bu yüzden arada pay bırakılır.');

    expect(applications.map(({ id, verdict, preset, see }) => [id, verdict, preset, see])).toEqual([
      ['kazan', 'genuine', 'alcakta', 'me.thermodynamics.power-cycles.rankine-cycle'],
      ['vana', 'genuine', undefined, undefined],
      ['pervane', 'genuine', undefined, undefined],
      ['karides', 'genuine', undefined, undefined],
      ['caydanlik', 'partial', undefined, 'me.heat-transfer.boiling-condensation.boiling-curve'],
    ]);
    const card = (id: string) => squash(applications.find((entry) => entry.id === id)!.description);
    expect(card('kazan')).toBe(
      "Santralde kazana basılacak su, önce kaynama noktasında tutulan kapalı bir depoda gazından arıtılır. Orada yüzeydeki basınç buhar basıncına eşittir; eldeki NPSH yalnızca su sütunundan gelir. Depo bu yüzden pompanın metrelerce üstüne konur. Simülasyondaki depo açıktır; orada eldeki NPSH'ye hava basıncının katkısı da eklenir.",
    );
    // Kartın düğmesi kartın yerleşimini açar: pompa yüzeyin altında. Kaynayan kapalı depoda ilk terim sıfırdır, geriye
    // su sütunu kalır (−z − h_L) ve o da artıdır; açık depoda buna hava basıncının katkısı eklenir.
    const boiler = config.presets.find((preset) => preset.id === applications[0]!.preset)!.values as unknown as State;
    const column = -boiler.z - 1;
    expect(column).toBeGreaterThan(0);
    expect((solve(boiler).npsha as number) - column).toBeCloseTo(limitOf(boiler.t), 2);
    expect(card('vana')).toBe('Emme vanası kısılınca pompaya gelen suyun yük kaybı büyür, eldeki NPSH küçülür. Basma vanası ise pompadan sonradır: debiyi azaltır, girişteki basıncı düşürmez.');
    expect(card('pervane')).toBe('Hızlı dönen kanadın emme yüzünde basınç buhar basıncına inebilir. Çöken kabarcıklar kanadı oyar ve gürültü yapar; kanadı kaplayan buhar itişi azaltır. Emme borusu ve NPSH hesabı yoktur, olay aynıdır.');
    // Soğuk suda kavitasyon başlatan görev, aynı olayın gemideki kartını işaretler; görevde ne vana ne debi değişir.
    expect(config.challenges.map(({ id, unlocks }) => [id, unlocks])).toEqual([['sicak', 'kazan'], ['soguk', 'pervane']]);
    expect(card('caydanlik')).toContain('kabarcığı basıncın düşmesi değil ısı doğurur. Buna kavitasyon denmez.');

    expect(concept.misconceptions.map((entry) => squash(entry.data.title))).toEqual(['Kabarcık havadır ve doğduğu yeri oyar', 'Emme sınırı her yerde ve her suda aynıdır', 'Daha güçlü pompa daha yüksekten emer']);
    expect(cardText('suction-limit-always-ten')).toContain(`Kayıpsız sınır deniz seviyesinde 20 °C'lik suda ${comma(limitOf(20), 1)} m, 80 °C'lik suda ${comma(limitOf(80), 1)} m'dir.`);
    expect(cardText('suction-limit-always-ten')).toContain('hava basıncı yükseklere çıktıkça azalır, buhar basıncı sıcaklıkla artar');
    expect(cardText('bubbles-gouge-where-born')).toContain('Oyuğu, basıncın düştüğü yerde değil yeniden yükseldiği yerde ara.');
    expect(cardText('stronger-pump-lifts-higher')).toContain('pompayı alçaltmak ya da emme borusundaki yük kaybını azaltmaktır');
  });
});
