import { defineCollection, reference } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';
import { tieUnits } from './lib/format';
import { symbolPlain, symbolText } from './lib/symbols';

/**
 * İçerik şeması. İçerik Git'te MDX + YAML olarak durur; şema ihlali derleme
 * hatasıdır. Dosyalar arası kurallar (yanılgı-quiz eşleşmesi, sim kimlikleri,
 * ön koşul çizgesi) `src/lib/content/validate.ts` içindedir.
 *
 * Bütün nesneler katıdır (`z.strictObject`): tanınmayan anahtar hatadır. Gevşek
 * nesnede yanlış yazılmış isteğe bağlı bir alan (`tolerence`, `unlock`) sessizce
 * atılır ve içerik yazarın sandığından farklı davranır.
 *
 * Kimlikler dosya yolundan türetilir; dosya adı aynı zamanda URL parçasıdır:
 *   concepts/tr/makine/akiskanlar-mekanigi/bernoulli/bernoulli-denklemi.mdx
 *   -> /makine/akiskanlar-mekanigi/bernoulli/bernoulli-denklemi/
 */
const pathId = ({ entry }: { entry: string }) => entry.replace(/\.(mdx|ya?ml)$/, '');

const slugPart = '[a-z0-9]+(?:-[a-z0-9]+)*';
const canonicalId = (segments: number) =>
  z.string().regex(new RegExp(`^${slugPart}(?:\\.${slugPart}){${segments - 1}}$`), {
    error: `canonical_id ${segments} parçalı, küçük harfli ve noktalı olmalı (ör. me.fluid-mechanics)`,
  });

/**
 * Öğrencinin okuduğu düz metin. Elle yazılan değer ile birimi ("2,3 kPa'dan") satır sonunda
 * ayrılmaz (bkz. `tieUnits`); hesaplanan değerlerde aynı kural zaten geçerlidir. Tek tek
 * dizgelerde elle düzeltmek tutmaz: hangi satırın bölüneceği yazı tipine ve genişliğe bağlıdır.
 * `<title>` ve meta etiketlerine giden alanlar (title, description, hook) bu yoldan geçmez.
 *
 * Üst sınır öğrencinin gördüğü uzunluktur: alt simgenin işareti sayılmaz (`w_net` dört karakterdir).
 */
const prose = (max?: number) =>
  (max
    ? z.string().refine((text) => symbolText(text).length <= max, { error: `en çok ${max} karakter olmalı (alt simgenin işareti sayılmaz)` })
    : z.string()
  ).transform(tieUnits);

/**
 * İşaretlemesiz de basılan ad ve özet: kırıntı, listeler, sayfa bağları, JSON-LD. Alt simge orada ancak Unicode ile
 * yazılabilir (`L₁₀`); `T_H` alt çizgisiyle görünür, ekran okuyucu da onu okurdu.
 */
const plain = () =>
  z.string().refine((text) => !text.includes('_'), { error: 'düz yazı olarak da basılır, alt çizgi taşıyamaz: alt simge burada Unicode ile yazılır (L₁₀)' });

const status = z.enum(['active', 'planned']);
const tier = z.enum(['A', 'B', 'C']);
const paramValue = z.union([z.number(), z.string(), z.boolean()]);
const paramRecord = z.record(z.string(), paramValue);

const source = z.strictObject({
  title: z.string().min(3),
  /** Şablon bunu doğrudan `href` içine yazar; `javascript:` ve `data:` adresleri bu yüzden reddedilir. */
  url: z.url({ protocol: /^https$/ }).optional(),
  /** Başlık Türkçe değilse dili (ör. `en`): ekran okuyucu doğru seslendirmeye geçer. */
  lang: z
    .string()
    .regex(/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/, { error: 'lang bir dil etiketi olmalı (ör. en, de, en-GB)' })
    .optional(),
  note: z.string().optional(),
});

// ---------------------------------------------------------------- taksonomi

const disciplines = defineCollection({
  loader: glob({ base: './src/content/disciplines', pattern: '*.yaml', generateId: pathId }),
  schema: z.strictObject({
    canonical_id: canonicalId(1),
    title: plain(),
    title_en: z.string(),
    summary: plain().max(240),
    order: z.number().int(),
    status,
  }),
});

