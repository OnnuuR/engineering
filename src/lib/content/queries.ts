import { getCollection, type CollectionEntry } from 'astro:content';
import { START_CONCEPT } from '@/config/site';
import { CLASSIFY_FIGURES } from '@/components/learn/classify-figures';
import { GATE_FIGURES } from '@/components/learn/gate-figures';
import { findCycle, topologicalOrder } from './graph';
import { placeInList } from './listing';
import { DEFAULT_LOCALE, conceptUrl, parseConceptId, taxonomyUrl, topicIdOf } from './paths';
import { checkBudget, readingTime, type ReadingTime } from './reading-time';
import { validateConcept, validateTaxonomy } from './validate';

export type Discipline = CollectionEntry<'disciplines'>;
export type Course = CollectionEntry<'courses'>;
export type Topic = CollectionEntry<'topics'>;
export type Concept = CollectionEntry<'concepts'>;
export type Cards = CollectionEntry<'cards'>;
export type Misconception = CollectionEntry<'misconceptions'>;

/** Taksonomideki bir kavram satırı: yayımlanmışsa bağlantısı vardır, yoksa "yakında". */
export interface ConceptListing {
  canonicalId: string;
  title: string;
  titleEn: string;
  tier: 'A' | 'B' | 'C';
  /** Yayımlanmış (taslak olmayan) sayfanın adresi; yoksa `null` */
  url: string | null;
  status: 'planned' | 'review' | 'published';
  /** Çekirdeğin hesaplanan süresi [dk]; sayfası olmayan kavramda `null` */
  minutes: number | null;
}

const isDev = import.meta.env.DEV;

/** Taslaklar yalnızca geliştirme sunucusunda görünür. */
function isVisible(concept: Concept): boolean {
  return isDev || concept.data.status !== 'draft';
}

function byOrder<T extends { data: { order: number } }>(a: T, b: T): number {
  return a.data.order - b.data.order;
}

/**
 * Taslak sayfanın bütçe uyarısı bir kez yazılır: `getConceptPages` hem kavram sayfalarının
 * yollarını hem tekrar kartlarının verisini üretirken, geliştirme sunucusunda da her istekte
 * çağrılır. İçerik değişince sunucu bu modülü yeniden yükler; uyarı o zaman bir kez daha çıkar.
 */
const warned = new Set<string>();
function warnOnce(message: string): void {
  if (warned.has(message)) return;
  warned.add(message);
  console.warn(message);
}

function contentError(problems: ReadonlyArray<string>): Error {
  return new Error(`İçerik doğrulaması başarısız (${problems.length} sorun):\n- ${problems.join('\n- ')}`);
}

interface Taxonomy {
  disciplines: Discipline[];
  courses: Course[];
  topics: Topic[];
}

async function loadTaxonomy(): Promise<Taxonomy> {
  const [disciplines, courses, topics] = await Promise.all([
    getCollection('disciplines'),
    getCollection('courses'),
    getCollection('topics'),
  ]);
  return { disciplines, courses, topics };
}

/**
 * Bağlantıları denetlenmiş taksonomi. Liste sorguları buradan geçer: kopuk bir
 * bağlantı (ör. yanlış yazılmış `course`) sayfayı listeden sessizce düşürmek
 * yerine, hangi sayfa önce üretilirse üretilsin derlemeyi durdurur.
 */
async function getTaxonomy(): Promise<Taxonomy> {
  const taxonomy = await loadTaxonomy();
  const problems = validateTaxonomy(taxonomy);
  if (problems.length > 0) throw contentError(problems);
  return taxonomy;
}

/** Kök dizindeki sabit sayfalarla çakışacak disiplin adları. */
const RESERVED_ROOT_SEGMENTS = new Set(['tekrar', 'cevrimdisi', 'veri', 'ara', 'c', 'en', 'icons', '_astro']);

