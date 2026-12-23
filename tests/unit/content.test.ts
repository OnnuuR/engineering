import { describe, expect, it } from 'vitest';
import type { ClassifyData } from '@/lib/content/classify';
import { findCycle, topologicalOrder } from '@/lib/content/graph';
import { cardKey, conceptUrl, parseConceptId, taxonomyUrl, topicIdOf } from '@/lib/content/paths';
import {
  termProblems,
  validateConcept,
  validateTaxonomy,
  type CardsForValidation,
  type ConceptForValidation,
  type TaxonomyForValidation,
  type ValidationContext,
} from '@/lib/content/validate';
import type { SimDefinition } from '@/lib/sim/types';
import { venturiSim } from '@/lib/sim/venturi.sim';

const ID = 'me.fluid-mechanics.bernoulli.bernoulli-equation';
/** Her parametreyi veren hazır ayar (o anki duruma yama olarak uygulanır; yalnızca kontroller atlanabilir). */
const VENTURIMETRE = { fluid: 'water', v1: 2, a2: 12.5, p1: 50_000, loss: false };

function concept(overrides: Partial<ConceptForValidation> = {}): ConceptForValidation {
  return {
    canonical_id: ID,
    tier: 'A',
    status: 'review',
    reviewedBy: [],
    requires: ['me.fluid-mechanics.kinematics.continuity'],
    predict: {
      options: [
        { id: 'artar', correct: false },
        { id: 'azalir', correct: true },
      ],
    },
    sim: {
      component: 'venturi',
      defaults: { fluid: 'water', v1: 2, a2: 50 },
      primary: ['a2', 'v1', 'fluid'],
      secondary: ['p1', 'loss'],
      presets: [{ id: 'venturimetre', values: VENTURIMETRE }],
      demo: { param: 'a2', to: 12.5 },
      challenges: [
        {
          id: 'vakum',
          hint: 'Boğazı daralt ya da giriş hızını artır.',
          conditions: [{ quantity: 'p2', op: 'lt', value: 0 }],
          ask: { options: [{ id: 'a' }, { id: 'b' }], correct: 'b' },
          unlocks: 'karburator',
        },
      ],
    },
    formulas: [
      { id: 'bernoulli', depth: false },
      { id: 'durma', depth: true },
    ],
    applications: [{ id: 'karburator', preset: 'venturimetre' }],
    misconceptions: [{ id: 'equal-transit-time' }],
    latex: ['\\st{p} + \\dy{\\tfrac{1}{2}\\rho v^2} = \\text{sabit}', 'v_2 = v_1 \\, \\frac{A_1}{A_2}'],
    worked: {
      intro: 'Şu an v₂ = {{v2}}.',
      steps: [{ text: '{{v1}} × {{areaRatio}} = {{v2}}' }],
      faded: { given: { fluid: 'air', v1: 10, a2: 12.5 }, fields: [{ id: 'v2', quantity: 'v2', hint: 'Alan kaçta bire indi?' }] },
    },
    ...overrides,
  };
}

function cards(overrides: Partial<CardsForValidation> = {}): CardsForValidation {
  return {
    sticky: [
      { id: 's1', kind: 'scaling' },
      { id: 's2', kind: 'magnitude' },
      { id: 's3', kind: 'mechanism' },
    ],
    flashcards: [{ id: 'f1' }, { id: 'f2' }, { id: 'f3' }],
    quiz: [
      {
        id: 'q1',
        type: 'choice',
        prompt: 'Hangisi?',
        options: [{ id: 'a' }, { id: 'b' }],
        correct: 'b',
        misconception: { id: 'equal-transit-time' },
      },
      { id: 'q2', type: 'numeric', prompt: 'A₁/A₂ = {{areaRatio}} iken?', answer: { quantity: 'dynRatio', given: 'live' } },
      { id: 'q3', type: 'numeric', prompt: 'Kaç kat?', answer: { value: 4 } },
      {
        id: 'q4',
        type: 'numeric',
        prompt: 'v₂?',
        answer: { quantity: 'v2', given: { fluid: 'air', v1: 10, a2: 12.5 } },
      },
    ],
    ...overrides,
  };
}

const ctx: ValidationContext = {
  topicIdFromPath: 'makine/akiskanlar-mekanigi/bernoulli',
  topicIdDeclared: 'makine/akiskanlar-mekanigi/bernoulli',
  topicConceptIds: [ID],
  knownConceptIds: new Set([ID, 'me.fluid-mechanics.kinematics.continuity']),
  knownMisconceptionIds: new Set(['equal-transit-time', 'always-valid']),
  knownGateFigures: new Set(['stepped-tank']),
  knownClassifyFigures: new Set(['fan', 'valve']),
};

/** Simülasyonsuz (Katman C) sayfanın geçerli alıştırması: dört örnek, her soruda takılan bir tane, iki geçen. */
function classify(): ClassifyData {
  const item = (id: string, stops: string[]): ClassifyData['items'][number] => ({
    id,
    title: id,
    claim: 'İddia.',
    figure: 'fan',
    alt: 'Şema.',
    places: ['önce', 'sonra'],
    between: 'arada',
    stops,
    laterNo: [],
    reasons: { akis: 'Çünkü.', enerji: 'Çünkü.', neden: 'Çünkü.' },
    why: 'Açıklama.',
  });
  return {
    before: 'Önce iki yeri bul.',
    after: 'Sonra denklemi yaz.',
    criteria: [
      { id: 'akis', title: 'Aynı akış mı?', question: 'Varıyorsa evet.', verdict: 'misattributed' },
      { id: 'enerji', title: 'Enerjisi aynı mı?', question: 'Arada fan yoksa evet.', verdict: 'misattributed' },
      { id: 'neden', title: 'Nedeni belli mi?', question: 'Dar geçit kuruyorsa evet.', verdict: 'partial' },
    ],
    items: [item('top', ['akis', 'enerji']), item('donen', ['neden']), item('kapak', []), item('meme', [])],
  };
}

function simless(overrides: Partial<ConceptForValidation> = {}): ConceptForValidation {
  const base = concept();
  return {
    ...base,
    tier: 'C',
    sim: undefined,
    classify: classify(),
    applications: [{ id: 'dus-perdesi' }],
    latex: ['p + \\rho g z'],
    worked: { intro: 'Hız 3 m/s.', steps: [{ text: '4 × 9 = 36' }], faded: { given: {}, fields: [{ id: 'dp', value: 99.4, hint: 'Kare al.' }] } },
    ...overrides,
  };
}

