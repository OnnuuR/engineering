import { z } from 'astro/zod';
import { describe, expect, it } from 'vitest';
import { collections } from '@/content.config';

/**
 * Şemanın kendisi: tek dosyanın biçim kuralları. Dosyalar arası kurallar
 * `content.test.ts` içinde sınanır. `astro:content` burada küçük bir karşılığa
 * yönlendirilir (`tests/unit/stubs/astro-content.ts`).
 */
function schemaOf(name: keyof typeof collections) {
  const { schema } = collections[name];
  if (!schema || typeof schema === 'function') throw new Error(`${name}: şema bir Zod nesnesi olmalı`);
  return schema;
}

const misconception = (overrides: Record<string, unknown> = {}) => ({
  title: 'Eşit geçiş süresi',
  claim: 'Üstten giden hava alttan gidenle aynı anda varmak zorundadır.',
  whyWrong: 'Böyle bir zorunluluk yoktur.',
  correct: 'Kanat akışı aşağı saptırır.',
  ...overrides,
});

const cards = (quizItem: Record<string, unknown> = {}) => ({
  sticky: ['scaling', 'magnitude', 'mechanism'].map((kind, i) => ({ id: `s${i}`, kind, text: 'Akılda kalacak veri.' })),
  flashcards: [1, 2, 3].map((i) => ({ id: `f${i}`, front: 'Ön yüz', back: 'Arka yüz' })),
  quiz: [
    ...[1, 2, 3].map((i) => ({
      id: `q${i}`,
      type: 'choice',
      prompt: 'Hangisi?',
      explanation: 'Çünkü.',
      options: [
        { id: 'a', label: 'A' },
        { id: 'b', label: 'B' },
      ],
      correct: 'a',
    })),
    { id: 'q4', type: 'numeric', prompt: 'Kaç kat?', explanation: 'Çünkü.', answer: { value: 4 }, ...quizItem },
  ],
  selfExplainPrompt: 'Kendi cümlenle yaz.',
});

/** Şemadan geçen en küçük kavram: her zorunlu alan bir kez. */
const concept = (overrides: Record<string, unknown> = {}) => ({
  canonical_id: 'me.fluid-mechanics.fluid-statics.hydrostatic-pressure',
  short_id: 'h2Kp9wRt',
  title: 'Hidrostatik Basınç',
  seo_title: 'Hidrostatik Basınç',
  description: 'Durgun bir sıvıda basınç derinlikle nasıl değişir? Simülasyon ve çözümlü örnekle öğren.',
  hook: 'Tabana gelen kuvvet neye bağlıdır?',
  topic: 'makine/akiskanlar-mekanigi/akiskan-statigi',
  tier: 'A',
  level: 1,
  predict: {
    prompt: 'Su tabanı hangi kuvvetle iter?',
    options: [
      { id: 'agirlik', label: 'Ağırlığı kadar', feedback: 'Hayır.' },
      { id: 'fazla', label: 'Ağırlığından fazla', correct: true, feedback: 'Evet.' },
    ],
  },
  formulas: [{ id: 'temel', label: 'Temel bağıntı', latex: 'p = \\rho g h' }],
  assumptions: ['Sıvı durgundur.'],
  derivation: [{ title: 'Denge', text: 'Dilim dengededir.' }],
  breaks: [{ condition: 'Sıvı ivmeleniyorsa', why: 'Denge bozulur.' }],
  applications: [{ id: 'baraj', title: 'Baraj', description: 'Gövde dipte kalındır.', verdict: 'genuine' }],
  worked: {
    title: 'Depo',
    intro: 'Bir depo düşün.',
    steps: [
      { title: 'Basınç', text: 'Önce basınç.' },
      { title: 'Kuvvet', text: 'Sonra kuvvet.' },
    ],
    faded: {
      title: 'Sıra sende',
      prompt: 'Aynı depo, başka sıvı.',
      given: { h: 10 },
      fields: [{ id: 'p', label: 'Taban basıncı', quantity: 'pBottom', hint: 'ρgh' }],
    },
  },
  sources: [{ title: 'Akışkanlar Mekaniği' }],
  status: 'review',
  updated: '2026-11-30',
  version: 1,
  ...overrides,
});

