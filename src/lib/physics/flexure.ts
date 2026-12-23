/**
 * Eğilme gerilmesi (saf işlevler): üstte 100 × 20 mm levha, altında ortalanmış gövde (kalınlık b, yükseklik h);
 * ikisi tek parça. Yalnızca eğilme, doğrusal elastik malzeme, düşey simetrili kesit, eğilmeden önce düz kiriş.
 *
 * Uzunluk mm, moment N·m, gerilme MPa (N/mm²), E GPa. Derinlik kesitin ÜST yüzünden aşağı ölçülür. Alt yüzü
 * çeken moment artıdır; gerilmede çekme artı, basma eksidir.
 */
export const PLATE_WIDTH = 100;
export const PLATE_DEPTH = 20;
/** Çeliğin elastisite modülü [GPa] */
export const STEEL_E = 200;

export interface Web {
  /** Gövdenin kalınlığı [mm] */
  b: number;
  /** Gövdenin yüksekliği [mm]; 0 iken kesit yalnız levhadır */
  h: number;
}

export interface Section {
  /** Alan [mm²] */
  area: number;
  /** Bütün kesitin yüksekliği H [mm] */
  depth: number;
  /** Ağırlık merkezinin, yani tarafsız eksenin derinliği ȳ [mm] */
  centroid: number;
  /** Tarafsız eksene göre atalet momenti I [mm⁴] */
  inertia: number;
  /** Tarafsız eksenden alt yüze uzaklık c [mm]; üst yüz hiçbir kesitte daha uzak değildir */
  c: number;
  /** Mukavemet momenti W = I/c [mm³] */
  modulus: number;
}

/** Levha ve gövde: ağırlık merkezi alan ağırlıklı ortalamadan, I paralel eksen teoreminden. */
export function sectionOf({ b, h }: Web): Section {
  const plate = PLATE_WIDTH * PLATE_DEPTH;
  const web = b * h;
  const area = plate + web;
  const [plateAt, webAt] = [PLATE_DEPTH / 2, PLATE_DEPTH + h / 2];
  const centroid = (plate * plateAt + web * webAt) / area;
  const inertia =
    (PLATE_WIDTH * PLATE_DEPTH ** 3) / 12 + plate * (centroid - plateAt) ** 2 + (b * h ** 3) / 12 + web * (webAt - centroid) ** 2;
  const depth = PLATE_DEPTH + h;
  const c = depth - centroid;
  return { area, depth, centroid, inertia, c, modulus: inertia / c };
}

/** Verilen derinlikteki eğilme gerilmesi [MPa]: σ = M·y/I; tarafsız eksenin altında çekme (artı), üstünde basma (eksi). */
export const stressAt = ({ centroid, inertia }: Section, moment: number, depth: number): number =>
  (moment * 1000 * (depth - centroid)) / inertia;

/** Eğrilik M/(E·I) [1/mm] */
export const curvatureOf = ({ inertia }: Section, moment: number): number => (moment * 1000) / (STEEL_E * 1000 * inertia);
