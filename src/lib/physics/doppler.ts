import { BLOOD_DENSITY, MMHG } from './constants';

/** Basitleştirilmiş Bernoulli: ΔP = ½ρ(v² − v₁²) [mmHg]; kapak öncesi hız `before` ihmal edilirse klinik kısaltması 4v². */
export const jetPressureDrop = (v: number, before = 0): number => (0.5 * BLOOD_DENSITY * (v * v - before * before)) / MMHG;