const simlessCards = (): CardsForValidation => cards({ quiz: [cards().quiz[0]!] });

const errorsOf = (c: ConceptForValidation, k: CardsForValidation | undefined = cards(), context = ctx) =>
  validateConcept(c, k, context);

describe('validateConcept', () => {
  it('geçerli içerikte hata vermez', () => {
    expect(errorsOf(concept())).toEqual([]);
  });

  it('taksonomi tutarsızlıklarını yakalar', () => {
    expect(errorsOf(concept(), cards(), { ...ctx, topicIdDeclared: 'makine/statik/denge' })).toEqual([
      expect.stringContaining('dosya konumuyla'),
    ]);
    expect(errorsOf(concept(), cards(), { ...ctx, topicConceptIds: [] })).toEqual([
      expect.stringContaining('kavram listesinde'),
    ]);
    // Listede olmayan kavram yerini kendisi bildirir; yeri bulunan kavram dizinde (`knownConceptIds`) vardır.
    const placed = concept({ listing: { after: 'me.fluid-mechanics.bernoulli.baska' } });
    expect(errorsOf(placed, cards(), { ...ctx, topicConceptIds: [] })).toEqual([]);
    expect(errorsOf(placed)).toEqual([expect.stringContaining('zaten var')]);
    expect(errorsOf(placed, cards(), { ...ctx, topicConceptIds: [], knownConceptIds: new Set(placed.requires) })).toEqual([
      expect.stringContaining('listing.after'),
    ]);
    expect(errorsOf(concept({ requires: ['me.yok.yok.yok'] }))).toEqual([expect.stringContaining('taksonomide tanımlı değil')]);
    expect(errorsOf(concept({ requires: [ID] }))).toEqual([expect.stringContaining('kendisini ön koşul')]);
  });

  it('hakemsiz içerik "published" olamaz', () => {
    expect(errorsOf(concept({ status: 'published' }))).toEqual([expect.stringContaining('hakem')]);
    expect(errorsOf(concept({ status: 'published', reviewedBy: ['Dr. A'] }))).toEqual([]);
  });

  it('ilk formül derinleş katmanına geçemez', () => {
    const formulas = (depth: boolean) => [
      { id: 'bernoulli', depth },
      { id: 'durma', depth: true },
    ];
    expect(errorsOf(concept({ formulas: formulas(false) }))).toEqual([]);
    expect(errorsOf(concept({ formulas: formulas(true) }))).toEqual([
      'formulas.bernoulli: ilk formül her zaman çekirdektedir; depth: true yazılamaz',
    ]);
  });

  it('süreye sayılmayan metin kısa kalır: ipucu en çok 35, hazır ayar açıklaması en çok 25 sözcük', () => {
    const words = (n: number) => Array(n).fill('söz').join(' ');
    const base = concept();
    const sim = base.sim!;
    const withHints = (task: number, field: number, preset: number) =>
      errorsOf({
        ...base,
        sim: {
          ...sim,
          presets: [{ ...sim.presets[0]!, description: words(preset) }],
          challenges: [{ ...sim.challenges[0]!, hint: words(task) }],
        },
        worked: { ...base.worked, faded: { ...base.worked.faded, fields: [{ id: 'v2', quantity: 'v2', hint: words(field) }] } },
      });
    expect(withHints(35, 35, 25)).toEqual([]);
    expect(withHints(36, 40, 26)).toEqual([
      'sim.challenges.vakum.hint: 36 sözcük, en çok 35 olabilir (bu metin süreye sayılmaz)',
      'worked.faded.fields.v2.hint: 40 sözcük, en çok 35 olabilir (bu metin süreye sayılmaz)',
      'sim.presets.venturimetre.description: 26 sözcük, en çok 25 olabilir (bu metin süreye sayılmaz)',
    ]);
    // Sözcük, süre hesabındakiyle aynıdır: yalnızca işleç olan parça sayılmaz.
    const withOperators = { ...sim, challenges: [{ ...sim.challenges[0]!, hint: `${words(35)} = × ≈` }] };
    expect(errorsOf({ ...base, sim: withOperators })).toEqual([]);
  });

  it('sayfa düzeyindeki çizim seçeneği: görünüm tanımalı; sabit parametre kontrol olamaz, hazır ayarla değişemez', () => {
    const base = concept();
    const sim = base.sim!;
    const probes = (overrides: Partial<NonNullable<ConceptForValidation['sim']>>) =>
      errorsOf({ ...base, sim: { ...sim, view: { probes: true }, ...overrides } });
    // Kontroller yalnızca A₂ ve v₁; hazır ayar p₁'i ve akışkanı açılış değerinde bırakır.
    expect(probes({ primary: ['a2', 'v1'], secondary: [] })).toEqual([]);
    expect(probes({})).toEqual([
      'sim.view.probes: "fluid" bu seçenekle sabit kalmalı, kontrol olamaz',
      'sim.view.probes: "p1" bu seçenekle sabit kalmalı, kontrol olamaz',
    ]);
    expect(
      probes({ primary: ['a2', 'v1'], secondary: [], presets: [{ id: 'venturimetre', values: { ...VENTURIMETRE, p1: 80_000 } }] }),
    ).toEqual(['sim.presets.venturimetre: "p1" = 80000; sim.view.probes açıkken açılış değerinde (50000) kalmalı']);
    // Kapalı seçenek hiçbir şey istemez; tanınmayan seçenek hatadır.
    expect(errorsOf({ ...base, sim: { ...sim, view: { probes: false } } })).toEqual([]);
    expect(errorsOf({ ...base, sim: { ...sim, view: { mirror: true } } })).toEqual([
      'sim.view.mirror: venturi simülasyonunun görünümü bu seçeneği tanımıyor',
    ]);
  });

  it('fark göstergesi: akışkan ve boğaz sabittir, giriş basıncı değildir; ölçme tüpleriyle birlikte açılamaz', () => {
    const base = concept();
    const sim = base.sim!;
    const meter = (overrides: Partial<NonNullable<ConceptForValidation['sim']>>) =>
      errorsOf({ ...base, sim: { ...sim, defaults: { fluid: 'water', v1: 2, a2: 12.5, p1: 200_000 }, demo: { param: 'v1', to: 4 }, view: { meter: true }, ...overrides } });
    expect(venturiSim.viewOptions?.meter?.fixed).toEqual(['fluid', 'a2']);
    // Tek kontrol giriş hızı; hazır ayar giriş basıncını değiştirebilir (hattın basıncı farkta sadeleşir).
    const lineTwice = { id: 'venturimetre', values: { ...VENTURIMETRE, v1: 4, p1: 100_000 } };
    const calm = { id: 'venturimetre', values: { ...VENTURIMETRE, p1: 200_000 } };
    expect(meter({ primary: ['v1'], secondary: [], presets: [lineTwice] })).toEqual([]);
    expect(meter({ primary: ['v1'], secondary: ['p1', 'loss'], presets: [lineTwice] })).toEqual([]);
    // 400 kPa yalnızca göstergeli sayfanın aralığındadır; aynı hazır ayar seçeneksiz sayfada kırpılırdı.
    const line400 = { id: 'venturimetre', values: { ...VENTURIMETRE, v1: 4, p1: 400_000 } };
    expect(meter({ primary: ['v1'], secondary: [], presets: [line400] })).toEqual([]);
    expect(meter({ primary: ['v1'], secondary: [], presets: [line400], view: undefined })).toEqual([
      'sim.presets.venturimetre: "p1" = 400000 arayüz aralığının dışında (200000 olarak kırpılır)',
    ]);
    expect(meter({})).toEqual([
      'sim.view.meter: "fluid" bu seçenekle sabit kalmalı, kontrol olamaz',
      'sim.view.meter: "a2" bu seçenekle sabit kalmalı, kontrol olamaz',
    ]);
    expect(meter({ primary: ['v1'], secondary: [], presets: [{ id: 'venturimetre', values: { ...VENTURIMETRE, a2: 25 } }] })).toEqual([
      'sim.presets.venturimetre: "a2" = 25; sim.view.meter açıkken açılış değerinde (12.5) kalmalı',
    ]);
    // İkisi de sütunların yerini alır: birlikte verilirse derleme hatası.
    expect(
      meter({ primary: ['v1'], secondary: [], presets: [calm], view: { meter: true, probes: true } }),
    ).toEqual(['sim.view.meter: "probes" seçeneğiyle birlikte açılamaz (ikisi de çizimin aynı yerini alır)']);
    // Kapalı olan öbür seçenek engel değildir.
    expect(meter({ primary: ['v1'], secondary: [], presets: [calm], view: { meter: true, probes: false } })).toEqual([]);
  });

  it('tahmin kapısında tam bir doğru seçenek ister', () => {
    const none = concept({ predict: { options: [{ id: 'a', correct: false }, { id: 'b', correct: false }] } });
    expect(errorsOf(none)).toEqual([expect.stringContaining('tam olarak bir doğru seçenek')]);
  });

  it('tahmin seçeneğinin bağlandığı yanılgı kayıtlı olmalı', () => {
    const options = (misconception: string) => [
      { id: 'artar', correct: false, misconception: { id: misconception } },
      { id: 'azalir', correct: true },
    ];
    expect(errorsOf(concept({ predict: { options: options('always-valid') } }))).toEqual([]);
    expect(errorsOf(concept({ predict: { options: options('boyle-bir-yanilgi-yok') } }))).toEqual([
      'predict.options.artar: misconception "boyle-bir-yanilgi-yok" kayıtlı değil',
    ]);
  });

  it('tahmin kapısının figürü kayıtlı bir figür olmalı; figürsüz kapı da geçerlidir', () => {
    const withFigure = (figure: string | undefined) => {
      const base = concept();
      return concept({ predict: { ...base.predict, figure } });
    };
    expect(errorsOf(withFigure(undefined))).toEqual([]);
    expect(errorsOf(withFigure('stepped-tank'))).toEqual([]);
    expect(errorsOf(withFigure('stepped-tnak'))).toEqual(['predict.figure: "stepped-tnak" kayıtlı bir kapı figürü değil']);
  });

  it('bilinmeyen simülasyonu ve simülasyonsuz Katman A kavramı reddeder', () => {
    const base = concept();
    // Simülasyon çözülemeyince ona bağlı quiz maddeleri de ayrıca raporlanır; ilk hata kök nedendir.
    expect(errorsOf({ ...base, sim: { ...base.sim!, component: 'yok' } })[0]).toContain(
      'sim.component: "yok" kayıtlı bir simülasyon değil',
    );
    expect(errorsOf({ ...base, sim: undefined })[0]).toContain('Katman A kavramın simülasyonu olmalı');
    // Sınıflandırma alıştırması Katman A ve B'yi simülasyondan muaf tutmaz.
    for (const tier of ['A', 'B'] as const) {
      expect(errorsOf(simless({ tier }), simlessCards())).toEqual([`sim: Katman ${tier} kavramın simülasyonu olmalı`]);
    }
  });

  it('simülasyon kimliklerini denetler', () => {
    const base = concept();
    const sim = base.sim!;
    const cases: Array<[Partial<typeof sim>, string]> = [
      [{ defaults: { hiz: 3 } }, 'sim.defaults: "hiz"'],
      [{ primary: ['a2', 'yok'] }, 'sim.primary: "yok"'],
      [{ secondary: ['a2'] }, 'yinelenen kimlik'],
      [{ presets: [{ id: 'x', values: { yok: 1 } }] }, 'sim.presets.x: "yok"'],
      [{ demo: { param: 'fluid', to: 1 } }, 'sayısal bir parametre değil'],
      [{ challenges: [{ id: 'c', conditions: [{ quantity: 'yok', op: 'lt', value: 0 }] }] }, 'koşuldaki "yok"'],
      [{ challenges: [{ id: 'c', conditions: sim.challenges[0]!.conditions, unlocks: 'yok' }] }, 'uygulama kartı değil'],
      [
        { challenges: [{ id: 'c', conditions: sim.challenges[0]!.conditions, ask: { options: [{ id: 'a' }], correct: 'z' } }] },
        'doğru cevap "z"',
      ],
    ];
    for (const [patch, expected] of cases) {
      const errors = errorsOf({ ...base, sim: { ...sim, ...patch } });
      expect(errors.join('\n'), JSON.stringify(patch)).toContain(expected);
    }
  });

  it('arayüz aralığı dışındaki varsayılan ve hazır ayarları reddeder (sessiz kırpma olmasın)', () => {
    const base = concept();
    const sim = base.sim!;
    expect(errorsOf({ ...base, sim: { ...sim, defaults: { v1: 10 } } }).join('\n')).toContain(
      'sim.defaults: "v1" = 10 arayüz aralığının dışında (6 olarak kırpılır)',
    );
    const withPreset = (values: Record<string, number | string | boolean>) =>
      errorsOf({ ...base, sim: { ...sim, presets: [{ id: 'venturimetre', values }] } });
    expect(withPreset({ ...VENTURIMETRE, a2: 1 })).toEqual([
      expect.stringContaining('sim.presets.venturimetre: "a2" = 1 arayüz aralığının dışında'),
    ]);
    expect(errorsOf({ ...base, sim: { ...sim, demo: { param: 'a2', to: 80 } } }).join('\n')).toContain(
      'sim.demo: hedef 80',
    );
    // Akışkanla birlikte verilen basınç o akışkanın aralığında değerlendirilir
    expect(withPreset({ ...VENTURIMETRE, fluid: 'air', p1: 0 })).toEqual([]);
    expect(withPreset({ ...VENTURIMETRE, fluid: 'air', p1: 50_000 })).toEqual([
      expect.stringContaining('"p1" = 50000 arayüz aralığının dışında'),
    ]);
  });

  it('hazır ayar yalnızca sayfadaki bir kontrolü atlayabilir; verdiği değer atlanan kontrolün her değerinde yüklenmeli', () => {
    const base = concept();
    const sim = base.sim!;
    const { v1: _v1, ...withoutSpeed } = VENTURIMETRE;
    const { p1: _p1, ...withoutPressure } = VENTURIMETRE;
    const { fluid: _fluid, ...withoutFluid } = VENTURIMETRE;
    const withPreset = (values: Record<string, number | string | boolean>, overrides: Partial<typeof sim> = {}) =>
      errorsOf({ ...base, sim: { ...sim, presets: [{ id: 'venturimetre', values }], ...overrides } });
    // v₁ birincil kontroldür: atlanırsa öğrencinin değerinde kalır, öğrenci onu kaydırıcıda görür.
    expect(withPreset(withoutSpeed)).toEqual([]);
    // p₁ kontrol değilse atlanamaz: öğrenci onun değerini görmez.
    expect(withPreset(withoutPressure, { secondary: ['loss'] })).toEqual([
      'sim.presets.venturimetre: eksik parametre(ler): p1 (sayfada kontrol değil; öğrenci değerini göremez, hazır ayar o anki ' +
        'duruma yama olarak uygulanır: yalnızca sim.primary ya da sim.secondary içindeki bir parametre atlanabilir)',
    ]);
    expect(withPreset(withoutPressure)).toEqual([]);
    // Akışkan atlanırsa verilen giriş basıncı her akışkanda denenir: su için aralıkta olan 100 kPa, öğrenci
    // havadayken 2 kPa'ya kırpılırdı. 1 kPa her akışkanın aralığında ve adımındadır.
    expect(withPreset({ ...withoutFluid, p1: 100_000 })).toEqual([
      'sim.presets.venturimetre: "p1" = 100000, atlanan kontrol fluid = air iken arayüz aralığının dışında (2000 olarak kırpılır)',
    ]);
    expect(withPreset({ ...withoutFluid, p1: 1000 })).toEqual([]);
    // Yalnızca suyun adımına (1 kPa) oturmayan değer: hava (10 Pa) onu kabul eder, su etmez.
    expect(withPreset({ ...withoutFluid, p1: 1500 })).toEqual([
      'sim.presets.venturimetre: "p1" = 1500, atlanan kontrol fluid = water iken kaydırıcı adımına (1000) oturmuyor; kaydırıcı başka bir değer gösterir',
    ]);
    // Bütün sayısal kontroller atlanınca birleşim çoktur; uçlar ve açılış değeri yine denenir.
    expect(withPreset({ fluid: 'water', loss: true })).toEqual([]);
    expect(withPreset({ p1: 100_000 })).toEqual([
      expect.stringMatching(/^sim\.presets\.venturimetre: "p1" = 100000, atlanan kontrol fluid = air, a2 = \S+, v1 = \S+, loss = \S+ iken arayüz aralığının dışında/u),
    ]);
  });

  it('kaydırıcı adımına oturmayan değerleri reddeder (kaydırıcı başka bir sayı gösterir)', () => {
    const base = concept();
    const sim = base.sim!;
    expect(errorsOf({ ...base, sim: { ...sim, defaults: { a2: 12.3 } } })).toEqual([
      expect.stringContaining('sim.defaults: "a2" = 12.3 kaydırıcı adımına (0.5) oturmuyor'),
    ]);
    expect(errorsOf({ ...base, sim: { ...sim, presets: [{ id: 'venturimetre', values: { ...VENTURIMETRE, v1: 2.05 } }] } })).toEqual([
      expect.stringContaining('sim.presets.venturimetre: "v1" = 2.05 kaydırıcı adımına (0.1) oturmuyor'),
    ]);
    expect(errorsOf({ ...base, sim: { ...sim, demo: { param: 'a2', to: 20.3 } } })).toEqual([
      expect.stringContaining('sim.demo: hedef 20.3 kaydırıcı adımına (0.5) oturmuyor'),
    ]);
    // Adım, kayan nokta payıyla değerlendirilir: 0,2 + 18 × 0,1 tam 2 etmez.
    expect(errorsOf({ ...base, sim: { ...sim, defaults: { v1: 2, a2: 50 } } })).toEqual([]);
  });

  it('koşulun türü hedefiyle uyuşmalı: sağlanamayan koşul görevi tamamlanamaz bırakır', () => {
    const base = concept();
    const withCondition = (condition: NonNullable<ConceptForValidation['sim']>['challenges'][number]['conditions'][number]) =>
      errorsOf({ ...base, sim: { ...base.sim!, challenges: [{ id: 'c', conditions: [condition] }] } });

    expect(withCondition({ quantity: 'fluid', op: 'lt', value: 3 })).toEqual([
      expect.stringContaining('sim.challenges.c: "fluid" sayısal değil'),
    ]);
    expect(withCondition({ quantity: 'cavitating', op: 'gt', value: 0 })).toEqual([
      expect.stringContaining('sim.challenges.c: "cavitating" sayısal değil'),
    ]);
    expect(withCondition({ quantity: 'p2', op: 'is', value: true })).toEqual([
      expect.stringContaining('sim.challenges.c: "p2" sayısal; "is" yerine'),
    ]);
    expect(withCondition({ quantity: 'fluid', op: 'is', value: 'civa' })).toEqual([
      expect.stringContaining('"fluid" için "civa" bir seçenek değil (water, air, oil)'),
    ]);
    expect(withCondition({ quantity: 'cavitating', op: 'is', value: 'evet' })).toEqual([
      expect.stringContaining('"cavitating" doğru/yanlış değer alır'),
    ]);
    // Anahtar parametresi koşulda kullanılabilir: aynı adlı bir büyüklük onu ezmez.
    expect(withCondition({ quantity: 'loss', op: 'is', value: true })).toEqual([]);
    expect(withCondition({ quantity: 'fluid', op: 'is', value: 'air' })).toEqual([]);
    expect(withCondition({ quantity: 'cavitating', op: 'is', value: true })).toEqual([]);
  });

  it('görev, öğrenci bir şey yapmadan sağlanıyor olamaz (başlangıç ve gösteri sonu)', () => {
    const base = concept();
    const sim = base.sim!;
    const halfDiameter = {
      id: 'cap-yari',
      conditions: [{ quantity: 'diameterRatio', op: 'approx' as const, value: 0.5, tolerance: 0.005 }],
    };

    // Gösteri A₂ = 12,5 cm²'de biter: tam olarak görevin istediği durum.
    expect(errorsOf({ ...base, sim: { ...sim, demo: { param: 'a2', to: 12.5 }, challenges: [halfDiameter] } })).toEqual([
      'sim.challenges.cap-yari: koşul sim.demo durumunda zaten sağlanıyor (öğrenci bir şey yapmadan tamamlanır)',
    ]);
    expect(errorsOf({ ...base, sim: { ...sim, demo: { param: 'a2', to: 20 }, challenges: [halfDiameter] } })).toEqual([]);

    // Sayfa açıldığında sağlanan koşul (düz boruda boğaz basıncı zaten pozitif)
    const alreadyTrue = { id: 'pozitif', conditions: [{ quantity: 'p2', op: 'gt' as const, value: 0 }] };
    expect(errorsOf({ ...base, sim: { ...sim, demo: undefined, challenges: [alreadyTrue] } })).toEqual([
      expect.stringContaining('sim.challenges.pozitif: koşul sim.defaults durumunda zaten sağlanıyor'),
    ]);
  });

  it('canlı metin ve çözümlü örnek kimliklerini denetler', () => {
    const base = concept();
    expect(errorsOf({ ...base, worked: { ...base.worked, intro: '{{yok}}' } }).join('\n')).toContain('{{yok}}');
    expect(
      errorsOf({ ...base, worked: { ...base.worked, faded: { given: {}, fields: [{ id: 'x', quantity: 'yok' }] } } }).join('\n'),
    ).toContain('worked.faded.fields.x: "yok"');
    expect(
      errorsOf({ ...base, worked: { ...base.worked, faded: { given: { a2: 0 }, fields: [{ id: 'x', quantity: 'v2' }] } } }).join('\n'),
    ).toContain('model bu değerlerle çözülemiyor');
    expect(errorsOf({ ...base, applications: [{ id: 'karburator', preset: 'yok' }] }).join('\n')).toContain(
      'preset "yok" tanımlı değil',
    );
    // Kartın bağlandığı kavram taksonomide olmalı ve sayfanın kendisi olamaz.
    expect(errorsOf({ ...base, applications: [{ id: 'karburator', see: 'me.yok' }] })).toContain(
      'applications.karburator: see "me.yok" taksonomide tanımlı değil',
    );
    expect(errorsOf({ ...base, applications: [{ id: 'karburator', see: base.canonical_id }] })).toContain(
      'applications.karburator: see kavramın kendisini gösteremez',
    );
    expect(errorsOf({ ...base, applications: [{ id: 'karburator', see: 'me.fluid-mechanics.kinematics.continuity' }] })).toEqual([]);
  });

  it('bayraklar (doğru/yanlış) metinde canlı değer ya da sayısal cevap olamaz', () => {
    const base = concept();
    const flag = '"cavitating" bir bayrak';
    expect(errorsOf({ ...base, worked: { ...base.worked, intro: 'Kavitasyon: {{cavitating}}' } })).toEqual([
      expect.stringContaining(`worked.intro içindeki {{cavitating}}: ${flag}`),
    ]);
    expect(
      errorsOf({ ...base, worked: { ...base.worked, faded: { given: {}, fields: [{ id: 'x', quantity: 'cavitating' }] } } }),
    ).toEqual([expect.stringContaining(`worked.faded.fields.x: ${flag}`)]);

    const withItem = (item: CardsForValidation['quiz'][number]) => errorsOf(base, cards({ quiz: [cards().quiz[0]!, item] }));
    // Canlı sayısal madde bir bayrağa bağlanırsa öğrenci ne yazsa "bir sayı yaz" yanıtını alır.
    expect(withItem({ id: 'x', type: 'numeric', prompt: '?', answer: { quantity: 'cavitating', given: 'live' } })).toEqual([
      expect.stringContaining(`quiz.x: ${flag}`),
    ]);
    expect(withItem({ id: 'x', type: 'numeric', prompt: '?', answer: { quantity: 'cavitating', given: { a2: 5 } } })).toEqual([
      expect.stringContaining(`quiz.x: ${flag}`),
    ]);
    expect(withItem({ id: 'x', type: 'numeric', prompt: '{{cavitating}} iken?', answer: { value: 1 } })).toEqual([
      expect.stringContaining(`quiz.x sorusundaki {{cavitating}}: ${flag}`),
    ]);
  });

  it('formül, çizimin göstermediği bir terimi renklendiremez', () => {
    // Renkli terim "simülasyonda aynı renkli öğe öne çıkar" sözünü verir; çizim o terimi
    // göstermiyorsa vurgu düğmesi de çıkmaz ve terime dokunmak hiçbir şey yapmaz.
    const pressureOnly: SimDefinition = { ...venturiSim, highlights: [{ kind: 'static', label: 'basınç' }] };
    const latex = ['\\st{p} + \\el{\\rho g z}', '\\dy{q} + \\dy{q}'];
    expect(termProblems(latex, venturiSim)).toEqual([]);
    expect(termProblems(latex, pressureOnly)).toEqual([
      'formüllerdeki "\\dy" terimi: venturi simülasyonu "dynamic" vurgusunu çizmiyor',
      'formüllerdeki "\\el" terimi: venturi simülasyonu "elevation" vurgusunu çizmiyor',
    ]);
    expect(termProblems(['p + \\rho g z'], pressureOnly)).toEqual([]);
  });

  it('terim makrosunun bağımsız değişkeni süslü parantez içinde yazılır', () => {
    // KaTeX `\\dy v` yazımını da renklendirir; doğrulayıcı yalnızca `{…}` biçimine izin verir.
    const message = (macro: string) => `formüllerdeki "${macro}" terimi süslü parantezsiz yazılmış; "${macro}{…}" biçiminde yaz`;
    expect(termProblems(['\\dy v + \\el\\rho'], venturiSim)).toEqual([message('\\dy'), message('\\el')]);
    expect(termProblems(['\\st {p}'], venturiSim)).toEqual([message('\\st')]);
    expect(termProblems(['\\st{p} + \\dy{v}'], venturiSim)).toEqual([]);
  });

  it('simülasyonu olmayan kavramda terim makrosu kullanılamaz', () => {
    expect(errorsOf(simless({ latex: ['p + \\rho g z'] }), simlessCards())).toEqual([]);
    expect(errorsOf(simless({ latex: ['\\st{p} + \\rho g z'] }), simlessCards())).toEqual([
      'formüllerdeki "\\st" terimi: kavramın simülasyonu yok',
    ]);
  });

  it('simülasyonsuz sayfanın bir alıştırması olur, modele dayanan alanı olmaz', () => {
    const errors = (overrides: Partial<ConceptForValidation>) => errorsOf(simless(overrides), simlessCards());
    const { worked } = simless();
    expect(errors({})).toEqual([]);
    expect(errors({ classify: undefined })).toEqual(['classify: simülasyonsuz sayfanın sınıflandırma alıştırması olmalı']);
    expect(errors({ applications: [{ id: 'x', preset: 'venturimetre' }] })).toEqual([
      'applications.x: simülasyonsuz sayfada hazır ayar (preset) yok',
    ]);
    expect(errors({ worked: { ...worked, intro: 'v = {{v2}}' } })).toEqual(['worked: {{v2}} için kavramın simülasyonu olmalı']);
    expect(errors({ worked: { ...worked, faded: { ...worked.faded, given: { v1: 2 } } } })).toEqual([
      'worked.faded.given: simülasyonsuz sayfada modele verilecek değer yok',
    ]);
    for (const field of [{ id: 'dp' }, { id: 'dp', quantity: 'v2' }, { id: 'dp', quantity: 'v2', value: 1 }]) {
      expect(errors({ worked: { ...worked, faded: { given: {}, fields: [field] } } })).toEqual([
        'worked.faded.fields.dp: simülasyonsuz sayfada cevap value ile yazılır, quantity ile değil',
      ]);
    }
  });

  it('simülasyonlu sayfa sınıflandırma taşımaz, "Sıra sende" cevabını elle yazmaz', () => {
    const base = concept();
    expect(errorsOf({ ...base, classify: classify() })).toEqual(['classify: simülasyonlu sayfada yazılamaz']);
    for (const field of [{ id: 'v2' }, { id: 'v2', value: 40 }, { id: 'v2', quantity: 'v2', value: 40 }]) {
      expect(errorsOf({ ...base, worked: { ...base.worked, faded: { ...base.worked.faded, fields: [field] } } })).toEqual([
        'worked.faded.fields.v2: simülasyonlu sayfada cevap modelden gelir (quantity), elle yazılmaz (value)',
      ]);
    }
  });

  describe('sınıflandırma alıştırması', () => {
    type Item = ClassifyData['items'][number];
    /** Bir örneği değiştirilmiş alıştırmanın hataları */
    const withItem = (index: number, patch: Partial<Item>) => {
      const data = classify();
      return errorsOf(simless({ classify: { ...data, items: data.items.map((item, i) => (i === index ? { ...item, ...patch } : item)) } }), simlessCards());
    };
    const withCriteria = (edit: (criteria: ClassifyData['criteria']) => ClassifyData['criteria']) => {
      const data = classify();
      return errorsOf(simless({ classify: { ...data, criteria: edit(data.criteria) } }), simlessCards());
    };

    it('kimlikler tekil ve tanımlıdır', () => {
      expect(withItem(1, { id: 'top' })).toEqual(['classify.items: yinelenen kimlik(ler): top']);
      expect(withItem(1, { stops: ['neden', 'neden'] })).toEqual(['classify.items.donen.stops: yinelenen kimlik(ler): neden']);
      expect(withItem(1, { stops: ['neden', 'hiz'] })).toEqual(['classify.items.donen.stops: "hiz" ölçütün sorusu değil']);
      expect(withItem(0, { figure: 'fna' })).toEqual(['classify.items.top: "fna" kayıtlı bir şema değil']);
      expect(withItem(0, { see: 'me.yok' })).toEqual(['classify.items.top: see "me.yok" taksonomide tanımlı değil']);
      expect(withItem(0, { see: ID })).toEqual(['classify.items.top: see kavramın kendisini gösteremez']);
      expect(withCriteria((all) => all.map((c, i) => (i === 1 ? { ...c, id: 'akis' } : c))).join('\n')).toContain(
        'classify.criteria: yinelenen kimlik(ler): akis',
      );
      expect(withCriteria((all) => all.map((c, i) => (i === 1 ? { ...c, id: 'hicbiri' } : c))).join('\n')).toContain(
        '"hicbiri" kimliği "takılmaz" seçeneğine ayrılmıştır',
      );
    });

    it('birden çok doğru soru aynı hükmü verir; ağır hüküm önce sorulur', () => {
      // İlk örneğin iki doğru sorusu vardır ve sayfa geçerlidir (yukarıdaki test); farklı hüküm olursa hüküm belirsizdir.
      expect(withItem(0, { stops: ['akis', 'neden'] })).toContain('classify.items.top.stops: doğru sayılan sorular farklı hükümler veriyor');
      expect(withCriteria((all) => [all[2]!, all[0]!, all[1]!])).toEqual([
        'classify.criteria: "partial" sorusu "misattributed" sorusundan önce gelemez',
      ]);
    });

    it('her sorunun her örnekte bir gerekçesi vardır; metin soru numarası yazmaz', () => {
      const { reasons } = classify().items[0]!;
      const { akis: _, ...missing } = reasons;
      expect(withItem(0, { reasons: missing })).toEqual(['classify.items.top.reasons: "akis" sorusunun gerekçesi yok']);
      expect(withItem(0, { reasons: { ...reasons, hiz: 'Çünkü.' } })).toEqual(['classify.items.top.reasons: "hiz" ölçütün sorusu değil']);
      expect(withItem(0, { reasons: { ...reasons, neden: '2.\u00a0soruda takılıyor.' } })).toEqual([
        'classify.items.top.reasons.neden: soru numarası yazılamaz (numarayı bileşen yazar)',
      ]);
      expect(withItem(0, { why: 'Zaten 1. soruda takılır.' })).toEqual([
        'classify.items.top.why: soru numarası yazılamaz (numarayı bileşen yazar)',
      ]);
    });

    it('takılınan sorudan sonraki "hayır"lar: yalnızca gerçekten sonra gelen, tanımlı soru yazılır', () => {
      const wrong = (id: string) => [`classify.items.top.laterNo: "${id}" takılınan sorudan sonraki bir soru değil`];
      expect(withItem(0, { laterNo: ['neden'] })).toEqual([]);
      expect(withItem(0, { laterNo: ['enerji'] })).toEqual(wrong('enerji'));
      expect(withItem(0, { laterNo: ['hiz'] })).toEqual(wrong('hiz'));
      expect(withItem(0, { laterNo: ['neden', 'neden'] })).toEqual(['classify.items.top.laterNo: yinelenen kimlik(ler): neden']);
      // Bütün sorulardan geçen örnekte hiçbir cevap "hayır" değildir.
      expect(withItem(2, { laterNo: ['neden'] })).toEqual(['classify.items.kapak.laterNo: "neden" takılınan sorudan sonraki bir soru değil']);
    });

    it('seçimden önce ya da ilk yanlıştan sonra okunan hiçbir metin cevabı, yönü ya da soru numarasını söylemez', () => {
      const number = (at: string) => [`classify.items.top.${at}: soru numarası yazılamaz (numarayı bileşen yazar)`];
      const result = (at: string) => [`classify.items.top.${at}: hangi soruya bakılacağı ya da takılınan yer yazılamaz (sonucu bileşen yazar)`];
      for (const at of ['title', 'claim', 'alt', 'between', 'why'] as const) {
        expect(withItem(0, { [at]: 'Bir vantilatör, 2. soruda.' }), at).toEqual(number(at));
        expect(withItem(0, { [at]: 'İddia burada takılır.' }), at).toEqual(result(at));
      }
      expect(withItem(0, { places: ['önce', '2. soru'] })).toEqual(number('places.1'));
      const { reasons } = classify().items[0]!;
      for (const text of ['Öne varır; sıradaki soruya bak.', 'Önceki soru daha önemli.', 'Bu soruyu geçer.', 'Üç sorudan da geçiyor.', 'İlk soruda kalır.']) {
        expect(withItem(0, { reasons: { ...reasons, akis: text } }), text).toEqual(result('reasons.akis'));
      }
      // "Geçmek" akışkan için serbesttir.
      expect(withItem(0, { reasons: { ...reasons, akis: 'Hava pervaneden geçip öne varır; dar yerden hızlanarak geçer.' } })).toEqual([]);
    });

    it('her soru kullanılır; ölçüte bakmadan verilen tek cevap örneklerin yarısından çoğunu bilmez', () => {
      expect(withItem(0, { stops: ['akis'] })).toEqual(['classify.criteria.enerji: bu soruda takılan örnek yok']);
      expect(withItem(3, { stops: ['neden'] })).toEqual(['classify.items: en az iki örnek bütün sorulardan geçmeli']);
      expect(withItem(1, { stops: [] }).join('\n')).toContain('hep "hicbiri" diyen öğrenci 4 örneğin 3 tanesini bilir');
    });
  });

  it('kart dosyası zorunludur', () => {
    expect(validateConcept(concept(), undefined, ctx)).toEqual([expect.stringContaining('kart dosyası')]);
  });

  it('akılda kalacak veriler en az üç farklı türde olmalı', () => {
    const sameKind = cards({ sticky: ['s1', 's2', 's3'].map((id) => ({ id, kind: 'scaling' })) });
    expect(errorsOf(concept(), sameKind)).toEqual([expect.stringContaining('farklı türde')]);
  });

  it('her yanılgı bir quiz maddesiyle sınanmalı, quiz de listede olmayan yanılgıya başvurmamalı', () => {
    const untested = cards({ quiz: cards().quiz.map((q) => ({ ...q, misconception: undefined })) });
    expect(errorsOf(concept(), untested)).toEqual([expect.stringContaining('sınayan quiz maddesi yok')]);

    const stray = cards();
    stray.quiz[2] = { ...stray.quiz[2]!, misconception: { id: 'always-valid' } };
    expect(errorsOf(concept(), stray)).toEqual([expect.stringContaining('misconceptions listesinde yok')]);

    expect(errorsOf(concept({ misconceptions: [{ id: 'kayitsiz' }] })).join('\n')).toContain('"kayitsiz" kayıtlı değil');
  });

  it('quiz cevaplarını denetler', () => {
    const base = cards();
    const withItem = (item: CardsForValidation['quiz'][number]) => cards({ quiz: [base.quiz[0]!, item] });
    expect(
      errorsOf(concept(), withItem({ id: 'x', type: 'choice', prompt: '?', options: [{ id: 'a' }], correct: 'b' })).join('\n'),
    ).toContain('doğru cevap "b"');
    expect(
      errorsOf(concept(), withItem({ id: 'x', type: 'numeric', prompt: '?', answer: { quantity: 'yok', given: 'live' } })).join('\n'),
    ).toContain('"yok" venturi simülasyonunun bir büyüklüğü değil');
    expect(
      errorsOf(concept(), withItem({ id: 'x', type: 'numeric', prompt: '?', answer: { quantity: 'v2', given: { yok: 1 } } })).join('\n'),
    ).toContain('"yok" parametre değil');
    expect(
      errorsOf(concept(), withItem({ id: 'x', type: 'numeric', prompt: '{{yok}}?', answer: { value: 1 } })).join('\n'),
    ).toContain('{{yok}}');
    expect(errorsOf(concept(), cards({ quiz: [base.quiz[0]!, base.quiz[0]!] })).join('\n')).toContain('yinelenen kimlik');
  });
});