const courses = defineCollection({
  loader: glob({ base: './src/content/courses', pattern: '*/*.yaml', generateId: pathId }),
  schema: z.strictObject({
    canonical_id: canonicalId(2),
    discipline: reference('disciplines'),
    title: plain(),
    title_en: z.string(),
    summary: plain().max(240),
    order: z.number().int(),
    status,
    requires: z.array(reference('courses')).default([]),
    /** Dersin en animasyonlanabilir kavramları (plan aşamasındaki vitrin listesi) */
    highlights: z.array(z.strictObject({ tr: z.string(), en: z.string() })).default([]),
  }),
});

const topics = defineCollection({
  loader: glob({ base: './src/content/topics', pattern: '*/*/*.yaml', generateId: pathId }),
  schema: z.strictObject({
    canonical_id: canonicalId(3),
    course: reference('courses'),
    title: plain(),
    title_en: z.string(),
    summary: plain().max(240),
    order: z.number().int(),
    /**
     * Konunun tüm kavramları, öğrenme sırasıyla. Planlanan ama henüz yazılmamış
     * kavramlar da burada durur; bir kavram MDX dosyası aynı canonical_id ile
     * bunlardan birini "yayımlar". Burada olmayan kavramın sayfası yerini kendisi
     * bildirir (`listing`); bu dosya değişmez.
     */
    concepts: z
      .array(
        z.strictObject({
          canonical_id: canonicalId(4),
          title: plain(),
          title_en: z.string(),
          tier,
        }),
      )
      .min(1),
  }),
});

// ---------------------------------------------------------------- simülasyon

const condition = z.union([
  z.strictObject({ quantity: z.string(), op: z.enum(['lt', 'lte', 'gt', 'gte']), value: z.number() }),
  z.strictObject({
    quantity: z.string(),
    op: z.literal('approx'),
    value: z.number(),
    tolerance: z.number().positive().max(0.5),
  }),
  z.strictObject({ quantity: z.string(), op: z.literal('is'), value: z.union([z.boolean(), z.string()]) }),
]);

/** Quiz maddesinin ve görevden önceki tahmin sorusunun seçeneği. Etiket düğmenin içinde satır kırar. */
const choiceOption = z.strictObject({ id: z.string(), label: prose() });

/**
 * Türetimin ve çözümlü örneğin bir adımı. `latexNarrow`: telefonda tek satıra sığmayan formülün
 * iki satırlık yazımı (ör. `aligned` ile "=" altında hizalı). Dar sütunda o, geniş sütunda
 * `latex` görünür; ikisi aynı formüldür.
 */
const formulaStep = z
  .strictObject({ title: z.string(), latex: z.string().optional(), latexNarrow: z.string().optional(), text: prose() })
  .refine((step) => step.latexNarrow === undefined || step.latex !== undefined, {
    message: 'latexNarrow yalnızca latex ile birlikte yazılır',
  });

const challenge = z.strictObject({
  id: z.string(),
  goal: prose(160),
  /**
   * Hedefin kısa hali: öğrenci kaydırıcıyı oynatırken çizimin yanında tek satırda görünür
   * ("Görev 1/3: …"). Sınır, satırın dar telefonda kullanım ipucundan uzun olmaması içindir;
   * yoksa çizim ile kaydırıcılar aynı ekrana sığmaz.
   */
  short: prose(28).optional(),
  hint: prose(),
  conditions: z.array(condition).min(1),
  /** Görevden önce sorulan kısa tahmin sorusu (isteğe bağlı) */
  ask: z
    .strictObject({
      prompt: prose(),
      options: z.array(choiceOption).min(2).max(4),
      correct: z.string(),
      explanation: prose(),
    })
    .optional(),
  success: prose(),
  /** Tamamlanınca öne çıkarılacak gerçek dünya kartının kimliği */
  unlocks: z.string().optional(),
});

const sim = z.strictObject({
  /** `src/lib/sim/registry.ts` içindeki anahtar */
  component: z.string(),
  defaults: paramRecord.default({}),
  /** Her zaman görünen parametreler (çalışma belleği sınırı: en fazla 3) */
  primary: z.array(z.string()).min(1).max(3),
  /** "Gelişmiş" başlığı altındaki parametreler */
  secondary: z.array(z.string()).default([]),
  presets: z
    .array(
      z.strictObject({
        id: z.string(),
        label: z.string().max(32),
        description: prose().optional(),
        /** O anki duruma yama olarak uygulanır; yalnızca sayfadaki bir kontrol atlanabilir (içerik doğrulayıcı). */
        values: paramRecord,
      }),
    )
    .default([]),
  /** Tahmin kapısı açılınca oynayan kısa gösteri: bir parametre hedef değere kayar. */
  demo: z
    .strictObject({ param: z.string(), to: z.number(), durationMs: z.number().int().min(500).max(8000) })
    .optional(),
  challenges: z.array(challenge).max(3).default([]),
  /**
   * Sayfa düzeyindeki çizim seçenekleri. Simülasyonun bildirdiği seçenekler kabul edilir
   * (`SimDefinition.viewOptions`); verilmeyen seçenek kapalıdır, çizim bugünkü yoldan geçer.
   */
  view: z
    .strictObject({ probes: z.boolean().optional(), meter: z.boolean().optional(), pitot: z.boolean().optional() })
    .optional(),
});

