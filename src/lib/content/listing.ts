/** Sayfanın, konusunun yaml listesinde olmayan kavram için bildirdiği satır (`listing` alanı). */
export interface PlacedStub {
  canonical_id: string;
  /** Hangi kavramdan sonra geldiği: listedeki ya da kendi yerini bildiren başka bir kavram */
  after: string;
}

/**
 * Konunun kavramları, öğrenme sırasıyla: yaml'daki liste ve sayfaların kendi bildirdiği satırlar. Aynı yere
 * girenler kimlik sırasıyla dizilir; paralel yazılan iki sayfa böylece ortak dosyada çakışmaz. Yeri bulunamayan
 * satır (yanlış `after`, döngü) listeye girmez; sayfasını içerik doğrulayıcı durdurur.
 */
export function placeInList<T extends { canonical_id: string }>(listed: readonly T[], placed: readonly (T & PlacedStub)[]): T[] {
  const queue = [...placed].sort((a, b) => (a.canonical_id < b.canonical_id ? -1 : 1));
  const seen = new Set(listed.map((row) => row.canonical_id));
  const withFollowers = (row: T): T[] => [
    row,
    ...queue.flatMap((next) => {
      if (next.after !== row.canonical_id || seen.has(next.canonical_id)) return [];
      seen.add(next.canonical_id);
      return withFollowers(next);
    }),
  ];
  return listed.flatMap(withFollowers);
}
