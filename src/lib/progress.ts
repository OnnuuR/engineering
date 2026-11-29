/**
 * Kavram bazlı küçük arayüz durumu (tahmin, tamamlanan görevler, quiz sonucu).
 * Küçük ve eşzamanlı okunması gerektiği için localStorage'da durur; büyüyen
 * tekrar günlüğü IndexedDB'dedir (src/lib/srs/db.ts). Hesap ve sunucu yoktur.
 */
const STORAGE_KEY = 'atlas.progress.v1';

export interface QuizResult {
  correct: number;
  total: number;
  /** ISO 8601 */
  at: string;
}

export interface ConceptProgress {
  /** Tahmin kapısında seçilen seçenek */
  prediction?: string;
  /** Tamamlanan görev kimlikleri */
  challenges: string[];
  /** Görev öncesi tahmin sorularına verilen cevaplar: görev kimliği -> seçenek kimliği */
  asks: Record<string, string>;
  quiz?: QuizResult;
  selfExplain?: string;
}

type Store = Record<string, ConceptProgress>;

const EMPTY: ConceptProgress = { challenges: [], asks: {} };

/** Depolama kullanılamıyorsa (gizli sekme, kota, devre dışı) oturum boyunca bellekte tutulur. */
let memoryFallback: Store | null = null;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Bozuk ya da eski biçimli kaydı güvenli varsayılana indirger. */
function sanitize(raw: unknown): ConceptProgress {
  if (!isRecord(raw)) return { ...EMPTY, challenges: [], asks: {} };
  const asks: Record<string, string> = {};
  if (isRecord(raw.asks)) {
    for (const [key, value] of Object.entries(raw.asks)) if (typeof value === 'string') asks[key] = value;
  }
  const quiz = isRecord(raw.quiz) ? raw.quiz : null;
  return {
    prediction: typeof raw.prediction === 'string' ? raw.prediction : undefined,
    challenges: Array.isArray(raw.challenges) ? raw.challenges.filter((c): c is string => typeof c === 'string') : [],
    asks,
    quiz:
      quiz && typeof quiz.correct === 'number' && typeof quiz.total === 'number' && typeof quiz.at === 'string'
        ? { correct: quiz.correct, total: quiz.total, at: quiz.at }
        : undefined,
    selfExplain: typeof raw.selfExplain === 'string' ? raw.selfExplain : undefined,
  };
}

function readAll(): Store {
  if (memoryFallback) return memoryFallback;
  let raw: string | null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch {
    memoryFallback = {};
    return memoryFallback;
  }
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    return isRecord(parsed) ? (parsed as Store) : {};
  } catch {
    // Bozuk kayıt, erişilemeyen depolama değildir: boş sayılır ki sonraki yazma üzerine yazsın.
    // Belleğe düşülseydi bozuk değer hiç silinmez, hiçbir ziyarette ilerleme kaydedilmezdi.
    return {};
  }
}

function writeAll(store: Store): void {
  if (memoryFallback) {
    memoryFallback = store;
    return;
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    memoryFallback = store;
  }
}

export function getProgress(conceptId: string): ConceptProgress {
  return sanitize(readAll()[conceptId]);
}

export function updateProgress(conceptId: string, patch: Partial<ConceptProgress>): ConceptProgress {
  const store = readAll();
  const next = { ...sanitize(store[conceptId]), ...patch };
  writeAll({ ...store, [conceptId]: next });
  return next;
}

/**
 * Görevi tamamlananlara ekler. Liste her seferinde depodan okunur: sayfa başka bir sekmede de
 * açıksa (ya da kurulu uygulamada) orada tamamlanan görevler bu sekmenin eski kopyasıyla ezilmez.
 */
export function addCompletedChallenge(conceptId: string, challengeId: string): ConceptProgress {
  const current = getProgress(conceptId).challenges;
  return updateProgress(conceptId, { challenges: current.includes(challengeId) ? current : [...current, challengeId] });
}

/** Görev sorusunun cevabını ekler; öbür görevlerin başka sekmede verilmiş cevapları korunur. */
export function addAskAnswer(conceptId: string, challengeId: string, optionId: string): ConceptProgress {
  return updateProgress(conceptId, { asks: { ...getProgress(conceptId).asks, [challengeId]: optionId } });
}
