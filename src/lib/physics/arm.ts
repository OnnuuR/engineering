/**
 * Duvara sabit mafsalla bağlı, ucundan eğik bir halatla tutulan yatay kol (düzlemde tek rijit cisim).
 * Üç bilinmeyen (halat çekmesi, mafsalın iki bileşeni), üç denge denklemi: statikçe belirli.
 */
export interface Arm {
  /** Kolun boyu [m] */
  length: number;
  /** Halatın duvardaki ucunun mafsaldan yüksekliği [m] */
  rise: number;
  /** Kolun ağırlığı [N]; ortasına etkir */
  weight: number;
  /** Tabelanın ağırlığı [N]; askı noktasına etkir */
  load: number;
}

/** Halat 3-4-5 üçgeni kurar: sin = 0,6, cos = 0,8. */
export const ARM: Arm = { length: 2, rise: 1.5, weight: 120, load: 240 };

export interface ArmReactions {
  /** Halatın çekmesi [N], halat boyunca, koldan uzağa */
  tension: number;
  /** Mafsalın kola yatay kuvveti [N]; artı: duvardan uzağa */
  ax: number;
  /** Mafsalın kola düşey kuvveti [N]; artı: yukarı */
  ay: number;
}

export function cable({ length, rise }: Arm): { sin: number; cos: number } {
  const hyp = Math.hypot(length, rise);
  return { sin: rise / hyp, cos: length / hyp };
}

/** Yüklerin mafsala göre momenti [N·m] (kolu aşağı döndüren yön artı). */
export const loadMoment = (d: number, arm: Arm = ARM): number => (arm.weight * arm.length) / 2 + arm.load * d;

export function solveArm(d: number, arm: Arm = ARM): ArmReactions {
  const { sin, cos } = cable(arm);
  const tension = loadMoment(d, arm) / (arm.length * sin);
  return { tension, ax: tension * cos, ay: arm.weight + arm.load - tension * sin };
}
