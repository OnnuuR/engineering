import type { APIRoute } from 'astro';
import { cardKey } from '@/lib/content/paths';
import { getConceptPages } from '@/lib/content/queries';
import { conceptUrl } from '@/lib/content/paths';

/**
 * Tüm tekrar kartlarının içeriği, tek statik JSON. Tekrar sayfası bunu indirir;
 * cihazda yalnızca hangi kartın ne zaman çalışıldığı saklanır. Böylece kart
 * metni düzeltilince öğrencinin geçmişi bozulmadan güncellenir.
 */
export const GET: APIRoute = async () => {
  const cards: Record<string, { front: string; back: string; concept: string; url: string }> = {};
  for (const page of await getConceptPages()) {
    for (const card of page.cards.data.flashcards) {
      cards[cardKey(page.concept.data.canonical_id, card.id)] = {
        front: card.front,
        back: card.back,
        concept: page.concept.data.title,
        url: conceptUrl(page.concept.id),
      };
    }
  }
  return new Response(JSON.stringify(cards), {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
};
