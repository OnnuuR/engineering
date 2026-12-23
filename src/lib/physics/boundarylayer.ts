import { FLUIDS } from './fluids';

/**
 * Akışa paralel, düz bir levhanın üstündeki sınır tabaka. Tabakanın hemen dışındaki hız levha boyunca doğrusal azalır
 * (Howarth akışı): U = V·(1 − k·x/L). Akış iki boyutlu, durağan ve sıkıştırılamazdır. Basınç dağılımı verilmiş sayılır:
 * ayrılmanın onu değiştirdiği hesaplanmaz.
 *
 * Laminer ayrılma Thwaites yöntemiyle, türbülanslı ayrılma Stratford bağıntısıyla bulunur; türbülanslı tabaka ön
 * kenardan başlar. Ayrılmaya dek hız profilinin iki ucu bellidir (düz levha ve ayrılma), arası geçiştir. Ayrılmadan
 * sonraki profil hesap değil, geri akışı gösteren şemadır.
 */
export type LayerKind = 'laminar' | 'turbulent';
export interface PlateFlow {
  /** Serbest akım hızı V [m/s] */
  speed: number;
  /** Yokuşun dikliği k: dış hızın levhanın sonuna dek azalan payı (0 ile 1 arası) */
  slope: number;
}

/** Levhanın boyu L [m] ve havanın kinematik viskozitesi [m²/s] */
export const PLATE_LENGTH = 1;
export const AIR_NU = 1.5e-5;

/** Thwaites: λ = −0,075·((1 − ξ)^−6 − 1); λ = −0,09 iken ayrılır. */
const THWAITES = { rate: 0.075, separation: 0.09, shear: 0.62 } as const;
/** Laminer tabaka, dış hız bu kadar azalınca ayrılır: 1 − 2,2^(−1/6) = 0,123. V ve ν sonuca girmez. */
const LAMINAR_LOSS = 1 - (1 + THWAITES.separation / THWAITES.rate) ** (-1 / 6);
/** Stratford katsayısı; basınç eğrisi dışbükeyken (d²p/dx² < 0) 0,35'tir. */
const STRATFORD = 0.35;

export const reynolds = (speed: number, x: number): number => (speed * x) / AIR_NU;

/** Tabakanın hemen dışındaki hız U [m/s] */
export const edgeSpeed = ({ speed, slope }: PlateFlow, x: number): number => speed * (1 - (slope * x) / PLATE_LENGTH);

/** Ön kenardan x'e kadar basınç artışı [Pa]: tabakanın dışında Bernoulli geçerlidir. */
export const pressureRise = (flow: PlateFlow, x: number): number =>
  (FLUIDS.air.density * (flow.speed ** 2 - edgeSpeed(flow, x) ** 2)) / 2;

/** Stratford oranı: 0 düz levhada, 1 ayrılmada */
function stratfordRatio({ speed, slope }: PlateFlow, x: number): number {
  if (x <= 0 || slope <= 0) return 0;
  const loss = (slope * x) / PLATE_LENGTH;
  return ((1 - (1 - loss) ** 2) * Math.sqrt(2 * loss * (1 - loss))) / (STRATFORD * (1e-6 * reynolds(speed, x)) ** 0.1);
}

/** Ayrılma noktası x_a [m]. Basınç artmıyorsa sonsuz; L'yi aşan değer "bu levhada ayrılmaz" demektir. */
export function separationPoint(kind: LayerKind, flow: PlateFlow): number {
  if (flow.slope <= 0) return Infinity;
  if (kind === 'laminar') return (LAMINAR_LOSS * PLATE_LENGTH) / flow.slope;
  // Oran bu aralıkta hep artar: dış hız yarıya inmeden 1'i geçer.
  let [low, high] = [0, (0.5 * PLATE_LENGTH) / flow.slope];
  for (let i = 0; i < 60; i++) {
    const middle = (low + high) / 2;
    if (stratfordRatio(flow, middle) < 1) low = middle;
    else high = middle;
  }
  return (low + high) / 2;
}

/** Tabakanın kalınlığı δ [m], basınç sabitken. Yokuşta tabaka bundan daha kalındır. */
export function thickness(kind: LayerKind, speed: number, x: number): number {
  const re = reynolds(speed, x);
  return kind === 'laminar' ? (5 * x) / Math.sqrt(re) : (0.37 * x) / re ** 0.2;
}

/** Şemanın geri akışı: ayrılmadan sonra `bottomState`in indiği sınır ve ona yaklaştığı yol [m] */
const BACKFLOW: Readonly<Record<LayerKind, number>> = { laminar: 2, turbulent: 0.4 };
const BACKFLOW_REACH = 0.06;

/** Profilin duvar dibindeki durumu: 1 düz levha, 0 ayrılma, eksi geri akış (şematik). */
export function bottomState(kind: LayerKind, flow: PlateFlow, x: number): number {
  const at = separationPoint(kind, flow);
  if (x > at) return -BACKFLOW[kind] * (1 - Math.exp(-(x - at) / BACKFLOW_REACH));
  if (kind === 'turbulent') return Math.max(0, 1 - stratfordRatio(flow, x));
  // Duvardaki kesme gerilmesinin düz levhadakine oranı: ((λ + 0,09)/0,09)^0,62
  const lambda = THWAITES.rate * ((1 - (flow.slope * x) / PLATE_LENGTH) ** -6 - 1);
  return Math.max(0, 1 - lambda / THWAITES.separation) ** THWAITES.shear;
}

/** Duvardaki eğimi sıfır olan profil: ayrılma noktasında iki tabaka da buna yakındır. */
const separated = (eta: number): number => Math.sin((Math.PI * eta) / 2) ** 2;
/** Basınç sabitken profil: laminerde sinüs, türbülanslıda 1/7 kuvvet yasası */
const attached = (kind: LayerKind, eta: number): number => (kind === 'laminar' ? Math.sin((Math.PI * eta) / 2) : eta ** (1 / 7));

/** Tabakanın içindeki hız u/U; `eta` yüzeyden uzaklığın kalınlığa oranı (0 ile 1 arası). */
export const speedShare = (kind: LayerKind, state: number, eta: number): number =>
  state * attached(kind, eta) + (1 - state) * separated(eta);

/** Geri akan kısmın tavanı: hızın yeniden sıfır olduğu y/δ; geri akış yoksa 0. */
export function reverseDepth(kind: LayerKind, state: number): number {
  if (state >= 0) return 0;
  let [low, high] = [1e-6, 1];
  for (let i = 0; i < 40; i++) {
    const middle = (low + high) / 2;
    if (speedShare(kind, state, middle) < 0) low = middle;
    else high = middle;
  }
  return (low + high) / 2;
}
