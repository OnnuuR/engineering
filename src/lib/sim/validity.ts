import type { SimDefinition, SimQuantities } from './types';

/**
 * Modelin o anki durumu: geçerli, şüpheli (sonuç imkânsız değil ama güvenilmez) ya da geçersiz.
 * Hangi bayrağın ne anlama geldiğini simülasyon bildirir (`SimDefinition.validity`); sayfa betiği
 * ve şablon tek tek büyüklük adı bilmez.
 */
export type ModelState = 'ok' | 'doubtful' | 'invalid';

export function modelState(sim: SimDefinition, quantities: SimQuantities): ModelState {
  const { validity } = sim;
  if (!validity) return 'ok';
  const raised = (flags: ReadonlyArray<string>) => flags.some((id) => quantities[id] === true);
  if (raised(validity.invalidWhen)) return 'invalid';
  return raised(validity.doubtfulWhen) ? 'doubtful' : 'ok';
}