// ---------------------------------------------------------------- sınıflandırma (simülasyonsuz Katman C)

const slugId = z.string().regex(new RegExp(`^${slugPart}$`), { error: 'kimlik küçük harf, rakam ve tireden oluşmalı' });

/**
 * Simülasyonun yerini tutan alıştırma: öğrenci her örneğe sayfanın üç soruluk ölçütünü uygular.
 * Cevabı tek alan söyler (`stops`); hüküm ondan türetilir (`src/lib/content/classify.ts`).
 */
const classify = z.strictObject({
  before: prose(140),
  after: prose(140),
  criteria: z
    .array(
      z.strictObject({
        id: slugId,
        title: z.string().max(32),
        /** "Evet" cevabı geçer, "hayır" cevabında iddia takılır */
        question: prose(135),
        /** Bu soruda takılan iddianın hükmü */
        verdict: z.enum(['partial', 'misattributed']),
      }),
    )
    .length(3),
  items: z
    .array(
      z.strictObject({
        id: slugId,
        title: z.string().max(40),
        claim: prose(150),
        /** `src/components/learn/classify-figures/index.ts` içindeki anahtar */
        figure: z.string(),
        /** Şemanın sözle anlatımı; cevabı söylemez */
        alt: prose(200),
        /** 1 ve 2 numaralı yerlerin şemadaki adları */
        places: z.array(z.string().max(18)).length(2),
        /** Hükümden sonra şemaya yazılır: arada ne var? */
        between: z.string().max(30),
        /** İddianın takıldığı soru(lar); boşsa hiçbirinde takılmaz. Birden çoksa hepsi doğru cevaptır. */
        stops: z.array(z.string()),
        /** İlk "hayır"dan sonra, cevabı yine "hayır" olan sorular. Doğru cevap sayılmazlar; bileşen cevaplarını doğru yazar. */
        laterNo: z.array(z.string()).default([]),
        /** Her sorunun bu örnekte neden o cevabı aldığı. Soru numarasını ve yönünü bileşen de içerik de söylemez. */
        reasons: z.record(z.string(), prose(160)),
        /** Hükümden sonraki ortak açıklama */
        why: prose(260),
        see: canonicalId(4).optional(),
      }),
    )
    .min(4)
    .max(6),
});

// ---------------------------------------------------------------- kavram

/** Sayısal cevap: ya sabit bir değer ya da fizik modelinden hesaplanan bir büyüklük. */
const numericAnswer = z.union([
  z.strictObject({ value: z.number() }),
  z.strictObject({
    quantity: z.string(),
    /** Verilen parametreler. `live`: öğrencinin o anki simülasyon durumu. */
    given: z.union([paramRecord, z.literal('live')]).default({}),
  }),
]);