describe('validateTaxonomy', () => {
  const taxonomy = (overrides: Partial<TaxonomyForValidation> = {}): TaxonomyForValidation => ({
    disciplines: [{ id: 'makine' }, { id: 'elektrik-elektronik' }],
    courses: [
      { id: 'makine/termodinamik', data: { discipline: { id: 'makine' }, requires: [] } },
      {
        id: 'makine/akiskanlar-mekanigi',
        data: { discipline: { id: 'makine' }, requires: [{ id: 'makine/termodinamik' }] },
      },
    ],
    topics: [{ id: 'makine/akiskanlar-mekanigi/bernoulli', data: { course: { id: 'makine/akiskanlar-mekanigi' } } }],
    ...overrides,
  });

  it('bağlantıları tam taksonomide hata vermez', () => {
    expect(validateTaxonomy(taxonomy())).toEqual([]);
  });

  it('var olmayan derse bağlanan konuyu raporlar (sayfalar sessizce düşmesin)', () => {
    const broken = taxonomy({
      topics: [{ id: 'makine/akiskanlar-mekanigi/bernoulli', data: { course: { id: 'makine/akiskanlar-mekanigii' } } }],
    });
    expect(validateTaxonomy(broken)).toEqual([
      'src/content/topics/makine/akiskanlar-mekanigi/bernoulli.yaml: course "makine/akiskanlar-mekanigii" bulunamadı',
    ]);
  });

  it('var olmayan disiplini ve ön koşul dersini raporlar', () => {
    const broken = taxonomy({
      courses: [{ id: 'makine/termodinamik', data: { discipline: { id: 'makina' }, requires: [{ id: 'makine/statikk' }] } }],
      topics: [],
    });
    expect(validateTaxonomy(broken)).toEqual([
      'src/content/courses/makine/termodinamik.yaml: discipline "makina" bulunamadı',
      'src/content/courses/makine/termodinamik.yaml: requires "makine/statikk" bulunamadı',
    ]);
  });

  it('dosya konumuyla uyuşmayan bağlantıyı raporlar', () => {
    const misplaced = taxonomy({
      courses: [{ id: 'makine/termodinamik', data: { discipline: { id: 'elektrik-elektronik' }, requires: [] } }],
      topics: [{ id: 'makine/statik/denge', data: { course: { id: 'makine/termodinamik' } } }],
    });
    expect(validateTaxonomy(misplaced)).toEqual([
      expect.stringContaining('courses/makine/termodinamik.yaml: discipline "elektrik-elektronik" dosya konumuyla uyuşmuyor'),
      expect.stringContaining('topics/makine/statik/denge.yaml: course "makine/termodinamik" dosya konumuyla uyuşmuyor'),
    ]);
  });

  it('ön koşul döngüsünü disiplinler arasında da bulur', () => {
    const cyclic = taxonomy({
      courses: [
        {
          id: 'makine/termodinamik',
          data: { discipline: { id: 'makine' }, requires: [{ id: 'elektrik-elektronik/devreler' }] },
        },
        {
          id: 'elektrik-elektronik/devreler',
          data: { discipline: { id: 'elektrik-elektronik' }, requires: [{ id: 'makine/termodinamik' }] },
        },
      ],
      topics: [],
    });
    expect(validateTaxonomy(cyclic)).toEqual([
      'Ders ön koşullarında döngü var: makine/termodinamik -> elektrik-elektronik/devreler -> makine/termodinamik',
    ]);
  });
});

