import { simHighlight, simPinned } from '@/lib/sim/store';
import { isTermKind, type SimHighlight, type TermKind } from '@/lib/sim/terms';

/** Depodaki vurgu, bu çizimin gösterebildiği bir terimse o terim; değilse vurgu yok sayılır. */
export function drawnHighlight(sim: { highlights: ReadonlyArray<SimHighlight> }, value: string | null): TermKind | null {
  return isTermKind(value) && sim.highlights.some((term) => term.kind === value) ? value : null;
}

/**
 * Tablo öğesinin üzerine gelince çizimde ilgili terim vurgulanır; ayrılınca (`kind` null) vurgu,
 * formülde sabitlenmiş terime (varsa) döner. Yalnızca fare: dokunmatikte "ayrılma" olayı gelmez.
 */
export function hoverHighlight(event: PointerEvent, kind: TermKind | null): void {
  if (event.pointerType === 'mouse') simHighlight.set(kind ?? simPinned.get());
}