/** Zod şema ağacının, içinde gezinmek için gereken kadarı (`_zod.def`: Zod'un şema tanımı). */
interface SchemaNode {
  _zod: {
    def: {
      type: string;
      shape?: Readonly<Record<string, SchemaNode>>;
      catchall?: SchemaNode;
      element?: SchemaNode;
      innerType?: SchemaNode;
      valueType?: SchemaNode;
      in?: SchemaNode;
      out?: SchemaNode;
      options?: ReadonlyArray<SchemaNode>;
    };
  };
}

/** Tanınmayan anahtarı kabul eden (katı olmayan) nesnelerin şema içindeki yolları. */
function looseObjects(node: SchemaNode, path: string): string[] {
  const { def } = node._zod;
  const children: Array<[path: string, child: SchemaNode | undefined]> = [
    ...Object.entries(def.shape ?? {}).map(([key, child]): [string, SchemaNode] => [`${path}.${key}`, child]),
    ...(def.options ?? []).map((option): [string, SchemaNode] => [path, option]),
    [`${path}[]`, def.element],
    [path, def.innerType],
    [path, def.valueType],
    [path, def.in],
    [path, def.out],
  ];
  const own = def.type === 'object' && def.catchall?._zod.def.type !== 'never' ? [path] : [];
  return [...own, ...children.flatMap(([childPath, child]) => (child ? looseObjects(child, childPath) : []))];
}

/** Tanınmayan anahtar hatası: Zod bunu anahtarın adıyla birlikte raporlar. */
const unrecognized = (...keys: string[]) => expect.objectContaining({ code: 'unrecognized_keys', keys });

