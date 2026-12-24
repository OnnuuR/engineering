import { describe, expect, it } from 'vitest';
import { TWIST_ZOOM } from '@/components/sims/torsion/geometry';
import { readoutRows } from '@/components/sims/torsion/text';
import { maxShear, polarMoment, shearAt, torqueWithin, twistOf, type Shaft } from '@/lib/physics/torsion';
import { evaluateConditions } from '@/lib/sim/conditions';
import { shaftOf, type TorsionParams } from '@/lib/sim/torsion.sim';
import type { SimParams } from '@/lib/sim/types';
import { stringsIn } from '../support/content';
import { bodyProse, CARD_KEY, comma, conceptOf, gridOf, PROSE_KEY, simOf, squash } from '../support/page';

const TORSION = 'me.mechanics-of-materials.torsion.shaft-torsion';

/** Fiziğin elle yazılmış karşılığı; N·mm, mm ve MPa ile. G = 80 000 MPa, yoğunluk 7,85·10⁻⁶ kg/mm³. */
function byHand({ k, torque, d }: TorsionParams, length = 1000) {
  const j = (Math.PI * d ** 4 * (1 - k ** 4)) / 32;
  return {
    j,
    tau: (torque * 1000 * (d / 2)) / j,
    phi: ((torque * 1000 * length) / (80_000 * j)) * (180 / Math.PI),
    mass: (7.85e-6 * length * Math.PI * d ** 2 * (1 - k ** 2)) / 4,
  };
}

