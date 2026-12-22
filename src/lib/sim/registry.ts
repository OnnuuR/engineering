import { airfoilSim } from './airfoil.sim';
import { bucklingSim } from './buckling.sim';
import { continuitySim } from './continuity.sim';
import { freebodySim } from './freebody.sim';
import { hydrostaticSim } from './hydrostatic.sim';
import { mohrSim } from './mohr.sim';
import { resonanceSim } from './resonance.sim';
import { siphonSim } from './siphon.sim';
import type { SimDefinition } from './types';
import { venturiSim } from './venturi.sim';
import { walljetSim } from './walljet.sim';

/**
 * Simülasyon kayıt defteri. İçerik dosyaları `sim.component` alanıyla buradaki
 * anahtarlara başvurur. Burada Svelte/DOM bağımlılığı yoktur: derleme anında
 * (içerik doğrulama, varsayılan değerlerin hesaplanması) ve testlerde de kullanılır.
 */
const SIMS: Readonly<Record<string, SimDefinition>> = {
  [continuitySim.key]: continuitySim,
  [hydrostaticSim.key]: hydrostaticSim,
  [venturiSim.key]: venturiSim,
  [siphonSim.key]: siphonSim,
  [walljetSim.key]: walljetSim,
  [airfoilSim.key]: airfoilSim,
  [mohrSim.key]: mohrSim,
  [resonanceSim.key]: resonanceSim,
  [freebodySim.key]: freebodySim,
  [bucklingSim.key]: bucklingSim,
};

export const SIM_KEYS = Object.keys(SIMS);

export function hasSim(key: string): boolean {
  return Object.hasOwn(SIMS, key);
}

/**
 * Kayıtlı simülasyon. `view` sayfanın çizim seçenekleridir (`sim.view`): verilirse sayfanın kendi
 * tanımı döner (`SimDefinition.forView`). Sayfa şablonu, adalar, sayfa betiği ve içerik doğrulayıcı
 * aynı seçeneklerle çağırır; böylece hepsi aynı aralıkları görür.
 */
export function getSim(key: string, view?: Readonly<Record<string, boolean | undefined>>): SimDefinition {
  const sim = SIMS[key];
  if (!sim) throw new Error(`Bilinmeyen simülasyon: "${key}". Kayıtlı olanlar: ${SIM_KEYS.join(', ')}`);
  return view && sim.forView ? sim.forView(view) : sim;
}