describe('içerik şeması', () => {
  it('geçerli örnekleri kabul eder', () => {
    expect(schemaOf('misconceptions').safeParse(misconception()).success).toBe(true);
    expect(schemaOf('cards').safeParse(cards()).success).toBe(true);
    expect(schemaOf('concepts').safeParse(concept()).success).toBe(true);
  });

  it('"Sıra sende"nin verilen değerleri unutulamaz: `given` için varsayılan yoktur', () => {
    // Boş nesne varsayılanı olsaydı simülasyonlu sayfada unutulan alan şemadan geçer, hata modele kalırdı.
    const { worked } = concept();
    const { given: _, ...faded } = worked.faded;
    const { error } = schemaOf('concepts').safeParse(concept({ worked: { ...worked, faded } }));
    expect(error?.issues).toEqual([expect.objectContaining({ code: 'invalid_type', path: ['worked', 'faded', 'given'] })]);
  });

  it('yanlış yazılmış isteğe bağlı anahtarı sessizce atmaz', () => {
    // `tolerence` atılsaydı madde varsayılan %5 toleransla yayımlanırdı.
    const typo = schemaOf('cards').safeParse(cards({ tolerence: 0.01 }));
    expect(typo.error?.issues).toEqual([unrecognized('tolerence')]);

    const topLevel = schemaOf('misconceptions').safeParse(misconception({ kaynaklar: [] }));
    expect(topLevel.error?.issues).toEqual([unrecognized('kaynaklar')]);

    // Sayısal cevap ya sabit bir değerdir ya da modelden gelir; ikisi birden verilemez.
    const both = cards({ answer: { value: 4, quantity: 'dynRatio' } });
    expect(schemaOf('cards').safeParse(both).success).toBe(false);
  });

  it('iç içe nesnelerin hepsi katıdır', () => {
    // Tek bir gevşek nesne o alandaki yazım hatasını yutar: `sim.demo` içinde `durationMS`
    // yerine yazılan fazladan bir anahtar ya da görevin tahmin sorusundaki `ipucu` sessizce
    // atılır. Şema büyüdükçe her nesneyi elle sınamak yerine ağacın tamamı gezilir.
    const nested = z.strictObject({ liste: z.array(z.object({ ad: z.string() })).optional() });
    expect(looseObjects(nested, 'örnek')).toEqual(['örnek.liste[]']);

    for (const name of Object.keys(collections) as Array<keyof typeof collections>) {
      expect(looseObjects(schemaOf(name), name), name).toEqual([]);
    }
  });

  it('öğrencinin okuduğu metinde değer ile birim satır sonunda ayrılmaz', () => {
    // Bağlama şemada yapılır; içerik dosyasında sıradan boşlukla yazılır.
    const parsed = schemaOf('misconceptions').parse(
      misconception({ whyWrong: "Su 10 m/s'de 50 kPa verir; gazda Ma > 0,3 ise denklem tutmaz." }),
    );
    // Başlık olduğu gibi kalır: sekme adına ve etiketlere de gider.
    expect(parsed).toMatchObject({
      title: 'Eşit geçiş süresi',
      whyWrong: "Su 10\u202fm/s'de 50\u202fkPa verir; gazda Ma\u00a0>\u00a00,3 ise denklem tutmaz.",
    });

    const deck = schemaOf('cards').parse({
      ...cards(),
      flashcards: [1, 2, 3].map((i) => ({ id: `f${i}`, front: 'Hava 200 m/s hızla akıyor.', back: 'Yaklaşık Ma = 0,58 eder.' })),
    });
    expect(deck).toMatchObject({
      flashcards: Array(3).fill(expect.objectContaining({ front: 'Hava 200\u202fm/s hızla akıyor.', back: 'Yaklaşık Ma\u00a0=\u00a00,58 eder.' })),
    });

    // Üst sınır yazılan metne uygulanır: bağlama uzunluğu değiştirmez, sınırdaki metin reddedilmez.
    const atLimit = `${'a'.repeat(192)} 50 kPa.`;
    expect(atLimit).toHaveLength(200);
    const sticky = (text: string) => ({
      ...cards(),
      sticky: ['scaling', 'magnitude', 'mechanism'].map((kind, i) => ({ id: `s${i}`, kind, text })),
    });
    expect(schemaOf('cards').safeParse(sticky(atLimit)).success).toBe(true);
    expect(schemaOf('cards').safeParse(sticky(`${atLimit}.`)).success).toBe(false);
  });

  it('üst sınır görünen uzunluktur: alt simgenin işareti sayılmaz', () => {
    const sticky = (text: string) => ({
      ...cards(),
      sticky: ['scaling', 'magnitude', 'mechanism'].map((kind, i) => ({ id: `s${i}`, kind, text })),
    });
    // "w_net" ekranda dört, "σ_{x′}" üç karakterdir.
    const shown = (length: number) => `${'a'.repeat(length - 9)} w_net σ_{x′}`;
    expect(shown(200).length).toBe(204);
    expect(schemaOf('cards').safeParse(sticky(shown(200))).success).toBe(true);
    const tooLong = schemaOf('cards').safeParse(sticky(shown(201)));
    expect(tooLong.error?.issues[0]?.message).toContain('en çok 200 karakter');
  });

  it('başlık etiketine ve metaya giden alanlar düz yazıya çevrilir; sayfa başlığı kaynaktaki gibi kalır', () => {
    // `<title>`, meta ve JSON-LD işaretleme taşıyamaz. `title` sayfada `h1`dir, alt simgesi orada işaretlenir.
    const description = 'Carnot verimi neden 1 − T_L/T_H? Rulmanın L₁₀ ömrü ile v_1 hızı da bu cümlede geçer.';
    const page = schemaOf('concepts').parse(concept({ title: 'Rulman Ömrü: L₁₀', seo_title: 'Sıcaklıklar: T_H, L₁₀', description }));
    expect(page).toMatchObject({
      title: 'Rulman Ömrü: L₁₀',
      seo_title: 'Sıcaklıklar: TH, L₁₀',
      description: 'Carnot verimi neden 1 − TL/TH? Rulmanın L₁₀ ömrü ile v₁ hızı da bu cümlede geçer.',
    });
  });

  it('kırıntıya ve listelere düz yazı basılan ad alt çizgi taşıyamaz; alt simgesi Unicode ile yazılır', () => {
    const problem = (name: keyof typeof collections, value: unknown) => {
      const { error } = schemaOf(name).safeParse(value);
      return error?.issues.map(({ path, message }) => [path.join('.'), /alt çizgi taşıyamaz/.test(message)]);
    };
    const listed = { title: 'Çevrimler', title_en: 'Cycles', summary: 'Isı makineleri.', order: 1 };
    const stub = { canonical_id: 'me.thermodynamics.second-law.carnot-cycle', title: 'Carnot', title_en: 'Carnot', tier: 'A' };
    const topic = { ...listed, canonical_id: 'me.thermodynamics.second-law', course: 'makine/termodinamik', concepts: [stub] };
    const course = { ...listed, canonical_id: 'me.thermodynamics', discipline: 'makine', status: 'active' };
    const discipline = { ...listed, canonical_id: 'me', status: 'active' };
    for (const [name, value] of [['concepts', concept({ title: 'Rulman Ömrü: L₁₀' })], ['topics', topic], ['courses', course], ['disciplines', discipline]] as const) {
      expect(problem(name, value), name).toBeUndefined();
      expect(problem(name, { ...value, title: 'Sıcaklık T_H' }), name).toEqual([['title', true]]);
    }
    expect(problem('topics', { ...topic, concepts: [{ ...stub, title: 'Verim η_C' }] })).toEqual([['concepts.0.title', true]]);
    expect(problem('courses', { ...course, summary: 'T_H ile T_L.' })).toEqual([['summary', true]]);
  });

  it('seçenek etiketinde de değer ile birim ayrılmaz', () => {
    // Etiket düğmenin içinde satır kırar: "29" bir satırın sonunda, "kN" ötekinin başında kalabilirdi.
    const page = schemaOf('concepts').parse(
      concept({
        predict: {
          prompt: 'Su tabanı hangi kuvvetle iter?',
          options: [
            { id: 'agirlik', label: 'Yaklaşık 29 kN: su, tabanı ağırlığı kadar iter', feedback: 'Hayır.' },
            { id: 'fazla', label: 'Yaklaşık 118 kN: ağırlığının 4 katı', correct: true, feedback: 'Evet.' },
          ],
        },
      }),
    );
    expect(page).toMatchObject({
      predict: {
        options: [
          { label: 'Yaklaşık 29\u202fkN: su, tabanı ağırlığı kadar iter' },
          // Katsayı sözcüğü de sayısına bağlanır; o, tam genişlikte bölünemez boşlukla.
          { label: 'Yaklaşık 118\u202fkN: ağırlığının 4\u00a0katı' },
        ],
      },
    });

    // Quiz seçenekleri ile görevden önceki tahmin sorusunun seçenekleri aynı şemayı kullanır.
    const [first, ...rest] = cards().quiz;
    const deck = schemaOf('cards').parse({
      ...cards(),
      quiz: [
        {
          ...first,
          options: [
            { id: 'a', label: "19,62 kPa'dan az; boru dar" },
            { id: 'b', label: 'p ≥ 2 atm' },
          ],
        },
        ...rest,
      ],
    });
    expect(deck).toMatchObject({
      quiz: [{ options: [{ label: "19,62\u202fkPa'dan az; boru dar" }, { label: 'p\u00a0≥\u00a02\u202fatm' }] }, {}, {}, {}],
    });
  });

  it('formül çekirdektedir; derinleş katmanına yalnızca `depth: true` ile geçer', () => {
    const formula = { id: 'gosterge', label: 'Gösterge basıncı', latex: 'p_g = \\rho g h' };
    const page = schemaOf('concepts').parse(
      concept({ formulas: [formula, { ...formula, id: 'kuvvet', depth: true }] }),
    );
    expect(page).toMatchObject({ formulas: [{ id: 'gosterge', depth: false }, { id: 'kuvvet', depth: true }] });
  });

  it('süre elle yazılmaz: içerikten hesaplanır', () => {
    const typed = schemaOf('concepts').safeParse(concept({ estimated_minutes: 12 }));
    expect(typed.error?.issues).toEqual([unrecognized('estimated_minutes')]);
  });

  describe('kaynaklar', () => {
    const withSource = (source: Record<string, unknown>) =>
      schemaOf('misconceptions').safeParse(misconception({ sources: [{ title: 'NASA Glenn: Incorrect Lift Theory', ...source }] }));

    it('bağlantı yalnızca https olabilir: şablon adresi doğrudan href içine yazar', () => {
      expect(withSource({ url: 'https://www.grc.nasa.gov/www/k-12/airplane/bern.html' }).success).toBe(true);
      expect(withSource({}).success).toBe(true);
      for (const url of ['javascript:alert(1)', 'data:text/html,<script>alert(1)</script>', 'ftp://ornek.com/x', 'http://ornek.com/']) {
        expect(withSource({ url }).success, url).toBe(false);
      }
    });

    it('başlığın dili bir dil etiketi olmalı', () => {
      expect(withSource({ lang: 'en' }).success).toBe(true);
      expect(withSource({ lang: 'en-GB' }).success).toBe(true);
      expect(withSource({ lang: 'İngilizce' }).success).toBe(false);
    });
  });
});
