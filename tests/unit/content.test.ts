import { describe, expect, it } from 'vitest';
import { findCycle, topologicalOrder } from '@/lib/content/graph';
import { cardKey, conceptUrl, parseConceptId, taxonomyUrl, topicIdOf } from '@/lib/content/paths';
import {
  validateConcept,
  type CardsForValidation,
  type ConceptForValidation,
  type ValidationContext,
} from '@/lib/content/validate';

const ID = 'me.fluid-mechanics.bernoulli.bernoulli-equation';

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
      presets: [{ id: 'venturimetre', values: { a2: 12.5 } }],
      demo: { param: 'a2', to: 12.5 },
      challenges: [
        {
          id: 'vakum',
          conditions: [{ quantity: 'p2', op: 'lt', value: 0 }],
          ask: { options: [{ id: 'a' }, { id: 'b' }], correct: 'b' },
          unlocks: 'karburator',
        },
      ],
    },
    applications: [{ id: 'karburator', preset: 'venturimetre' }],
    misconceptions: [{ id: 'equal-transit-time' }],
    worked: {
      intro: 'Şu an v₂ = {{v2}}.',
      steps: [{ text: '{{v1}} × {{areaRatio}} = {{v2}}' }],
      faded: { given: { fluid: 'air', v1: 10, a2: 12.5 }, fields: [{ id: 'v2', quantity: 'v2' }] },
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
};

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
    expect(errorsOf(concept({ requires: ['me.yok.yok.yok'] }))).toEqual([expect.stringContaining('taksonomide tanımlı değil')]);
    expect(errorsOf(concept({ requires: [ID] }))).toEqual([expect.stringContaining('kendisini ön koşul')]);
  });

  it('hakemsiz içerik "published" olamaz', () => {
    expect(errorsOf(concept({ status: 'published' }))).toEqual([expect.stringContaining('hakem')]);
    expect(errorsOf(concept({ status: 'published', reviewedBy: ['Dr. A'] }))).toEqual([]);
  });

  it('tahmin kapısında tam bir doğru seçenek ister', () => {
    const none = concept({ predict: { options: [{ id: 'a', correct: false }, { id: 'b', correct: false }] } });
    expect(errorsOf(none)).toEqual([expect.stringContaining('tam olarak bir doğru seçenek')]);
  });

  it('bilinmeyen simülasyonu ve simülasyonsuz Katman A kavramı reddeder', () => {
    const base = concept();
    // Simülasyon çözülemeyince ona bağlı quiz maddeleri de ayrıca raporlanır; ilk hata kök nedendir.
    expect(errorsOf({ ...base, sim: { ...base.sim!, component: 'yok' } })[0]).toContain(
      'sim.component: "yok" kayıtlı bir simülasyon değil',
    );
    expect(errorsOf({ ...base, sim: undefined })[0]).toContain('Katman A kavramın simülasyonu olmalı');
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
    expect(errorsOf({ ...base, sim: { ...sim, presets: [{ id: 'venturimetre', values: { a2: 1 } }] } }).join('\n')).toContain(
      'sim.presets.venturimetre: "a2" = 1 arayüz aralığının dışında',
    );
    expect(errorsOf({ ...base, sim: { ...sim, demo: { param: 'a2', to: 80 } } }).join('\n')).toContain(
      'sim.demo: hedef 80',
    );
    // Akışkanla birlikte verilen basınç o akışkanın aralığında değerlendirilir
    expect(errorsOf({ ...base, sim: { ...sim, presets: [{ id: 'venturimetre', values: { fluid: 'air', p1: 0 } }] } })).toEqual([]);
    expect(
      errorsOf({ ...base, sim: { ...sim, presets: [{ id: 'venturimetre', values: { fluid: 'air', p1: 50_000 } }] } }).join('\n'),
    ).toContain('"p1" = 50000 arayüz aralığının dışında');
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
