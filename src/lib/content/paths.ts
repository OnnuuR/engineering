/**
 * İçerik kimliği <-> URL eşlemesi. Kimlikler dosya yolundan gelir:
 *   kavram:  tr/makine/akiskanlar-mekanigi/bernoulli/bernoulli-denklemi
 *   konu:    makine/akiskanlar-mekanigi/bernoulli
 *   ders:    makine/akiskanlar-mekanigi
 *   disiplin: makine
 * Varsayılan yerel ayar (Türkçe) kökte yayımlanır; diğerleri /<locale>/ önekiyle.
 */
export const DEFAULT_LOCALE = 'tr';

export interface ConceptPath {
  locale: string;
  discipline: string;
  course: string;
  topic: string;
  concept: string;
}

export function parseConceptId(id: string): ConceptPath {
  const parts = id.split('/');
  if (parts.length !== 5 || parts.some((p) => p === '')) {
    throw new Error(
      `Kavram dosyası "<locale>/<disiplin>/<ders>/<konu>/<kavram>.mdx" yolunda olmalı (gelen: "${id}")`,
    );
  }
  const [locale, discipline, course, topic, concept] = parts as [string, string, string, string, string];
  return { locale, discipline, course, topic, concept };
}

/** Kavramın ait olduğu konu kimliği (dosya konumundan). */
export function topicIdOf(conceptId: string): string {
  const { discipline, course, topic } = parseConceptId(conceptId);
  return `${discipline}/${course}/${topic}`;
}

function localePrefix(locale: string): string {
  return locale === DEFAULT_LOCALE ? '' : `/${locale}`;
}

/** Disiplin, ders ve konu sayfaları için: kimlik aynı zamanda yoldur. */
export function taxonomyUrl(id: string, locale: string = DEFAULT_LOCALE): string {
  return `${localePrefix(locale)}/${id}/`;
}

export function conceptUrl(conceptId: string): string {
  const { locale, discipline, course, topic, concept } = parseConceptId(conceptId);
  return `${localePrefix(locale)}/${discipline}/${course}/${topic}/${concept}/`;
}

/** Başka bir kavramın anılışı: sayfası yayımlanmışsa bağlantıdır (`href`), yoksa adının ardına "(yakında)" yazılır. */
export function conceptRef({ url, title }: { url: string | null; title: string }, lead = ''): { href: string | null; text: string } {
  return { href: url, text: `${lead}${title}${url ? '' : ' (yakında)'}` };
}

/** Tekrar kartı kimliği: kavramın dil-bağımsız kimliği + kart kimliği. */
export function cardKey(canonicalId: string, cardId: string): string {
  return `${canonicalId}#${cardId}`;
}
