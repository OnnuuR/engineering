import { describe, expect, it } from 'vitest';
import { evaluateConditions } from '@/lib/sim/conditions';
import type { SimParams } from '@/lib/sim/types';
import { bodyOf, layoutOf } from '@/components/sims/freebody/geometry';
import { readoutRows as freebodyRows, verdictOf } from '@/components/sims/freebody/text';
import { ARM, solveArm } from '@/lib/physics/arm';
import { COMPLETE, faultOf, parseFreebody, SITES } from '@/lib/sim/freebody.sim';
import { stringsIn } from '../support/content';
import { bodyProse, CARD_KEY, comma, conceptOf, PROSE_KEY, simOf, squash } from '../support/page';

const SERBEST = 'me.statics.equilibrium.free-body-diagram';

describe('Serbest cisim diyagramı', () => {
  const sentencesOf = (text: string) => squash(text).split(/(?<=[.!?])\s+/u);
  const concept = conceptOf(SERBEST);
  const config = concept.data.sim!;
  const sim = simOf(concept);
  const defaults = sim.normalize(config.defaults);
  const places = Array.from({ length: 15 }, (_, i) => Math.round((0.4 + i * 0.1) * 10) / 10);
  const picks = SITES.reduce<Array<Record<string, string>>>(
    (list, site) => list.flatMap((entry) => ['none', ...site.options.map((option) => option.value)].map((value) => ({ ...entry, [site.id]: value }))),
    [{}],
  );
  const states = picks.flatMap((entry) => places.flatMap((d) => [false, true].map((release) => sim.normalize({ ...entry, pull: 6, d, release }))));
  const met = (id: string, params: SimParams): boolean =>
    evaluateConditions(config.challenges.find((entry) => entry.id === id)!.conditions, sim.solve(params));
  const solved = (d: number) => solveArm(d);

  it('görevler: açılışta ve gösterinin sonunda açık; yalnızca doğru diyagramla, ikincisi yalnızca 1,4 m ve ötesinde tamamlanır', () => {
    const demoEnd = sim.normalize({ [config.demo!.param]: config.demo!.to }, defaults);
    expect(sim.solve(demoEnd)).toMatchObject({ cuts: 3, balanced: false });
    for (const params of [defaults, demoEnd]) for (const id of ['kur', 'gergin']) expect(met(id, params)).toBe(false);
    const second = new Set<number>();
    for (const params of states) {
      const right = SITES.every((site) => params[site.id] === COMPLETE[site.id]) && params.release === true;
      expect(met('kur', params)).toBe(right);
      // Tabloda yazan (yuvarlanmış) değer de aynı kararı verir.
      const shown = Number(freebodyRows(parseFreebody(params))[0]!.value?.replace(/\D/gu, '') ?? 0);
      expect(met('gergin', params)).toBe(right && shown > ARM.weight + ARM.load);
      if (met('gergin', params)) second.add(Number(params.d));
    }
    expect([...second]).toEqual([1.4, 1.5, 1.6, 1.7, 1.8]);
    expect(ARM.weight + ARM.load).toBe(360);
  });

  it('hazır ayar hiçbir durumdan görev tamamlamaz ve doğru diyagrama en az üç değişiklik uzaktır; tek oku eksik diyagram sunulmaz', () => {
    expect(config.presets.map((entry) => entry.id)).toEqual(['halatsiz']);
    const [preset] = config.presets;
    for (const start of states) {
      const params = sim.normalize(preset!.values, start);
      expect(met('kur', params) || met('gergin', params)).toBe(false);
      expect(SITES.filter((site) => params[site.id] !== COMPLETE[site.id]).length).toBeGreaterThanOrEqual(3);
      expect(faultOf(parseFreebody(params))).toBe('ropeNone');
    }
  });

  it('çekirdeğin her cümlesi modelin bütün durumlarında doğrudur; kapının cevabı kilitli metinde yoktur', () => {
    type Check = () => boolean;
    const sabit: Check = () => true;
    const every = (test: (d: number) => boolean): Check => () => places.every(test);
    const release = (patch: Record<string, string | number>) => parseFreebody(sim.normalize({ ...COMPLETE, ...patch, release: true }));
    const layout = layoutOf(332, 342);
    const still = bodyOf(layout, parseFreebody(sim.normalize({ ...COMPLETE })));
    /** Kolun iki ucunun bırakışta aldığı yol (px, sağ ve aşağı artı) */
    const moves = (patch: Record<string, string>) => {
      const body = bodyOf(layout, release(patch));
      return { ax: body.a.x - still.a.x, ay: body.a.y - still.a.y, by: body.b.y - still.b.y };
    };
    const title = (patch: Record<string, string>) => verdictOf(release(patch), true).title;
    const slanted: Check = () => ARM.rise > 0 && ARM.length > 0;
    /** Halat kolu yukarı ve duvara çeker; mafsalın iki bileşeni de artıdır (yukarı ve duvardan uzağa). */
    const pushesAway = every((d) => solved(d).ax > 0 && solved(d).ay > 0);
    const slides: Check = () => slanted() && moves({ pin: 'up' }).ax < 0;
    const cutsThree: Check = () => sim.solve(sim.normalize({ pull: 3 })).cuts === 3 && SITES.filter((site) => site.id !== 'other').length === 3;
    const pinTwo: Check = () => COMPLETE.pin === 'two' && title({ pin: 'moment' }).includes('moment uygulayamaz') && slides();
    const alongOnly: Check = () => ['vertical', 'axial', 'push'].every((rope) => /çekemez|itemez/u.test(title({ rope }))) && COMPLETE.rope === 'along';
    const remote: Check = () => COMPLETE.other === 'arm' && faultOf(release({ other: 'none' })) === 'armNone';
    const partner: Check = () => ['up', 'both'].every((hang) => title({ hang }).includes('kola etkimez'));
    const momentIsRope = every((d) => Math.abs(ARM.weight * 1 + ARM.load * d - 0.6 * solved(d).tension * 2) < 1e-9);
    const missingFalls: Check = () => moves({ rope: 'none' }).by > 0 && moves({ pin: 'none' }).ay > 0 && slides();
    const forgottenStands: Check = () =>
      ([{ other: 'none' }, { hang: 'none' }] as Array<Record<string, string>>).every((patch) => Object.values(moves(patch)).every((move) => move === 0) && title(patch) === 'Kol duruyor, ama sonuç yanlış.');
    const three: Check = () => bodyOf(layout, release({})).marks.filter((mark) => ['ax', 'ay', 't'].includes(mark.id)).length === 3;
    const five: Check = () => bodyOf(layout, release({})).marks.length === 5 && three();
    const grows: Check = () => solved(1.8).tension > solved(0.4).tension && momentIsRope();
    const strained = every((d) => solved(d).tension <= 360 || (solved(d).tension > ARM.weight + ARM.load && 0.6 * solved(d).tension < 360));

    const table: Array<[string, Check]> = [
      ['Bir kafenin tabelası yatay bir koldan sarkıyor; kolun boştaki ucunu eğik bir halat tutuyor.', slanted],
      ['Kolu yerinde tutan mafsal ona tam olarak ne yapıyor?', sabit],
      ['Kolu duvardaki mafsalından söktün; halat ve tabela yerinde kaldı.', sabit],
      ['Halat kolun boştaki ucundan duvarın yukarısına çıkıyor.', slanted],
      ['Kol kıpırdamasın diye söktüğün ucu elinle tutuyorsun.', sabit],
      ['Kola ne uygularsın?', sabit],
      ['Yetmez: halat eğik olduğu için kolu duvara doğru da çeker, kol elinden kayar.', slides],
      ['Onu duvardan uzağa da itmen gerekir.', pushesAway],
      ['Halat kolu yukarı ve duvara doğru çeker.', slanted],
      ['Elin eksik kalan yukarı kuvveti ve duvardan uzağa bir itmeyi verir.', pushesAway],
      ['Mafsal da tam olarak bunu yapar.', pushesAway],
      ['Kolu duvara doğru zaten halat çekiyor.', slides],
      ['Sen de çekersen onu karşılayan kalmaz; elin duvardan uzağa itmeli.', pushesAway],
      // "Ne oluyor?"
      ['Serbest cisim diyagramı, çevresinden ayrılmış tek bir cismi ve ona dışarıdan etkiyen kuvvetleri gösterir.', sabit],
      ['Önce ayırma sınırını çiz: kolun çevresinden geçen kapalı çizgi mafsalı, halatı ve tabelanın askısını keser.', cutsThree],
      ['Çizimdeki sınırın şu an kestiği bağ sayısı .', cutsThree],
      ['Kestiğin her bağın yerine bir kuvvet bırak; bağı artık çizme.', sabit],
      ['Bağın türü hangi kuvvetin gelebileceğini söyler; büyüklüğünü ve bağın belirlemediği yönü denge söyler.', () => pinTwo() && solved(0.4).ay / solved(0.4).ax !== solved(1.8).ay / solved(1.8).ax],
      ['Halat yalnızca kendi boyunca çeker.', alongOnly],
      ['Sabit mafsal ucun hiçbir yöne kaymasına izin vermez, bu yüzden iki bileşen bırakır; dönmeye karşı koymaz, moment bırakmaz.', pinTwo],
      ['Ağırlık için bir bağ kesmen gerekmez: kola uzaktan etkir.', remote],
      ['Her okta "kim, kime uyguluyor?" diye sor.', partner],
      ['Kolun duvara uyguladığı kuvvet duvarın diyagramındadır, kolunkinde değil.', partner],
      ['Şu an iki yükün mafsala göre momenti ; mafsal dönmeye karşı koymadığı için bu momenti yalnızca halat karşılar.', momentIsRope],
      ['Gerekli bir tepkiyi unutursan denge kurulamaz.', missingFalls],
      ['Bir yükü unutursan kurulur, ama başka bir cismin dengesidir.', forgottenStands],
      ['Toplamlara yalnızca diyagramdaki kuvvetler girer; A mafsaldır.', sabit],
      ['Tek cisim için üç denklemle en çok üç bilinmeyen çözülür.', three],
      // "Akılda kalsın"
      ['Cismi kes, kestiğin her yerde bir kuvvet bırak.', cutsThree],
      ['Diyagramda bağlar değil, yalnızca cisme etkiyen kuvvetler durur.', partner],
      ['Cismin çevresine uyguladığı kuvvet ve sınırın içinde kalan kuvvetler diyagrama girmez.', partner],
      ['Bağın türü hangi kuvvetin gelebileceğini söyler, gerisini denge verir: düzlemde tek cisim için üç denklemle en çok üç bilinmeyen çözülür.', three],
      ['Diyagrama koyacağın bir oku hangi soruyla sınarsın?', partner],
      ['Kendi kelimelerinle yaz.', sabit],
      // Görevler
      ['Kolun diyagramını kur ve kolu bırak: yerinde dursun, sonuç doğru olsun.', sabit],
      ['Diyagramı kur, bırak', sabit],
      ['Her kesimde sor: bu bağ kola hangi yönde kuvvet uygulayabilir?', sabit],
      ['Kesmeden etkiyen kuvveti de unutma.', remote],
      ['Diyagramda beş ok var.', five],
      ['İki yükü biliyordun; üç bilinmeyeni üç denge denklemi verdi.', five],
      ['Diyagram kuruluyken halatın çekmesini iki ağırlığın toplamından (360 N) büyük yap.', sabit],
      ['T > 360 N', sabit],
      ['Tabelayı kaydır: mafsala göre momenti hangi yönde büyür?', grows],
      ['Halat, taşınan bütün ağırlıktan çok geriliyor.', strained],
      ['Eğik çektiği için yükü çekmesinin yalnızca düşey bileşeni taşır.', strained],
    ];
    const { predict } = concept.data;
    const core = [
      ...sentencesOf(concept.data.hook),
      ...sentencesOf(predict.prompt),
      ...predict.options.flatMap((option) => sentencesOf(option.feedback)),
      ...sentencesOf(bodyProse(concept.body)),
      ...concept.data.formulas.filter((formula) => !formula.depth).flatMap((formula) => sentencesOf(formula.note ?? '')),
      ...concept.cards.sticky.flatMap((entry) => sentencesOf(entry.text)),
      ...sentencesOf(concept.cards.selfExplainPrompt),
      ...config.challenges.flatMap((task) => [task.goal, task.short ?? '', task.hint ?? '', task.success].flatMap(sentencesOf)),
    ].map(squash);
    const checks = new Map(table.map(([sentence, check]) => [squash(sentence), check]));
    expect(core.filter((sentence) => !checks.has(sentence))).toEqual([]);
    expect([...checks.keys()].filter((sentence) => !core.includes(sentence))).toEqual([]);
    expect([...checks].filter(([, check]) => !check()).map(([sentence]) => sentence)).toEqual([]);
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['cuts', 'moment']);
    // Kilitli kapının altındaki gövde ve "Akılda kalsın" mafsalın itme yönünü söylemez.
    const locked = [squash(bodyProse(concept.body)), ...concept.cards.sticky.map((entry) => entry.text)];
    for (const text of locked) expect(text).not.toMatch(/yukarı|duvardan uzağa|duvara doğru|iter(?!\p{L})/iu);
    // Kapının yanılgısı listede ilk sırada (açık başlıkta) durmaz: başlığı cevabı ele verir.
    expect(concept.data.misconceptions[0]).not.toBe(predict.options.find((option) => option.misconception)!.misconception);
    expect(concept.data.misconceptions).toHaveLength(3);
    const page = [...stringsIn(concept.data), ...stringsIn(concept.cards), ...concept.misconceptions.flatMap((entry) => stringsIn(entry.data))].map((entry) => entry.text).join(' ');
    // Çekirdek 7 dakikayı aşmaz.
    expect(concept.time.core.seconds).toBeLessThanOrEqual(420);
    expect(page).not.toMatch(/beş kuvvet tutuyor|çiftin|atalet kuvveti|merkezkaç/iu);
  });

  it('quiz: doğru seçenek en uzun değildir; sayılar ve yönler dengeden çıkar', () => {
    const [ladder, crate, boxes] = concept.cards.quiz as Array<{ options: Array<{ id: string; label: string }>; correct: string; prompt: string; explanation: string }>;
    for (const item of [ladder!, crate!, boxes!]) {
      const right = item.options.find((option) => option.id === item.correct)!;
      expect(Math.max(...item.options.filter((option) => option !== right).map((option) => option.label.length))).toBeGreaterThanOrEqual(right.label.length);
    }
    const [weight, pull] = [...crate!.prompt.matchAll(/(\d+)\u202f?\s?N/gu)].map((match) => Number(match[1])) as [number, number];
    const values = crate!.options.map((option) => Number(option.label.replace(/\D/gu, '')));
    expect(values).toEqual([weight - pull, weight, weight + pull]);
    expect(squash(crate!.explanation)).toContain(`Zemin ${weight - pull} N ile iter`);
    expect(ladder!.options.find((option) => option.id === ladder!.correct)!.label).toBe('Yatay, duvardan odaya doğru');
    expect(boxes!.options.find((option) => option.id === boxes!.correct)!.label).toBe('Hiçbiri çizilmez, sınır onları kesmez');
  });

  it('sayfadaki her sayının kaynağı vardır; çözümlü örnek, "Sıra sende" ve uygulamalar elle hesapla aynıdır', () => {
    const { worked } = concept.data;
    // Kiriş: 6 m, A'dan 2 m uzakta 900 N
    const b = (900 * 2) / 6;
    expect([b, 900 - b]).toEqual([300, 600]);
    const steps = squash(worked!.steps.map((step) => step.text).join(' '));
    expect(steps).toContain(`= ${b} N, yukarı`);
    expect(steps).toContain(`900 N − ${b} N = ${900 - b} N`);
    const faded = sim.solve(sim.normalize({ ...defaults, ...worked!.faded!.given }));
    // Mafsala göre moment: T × 0,6 × 2 m = 120 N × 1 m + 240 N × 1,4 m = 456 N·m, T = 380 N; Aₓ = 0,8 T = 304 N. Moment almadan ne 360 ne 240/0,6 = 400 çıkar.
    expect([faded.tension, faded.ax]).toEqual([expect.closeTo(456 / 1.2, 9), expect.closeTo((456 / 1.2) * 0.8, 9)]);
    expect(squash(worked!.faded!.prompt)).toContain('tabela mafsaldan 1,4 m uzağa');
    // İki yanda 5° açı: 2 T sin 5° = yük
    const rope = 1 / (2 * Math.sin((5 * Math.PI) / 180));
    const known = new Map([
      ['0', 'q2: toplam [N]'],
      ['5', 'ipin açısı (°)'],
      [comma(rope, 1), 'ip: çekme / yük'],
      ['2', 'kolun boyu ve kirişte yükün yeri [m]'],
      ['120', 'kolun ağırlığı [N]'],
      ['240', 'tabelanın ağırlığı [N]'],
      ['360', 'iki ağırlığın toplamı [N]'],
      ['0,6', 'sin θ'],
      ['1,4', '"Sıra sende": d [m]'],
      ['0,8', 'cos θ'],
      ['3', 'üçüncü kesim'],
      ['6', 'kiriş [m]'],
      ['900', 'kirişin yükü [N]'],
      ['300', 'B [N]'],
      ['600', 'A düşey [N]'],
      ['200', 'q2: ağırlık [N]'],
      ['50', 'q2: ip [N]'],
      ['150', 'q2: zemin [N]'],
      ['250', 'q2: toplanmış [N]'],
    ]);
    expect([ARM.weight, ARM.load, ARM.length, ARM.rise / Math.hypot(ARM.rise, ARM.length)]).toEqual([120, 240, 2, 0.6]);
    expect(comma(rope, 1)).toBe('5,7');
    const texts = [
      ...stringsIn(concept.data).filter((entry) => PROSE_KEY.test(entry.at)),
      ...stringsIn(concept.cards).filter((entry) => !CARD_KEY.test(entry.at)),
      ...concept.misconceptions.flatMap((entry) => stringsIn(entry.data)),
      { at: 'gövde', text: bodyProse(concept.body) },
    ];
    const unknown = texts.flatMap(({ at, text }) => [...squash(text).matchAll(/\d+(?:,\d+)?/gu)].filter((match) => !known.has(match[0])).map((match) => `${at}: ${match[0]}`));
    expect(unknown).toEqual([]);
  });
});