export async function getDisciplines(): Promise<Discipline[]> {
  const all = (await getTaxonomy()).disciplines.sort(byOrder);
  const clash = all.find((d) => RESERVED_ROOT_SEGMENTS.has(d.id));
  if (clash) throw new Error(`Disiplin adı "${clash.id}" ayrılmış bir yol; başka bir dosya adı seç.`);
  return all;
}

/** Sayfası üretilen (yayındaki) dersler. Planlanan dersler yalnızca listede görünür. */
export async function getActiveCourses(): Promise<Array<{ course: Course; discipline: Discipline }>> {
  const result: Array<{ course: Course; discipline: Discipline }> = [];
  for (const discipline of await getDisciplines()) {
    if (discipline.data.status !== 'active') continue;
    for (const course of await getCourses(discipline.id)) {
      if (course.data.status === 'active') result.push({ course, discipline });
    }
  }
  return result;
}

/**
 * Sitenin başlangıç kavramı (ana sayfadaki "başla" düğmesi ve boş tekrar kuyruğu için). Ders sırasından
 * türetilmez, `START_CONCEPT` ile açıkça seçilir: başa eklenen yeni bir ders ilk izlenimi değiştirmez.
 */
export async function getStartingPoint(): Promise<{ title: string; url: string }> {
  const start = (await getConceptIndex()).get(START_CONCEPT);
  if (!start?.url) throw new Error(`Başlangıç kavramı yayımlanmamış: ${START_CONCEPT}`);
  return { title: start.title, url: start.url };
}

/** Bir disiplinin dersleri, ön koşullar önce gelecek şekilde. */
export async function getCourses(disciplineId: string): Promise<Course[]> {
  const { courses } = await getTaxonomy();
  return topologicalOrder(
    courses.filter((c) => c.data.discipline.id === disciplineId).sort(byOrder),
    (c) => c.id,
    (c) => c.data.requires.map((r) => r.id),
  );
}

export async function getTopics(courseId: string): Promise<Topic[]> {
  return (await getTaxonomy()).topics.filter((t) => t.data.course.id === courseId).sort(byOrder);
}

async function getVisibleConcepts(locale: string = DEFAULT_LOCALE): Promise<Concept[]> {
  const all = await getCollection('concepts');
  return all.filter((c) => parseConceptId(c.id).locale === locale && isVisible(c));
}

/**
 * Hesaplanan süreler, girdilerin özetine (`digest`) göre: süre derleme başına kavram başına bir kez
 * hesaplanır. Liste sorguları (konu, ders sayfası, ön koşul dizini) ve kavram sayfaları aynı
 * kavramın süresini defalarca ister. İçerik değişince özet değişir, eski değer kullanılmaz.
 */
const timeCache = new Map<string, ReadingTime>();

/**
 * Sayfanın süresi, iki katman için içerikten hesaplanır (`reading-time.ts`). Bulunamayan yanılgı
 * atlanır; onu doğrulama raporlar.
 */
export function conceptTime(
  concept: Concept,
  cards: Cards,
  misconceptionsById: ReadonlyMap<string, Misconception>,
): ReadingTime {
  const key = [
    concept.id,
    concept.digest ?? `${JSON.stringify(concept.data)}${concept.body ?? ''}`,
    cards.digest ?? JSON.stringify(cards.data),
    ...concept.data.misconceptions.map((ref) => {
      const m = misconceptionsById.get(ref.id);
      return m ? `${m.id}:${m.digest ?? JSON.stringify(m.data)}` : `${ref.id}:-`;
    }),
  ].join('\u0000');
  const cached = timeCache.get(key);
  if (cached) return cached;
  const time = computeConceptTime(concept, cards, misconceptionsById);
  timeCache.set(key, time);
  return time;
}

function computeConceptTime(
  concept: Concept,
  cards: Cards,
  misconceptionsById: ReadonlyMap<string, Misconception>,
): ReadingTime {
  return readingTime({
    concept: concept.data,
    body: concept.body ?? '',
    cards: cards.data,
    misconceptions: concept.data.misconceptions.flatMap((ref) => {
      const m = misconceptionsById.get(ref.id);
      return m ? [{ id: m.id, ...m.data }] : [];
    }),
  });
}

