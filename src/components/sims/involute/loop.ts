/**
 * Dönmenin saf saati. `phase` temel hatve içindeki yerdir (0-1): bir turda bir düğüm, bir öncekinin yerine
 * gelir. Durağan karede (hareket azaltılmış ya da kapı kilitli) sonraki çift yeni değmiş, önceki henüz ayrılmamıştır.
 */
export const SECONDS_PER_PITCH = 3;
export const REST_PHASE = 0.08;

export const phaseAt = (elapsed: number): number => (REST_PHASE + elapsed / SECONDS_PER_PITCH) % 1;
