import { computeState, type CardState, type ReviewEvent } from './scheduler';

export interface Enrollment {
  cardKey: string;
  conceptId: string;
  /** Epoch ms */
  enrolledAt: number;
}

export interface QueueSnapshot {
  /** Şu an sorulması gereken kartlar; en çok geciken önce */
  due: CardState[];
  /** İleri tarihli kartlar; en yakın olan önce */
  upcoming: CardState[];
  total: number;
}

export function groupEvents(events: ReadonlyArray<ReviewEvent>): Map<string, ReviewEvent[]> {
  const byCard = new Map<string, ReviewEvent[]>();
  for (const event of events) {
    const list = byCard.get(event.cardKey);
    if (list) list.push(event);
    else byCard.set(event.cardKey, [event]);
  }
  return byCard;
}

/** Kayıtlı kartlar + tekrar günlüğünden o anki kuyruğu çıkarır. Saf fonksiyondur. */
export async function buildQueue(
  enrollments: ReadonlyArray<Enrollment>,
  events: ReadonlyArray<ReviewEvent>,
  now: number,
): Promise<QueueSnapshot> {
  const byCard = groupEvents(events);
  const states = await Promise.all(
    enrollments.map((e) => computeState(e.cardKey, e.enrolledAt, byCard.get(e.cardKey) ?? [])),
  );
  const byDue = (a: CardState, b: CardState) => a.dueAt - b.dueAt || a.cardKey.localeCompare(b.cardKey);
  return {
    due: states.filter((s) => s.dueAt <= now).sort(byDue),
    upcoming: states.filter((s) => s.dueAt > now).sort(byDue),
    total: states.length,
  };
}

/**
 * Kendiliğinden yenilemenin en uzun bekleyişi. setTimeout 2^31 ms'yi (yaklaşık 25 gün)
 * aşan gecikmeyi hemen ateşler; "Kolay" notu kartı aylar sonraya atar. Saatte bir
 * yenilemek "… sonra hazır olacak" metnini de güncel tutar.
 */
export const AUTO_REFRESH_MAX_MS = 60 * 60_000;

/** Vadesi `dueAt` olan kart için kuyruğa yeniden bakmadan önce beklenecek süre [ms]. */
export function autoRefreshDelay(dueAt: number, now: number): number {
  return Math.min(Math.max(dueAt - now, 0), AUTO_REFRESH_MAX_MS);
}
