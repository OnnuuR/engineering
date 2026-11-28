import Dexie, { type Table } from 'dexie';
import type { Enrollment } from './queue';
import type { Grade, ReviewEvent } from './scheduler';

/**
 * Cihazdaki tekrar verisi (IndexedDB). Hesap ve sunucu yoktur; veri cihazdan
 * çıkmaz. `reviewLog` sadece-ekle bir günlüktür: satırlar güncellenmez, silinmez.
 */
interface ReviewLogRow extends ReviewEvent {
  id?: number;
}

class AtlasDatabase extends Dexie {
  enrollments!: Table<Enrollment, string>;
  reviewLog!: Table<ReviewLogRow, number>;

  constructor() {
    super('atlas');
    this.version(1).stores({
      enrollments: 'cardKey, conceptId',
      reviewLog: '++id, cardKey, ts',
    });
  }
}

let instance: AtlasDatabase | null = null;

function db(): AtlasDatabase {
  instance ??= new AtlasDatabase();
  return instance;
}

/** Kartları tekrar kuyruğuna ekler. Zaten kayıtlı kartların tarihi değişmez. Eklenen kart sayısını döndürür. */
export async function enrollCards(conceptId: string, cardKeys: ReadonlyArray<string>, now: number): Promise<number> {
  const database = db();
  return database.transaction('rw', database.enrollments, async () => {
    const existing = new Set(await database.enrollments.where('conceptId').equals(conceptId).primaryKeys());
    const fresh = cardKeys.filter((key) => !existing.has(key));
    await database.enrollments.bulkAdd(fresh.map((cardKey) => ({ cardKey, conceptId, enrolledAt: now })));
    return fresh.length;
  });
}

export async function countEnrolled(conceptId: string): Promise<number> {
  return db().enrollments.where('conceptId').equals(conceptId).count();
}

export async function logReview(cardKey: string, grade: Grade, ts: number): Promise<void> {
  await db().reviewLog.add({ cardKey, grade, ts });
}

export async function loadAll(): Promise<{ enrollments: Enrollment[]; events: ReviewEvent[] }> {
  const database = db();
  const [enrollments, rows] = await Promise.all([database.enrollments.toArray(), database.reviewLog.toArray()]);
  return {
    enrollments,
    events: rows.map(({ cardKey, grade, ts }) => ({ cardKey, grade, ts })),
  };
}
