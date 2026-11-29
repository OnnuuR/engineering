import type { ParamValue, SimDefinition } from './types';

/**
 * Görev (challenge) koşulları. İçerik dosyalarında veri olarak yazılır;
 * `eval` veya ifade ayrıştırıcı yoktur. Tüm koşullar aynı anda sağlanmalıdır.
 */
export type Condition =
  | { quantity: string; op: 'lt' | 'lte' | 'gt' | 'gte'; value: number }
  | { quantity: string; op: 'approx'; value: number; tolerance: number }
  | { quantity: string; op: 'is'; value: boolean | string };

export type ConditionContext = Readonly<Record<string, ParamValue | undefined>>;

function holds(condition: Condition, ctx: ConditionContext): boolean {
  const actual = ctx[condition.quantity];
  if (actual === undefined) return false;

  if (condition.op === 'is') return actual === condition.value;

  if (typeof actual !== 'number' || !Number.isFinite(actual)) return false;
  switch (condition.op) {
    case 'lt':
      return actual < condition.value;
    case 'lte':
      return actual <= condition.value;
    case 'gt':
      return actual > condition.value;
    case 'gte':
      return actual >= condition.value;
    case 'approx': {
      // Bağıl tolerans; hedef 0 ise mutlak tolerans olarak yorumlanır.
      const scale = condition.value === 0 ? 1 : Math.abs(condition.value);
      return Math.abs(actual - condition.value) <= condition.tolerance * scale;
    }
  }
}

export function evaluateConditions(conditions: ReadonlyArray<Condition>, ctx: ConditionContext): boolean {
  return conditions.length > 0 && conditions.every((c) => holds(c, ctx));
}

/** Koşullarda geçen tüm kimlikler (içerik doğrulaması için). */
export function conditionQuantities(conditions: ReadonlyArray<Condition>): string[] {
  return [...new Set(conditions.map((c) => c.quantity))];
}

/** Bağlamdaki bir kimliğin alabileceği değerler: sayı, doğru/yanlış ya da sabit bir seçenek listesi. */
type ContextKind = 'numeric' | 'boolean' | { options: ReadonlyArray<string> };

/**
 * Koşul bağlamı parametreleri ve büyüklükleri tek kayıtta toplar; aynı kimlik
 * ikisinde de varsa büyüklük geçerlidir (bkz. `store.ts`, `simContext`).
 */
function contextKind(sim: SimDefinition, id: string): ContextKind | null {
  if (Object.hasOwn(sim.quantities, id)) return sim.quantities[id]?.kind === 'flag' ? 'boolean' : 'numeric';
  const param = sim.params.find((p) => p.id === id);
  if (!param) return null;
  if (param.kind === 'choice') return { options: param.options.map((o) => o.value) };
  return param.kind === 'toggle' ? 'boolean' : 'numeric';
}

/**
 * Koşul bu simülasyonda hiç sağlanabilir mi? `holds` tür uyuşmazlığında sessizce
 * `false` döner (sayısal bir büyüklükte `is`, bir bayrakta `gt`, listede olmayan
 * bir seçenek); öğrenci o görevi asla tamamlayamaz. İçerik doğrulaması bunu
 * derleme hatasına çevirir.
 *
 * @returns sağlanamıyorsa nedeni; sorun yoksa ya da kimlik bilinmiyorsa `null`
 *   (bilinmeyen kimlik ayrıca raporlanır)
 */
export function conditionProblem(condition: Condition, sim: SimDefinition): string | null {
  const { quantity: id, op, value } = condition;
  const kind = contextKind(sim, id);
  if (kind === null) return null;

  if (op !== 'is') {
    return kind === 'numeric' ? null : `"${id}" sayısal değil; "${op}" karşılaştırması hiç sağlanmaz ("is" kullan)`;
  }
  if (kind === 'numeric') return `"${id}" sayısal; "is" yerine lt, lte, gt, gte ya da approx kullan`;
  if (kind === 'boolean') {
    return typeof value === 'boolean' ? null : `"${id}" doğru/yanlış değer alır; "${value}" ile hiç eşleşmez`;
  }
  return typeof value === 'string' && kind.options.includes(value)
    ? null
    : `"${id}" için "${String(value)}" bir seçenek değil (${kind.options.join(', ')})`;
}
