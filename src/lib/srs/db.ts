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

/**
 * Verilen kartlardan henüz kuyrukta olmayanlar. Sayı değil anahtar karşılaştırılır:
 * içerikten sonradan çıkarılmış bir kartın kaydı durur ve sayıyı tuttururdu.
 */
async function missingKeys(
  database: AtlasDatabase,
  conceptId: string,
  cardKeys: ReadonlyArray<string>,
): Promise<string[]> {
  const existing = new Set(await database.enrollments.where('conceptId').equals(conceptId).primaryKeys());
  return cardKeys.filter((key) => !existing.has(key));
}

/** Kartları tekrar kuyruğuna ekler. Zaten kayıtlı kartların tarihi değişmez. Eklenen kart sayısını döndürür. */
export async function enrollCards(conceptId: string, cardKeys: ReadonlyArray<string>, now: number): Promise<number> {
  const database = db();
  return database.transaction('rw', database.enrollments, async () => {
    const fresh = await missingKeys(database, conceptId, cardKeys);
    await database.enrollments.bulkAdd(fresh.map((cardKey) => ({ cardKey, conceptId, enrolledAt: now })));
    return fresh.length;
  });
}

/** Kavramın kartlarından kaçı kuyrukta değil? Kavrama sonradan kart eklenince 0 ile hepsi arasında kalır. */
export async function countMissing(conceptId: string, cardKeys: ReadonlyArray<string>): Promise<number> {
  return (await missingKeys(db(), conceptId, cardKeys)).length;
}

/**
 * Tarayıcıdan bu sitenin verisini kalıcı saymasını ister. Varsayılan depolama "en iyi
 * çaba"dır: yer daralınca tarayıcı tekrar günlüğünü, yani öğrencinin tek kopyasını,
 * sormadan silebilir. Bazı tarayıcılar isteği yalnızca kullanıcı eylemi sırasında
 * değerlendirir ya da izin sorar; bu yüzden kart ekleme tıklamasından çağrılır.
 * Reddedilmesi hata değildir: veri yine saklanır, yalnızca silinmeye karşı korunmaz.
 */
export async function requestPersistence(): Promise<boolean> {
  try {
    // Güvenli olmayan bağlamda `navigator.storage` tanımsızdır; eski tarayıcılarda `persist` yoktur.
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}

/**
 * Notu günlüğe ekler. `seen`, not verilirken ekrandaki kartın günlükte görülen kayıt sayısıdır.
 * Kart ekrandayken başka bir sekme aynı karta not verdiyse sayı tutmaz; kayıt eklenmez ve
 * `false` döner. Yoksa bayat ekrandan gelen "Tekrar", öbür sekmede günler sonraya atılmış
 * kartı sıfırlardı. Sayım ve ekleme tek işlemdedir: aynı anda yazan iki sekmeden biri geçer.
 */
export async function logReview(cardKey: string, grade: Grade, ts: number, seen: number): Promise<boolean> {
  const database = db();
  return database.transaction('rw', database.reviewLog, async () => {
    if ((await database.reviewLog.where('cardKey').equals(cardKey).count()) !== seen) return false;
    await database.reviewLog.add({ cardKey, grade, ts });
    return true;
  });
}

export async function loadAll(): Promise<{ enrollments: Enrollment[]; events: ReviewEvent[] }> {
  const database = db();
  const [enrollments, rows] = await Promise.all([database.enrollments.toArray(), database.reviewLog.toArray()]);
  return {
    enrollments,
    events: rows.map(({ cardKey, grade, ts }) => ({ cardKey, grade, ts })),
  };
}