describe('çizge yardımcıları', () => {
  it('döngü yoksa null döner', () => {
    expect(findCycle(new Map([['a', ['b']], ['b', ['c']], ['c', []]]))).toBeNull();
    expect(findCycle(new Map())).toBeNull();
    // Çizgede tanımlı olmayan düğüme kenar döngü değildir
    expect(findCycle(new Map([['a', ['yok']]]))).toBeNull();
  });

  it('döngüyü yol olarak raporlar', () => {
    expect(findCycle(new Map([['a', ['b']], ['b', ['c']], ['c', ['a']]]))).toEqual(['a', 'b', 'c', 'a']);
    expect(findCycle(new Map([['a', ['a']]]))).toEqual(['a', 'a']);
    expect(findCycle(new Map([['x', []], ['a', ['b']], ['b', ['a']]]))).toEqual(['a', 'b', 'a']);
  });

  it('ön koşulları önce sıralar, eşitlikte verilen sırayı korur', () => {
    const items = [
      { id: 'isi-transferi', requires: ['termodinamik', 'akiskanlar'] },
      { id: 'statik', requires: [] },
      { id: 'akiskanlar', requires: ['termodinamik'] },
      { id: 'termodinamik', requires: [] },
      { id: 'dinamik', requires: ['statik'] },
    ];
    const order = topologicalOrder(items, (i) => i.id, (i) => i.requires).map((i) => i.id);
    expect(order).toEqual(['termodinamik', 'akiskanlar', 'isi-transferi', 'statik', 'dinamik']);
  });
});

