import { isDeepStrictEqual } from 'node:util';

/**
 * Testlerin paylaştığı saf sonucu dondurur (iç içe dizi ve nesneler): paylaşılan sonucu yerinde değiştiren
 * ürün kodu ya da test, sonraki ilgisiz bir testte değil değiştirdiği satırda `TypeError` ile düşer.
 */
export function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const inner of Object.values(value)) deepFreeze(inner);
  }
  return value;
}

/** Yeniden hesaplanan sonucun paylaşılandan ayrılan üst düzey alanları; boş dizi: iki sonuç aynı. */
export function changedFields<T extends object>(shared: T, again: T): string[] {
  const keys = new Set([...Object.keys(shared), ...Object.keys(again)]) as Set<keyof T & string>;
  return [...keys].filter((key) => !isDeepStrictEqual(shared[key], again[key]));
}
