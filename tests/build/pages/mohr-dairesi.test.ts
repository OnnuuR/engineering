import { describe, expect, it } from 'vitest';
import { formatById } from '@/lib/sim/display';
import { evaluateConditions } from '@/lib/sim/conditions';
import type { SimParams } from '@/lib/sim/types';
import { loadMisconceptions, stringsIn } from '../support/content';
import { bodyProse, conceptOf, gridOf, presetStates, simOf, squash } from '../support/page';

const MOHR = 'me.mechanics-of-materials.stress-transformation.mohrs-circle';

describe('Mohr dairesi', () => {
  const concept = conceptOf(MOHR);
  const sim = simOf(concept);
  const config = concept.data.sim!;
  const defaults = sim.normalize(config.defaults);
  const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, defaults);
  const controls = new Set<string>([...config.primary, ...config.secondary]);
  const grid = (id: string) => (controls.has(id) ? gridOf(sim.range(id, defaults)) : [Number(defaults[id])]);
  const loads = grid('sx').flatMap((sx) => grid('sy').flatMap((sy) => grid('txy').map((txy) => ({ sx, sy, txy }))));
  type Solved = Record<'theta' | 'twoTheta' | 'sx' | 'sy' | 'txy' | 'txyAbs' | 'sigmaN' | 'sigmaT' | 'tau' | 'tauAbs' | 'center' | 'radius' | 's1' | 's2', number> & { atMaxShear: boolean; isPoint: boolean };
  const n = (params: SimParams) => sim.solve(params) as unknown as Solved;
  type Challenge = (typeof config.challenges)[number];
  const holds = (params: SimParams, challenge: Challenge) => evaluateConditions(challenge.conditions, { ...params, ...sim.solve(params) });
  const [principal, shear] = config.challenges as [Challenge, Challenge];
  const read = (q: Solved, id: string) => Number(squash(formatById(sim, q as never, id)).replace(/ .*$/u, '').replace('−', '-'));
  const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;
  const sentencesOf = (text: string) => squash(text).split(/(?<=[.!?])\s+/u);
  const choice = (id: string) => {
    const entry = concept.cards.quiz.find((quiz) => quiz.id === id);
    if (entry?.type !== 'choice') throw new Error(`${id} seçmeli olmalı`);
    return entry;
  };
  /** Bütün yükler; açılar yükten yüke kayar ve birlikte 0-180'i kaplar. */
  const sample = loads.flatMap((load, i) => Array.from({ length: 10 }, (_, k) => ({ ...load, theta: Math.min(180, k * 19 + (i % 19)) })));

  it('çekirdek süresi en çok 420 s (deponun okuma süresi işleviyle)', () => {
    expect(concept.time.core.seconds).toBeLessThanOrEqual(420);
  });

  it('kapının doğru cevabı modelin verdiğidir: en büyük kayma, açısı ve değeriyle', () => {
    const turned = Array.from({ length: 91 }, (_, theta) => n({ sx: 100, sy: 0, txy: 0, theta }));
    const most = turned.reduce((a, b) => (b.tauAbs > a.tauAbs + 1e-9 ? b : a));
    expect(near(most.tauAbs, most.radius)).toBe(true);
    const { options } = concept.data.predict;
    expect(options.filter((option) => option.correct).map(({ id, label }) => [id, squash(label)])).toEqual([
      ['kirkbes', `${most.theta}°'de, ${Math.round(most.tauAbs)} MPa`],
    ]);
    expect(options.map(({ id }) => id)).toEqual(['yok', 'dik', 'kirkbes', 'tam']);
  });

  it('ızgara 11³ yük × 181 açı; model her durumda geçerli', () => {
    expect([loads.length, grid('theta').length]).toEqual([1331, 181]);
    expect(sim.validity).toBeUndefined();
    expect([defaults, shown]).toEqual([{ theta: 0, sx: 100, sy: 0, txy: 0 }, { theta: 45, sx: 100, sy: 0, txy: 0 }]);
  });

  it('çekirdeğin her cümlesi, kapının açıklamaları ve görev cümleleri ulaşılabilen her durumda doğrudur', () => {
    type Check = (q: Solved) => boolean;
    const sabit: Check = () => true;
    const at = (q: Solved, theta: number) => n({ sx: q.sx, sy: q.sy, txy: q.txy, theta });
    const onCircle: Check = (q) => near(Math.hypot(q.sigmaN - q.center, q.tau), q.radius) && near(q.center, (q.sx + q.sy) / 2);
    /** Noktanın ekrandaki açısı (τ aşağı artı), saat yönünün tersine artı */
    const screen = (q: Solved) => Math.atan2(-q.tau, q.sigmaN - q.center);
    const twice: Check = (q) => {
      if (q.isPoint) return true;
      const turned = screen(q) - screen(at(q, 0));
      return near(Math.cos(turned - (2 * q.theta * Math.PI) / 180), 1);
    };
    const opposite: Check = (q) => {
      const other = at(q, q.theta + 90);
      return near(other.sigmaN + q.sigmaN, 2 * q.center) && near(other.tau, -q.tau);
    };
    const thetaP = (q: Solved) => (Math.atan2(q.txy, (q.sx - q.sy) / 2) * 90) / Math.PI;
    const ends: Check = (q) => {
      const main = at(q, thetaP(q));
      return near(main.tau, 0) && near(main.sigmaN, q.center + q.radius) && near(main.sigmaT, q.center - q.radius) && near(q.s1, main.sigmaN) && near(q.s2, main.sigmaT);
    };
    const top: Check = (q) => {
      const most = at(q, thetaP(q) + 45);
      return near(Math.abs(most.tau), q.radius) && near(most.sigmaN, q.center) && q.tauAbs <= q.radius + 1e-9;
    };
    const pull: Check = () => near(Math.abs(n(shown).tau), 50) && near(n(defaults).tau, 0) && near(n(defaults).sigmaN, 100);
    const point: Check = (q) => q.isPoint === (q.sx === q.sy && q.txy === 0) && (!q.isPoint || (near(q.tau, 0) && near(q.sigmaN, q.center)));
    const table: ReadonlyArray<[string, Check]> = [
      ['Yük altındaki bir parçanın içinden küçük bir kare seç.', sabit],
      ['Yükü değiştirmeden kareyi döndür: yüzlerindeki gerilmeler değişebilir.', sabit],
      ['Bütün açıları tek bir çizimde görebilir misin?', sabit],
      ['Bir çubuk yalnızca çekiliyor: σ_x = 100 MPa.', sabit],
      ['En büyük kayma gerilmesi hangi düzlemde ve kaç MPa?', sabit],
      ['0°, çubuğa dik kesittir.', sabit],
      ["0°'de öyle; ama eğik kesitte kuvvetin yüzey boyunca bileşeni vardır: 45°'de 50 MPa.", pull],
      ["0°'de gerilmenin tamamı normaldir.", pull],
      ["Kayma 45°'de en büyüktür: 50 MPa.", pull],
      ["45°'de nokta dairenin tepesindedir: kayma yarıçap kadar, 50 MPa.", (q) => pull(q) && n(shown).tau < 0],
      ['Açı doğru.', sabit],
      ['Kayma ise dairenin çapı değil yarıçapı kadardır: 50 MPa.', pull],
      ['Her açıdaki normal gerilme ve kayma gerilmesi çifti (σ_\\{x′\\}, τ_\\{x′y′\\}) tek bir dairenin üstündedir: merkezi ortalama gerilme $C$, yarıçapı $R$.', onCircle],
      ['Eleman θ kadar dönünce nokta dairede aynı yöne 2θ döner; şu an {twoTheta}.', (q) => twice(q) && q.twoTheta === 2 * q.theta],
      ['Birbirine dik iki yüz bu yüzden dairenin karşılıklı iki ucudur.', opposite],
      ['Dairenin yatay ekseni kestiği uçlarda kayma yoktur; oradaki normal gerilmeler asal gerilmelerdir.', ends],
      ['Tepede ve dipte kayma en büyüktür, normal gerilme ise merkezdeki değerdir.', top],
      ['İki normal gerilme eşitse ve kayma yoksa daire bir noktaya iner: her düzlem asaldır, asal açı tanımsızdır.', point],
      ['İşaret kuralımız: sağ yüzde yukarı bakan kayma artıdır; dairede τ ekseninin artı ucu aşağıdadır.', twice],
      ['Bazı kitaplar başka kural seçer; çizim ve dönüş yönü değişir, asal gerilmeler değişmez.', sabit],
      ['R aynı zamanda düzlem içi en büyük kayma gerilmesidir.', top],
      ['Bu iki düzlemde kayma sıfırdır.', ends],
      ['Eleman θ döner, nokta 2θ döner.', twice],
      ['Dairede okuduğun açıyı ikiye böl.', twice],
      ['Asal gerilmeler dairenin yatay eksendeki iki ucudur: σ₁ = C + R, σ₂ = C − R.', ends],
      ['O düzlemlerde kayma yoktur.', ends],
      ["Düzlem içi en büyük kayma R'dir; o düzlemde normal gerilme C'dir, yalnızca C = 0 ise sıfırdır.", top],
      ['Eleman 180° dönünce nokta neden tam bir tur atmış olur?', (q) => near(at(q, 180).sigmaN, q.sx) && near(at(q, 180).tau, q.txy)],
      ['Kendi kelimelerinle yaz.', sabit],
      ['En az 20 MPa kayma uygula.', sabit],
      ["Sonra elemanı döndür ve x′ yüzündeki kaymayı en çok 2 MPa'ya indir.", sabit],
      ['τ_xy ≥ 20 MPa, τ_{x′y′} ≈ 0', sabit],
      ['Noktayı yatay eksene getir.', ends],
      ['Tablodaki θ_p doğrudan bu açıyı verir.', ends],
      [
        'Nokta yatay eksenin yanında: x′ yüzünde kayma neredeyse yok, normal gerilme de asal gerilmelerden birine neredeyse eşit.',
        (q) => !holds(q as never, principal) || (q.tauAbs < 2.5 && Math.min(Math.abs(q.sigmaN - q.s1), Math.abs(q.sigmaN - q.s2)) < 0.2),
      ],
      ['σ_x en az 40 MPa, kayma en az 20 MPa iken x′ yüzünü kaymanın en büyük olduğu düzleme getir.', sabit],
      ['τ_{x′y′} = ±R', sabit],
      ['Noktayı dairenin tepesine ya da dibine getir: asal düzlemden 45° daha döndür.', top],
      ['Kayma yarıçap kadar.', (q) => !holds(q as never, shear) || q.radius - q.tauAbs < 0.2],
      [
        'Normal gerilme ise tabloda ortalama gerilmenin yanı başında: onu merkez belirler.',
        (q) => !holds(q as never, shear) || (Math.abs(read(q, 'sigmaN') - read(q, 'center')) <= 2 && top(q)),
      ],
    ];
    const { predict } = concept.data;
    const core = [
      ...sentencesOf(concept.data.hook),
      ...sentencesOf(predict.prompt),
      ...predict.options.flatMap((option) => sentencesOf(option.feedback)),
      ...concept.body.trim().split(/\n\s*\n/u).flatMap((paragraph) => sentencesOf(paragraph.replace(/<Canli id="(\w+)" \/>/gu, '{$1}'))),
      ...concept.data.formulas.filter((formula) => !formula.depth).flatMap((formula) => sentencesOf(formula.note ?? '')),
      ...concept.cards.sticky.flatMap((entry) => sentencesOf(entry.text)),
      ...sentencesOf(concept.cards.selfExplainPrompt),
      ...config.challenges.flatMap((challenge) => [challenge.goal, challenge.short ?? '', challenge.hint, challenge.success].flatMap(sentencesOf)),
    ];
    const checks = new Map(table.map(([sentence, check]) => [squash(sentence), check]));
    expect(core.filter((sentence) => !checks.has(sentence))).toEqual([]);
    expect([...checks.keys()].filter((sentence) => !core.includes(sentence))).toEqual([]);
    const active = [...checks].filter(([, check]) => check !== sabit);
    const wrong: string[] = [];
    for (const params of sample) {
      const q = n(params);
      for (const [sentence, check] of active) if (!check(q)) wrong.push(`${JSON.stringify(params)}: ${sentence}`);
    }
    expect(wrong.slice(0, 5)).toEqual([]);
    // Kilitli kapının altında cevap yok: ne 45° ile kayma, ne çekilen çubuğun değeri, ne de kaymanın canlı değeri.
    const locked = [bodyProse(concept.body), ...concept.cards.sticky.map((entry) => entry.text), ...concept.data.formulas.map((formula) => formula.note ?? '')];
    for (const text of locked) expect(squash(text)).not.toMatch(/45|50 MPa|yalnızca çek|yarısı/u);
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['twoTheta']);
    // Derinleş kapısının özetinde ilk yanılgı görünür: kapının çeldiricisi orada durmaz, kartı da cevabı yazmaz.
    const gate = new Set(predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : [])));
    expect([...gate]).toEqual(['no-applied-shear']);
    expect(gate.has(concept.data.misconceptions[0]!.id)).toBe(false);
    const card = loadMisconceptions().find((entry) => entry.file.includes('no-applied-shear'))!;
    for (const { text } of stringsIn(card.data)) expect(text).not.toMatch(/45|\d MPa/u);
  });

  it('görevler: her yükte ulaşılabilir, tablonun yazdığıyla aynı koşul; açılış, gösteri sonu ve hazır ayarlar tamamlamaz', () => {
    const failures: string[] = [];
    for (const load of loads) {
      let [first, second] = [0, 0];
      for (const theta of grid('theta')) {
        const params = { ...load, theta };
        const q = n(params);
        // Tablo tam sayı yazar: "en çok 2 MPa" ve "σ_{x′} ile C en çok 2 ayrı" ham koşulla aynı sonucu verir.
        const done = [holds(params, principal), holds(params, shear)];
        const byTable = [Math.abs(load.txy) >= 20 && Math.abs(read(q, 'tau')) <= 2, load.sx >= 40 && Math.abs(load.txy) >= 20 && Math.abs(read(q, 'sigmaN') - q.center) <= 2];
        if (done[0] !== byTable[0] || done[1] !== byTable[1]) failures.push(`tablo ${JSON.stringify(params)}`);
        if (done[0]) first++;
        if (done[1]) second++;
      }
      if (first > 0 !== Math.abs(load.txy) >= 20) failures.push(`görev 1 ${JSON.stringify(load)}: ${first}`);
      if (second > 0 !== (load.sx >= 40 && Math.abs(load.txy) >= 20)) failures.push(`görev 2 ${JSON.stringify(load)}: ${second}`);
    }
    expect(failures.slice(0, 5)).toEqual([]);
    // Hazır ayarlar bütün parametreleri verir: tek birer durumları vardır ve hiçbiri görev tamamlamaz.
    const starts = [defaults, shown, ...config.presets.flatMap((preset) => presetStates(sim, defaults, preset))];
    expect(starts).toHaveLength(2 + config.presets.length);
    for (const params of starts) for (const challenge of config.challenges) expect(holds(params, challenge), `${JSON.stringify(params)} ${challenge.id}`).toBe(false);
    // Gösteri sonundan tek kontrolle hiçbir görev bitmez.
    for (const id of controls) for (const value of grid(id)) for (const challenge of config.challenges) expect(holds(sim.normalize({ [id]: value }, shown), challenge)).toBe(false);
    // Çekme ve kayma ayarından θ ile: görev 1 θ_p = 18,4° ve 108,4° çevresinde, görev 2 63,4° ve 153,4° çevresinde.
    const mil = { sx: 80, sy: 0, txy: 30 };
    const along = (challenge: Challenge) => grid('theta').filter((theta) => holds({ ...mil, theta }, challenge));
    expect(along(principal)).toEqual([18, 19, 108, 109]);
    expect(along(shear)).toEqual([63, 64, 153, 154]);
  });

  it('quiz, çözümlü örnek, kartlar ve Derinleş sayıları modelden; doğru seçenek uzunluğuyla ayrılmaz', () => {
    // q1: dairede 70°, elemanda yarısı, aynı yön.
    expect(squash(choice('q1').options.find(({ id }) => id === choice('q1').correct)!.label)).toBe(`Saat yönünün tersine ${70 / 2}° döndürürüm`);
    // q2: σ₁ = 80, σ₂ = 20.
    const q2 = n({ sx: 80, sy: 20, txy: 0, theta: 45 });
    expect(squash(choice('q2').prompt)).toContain('σ₁ = 80 MPa ve σ₂ = 20 MPa');
    expect(squash(choice('q2').options.find(({ id }) => id === choice('q2').correct)!.label)).toBe(`Normal ${read(q2, 'sigmaN')} MPa, kayma ${read(q2, 'tauAbs')} MPa`);
    expect(squash(choice('q2').explanation)).toContain(`ortalaması, ${q2.center} MPa; yarıçap farkın yarısı, ${q2.radius} MPa. ${2 * q2.radius} MPa ise dairenin çapıdır`);
    // q3: x'te 60 çekme, y'de 60 basma, 45°.
    const q3 = n({ sx: 60, sy: -60, txy: 0, theta: 45 });
    expect([read(q3, 'sigmaN'), read(q3, 'tauAbs')]).toEqual([0, 60]);
    expect(squash(choice('q3').options.find(({ id }) => id === choice('q3').correct)!.label)).toBe('60 MPa kayma, normal gerilme yok');
    for (const id of ['q1', 'q2', 'q3']) {
      const { options, correct } = choice(id);
      const length = options.find((option) => option.id === correct)!.label.length;
      expect(length, id).toBeLessThanOrEqual(1.25 * Math.max(...options.filter((option) => option.id !== correct).map((option) => option.label.length)));
    }
    // Çözümlü örnek: 120, 0, 80.
    const mil = n({ sx: 120, sy: 0, txy: 80, theta: 0 });
    const steps = squash(concept.data.worked.steps.map((step) => step.text).join(' '));
    expect(squash(concept.data.worked.intro)).toContain('σ_x = 120 MPa, σ_y = 0 MPa, τ_xy = 80 MPa');
    expect(steps).toContain(`Ortalama gerilme ${mil.center} MPa.`);
    expect(steps).toContain(`en büyük kayma da budur: ${mil.radius} MPa.`);
    expect(steps).toContain(`σ₁ = 60 + 100 = ${mil.s1} MPa, σ₂ = 60 − 100 = −${-mil.s2} MPa.`);
    const thetaP = Number(sim.solve({ sx: 120, sy: 0, txy: 80 }).thetaP);
    expect(steps).toContain(`2θ_p = ${(2 * thetaP).toFixed(1).replace('.', ',')}°; eleman saat yönünün tersine bunun yarısı, ${thetaP.toFixed(1).replace('.', ',')}°`);
    const faded = n(concept.data.worked.faded.given);
    // σ_y sıfır değildir: C'deki toplam ile R'deki fark ayrı sayıdır. C = (40 − 80)/2 = −20, R = √(60² + 40²) = 72,1.
    expect([faded.center, faded.radius, faded.s1]).toEqual([-20, expect.closeTo(Math.hypot(60, 40), 9), expect.closeTo(Math.hypot(60, 40) - 20, 9)]);
    expect(squash(concept.data.worked.faded.prompt)).toContain('σ_x = 40 MPa, σ_y = −80 MPa, τ_xy = 40 MPa');
    // Mutlak en büyük kayma: üçüncü asal gerilme sıfırken 60 MPa'lık eşit çekmede 60/2.
    const equal = n({ sx: 60, sy: 60, txy: 0, theta: 0 });
    expect(equal.radius).toBe(0);
    expect(squash(concept.data.breaks[0]!.why)).toContain(`60 MPa'lık eşit çekmede daire bir nokta olsa da ${(equal.s1 - 0) / 2} MPa eder`);
    // Hazır ayarların sözleri.
    const says = (id: string) => squash(config.presets.find((preset) => preset.id === id)!.description!);
    const values = (id: string) => sim.solve(config.presets.find((preset) => preset.id === id)!.values);
    expect(says('saf-kayma')).toContain('merkezi sıfırda, asal düzlemler 45° ötede');
    expect([values('saf-kayma').center, values('saf-kayma').thetaP]).toEqual([0, 45]);
    expect(says('mil')).toContain("merkez 40 MPa'da, yarıçap 50 MPa");
    expect([values('mil').center, values('mil').radius]).toEqual([40, 50]);
    expect(says('esit')).toContain('daire bir noktaya iner');
    expect(values('esit').isPoint).toBe(true);
  });
});