describe('yol yardımcıları', () => {
  const id = 'tr/makine/akiskanlar-mekanigi/bernoulli/bernoulli-denklemi';

  it('kavram kimliğini çözer ve adres üretir', () => {
    expect(parseConceptId(id)).toEqual({
      locale: 'tr',
      discipline: 'makine',
      course: 'akiskanlar-mekanigi',
      topic: 'bernoulli',
      concept: 'bernoulli-denklemi',
    });
    expect(topicIdOf(id)).toBe('makine/akiskanlar-mekanigi/bernoulli');
    expect(conceptUrl(id)).toBe('/makine/akiskanlar-mekanigi/bernoulli/bernoulli-denklemi/');
    expect(conceptUrl(id.replace(/^tr/, 'en'))).toBe('/en/makine/akiskanlar-mekanigi/bernoulli/bernoulli-denklemi/');
  });

  it('yanlış derinlikteki dosya yolunu reddeder', () => {
    expect(() => parseConceptId('tr/makine/bernoulli')).toThrow(/yolunda olmalı/);
    expect(() => parseConceptId('tr/makine//bernoulli/x')).toThrow();
  });

  it('taksonomi adresi ve kart anahtarı', () => {
    expect(taxonomyUrl('makine/akiskanlar-mekanigi')).toBe('/makine/akiskanlar-mekanigi/');
    expect(taxonomyUrl('makine', 'en')).toBe('/en/makine/');
    expect(cardKey('me.a.b.c', 'f1')).toBe('me.a.b.c#f1');
  });
});
