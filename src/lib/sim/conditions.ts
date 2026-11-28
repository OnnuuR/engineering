import type { ParamValue } from './types';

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