/** Bir konunun kavram listesi: taksonomideki sıra (sayfaların bildirdiği yerlerle) + yayımlanma durumu. */
export async function getConceptListings(topic: Topic): Promise<ConceptListing[]> {
  const [concepts, allCards, misconceptions] = await Promise.all([
    getVisibleConcepts(),
    getCollection('cards'),
    getCollection('misconceptions'),
  ]);
  const published = new Map(concepts.map((c) => [c.data.canonical_id, c]));
  const cardsById = new Map(allCards.map((c) => [c.id, c]));
  const misconceptionsById = new Map(misconceptions.map((m) => [m.id, m]));
  const placed = concepts.flatMap(({ data: { canonical_id, title, tier, topic: own, listing } }) =>
    listing && own.id === topic.id ? [{ canonical_id, title, tier, ...listing }] : [],
  );
  return placeInList(topic.data.concepts, placed).map((stub) => {
    const entry = published.get(stub.canonical_id);
    const cards = entry ? cardsById.get(entry.id) : undefined;
    return {
      canonicalId: stub.canonical_id,
      title: entry?.data.title ?? stub.title,
      titleEn: stub.title_en,
      tier: stub.tier,
      url: entry ? conceptUrl(entry.id) : null,
      status: entry ? (entry.data.status === 'published' ? 'published' : 'review') : 'planned',
      minutes: entry && cards ? conceptTime(entry, cards, misconceptionsById).core.minutes : null,
    };
  });
}

/** canonical_id -> liste satırı (ön koşul bağlantıları için). */
export async function getConceptIndex(): Promise<Map<string, ConceptListing & { topicUrl: string }>> {
  const index = new Map<string, ConceptListing & { topicUrl: string }>();
  for (const topic of await getCollection('topics')) {
    for (const listing of await getConceptListings(topic)) {
      index.set(listing.canonicalId, { ...listing, topicUrl: taxonomyUrl(topic.id) });
    }
  }
  return index;
}

/**
 * Kavram sayfasındaki bütün LaTeX kaynakları. Terim makroları (`\st{…}`) bunlarda aranır:
 * doğrulama "çizilmeyen terim renklendirilmiş mi?" diye, şablon "hangi vurgu düğmeleri gerekli?" diye bakar.
 */
export function conceptLatex(concept: Concept): string[] {
  const { formulas, derivation, worked } = concept.data;
  const steps = [...derivation, ...worked.steps].flatMap((step) => [step.latex, step.latexNarrow]);
  return [...formulas.map((formula) => formula.latex), ...steps, concept.body ?? ''].filter((latex) => latex !== undefined);
}

export interface ConceptPage {
  concept: Concept;
  cards: Cards;
  topic: Topic;
  course: Course;
  discipline: Discipline;
  misconceptions: Misconception[];
  requires: Array<ConceptListing & { topicUrl: string }>;
  next: ConceptListing | null;
  /** Gerçek dünya kartlarının ve sınıflandırma örneklerinin bağlandığı kavramlar (`see`), kimlikleriyle */
  seeAlso: Record<string, ConceptListing>;
  /** Sayfanın hesaplanan süresi (çekirdek ve derinleş) */
  time: ReadingTime;
}

/**
 * Yayımlanacak tüm kavram sayfalarını, ilişkili verileriyle birlikte döndürür.
 * Dosyalar arası içerik kuralları burada çalışır; ihlal derlemeyi durdurur.
 */