const concepts = defineCollection({
  loader: glob({ base: './src/content/concepts', pattern: '**/*.mdx', generateId: pathId }),
  schema: z.strictObject({
    canonical_id: canonicalId(4),
    /** Kısa, opak kimlik: derin bağlantı ve QR için (ileride /c/<short_id>) */
    short_id: z.string().regex(/^[A-Za-z0-9]{8}$/),
    title: plain().max(70),
    // Bu ikisi `<title>`a, meta etiketlerine ve JSON-LD'ye gider; işaretleme taşıyamazlar (`T_L` → `TL`).
    seo_title: z.string().max(70).transform(symbolPlain),
    description: z.string().min(50).max(170).transform(symbolPlain),
    /**
     * Sayfanın açılış cümlesi; tahmin sorusunun üstünde durur. `predict` sorusunun cevabını
     * söylememelidir: cevabı okuyan öğrenci tahmin etmez, yineler; gösteriyi akılda tutan
     * tahmin hatası da hiç oluşmaz. Merak uyandırsın, sonucu vermesin.
     */
    hook: z.string().max(220),
    topic: reference('topics'),
    /**
     * Yalnızca konunun yaml listesinde olmayan kavramda: `after` ile verilen kavramın ardındaki
     * satırı. Türkçe ad ve katman sayfanın kendi alanlarındandır.
     */
    listing: z.strictObject({ after: canonicalId(4), title_en: z.string() }).optional(),
    tier,
    level: z.number().int().min(1).max(4),
    /** Ön koşul kavramların canonical_id'leri (planlanan kavramlar da olabilir) */
    requires: z.array(canonicalId(4)).default([]),

    predict: z.strictObject({
      prompt: prose(),
      /**
       * Sorunun düzeneğini gösteren durağan figür (`src/components/learn/gate-figures/index.ts`
       * içindeki anahtar). Uzun bir düzeneği yalnızca sözle anlatmak yerine gösterir; cevabı
       * göstermemelidir. Bilinmeyen anahtar derleme hatasıdır.
       */
      figure: z.string().optional(),
      options: z
        .array(
          z.strictObject({
            id: z.string(),
            label: prose(),
            correct: z.boolean().default(false),
            feedback: prose(),
            misconception: reference('misconceptions').optional(),
          }),
        )
        .min(2)
        .max(4),
    }),

    /**
     * Canlı anlatımın altyazıları ("Önce izle"): konuyu ilk kez gören biri için, adım adım ve günlük dille. Her adımın çizimi
     * `src/components/story/scenes/<sayfa>.svelte` içindedir. Sayfada `story` varsa sıra değişir: izle, formül, dene.
     */
    story: z
      .array(
        z.strictObject({
          say: prose(190),
          /** Listelerdeki küçük resim bu adımdan alınır (`pnpm posters`); hiçbiri taşımıyorsa üçüncüsünden */
          poster: z.boolean().optional(),
        }),
      )
      .min(3)
      .max(8)
      .optional(),

    sim: sim.optional(),
    /** Simülasyonsuz sayfanın etkileşimi; `sim` ile birlikte yazılamaz (içerik doğrulayıcı). */
    classify: classify.optional(),

    formulas: z
      .array(
        z.strictObject({
          id: z.string(),
          label: z.string(),
          latex: z.string(),
          /** Formülün günlük dille tek cümlesi: "Bu formül ne diyor?" */
          says: prose(220).optional(),
          note: prose().optional(),
          /**
           * Formül derinleş katmanında, "Türetim ve sınırlar" kapısında durur. İlk formül her zaman
           * çekirdektedir; öbürleri bu bayrak yoksa çekirdekte kalır.
           */
          depth: z.boolean().default(false),
        }),
      )
      .min(1),
    assumptions: z.array(prose()).min(1),

    derivation: z.array(formulaStep).min(1),
    /** "Nerede bozulur?": denklemin geçersiz olduğu durumlar */
    breaks: z.array(z.strictObject({ condition: prose(), why: prose() })).min(1),

    applications: z
      .array(
        z.strictObject({
          id: z.string(),
          title: z.string(),
          description: prose(),
          /** Kartın resmi: `src/components/story/sprites/` altındaki dosyanın adı */
          icon: z.string().optional(),
          /** Bu olgu gerçekten bu kavramla mı açıklanır? */
          verdict: z.enum(['genuine', 'partial', 'misattributed']),
          preset: z.string().optional(),
          /** Olguyu ayrıntısıyla anlatan başka bir kavram sayfası (`canonical_id`): kartta bağlantı olur. */
          see: z.string().optional(),
        }),
      )
      .min(1)
      .max(8),

    misconceptions: z.array(reference('misconceptions')).default([]),

    worked: z.strictObject({
      title: z.string(),
      intro: prose(),
      steps: z.array(formulaStep).min(2),
      /** İpuçları kaldırılmış ikinci örnek: öğrenci kendi çözer */
      faded: z.strictObject({
        title: z.string(),
        prompt: prose(),
        /** Modele verilen değerler. Unutulamaz; simülasyonsuz sayfada boş nesnedir (`given: {}`). */
        given: paramRecord,
        fields: z
          .array(
            z.strictObject({
              id: z.string(),
              label: prose(),
              unit: z.string().optional(),
              /** Cevabı modelden veren büyüklük; simülasyonsuz sayfada yerine `value` yazılır (içerik doğrulayıcı). */
              quantity: z.string().optional(),
              value: z.number().optional(),
              tolerance: z.number().positive().max(0.25).default(0.05),
              hint: prose(),
            }),
          )
          .min(1)
          .max(4),
      }),
    }),

    sources: z.array(source).min(1),
    status: z.enum(['draft', 'review', 'published']),
    reviewedBy: z.array(z.string()).default([]),
    updated: z.coerce.date(),
    version: z.number().int().min(1),
  }),
});

