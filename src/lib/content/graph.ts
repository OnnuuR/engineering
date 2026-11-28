/**
 * Yönlü çizgede döngü arar. Ön koşul ilişkileri (ders -> ders, kavram -> kavram)
 * döngüsüz olmalıdır; döngü varsa öğrenme sırası tanımsız kalır.
 *
 * @param edges düğüm -> bağımlı olduğu düğümler
 * @returns bulunan ilk döngü (başladığı düğüm sonda tekrar eder) ya da `null`
 */
export function findCycle(edges: ReadonlyMap<string, ReadonlyArray<string>>): string[] | null {
  const DONE = 2;
  const ACTIVE = 1;
  const state = new Map<string, number>();
  const stack: string[] = [];

  const visit = (node: string): string[] | null => {
    state.set(node, ACTIVE);
    stack.push(node);
    for (const next of edges.get(node) ?? []) {
      const s = state.get(next);
      if (s === ACTIVE) return [...stack.slice(stack.indexOf(next)), next];
      if (s === undefined) {
        const cycle = visit(next);
        if (cycle) return cycle;
      }
    }
    stack.pop();
    state.set(node, DONE);
    return null;
  };

  for (const node of edges.keys()) {
    if (state.get(node) === undefined) {
      const cycle = visit(node);
      if (cycle) return cycle;
    }
  }
  return null;
}

/** Ön koşulları önce gelecek şekilde sıralar (kararlı: eşitlikte verilen sıra korunur). */
export function topologicalOrder<T>(
  items: ReadonlyArray<T>,
  idOf: (item: T) => string,
  requiresOf: (item: T) => ReadonlyArray<string>,
): T[] {
  const byId = new Map(items.map((item) => [idOf(item), item]));
  const placed = new Set<string>();
  const result: T[] = [];

  const place = (item: T, trail: Set<string>): void => {
    const id = idOf(item);
    if (placed.has(id) || trail.has(id)) return;
    trail.add(id);
    for (const dep of requiresOf(item)) {
      const depItem = byId.get(dep);
      if (depItem) place(depItem, trail);
    }
    trail.delete(id);
    placed.add(id);
    result.push(item);
  };

  for (const item of items) place(item, new Set());
  return result;
}
