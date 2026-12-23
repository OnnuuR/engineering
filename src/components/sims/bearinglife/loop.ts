/**
 * Dönmenin saf saati: rulmanlar gerçeğin 48'de biri hızla, ama devir sayısıyla orantılı döner (1440 d/dk'da iki
 * saniyede bir tur). Hız değişince açı sıçramaz, çünkü tur biriktirilir. Hareket azaltılmışsa ya da kapı kilitliyse tur 0'dır.
 */
const SLOWDOWN = 48;
export const REST_TURNS = 0;
/** Bilyeler, iç bileziğin yaklaşık 0,4 katı hızla dolanır. */
export const CAGE_RATIO = 0.4;

/** `seconds` saniyede ekranda atılan tur */
export const shownTurns = (seconds: number, speed: number): number => (seconds * speed) / 60 / SLOWDOWN;