// ---------------------------------------------------------------- sözlük

const symbolEntry = z.strictObject({
  id: z.string().regex(/^[a-z0-9-]+$/),
  /** Formülde yazıldığı gibi: `\\rho`, `p_0`, `\\Delta p` */
  latex: z.string(),
  name: z.string().max(60),
  plain: prose(200),
  unit: z.string().optional(),
  unitName: prose(110).optional(),
  /** Gündelik bir büyüklük: sayı göz önüne gelsin */
  feel: prose(140).optional(),
});
const subscriptEntry = z.strictObject({ latex: z.string(), plain: z.string().max(90) });

/** Dersin sembol ve terim sözlüğü; dosya adı dersin adıdır. Formülde geçen her sembol burada açıklanır (`lib/explain`). */
const glossary = defineCollection({
  loader: glob({ base: './src/content/glossary', pattern: '*/*.yaml', generateId: pathId }),
  schema: z.strictObject({
    symbols: z.array(symbolEntry).min(1),
    subscripts: z.array(subscriptEntry).default([]),
    /** Harf olmayan işaretler (∫, ∂, ≈): yalnızca dokununca açıklanır */
    signs: z.array(symbolEntry.pick({ latex: true, name: true, plain: true })).default([]),
    terms: z.array(z.strictObject({ id: z.string().regex(/^[a-z0-9-]+$/), title: z.string().max(60), plain: prose(220), match: z.array(z.string().min(2)).min(1) })),
    /** Yalnızca bir sayfada başka anlam taşıyan ya da yalnız orada geçen semboller; anahtar sayfanın adıdır */
    pages: z.record(z.string(), z.strictObject({ symbols: z.array(symbolEntry).default([]), subscripts: z.array(subscriptEntry).default([]) })).default({}),
  }),
});

// ---------------------------------------------------------------- kartlar

const quizBase = {
  id: z.string(),
  prompt: prose(),
  explanation: prose(),
  /** Bu madde hangi yanılgıyı hedefliyor? */
  misconception: reference('misconceptions').optional(),
};

const quizItem = z.discriminatedUnion('type', [
  z.strictObject({
    ...quizBase,
    type: z.literal('choice'),
    options: z.array(choiceOption).min(2).max(5),
    correct: z.string(),
  }),
  z.strictObject({
    ...quizBase,
    type: z.literal('numeric'),
    answer: numericAnswer,
    unit: z.string().optional(),
    tolerance: z.number().positive().max(0.25).default(0.05),
  }),
]);

const cards = defineCollection({
  loader: glob({ base: './src/content/cards', pattern: '**/*.yaml', generateId: pathId }),
  schema: z.strictObject({
    /** Kafaya kazınacak veriler: 3, en fazla 5 (çalışma belleği ~4 öbek) */
    sticky: z
      .array(
        z.strictObject({
          id: z.string(),
          kind: z.enum(['scaling', 'magnitude', 'mechanism', 'limit', 'story']),
          text: prose(200),
        }),
      )
      .min(3)
      .max(5),
    /** Aralıklı tekrar kartları */
    flashcards: z.array(z.strictObject({ id: z.string(), front: prose(), back: prose() })).min(3).max(8),
    /** Çekirdekteki quiz: en az 3 madde (süre bütçesi çekirdeği kısa tutar; her yanılgı yine bir maddeyle sınanır) */
    quiz: z.array(quizItem).min(3).max(8),
    selfExplainPrompt: z.string(),
  }),
});

const misconceptions = defineCollection({
  loader: glob({ base: './src/content/misconceptions', pattern: '*.yaml', generateId: pathId }),
  schema: z.strictObject({
    title: z.string().max(60),
    /** Yanılgının kendisi, savunanın ağzından */
    claim: prose(),
    whyWrong: prose(),
    correct: prose(),
    sources: z.array(source).default([]),
  }),
});

export const collections = { disciplines, courses, topics, concepts, cards, misconceptions, glossary };