describe('Burulma', () => {
  const concept = conceptOf(TORSION);
  const config = concept.data.sim!;
  const sim = simOf(concept);
  const controls = [...config.primary, ...config.secondary];
  const open = sim.normalize(config.defaults) as unknown as TorsionParams;
  const demoEnd = sim.normalize({ [config.demo!.param]: config.demo!.to }, { ...open }) as unknown as TorsionParams;
  const values = (id: keyof TorsionParams): number[] => (controls.includes(id) ? gridOf(sim.range(id, { ...open })) : [open[id]]);
  /** Sayfadaki kontrollerin ulaşabildiği bütün durumlar */
  const grid: TorsionParams[] = values('k').flatMap((k) => values('torque').flatMap((torque) => values('d').map((d) => ({ k, torque, d }))));
  const solve = (state: TorsionParams | SimParams) => sim.solve({ ...state }) as Record<string, number>;
  const met = (id: string, state: TorsionParams): boolean => evaluateConditions(config.challenges.find((task) => task.id === id)!.conditions, { ...state, ...sim.solve({ ...state }) });
  const near = (a: number, b: number, tolerance = 1e-9) => Math.abs(a - b) <= tolerance * Math.max(1, Math.abs(a), Math.abs(b));
  const sentencesOf = (text: string) => squash(text).split(/(?<=[.!?])\s+/u);
  const table = (state: TorsionParams, id: string) => squash(readoutRows(sim.solve({ ...state }), false).find((row) => row.id === id)!.value);

  it('modelin sayıları bütün ızgarada elle yazılmış hesapla aynıdır; hiçbir durum kaymada akmayı aşmaz', () => {
    expect(grid).toHaveLength(17 * 21 * 7);
    const wrong = grid.filter((state) => {
      const [q, hand] = [solve(state), byHand(state)];
      return !near(q.tau!, hand.tau) || !near(q.phi!, hand.phi) || !near(q.mass!, hand.mass) || !near(q.inertia! * 1e4, hand.j);
    });
    expect(wrong).toEqual([]);
    expect(Math.max(...grid.map((state) => solve(state).tau!))).toBeLessThan(250 / Math.sqrt(3));
  });

  it('kapının tek doğru seçeneği gösteri sonundaki modelin söylediğidir; soru ve açıklamalar modelin sayılarını yazar', () => {
    const [before, after] = [byHand(open), byHand(demoEnd)];
    const { options, prompt } = concept.data.predict;
    const change = after.tau / before.tau - 1;
    /** Seçeneklerin söylediği değişim, dosyadaki sırayla */
    const claimed = [
      { id: 'azalir', label: 'Dörtte bir azalır', value: -1 / 4 },
      { id: 'on-beste-bir', label: 'On beşte bir artar', value: 1 / 15 },
      { id: 'ucte-bir', label: 'Üçte bir artar', value: 1 / 3 },
      { id: 'yari', label: 'Yarı yarıya artar', value: 1 / 2 },
    ];
    expect(options.map(({ id, label }) => [id, squash(label)])).toEqual(claimed.map(({ id, label }) => [id, label]));
    expect(options.filter((option) => option.correct).map((option) => option.id)).toEqual(claimed.filter(({ value }) => near(value, change)).map(({ id }) => id));
    expect(options.filter((option) => option.correct)).toHaveLength(1);
    // Çeldiricinin değeri yanılgının hesabıdır: gerilme kalan alanla ters orantılı sanılır.
    expect(1 / (1 - demoEnd.k ** 2) - 1).toBeCloseTo(1 / 3, 12);
    expect(options.find((option) => option.id === 'ucte-bir')!.misconception!.id).toBe('torsion-shear-is-uniform');

    // Soru: 40 mm dolu, 600 N·m; delik 20 mm; dış çap ve tork aynı, kütle dörtte bir azalır.
    expect([open, demoEnd]).toEqual([{ k: 0, torque: 600, d: 40 }, { k: 0.5, torque: 600, d: 40 }]);
    expect(squash(prompt)).toContain(`${open.d} mm çaplı dolu çelik mil ${open.torque} N·m tork taşıyor. Ortasına boydan boya ${demoEnd.k * demoEnd.d} mm'lik delik açılıyor`);
    expect(after.mass / before.mass).toBeCloseTo(3 / 4, 12);
    const rise = `erilme ${comma(before.tau, 1)} MPa'dan ${comma(after.tau, 1)} MPa'ya çıkar`;
    expect(rise).toBe("erilme 47,7 MPa'dan 50,9 MPa'ya çıkar");
    for (const option of options) {
      expect(squash(option.feedback), option.id).toContain(rise);
      if (!option.correct) expect(squash(option.feedback), option.id).toMatch(new RegExp(`, yaklaşık %${Math.round(100 * change)} artar\\.$`, 'u'));
    }
    // 1/16: yarı çaplı göbeğin dolu mildeki payı, r³'ün toplamından.
    const share = (from: number, to: number) => {
      const slices = 2000;
      return Array.from({ length: slices }, (_, i) => from + ((i + 0.5) * (to - from)) / slices).reduce((sum, r) => sum + r ** 3, 0) * ((to - from) / slices);
    };
    expect(share(0, 0.5) / share(0, 1)).toBeCloseTo(1 / 16, 6);
    expect(options.filter((option) => option.feedback.includes('1/16')).map((option) => option.id)).toEqual(['on-beste-bir', 'ucte-bir', 'yari']);
  });

  it('hazır ayarlar: durumları ve açıklamalarındaki sayılar modeldendir; hiçbiri hiçbir durumdan görev bitirmez', () => {
    const presets = Object.fromEntries(config.presets.map((preset) => [preset.id, preset]));
    expect(config.presets.map((preset) => [preset.id, preset.label, preset.values])).toEqual([
      ['ayni-kutle', 'Baştaki kütleyle boşluklu mil', { k: 0.6, torque: 600, d: 50 }],
      ['ince-cidar', 'İnce cidar', { k: 0.8, torque: 600, d: 40 }],
      ['kalin-mil', 'Kalın dolu mil', { k: 0, torque: 600, d: 60 }],
    ]);
    const [same, thin, thick] = ['ayni-kutle', 'ince-cidar', 'kalin-mil'].map((id) => presets[id]!.values as unknown as TorsionParams) as [TorsionParams, TorsionParams, TorsionParams];
    const text = (id: string) => squash(presets[id]!.description!);
    // 50² · (1 − 0,36) = 40²: kütle baştaki dolu milinkiyle tam eşittir. Karşılaştırılan gerilme de baştaki milinkidir,
    // tablonun "Dolu olsa" sütunundaki (50 mm'lik dolu mil) değil.
    expect(byHand(same).mass).toBeCloseTo(byHand(open).mass, 12);
    expect(text('ayni-kutle')).toBe(`Dış çap 50 mm, delik ${same.k * same.d} mm. Kütle baştaki dolu milinki kadar, ${comma(byHand(same).mass, 2)} kg; en büyük kayma gerilmesi ${comma(byHand(open).tau, 1)} MPa yerine ${comma(byHand(same).tau, 1)} MPa.`);
    expect(text('ince-cidar')).toBe(`Delik ${thin.k * thin.d} mm: kütle ${comma(byHand(thin).mass, 2)} kg'a iner, en büyük kayma gerilmesi ${comma(byHand(thin).tau, 1)} MPa olur.`);
    expect(text('kalin-mil')).toBe(`En büyük kayma gerilmesi ${comma(byHand(thick).tau, 1)} MPa, dönme açısı ${comma(byHand(thick).phi, 2)}°; kütle ${comma(byHand(thick).mass, 2)} kg.`);
    for (const preset of config.presets) {
      const state = sim.normalize(preset.values) as unknown as TorsionParams;
      expect({ ...state }).toEqual(preset.values);
      // Her kontrolü verir: varılan durum başlangıca bağlı değildir.
      expect(Object.keys(preset.values).sort()).toEqual([...controls].sort());
      for (const task of config.challenges) expect(met(task.id, state), `${preset.id} ${task.id}`).toBe(false);
    }
  });

  it('görevler: tamamlayan durumlar sayılır, hiçbiri tek kaydırıcıyla bitmez; tablodaki yuvarlanmış sayılar aynı kararı verir', () => {
    const done = (id: string) => grid.filter((state) => met(id, state));
    // İlk görev: 1000 N·m'de çap 50 mm ve üstü; k büyüdükçe daha kalın mil ister.
    const wide = done('tork');
    expect(wide.every(({ torque }) => torque === 1000)).toBe(true);
    expect([40, 45, 50, 55, 60, 65, 70].map((d) => wide.filter((state) => state.d === d).length)).toEqual([0, 0, 14, 16, 17, 17, 17]);
    // İkinci görev: hedefin söylediği 600 N·m'de beş mil, başka torkta hiçbiri.
    const light = done('hafif');
    expect(light.map(({ torque, d, k }) => [torque, d, k]).sort((a, b) => a[1]! - b[1]! || a[2]! - b[2]!)).toEqual([[600, 45, 0.7], [600, 45, 0.75], [600, 50, 0.75], [600, 50, 0.8], [600, 55, 0.8]]);
    for (const start of [open, demoEnd]) {
      for (const task of config.challenges) {
        expect(met(task.id, start), task.id).toBe(false);
        for (const id of controls as Array<keyof TorsionParams>) for (const value of values(id)) expect(met(task.id, { ...start, [id]: value }), `${task.id} ${id} ${value}`).toBe(false);
      }
      // Baştan ve gösteri sonundan: tork 1000'e gelince beş çap, torka dokunmadan beş mil.
      expect(values('d').filter((d) => met('tork', { ...start, torque: 1000, d }))).toEqual([50, 55, 60, 65, 70]);
    }
    const shown = (state: TorsionParams, id: string) => Number(table(state, id).replace(/ (?:MPa|kg)$/u, '').replace(',', '.'));
    const disagree = grid.filter((state) => {
      const [tau, mass] = [shown(state, 'tau'), shown(state, 'mass')];
      return met('tork', state) !== (state.torque >= 1000 && tau <= 50) || met('hafif', state) !== (state.torque === 600 && mass < 7 && tau <= 50);
    });
    expect(disagree).toEqual([]);
  });

  it("ikinci görev, ilk görevin bittiği her durumdan hedefin ve ipucunun adımlarıyla tamamlanır; 1000 N·m'de hiçbir mil iki sınırı birden tutmaz", () => {
    const within = (state: TorsionParams) => byHand(state).mass < 7 && byHand(state).tau <= 50;
    expect(grid.filter((state) => state.torque === 1000 && within(state))).toEqual([]);
    /** Hedef: tork 600. İpucu: dış çap `d`ye büyümüştür; delik kütle 7 kg'ın altına inene dek büyür, yetmezse çap adım adım küçülür. */
    const follow = (start: TorsionParams, d: number): TorsionParams => {
      const state = { ...start, torque: 600, d };
      const heavy = () => byHand(state).mass >= 7;
      for (const k of values('k')) if (k > state.k && heavy()) state.k = k;
      for (const narrower of values('d').reverse()) if (narrower < state.d && heavy()) state.d = narrower;
      return state;
    };
    // İlk görevin bittiği 81 durumda gerilme zaten sınırın içindedir: çap olduğu gibi kalabilir ya da büyüyebilir. Açılıştan ve
    // gösteri sonundan çap en az bir adım büyür.
    const ends = grid.filter((state) => met('tork', state));
    expect(ends).toHaveLength(81);
    const paths = [...ends.flatMap((start) => values('d').filter((d) => d >= start.d).map((d) => ({ start, d }))), ...[open, demoEnd].flatMap((start) => values('d').filter((d) => d > start.d).map((d) => ({ start, d })))];
    expect(paths.filter(({ start, d }) => !met('hafif', follow(start, d)))).toEqual([]);
  });

  it('çekirdeğin her cümlesi ulaşılabilen her durumda doğrudur; kilitli metin kapının cevabını söylemez', () => {
    type Check = () => boolean;
    const sabit: Check = () => true;
    const every = (test: (state: TorsionParams, q: Record<string, number>) => boolean): Check => () => grid.every((state) => test(state, solve(state)));
    const si = (state: TorsionParams): Shaft => shaftOf(state);
    const loaded = grid.filter(({ torque }) => torque > 0);
    const turns: Check = () => loaded.every((state) => solve(state).phi! > 0) && grid.filter(({ torque }) => torque === 0).every((state) => solve(state).phi === 0);
    /** Gerilme merkezde sıfır, malzemede yarıçapla orantılı, yüzeyde en büyük */
    const linear: Check = () =>
      loaded.every((state) => {
        const [shaft, rim] = [si(state), state.d / 2000];
        const inner = state.k * rim;
        return [0, 0.3, 0.7, 1].every((part) => near(shearAt(shaft, inner + part * (rim - inner)) / maxShear(shaft), (inner + part * (rim - inner)) / rim)) && shearAt(shaft, 0) === 0;
      });
    const thirdPower: Check = () => {
      // Eşit kalınlıktaki halkalarda gerilme, kol ve alan ayrı ayrı büyür; çarpımları birikince dördüncü kuvvet çıkar.
      const shaft = si(open);
      const radii = [1, 2, 3, 4].map((i) => (i * shaft.d) / 8);
      const areas = radii.map((r, i) => Math.PI * (r ** 2 - (radii[i - 1] ?? 0) ** 2));
      const rises = (list: number[]) => list.every((value, i) => i === 0 || value > list[i - 1]!);
      return rises(radii.map((r) => shearAt(shaft, r))) && rises(radii) && rises(areas) && near(torqueWithin(0.5) / torqueWithin(0.25), 16);
    };
    const core: Check = () => torqueWithin(0.25) < 0.005 && 1 - torqueWithin(0.75) > 0.68;
    const cube: Check = () => {
      const [thin, thick] = [si({ ...open, d: 40 }), { ...si({ ...open, d: 40 }), d: 0.08 }];
      return near(maxShear(thick) / maxShear(thin), 1 / 8) && near(twistOf(thick) / twistOf(thin), 1 / 16);
    };
    const sameRatio: Check = () => values('k').every((k) => near(byHand({ k, torque: 1000, d: 50 }).tau / byHand({ k, torque: 1000, d: 40 }).tau, (40 / 50) ** 3) && near(solve({ k, torque: 1000, d: 50 }).tau!, byHand({ k, torque: 1000, d: 50 }).tau));
    const gate: Check = () => comma(solve(open).tau!, 1) === '47,7' && comma(solve(demoEnd).tau!, 1) === '50,9' && Math.round(100 * (solve(demoEnd).tau! / solve(open).tau! - 1)) === 7;
    const share: Check = () => gate() && near(demoEnd.k ** 4, 1 / 16) && near(demoEnd.k ** 2, 1 / 4);
    const taskWide: Check = () => grid.filter((state) => met('tork', state)).every((state) => state.torque === 1000 && solve(state).tau! <= 50);
    const taskLight: Check = () => grid.filter((state) => met('hafif', state)).every((state) => state.torque === 600 && solve(state).mass! < 7 && solve(state).tau! <= 50 && state.k >= 0.7 && solve(state).mass! < solve(open).mass!);
    const lighter: Check = every((state, q) => (state.k === 0 || q.mass! < solve({ ...state, k: state.k - 0.05 }).mass!) && (state.d === 40 || q.mass! > solve({ ...state, d: state.d - 5 }).mass!));

    const checks: Array<[string, Check]> = [
      ['Arkadan itişli otomobilde kardan mili, torku vites kutusundan arka tekerleklere taşır.', sabit],
      ['Çoğunlukla dolu çubuk değil, içi boş borudur.', sabit],
      ['Dolu olsaydı ne değişirdi?', sabit],
      // Kapı
      ['40 mm çaplı dolu çelik mil 600 N·m tork taşıyor.', () => open.d === 40 && open.k === 0 && open.torque === 600],
      ["Ortasına boydan boya 20 mm'lik delik açılıyor; dış çap ve tork aynı kalıyor, mil dörtte bir hafifliyor.", () => solve(demoEnd).bore === 20 && demoEnd.d === open.d && demoEnd.torque === open.torque && near(solve(demoEnd).mass! / solve(open).mass!, 3 / 4)],
      ['Elastik kalan milde en büyük kayma gerilmesi ne olur?', () => solve(demoEnd).tau! < 250 / Math.sqrt(3)],
      ['Azalan kütledir, tork değil.', () => demoEnd.torque === open.torque && solve(demoEnd).mass! < solve(open).mass!],
      ["Göbeğin taşıdığı pay da kalan halkaya geçer: gerilme 47,7 MPa'dan 50,9 MPa'ya çıkar, yaklaşık %7 artar.", gate],
      ["Çıkan göbek kütlenin dörtte biriydi, ama torkun yalnızca 1/16'sını taşıyordu.", share],
      ["Kalan 15/16 artık tamamını taşır: gerilme 47,7 MPa'dan 50,9 MPa'ya çıkar.", () => share() && near(solve(demoEnd).tau! / solve(open).tau!, 16 / 15)],
      ['Gerilme kesite eşit yayılsaydı öyle olurdu.', () => Math.round(100 / (1 - demoEnd.k ** 2)) === 133],
      ["Oysa göbek torkun yalnızca 1/16'sını taşıyordu: gerilme 47,7 MPa'dan 50,9 MPa'ya çıkar, yaklaşık %7 artar.", share],
      ["Delik çapın yarısı, ama merkezde: oradaki çelik torkun yalnızca 1/16'sını taşıyordu.", () => share() && demoEnd.k === 0.5],
      ["Gerilme 47,7 MPa'dan 50,9 MPa'ya çıkar, yaklaşık %7 artar.", gate],
      // "Ne oluyor?"
      ['Tork taşıyan mil burulur: her kesit komşusuna göre biraz döner.', turns],
      ['Merkezdeki lif yerinde kalır, yüzeydeki lif en çok kayar.', linear],
      ['Elastik milde kayma gerilmesi bu yüzden merkezde sıfırdır, yarıçapla doğru orantılı büyür, yüzeyde en büyüktür.', linear],
      ['Taşınan tork daha da hızlı birikir: dışarı gittikçe gerilme, kuvvet kolu ve eşit kalınlıktaki halkanın alanı birlikte büyür.', thirdPower],
      ["Dolu milde merkezden r uzaklığına kadar taşınan tork bu yüzden r'nin dördüncü kuvvetiyle artar.", thirdPower],
      ['İşi kabuk yapar, göbek neredeyse seyreder.', core],
      ['Çap bu yüzden çok etkilidir.', cube],
      ['Dolu milde çap iki katına çıkarsa aynı torkta en büyük kayma gerilmesi sekizde bire, dönme açısı on altıda bire iner.', cube],
      ['Dönme açısı şu an ; çizim onu on kat büyütür.', () => TWIST_ZOOM === 10],
      // Formüllerin notları
      ["T tork (burulma momenti), r merkezden uzaklık, J kutupsal atalet momenti; k iç çapın dış çap d'ye oranı.", every((state, q) => near(q.bore!, state.k * state.d))],
      ['Mil elastik kalmalıdır.', sabit],
      ['L milin boyu, G kayma modülü; açı radyan çıkar.', () => near(twistOf(si(open)) * (180 / Math.PI), solve(open).phi!)],
      // "Akılda kalsın"
      ['Burulan elastik milde kayma gerilmesi merkezde sıfırdır, yarıçapla doğru orantılı büyür, yüzeyde en büyüktür.', linear],
      ['Dolu milin çapı iki katına çıkarsa aynı torkta en büyük kayma gerilmesi sekizde bire, dönme açısı on altıda bire iner.', cube],
      ["Dolu milde yarıçapın dıştaki çeyreği torkun %68'ini taşır: işi kabuk yapar.", () => Math.round(100 * (1 - 0.75 ** 4)) === 68 && core()],
      ['Kardan mili neden boru olabilir?', sabit],
      ['Kabuğun ve göbeğin payıyla, kendi kelimelerinle anlat.', sabit],
      // Görevler
      ['Torku 1000 N·m yap.', taskWide],
      ["En büyük kayma gerilmesi 50 MPa'yı aşmasın.", () => taskWide() && taskLight()],
      ["1000 N·m'de en çok 50 MPa", taskWide],
      ['Dış çapı adım adım büyüt, tabloda en büyük kayma gerilmesine bak.', sameRatio],
      ['Tork ve k aynıyken en büyük kayma gerilmesi dış çapın küpüyle ters orantılıdır: çapta küçük bir artış yeter.', () => sameRatio() && met('tork', { ...open, torque: 1000, d: 50 })],
      ["Torku 600 N·m yap, mili 7 kg'ın altına indir.", taskLight],
      ['600 N·m, < 7 kg, ≤ 50 MPa', taskLight],
      ['Önce dış çapı büyüt: tork ve k aynıyken gerilme hızla düşer.', sameRatio],
      ['Sonra deliği büyüterek kütleyi azalt; yetmezse çapı adım adım küçült.', lighter],
      ['Az çelik, ama merkezden uzakta: mil hafif, gerilme sınırın içinde.', taskLight],
    ];
    const { predict } = concept.data;
    const written = [
      ...sentencesOf(concept.data.hook),
      ...sentencesOf(predict.prompt),
      ...predict.options.flatMap((option) => sentencesOf(option.feedback)),
      ...sentencesOf(bodyProse(concept.body).replaceAll('**', '')),
      ...concept.data.formulas.filter((formula) => !formula.depth).flatMap((formula) => sentencesOf(formula.note ?? '')),
      ...concept.cards.sticky.flatMap((entry) => sentencesOf(entry.text)),
      ...sentencesOf(concept.cards.selfExplainPrompt),
      ...config.challenges.flatMap((task) => [task.goal, task.short ?? '', task.hint, task.success].flatMap(sentencesOf)),
    ].map(squash);
    const known = new Map(checks.map(([sentence, check]) => [squash(sentence), check]));
    expect(written.filter((sentence) => !known.has(sentence))).toEqual([]);
    expect([...known.keys()].filter((sentence) => !written.includes(sentence))).toEqual([]);
    expect([...known].filter(([, check]) => !check()).map(([sentence]) => sentence)).toEqual([]);

    // Kapının cevabı en büyük gerilmedir: canlı yazılmaz; kilidin altındaki metin deliği ve göbeğin 1/16'lık payını anmaz.
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['phi']);
    const lockedText = [squash(bodyProse(concept.body)), ...concept.data.formulas.map((formula) => formula.note ?? ''), ...concept.cards.sticky.map((entry) => entry.text)].join(' ');
    expect(lockedText).not.toMatch(/delik|deli[nk]|boşluk|dörtte bir|1\/16|%7(?!\d)|%6(?!\d)|MPa|20\smm/iu);
    // Kapıya bağlı yanılgı ilk sırada (kapalı kapının özetinde) durmaz ve kartı cevabı yazmaz.
    const own = predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : []));
    expect(own).toEqual(['torsion-shear-is-uniform']);
    expect(concept.data.misconceptions.map((ref) => ref.id)).toEqual(['double-diameter-halves-stress', 'hollow-shaft-is-weaker', own[0]]);
    // "Aynı kütlede bu oran boşluklu milde daha küçüktür": eşit kesit alanında dış yarıçap / J, k büyüdükçe iner.
    const ratioAt = (k: number) => {
      const d = 40 / Math.sqrt(1 - k ** 2);
      return d / 2 / byHand({ k, torque: 1, d }).j;
    };
    expect(squash(concept.misconceptions.find((entry) => entry.id === 'hollow-shaft-is-weaker')!.data.correct)).toContain(
      'Sonra dış yarıçapın J\'ye oranını hesapla; en büyük kayma gerilmesini o belirler. Aynı kütlede bu oran boşluklu milde daha küçüktür.',
    );
    expect([0.2, 0.4, 0.6, 0.8].every((k) => ratioAt(k) < ratioAt(k - 0.2))).toBe(true);
    const card = concept.misconceptions.find((entry) => entry.id === own[0])!.data;
    expect(`${card.title} ${card.claim} ${card.whyWrong} ${card.correct}`).not.toMatch(/%|1\/16|çok az|biraz|artar|azalır/iu);
    expect(concept.time.core.seconds, 'çekirdek süresi en çok 420 s').toBeLessThanOrEqual(420);
  });

  it('quiz: doğru seçenekler modelden çıkar, yerleri değişir; her yanılgının cevabı seçeneklerdedir', () => {
    type Item = { id: string; prompt: string; options: Array<{ id: string; label: string }>; correct: string; explanation: string; misconception?: { id: string } };
    const items = concept.cards.quiz as Item[];
    const [half, equal, double] = items as [Item, Item, Item];
    expect(items.map((item) => item.correct)).toEqual(['b', 'a', 'c']);
    expect(items.map((item) => item.misconception!.id)).toEqual(['torsion-shear-is-uniform', 'hollow-shaft-is-weaker', 'double-diameter-halves-stress']);
    const labels = (item: Item) => item.options.map((option) => squash(option.label));
    const right = (item: Item) => squash(item.options.find((option) => option.id === item.correct)!.label);

    // Yarıçapın yarısı: 60 MPa'nın yarısı. Yanılgı aynı değeri, dördüncü seçenek yarıçapın karesini söyler.
    const solid = shaftOf(open);
    expect(shearAt(solid, solid.d / 4) / maxShear(solid)).toBeCloseTo(0.5, 12);
    expect(squash(half.prompt)).toMatch(/yüzeyinde kayma gerilmesi 60 MPa\. Merkez ile yüzeyin tam ortasındaki noktada/u);
    expect(labels(half)).toEqual([60, 60 * 0.5, 60 * 0.5 ** 2].map((value) => `${value} MPa`));
    expect(right(half)).toBe('30 MPa');
    expect(squash(half.explanation)).toBe('Gerilme yarıçapla doğru orantılıdır: yarı uzaklıkta yarısı kadardır. Eşit yayılsaydı iki noktada aynı olurdu.');

    // Eşit kütle: boşluklu mil her oranda daha büyük J'li ve daha az döner.
    for (const k of values('k').filter((ratio) => ratio > 0)) {
      const hollow = { k, d: solid.d / Math.sqrt(1 - k ** 2), torque: solid.torque };
      expect(polarMoment(hollow), String(k)).toBeGreaterThan(polarMoment(solid));
      expect(twistOf(hollow), String(k)).toBeLessThan(twistOf(solid));
    }
    expect(labels(equal)).toEqual(['Boşluklu milin', 'Dolu milin', 'İkisi eşit döner']);
    expect(right(equal)).toBe('Boşluklu milin');
    expect(squash(equal.explanation)).toBe('Kütle eşit, ama boşluklu milin çeliği merkezden uzaktadır: J daha büyük, φ = T·L/(G·J) daha küçüktür.');

    // İki kat çap, aynı gerilme: sekiz kat tork. Yanılgı iki katını söyler; dört kat alanla orantılı sanandır.
    const twice = (maxShear({ ...solid, torque: 1 }) / maxShear({ ...solid, d: 2 * solid.d, torque: 1 })).toFixed(6);
    expect(twice).toBe('8.000000');
    expect(labels(double)).toEqual([2, 4, 8].map((factor) => `${100 * factor} N·m`));
    expect(right(double)).toBe('800 N·m');
    expect(squash(double.explanation)).toBe('Dolu milde en büyük kayma gerilmesi T/d³ ile orantılıdır. Çap iki kat, d³ sekiz kat: aynı gerilme için tork da sekiz kat.');

    // Doğru seçenek tek başına en uzun değildir, çekirdekte aynen yazmaz ve bir hazır ayar düğmesinin adını taşımaz.
    const coreText = squash([bodyProse(concept.body), ...concept.cards.sticky.map((entry) => entry.text)].join(' ')).toLocaleLowerCase('tr');
    for (const item of items) {
      const others = item.options.filter((option) => option.id !== item.correct).map((option) => option.label.length);
      expect(Math.max(...others), item.id).toBeGreaterThanOrEqual(right(item).length);
      expect(coreText, item.id).not.toContain(right(item).toLocaleLowerCase('tr'));
    }
    const names = config.presets.map((preset) => preset.label);
    for (const option of items.flatMap((item) => item.options)) expect(names).not.toContain(option.label);
  });

  it('formüller tam metniyle durur ve elle hesapla modeli verir; türetimin adımları aynı bağıntılara varır', () => {
    const latex = Object.fromEntries(concept.data.formulas.map((formula) => [formula.id, formula.latex]));
    expect(latex).toEqual({
      gerilme: '\\begin{gathered} \\tau = \\frac{T\\,r}{J} \\\\ J = \\frac{\\pi d^4}{32}\\,(1 - k^4) \\end{gathered}',
      donme: '\\varphi = \\frac{T\\,L}{G\\,J}',
      'en-buyuk': '\\tau_{\\text{en büyük}} = \\frac{16\\,T}{\\pi d^3\\,(1 - k^4)}',
      guc: 'P = T\\,\\omega',
    });
    expect(concept.data.formulas.map((formula) => formula.depth)).toEqual([false, false, true, true]);
    for (const state of [open, demoEnd, { k: 0.8, torque: 950, d: 55 }]) {
      const { tau, phi } = byHand(state);
      expect(maxShear(shaftOf(state)) / 1e6).toBeCloseTo((16 * state.torque * 1000) / (Math.PI * state.d ** 3 * (1 - state.k ** 4)), 9);
      expect([solve(state).tau, solve(state).phi]).toEqual([expect.closeTo(tau, 9), expect.closeTo(phi, 9)]);
    }
    const steps = concept.data.derivation;
    expect(steps.map((step) => step.latex)).toEqual([
      '\\gamma = \\frac{r\\,\\varphi}{L}',
      '\\tau = G\\,\\gamma = \\frac{G\\,\\varphi}{L}\\,r',
      'T = \\int \\tau\\,r\\,dA = \\frac{G\\,\\varphi}{L} \\int r^2\\,dA = \\frac{G\\,\\varphi\\,J}{L}',
      'J = \\int_{kd/2}^{d/2} r^2\\,(2\\pi r)\\,dr = \\frac{\\pi d^4}{32}\\,(1 - k^4)',
    ]);
    // Dar ekrandaki yazılış aynı formüldür: hizalama işaretleri çıkınca harfi harfine aynı kalır.
    for (const step of steps.filter((entry) => entry.latexNarrow)) {
      const flat = step.latexNarrow!.replace(/\\(?:begin|end)\{aligned\}|&|\\\\/gu, ' ').replace(/\s+/gu, ' ').trim();
      expect(flat, step.title).toBe(step.latex);
    }
    // Türetimin zinciri sayıyla: γ = rφ/L, τ = Gγ; k² kütlenin, k⁴ J'nin payıdır.
    const shaft = shaftOf({ k: 0.7, torque: 800, d: 65 });
    expect(80e9 * ((shaft.d / 2) * twistOf(shaft))).toBeCloseTo(maxShear(shaft), 3);
    expect(1 - polarMoment(shaft) / polarMoment({ ...shaft, k: 0 })).toBeCloseTo(0.7 ** 4, 12);
    expect(1 - byHand({ k: 0.7, torque: 800, d: 65 }).mass / byHand({ k: 0, torque: 800, d: 65 }).mass).toBeCloseTo(0.7 ** 2, 12);
    expect(squash(steps[3]!.text)).toBe("Toplanan r³, sonuç dördüncü kuvvettir. Delik, dolu milin kütlesinden k² payını, J'sinden ise k⁴ payını götürür.");
  });

  it('çözümlü örnek, "Sıra sende" ve tekrar kartları elle hesapla aynıdır; sayfadaki her sayının kaynağı vardır', () => {
    const { worked } = concept.data;
    // 30 kW, 1450 d/dk, 35 mm dolu mil, 0,5 m.
    const omega = (2 * Math.PI * 1450) / 60;
    const torque = 30_000 / omega;
    const motor = byHand({ k: 0, torque, d: 35 }, 500);
    expect([comma(omega, 1), torque.toFixed(0), Math.round(motor.j / 100) * 100, comma(motor.tau, 1), comma((motor.phi * Math.PI) / 180, 4), comma(motor.phi, 2)]).toEqual(['151,8', '198', 147_300, '23,5', '0,0084', '0,48']);
    expect(squash(worked.intro)).toBe("35 mm çaplı, dolu bir çelik mil 1450 d/dk'da 30 kW güç iletiyor. En büyük kayma gerilmesini ve milin 0,5 m'lik parçasının dönme açısını bulalım; G = 80 GPa.");
    expect(worked.steps.map((step) => step.latex)).toEqual([
      'T = \\frac{P}{\\omega} = \\frac{30\\,000}{151{,}8} \\approx 198\\ \\text{N·m}',
      'J = \\frac{\\pi \\cdot 35^4}{32} \\approx 147\\,300\\ \\text{mm}^4',
      '\\tau = \\frac{198\\,000 \\cdot 17{,}5}{147\\,300} \\approx 23{,}5\\ \\text{MPa}',
      '\\varphi = \\frac{198\\,000 \\cdot 500}{80\\,000 \\cdot 147\\,300} \\approx 0{,}0084\\ \\text{rad}',
    ]);
    // Yazılan yuvarlak sayılarla yapılan işlem de yazılan sonucu verir.
    expect([comma((198_000 * 17.5) / 147_300, 1), comma((198_000 * 500) / (80_000 * 147_300), 4), comma((0.0084 * 180) / Math.PI, 2)]).toEqual(['23,5', '0,0084', '0,48']);
    expect(squash(worked.steps[3]!.text)).toBe('Derece olarak 0,0084 · 180/π ≈ 0,48°.');
    expect(squash(worked.steps[0]!.text)).toBe('Açısal hız ω = 2π·1450/60 ≈ 151,8 rad/s.');

    // Sıra sende: 60/30 mm, 900 N·m. J = π·60⁴·(15/16)/32 = 1 192 823 mm⁴.
    const { faded } = worked;
    expect(faded.given).toEqual({ k: 30 / 60, torque: 900, d: 60 });
    expect(squash(faded.prompt)).toBe('1 m boyunda bir çelik milin dış çapı 60 mm, iç çapı 30 mm. Mil 900 N·m tork taşıyor; G = 80 GPa. En büyük kayma gerilmesini ve dönme açısını bul.');
    const answers = Object.fromEntries(faded.fields.map((field) => [field.id, { value: solve(faded.given)[field.quantity!]!, unit: field.unit, tolerance: field.tolerance }]));
    expect(answers).toEqual({ gerilme: { value: expect.closeTo(22.635, 3), unit: 'MPa', tolerance: 0.05 }, aci: { value: expect.closeTo(0.5404, 4), unit: '°', tolerance: 0.05 } });
    // Deliği unutan cevap kabul edilmez.
    const forgot = byHand({ k: 0, torque: 900, d: 60 });
    expect(Math.abs(forgot.tau / 22.635 - 1)).toBeGreaterThan(0.05);
    expect(Math.abs(forgot.phi / 0.5404 - 1)).toBeGreaterThan(0.05);
    expect(squash(faded.fields[0]!.hint)).toBe("Önce J'yi mm⁴ olarak bul; k = 30/60. Sonra r = 30 mm ve T = 900 000 N·mm yaz.");

    const flash = Object.fromEntries(concept.cards.flashcards.map((entry) => [entry.id, [squash(entry.front), squash(entry.back)]]));
    expect(flash).toEqual({
      f1: ['Burulan elastik dolu milde kayma gerilmesi nerede sıfır, nerede en büyüktür?', 'Merkezde sıfır, yüzeyde en büyük; arada yarıçapla doğru orantılı: τ = T·r/J.'],
      f2: ['Dolu milin çapı iki katına çıkarsa aynı torkta en büyük kayma gerilmesi ve dönme açısı ne olur?', "Gerilme 8'de bire (d³), dönme açısı 16'da bire (d⁴) iner."],
      f3: ['Dolu milin yarı çaplı göbeği kütlenin ve torkun ne kadarını taşır?', "Kütlenin 1/4'ünü, torkun yalnızca 1/16'sını."],
      f4: ['Milin dönme açısı hangi büyüklüklere bağlıdır?', 'φ = T·L/(G·J): tork ve boyla artar; kayma modülü ve kutupsal atalet momentiyle azalır.'],
    });
    const [thin, thick] = [byHand({ k: 0, torque: 600, d: 30 }), byHand({ k: 0, torque: 600, d: 60 })];
    expect([thin.tau / thick.tau, thin.phi / thick.phi].map((value) => Math.round(value * 1e6) / 1e6)).toEqual([2 ** 3, 2 ** 4]);

    const known = new Map([
      ['0', 'merkezde r = 0, dolu milde k = 0'],
      ['1', 'milin boyu [m]; 1/4 ve 1/16'],
      ['2', 'r = d/2, ω = 2πn'],
      ['4', '1/4: göbeğin kütle payı'],
      ['7', 'kapı: yüzde artış; görev: kütle sınırı [kg]'],
      ['8', "tekrar kartı: 8'de bir"],
      ['15', "q1 çeldiricisi [MPa]; kalan 15/16"],
      ['16', "1/16 ve 16'da bir"],
      ['20', 'kapının deliği [mm]'],
      ['30', 'örnekte güç [kW]; q1 [MPa]; "Sıra sende" iç çap [mm]'],
      ['32', 'ince cidarın deliği [mm]'],
      ['35', 'örnekte çap [mm]'],
      ['40', 'baştaki dolu milin çapı [mm]'],
      ['45', 'tebeşirin kırık açısı [°]'],
      ['50', 'gerilme sınırı [MPa]; hazır ayarın ve kardan kartındaki borunun dış çapı [mm]'],
      ['60', 'q1 [MPa]; "Sıra sende" dış çap [mm]; dakika; kalın mil [mm]'],
      ['68', 'dıştaki çeyreğin tork payı [%]'],
      ['80', 'kayma modülü [GPa]'],
      ['100', "q3 [N·m]; kardan kartında çizimin %100'ü"],
      ['180', 'dereceye çevirme'],
      ['200', 'q3 [N·m]'],
      ['400', 'q3 [N·m]'],
      ['600', 'baştaki tork [N·m]'],
      ['800', 'q3 [N·m]'],
      ['900', '"Sıra sende" tork [N·m]; 900 000 N·mm'],
      ['000', '900 000 N·mm'],
      ['1000', 'ilk görevin torku [N·m]'],
      ['1450', 'örnekte devir [d/dk]'],
      ['7850', 'çeliğin yoğunluğu [kg/m³]'],
      ['0,0084', 'örnekte dönme [rad]'],
      ['0,34', 'kalın mil: dönme açısı [°]'],
      ['0,48', 'örnekte dönme [°]'],
      ['0,5', 'örnekte boy [m]'],
      ['0,8', "k'nin üst sınırı"],
      ['3,55', 'ince cidar: kütle [kg]'],
      ['9,86', 'baştaki kütle [kg]'],
      ['14,1', 'kalın mil: gerilme [MPa]'],
      ['15,41', "kardan kartı: 50 mm'lik dolu mil, kütle [kg]"],
      ['17,5', 'örnekte yarıçap [mm]'],
      ['22,20', 'kalın mil: kütle [kg]'],
      ['28,1', 'aynı kütlede gerilme [MPa]'],
      ['47,7', 'baştaki dolu milin gerilmesi [MPa]: kapı, hazır ayar, kardan kartı'],
      ['50,9', 'kapı: delikten sonraki gerilme [MPa]'],
      ['80,9', 'ince cidar: gerilme [MPa]'],
      ['151,8', 'örnekte açısal hız [rad/s]'],
    ]);
    const texts = [
      ...stringsIn(concept.data).filter((entry) => PROSE_KEY.test(entry.at)),
      ...stringsIn(concept.cards).filter((entry) => !CARD_KEY.test(entry.at)),
      ...concept.misconceptions.flatMap((entry) => stringsIn(entry.data)),
      { at: 'gövde', text: bodyProse(concept.body) },
    ];
    const seen = texts.flatMap(({ at, text }) => [...squash(text).matchAll(/\d+(?:,\d+)?/gu)].map((match) => [match[0], at] as const));
    expect(seen.filter(([token]) => !known.has(token)).map(([token, at]) => `${at}: ${token}`)).toEqual([]);
    expect([...known.keys()].filter((token) => !seen.some(([other]) => other === token))).toEqual([]);
  });

  it('gerçek dünya ve "Nerede bozulur?" metinleri: yön sözcükleri modelden çıkar; kardan Mil Kritik Hızı, tebeşir Mohr Dairesi sayfasına bağlanır', () => {
    const cards = Object.fromEntries(concept.data.applications.map((entry) => [entry.id, entry]));
    expect(concept.data.applications.map((entry) => [entry.id, entry.verdict])).toEqual([['kardan', 'genuine'], ['burulma-cubugu', 'genuine'], ['tebesir', 'partial'], ['yarik-boru', 'partial']]);
    // "Aynı torkta çubuk uzadıkça ucu daha çok döner, gerilme ise değişmez."
    const bar = shaftOf(open);
    expect(twistOf(bar, 2) / twistOf(bar, 1)).toBeCloseTo(2, 12);
    expect(byHand(open, 2000).tau).toBe(byHand(open, 1000).tau);
    expect(squash(cards['burulma-cubugu']!.description)).toContain('Aynı torkta çubuk uzadıkça ucu daha çok döner, gerilme ise değişmez: L yalnızca dönme açısının formülündedir.');
    // Kardan kartının ayarı: aynı kütle, daha az gerilme ve daha az dönme. Sahne boruyu yalnızca 50 mm'lik dolu mille karşılaştırır
    // (%100 ve "Dolu olsa" sütunu); 40 mm'lik dolu mil kartta sayısıyla yazar.
    const shown = config.presets.find((preset) => preset.id === cards.kardan!.preset)!.values as unknown as TorsionParams;
    expect([byHand(shown).mass / byHand(open).mass, byHand(shown).tau < byHand(open).tau, byHand(shown).phi < byHand(open).phi]).toEqual([expect.closeTo(1, 12), true, true]);
    const hundred = { ...shown, k: 0 };
    // Kütlesi boyuna yayılmış milin kritik hızı aynı boy ve kütlede √I ile, yani √j ile büyür: boruda yaklaşık 1,46 katı.
    const critical = Math.sqrt(byHand(shown).j / byHand(open).j);
    expect(comma(critical, 2)).toBe('1,46');
    expect(squash(cards.kardan!.description)).toBe(
      `Göbekteki çelik torkun azını taşır; aynı çelik merkezden uzakta çok daha fazla iş görür. 1 m boyunda, ikisi de ${comma(byHand(open).mass, 2)} kg olan iki mil ${shown.torque} N·m taşısın: ` +
        `${open.d} mm çaplı dolu milde en büyük kayma gerilmesi ${comma(byHand(open).tau, 1)} MPa, ${shown.d} mm çaplı boruda ${comma(byHand(shown).tau, 1)} MPa'dır. ` +
        `Çizimdeki %100 ise ${hundred.d} mm çaplı dolu mildir; onun kütlesi ${comma(byHand(hundred).mass, 2)} kg'dır. Geniş borunun kritik hızı da daha ${critical > 1 ? 'yüksektir' : 'düşüktür'}: onu bu sayfanın modeli hesaplamaz.`,
    );
    expect([solve(shown).massPercent, solve(shown).tauPercent]).toEqual([expect.closeTo((100 * byHand(shown).mass) / byHand(hundred).mass, 9), expect.closeTo((100 * byHand(shown).tau) / byHand(hundred).tau, 9)]);
    expect(cards.kardan!.see).toBe('me.machine-design.shafts.critical-speed');
    expect(cards.tebesir!.see).toBe('me.mechanics-of-materials.stress-transformation.mohrs-circle');
    expect(conceptOf(cards.tebesir!.see!).data.applications.find((entry) => entry.id === 'tebesir')!.description).toContain('45°');
    const limit = concept.data.breaks.find((entry) => entry.condition === 'Cidar çok inceyse')!;
    expect(squash(limit.why)).toContain(`k bu yüzden ${comma(sim.range('k', {}).max, 1)}'de biter`);
  });
});