export async function getConceptPages(): Promise<ConceptPage[]> {
  const [concepts, allCards, taxonomy, misconceptions, index] = await Promise.all([
    getVisibleConcepts(),
    getCollection('cards'),
    loadTaxonomy(),
    getCollection('misconceptions'),
    getConceptIndex(),
  ]);
  const { topics, courses, disciplines } = taxonomy;

  const cardsById = new Map(allCards.map((c) => [c.id, c]));
  const topicsById = new Map(topics.map((t) => [t.id, t]));
  const coursesById = new Map(courses.map((c) => [c.id, c]));
  const disciplinesById = new Map(disciplines.map((d) => [d.id, d]));
  const misconceptionsById = new Map(misconceptions.map((m) => [m.id, m]));
  const knownConceptIds = new Set(index.keys());

  // Taksonomi sorunları kavram sorunlarıyla aynı listede raporlanır: yazar hepsini tek derlemede görür.
  const problems: string[] = validateTaxonomy(taxonomy);
  const pages: ConceptPage[] = [];

  const cycle = findCycle(new Map(concepts.map((c) => [c.data.canonical_id, c.data.requires])));
  if (cycle) problems.push(`Kavram ön koşullarında döngü var: ${cycle.join(' -> ')}`);

  const seenCanonical = new Map<string, string>();
  const seenShort = new Map<string, string>();

  for (const concept of concepts) {
    const where = `src/content/concepts/${concept.id}.mdx`;
    const cards = cardsById.get(concept.id);
    const topic = topicsById.get(concept.data.topic.id);
    const course = topic ? coursesById.get(topic.data.course.id) : undefined;
    const discipline = course ? disciplinesById.get(course.data.discipline.id) : undefined;

    for (const [seen, value, label] of [
      [seenCanonical, concept.data.canonical_id, 'canonical_id'],
      [seenShort, concept.data.short_id, 'short_id'],
    ] as const) {
      const other = seen.get(value);
      if (other) problems.push(`${where}: ${label} "${value}" ${other} ile çakışıyor`);
      else seen.set(value, where);
    }

    const errors = validateConcept({ ...concept.data, latex: conceptLatex(concept) }, cards?.data, {
      topicIdFromPath: topicIdOf(concept.id),
      topicIdDeclared: concept.data.topic.id,
      topicConceptIds: topic?.data.concepts.map((c) => c.canonical_id) ?? [],
      knownConceptIds,
      knownMisconceptionIds: new Set(misconceptionsById.keys()),
      knownGateFigures: new Set(Object.keys(GATE_FIGURES)),
      knownClassifyFigures: new Set(CLASSIFY_FIGURES),
    });
    problems.push(...errors.map((e) => `${where}: ${e}`));

    if (!topic) problems.push(`${where}: topic "${concept.data.topic.id}" bulunamadı`);
    // Buradan sessizce çıkılmaz; her eksik yukarıda raporlandı: kartlar `validateConcept`,
    // konu bir üst satırda, ders ve disiplin `validateTaxonomy` içinde.
    if (!cards) continue;

    // Süre bütçesi: aşan sayfa derlenmez. Taslak yalnızca uyarır (taslaklar yalnızca `astro dev` ile görünür).
    const time = conceptTime(concept, cards, misconceptionsById);
    const budget = checkBudget(time, { file: where, status: concept.data.status });
    problems.push(...budget.errors);
    budget.warnings.forEach(warnOnce);

    if (!topic || !course || !discipline) continue;

    const listings = await getConceptListings(topic);
    const position = listings.findIndex((l) => l.canonicalId === concept.data.canonical_id);

    pages.push({
      concept,
      cards,
      topic,
      course,
      discipline,
      misconceptions: concept.data.misconceptions.flatMap((ref) => {
        const m = misconceptionsById.get(ref.id);
        return m ? [m] : [];
      }),
      requires: concept.data.requires.flatMap((id) => {
        const listing = index.get(id);
        return listing ? [listing] : [];
      }),
      next: position >= 0 ? (listings[position + 1] ?? null) : null,
      seeAlso: Object.fromEntries(
        [...concept.data.applications, ...(concept.data.classify?.items ?? [])].flatMap(({ see }) => {
          const listing = see ? index.get(see) : undefined;
          return listing ? [[listing.canonicalId, listing] as const] : [];
        }),
      ),
      time,
    });
  }

  if (problems.length > 0) throw contentError(problems);
  return pages;
}
