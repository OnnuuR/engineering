/**
 * Kafes köprünün düğüm yöntemiyle çözümü, üründen ayrı ikinci yol: 9 düğümün 18 denge denklemi, 15 çubuk kuvveti ve 3
 * tepkiyle birlikte çözülür. Köprü burada elle, düğüm düğüm yazılır; kesim yöntemi hiç geçmez.
 */
const NODES: ReadonlyArray<readonly [x: number, y: number]> = [[0, 0], [3, 0], [6, 0], [9, 0], [12, 0], [1.5, 2], [4.5, 2], [7.5, 2], [10.5, 2]];
const BARS = {
  bottom: [[0, 1], [1, 2], [2, 3], [3, 4]],
  top: [[5, 6], [6, 7], [7, 8]],
  diagonal: [[0, 5], [5, 1], [1, 6], [6, 2], [2, 7], [7, 3], [3, 8], [8, 4]],
} as const;
export type JointKind = keyof typeof BARS;

export interface JointBar {
  kind: JointKind;
  /** Sol ve sağ uç [m] */
  from: readonly [number, number];
  to: readonly [number, number];
  /** Çekme artı [kN] */
  force: number;
}

const solved = new Map<number, { bars: JointBar[]; reactions: { left: number; right: number; across: number } }>();

/** `a`: 24 kN'luk yükün sol mesnetten uzaklığı (3, 6 ya da 9 m) */
export function byJoints(a: number): { bars: JointBar[]; reactions: { left: number; right: number; across: number } } {
  const known = solved.get(a);
  if (known) return known;
  const bars = (Object.keys(BARS) as JointKind[]).flatMap((kind) => BARS[kind].map(([p, q]) => ({ kind, p, q })));
  const rows = Array.from({ length: 18 }, () => new Array<number>(19).fill(0));
  bars.forEach(({ p, q }, k) => {
    const [dx, dy] = [NODES[q]![0] - NODES[p]![0], NODES[q]![1] - NODES[p]![1]];
    const length = Math.hypot(dx, dy);
    for (const [node, sign] of [[p, 1], [q, -1]] as const) {
      rows[2 * node]![k] = (sign * dx) / length;
      rows[2 * node + 1]![k] = (sign * dy) / length;
    }
  });
  // Sabit mafsal yatay ve düşey, kayar mesnet yalnızca düşey tepki verir. Aşağı yük denklemde karşı yana artı geçer.
  rows[0]![15] = 1;
  rows[1]![16] = 1;
  rows[9]![17] = 1;
  rows[2 * (a / 3) + 1]![18] = 24;
  for (let c = 0; c < 18; c++) {
    let pivot = c;
    for (let r = c; r < 18; r++) if (Math.abs(rows[r]![c]!) > Math.abs(rows[pivot]![c]!)) pivot = r;
    [rows[c], rows[pivot]] = [rows[pivot]!, rows[c]!];
    for (let r = 0; r < 18; r++) {
      if (r === c) continue;
      const factor = rows[r]![c]! / rows[c]![c]!;
      for (let k = c; k < 19; k++) rows[r]![k]! -= factor * rows[c]![k]!;
    }
  }
  const values = rows.map((row, i) => Math.round((row[18]! / row[i]!) * 1e9) / 1e9 + 0);
  const result = {
    bars: bars.map(({ kind, p, q }, k) => ({ kind, from: NODES[p]!, to: NODES[q]!, force: values[k]! })),
    reactions: { across: values[15]!, left: values[16]!, right: values[17]! },
  };
  solved.set(a, result);
  return result;
}

/** Soldan `cut`'ıncı çaprazın ortasından (1,5 m'lik adımların ortası) geçen düşey kesimin kestiği üç çubuk */
export const cutPlace = (cut: number): number => 1.5 * cut - 0.75;
export function barsCut(cut: number, a: number): Record<JointKind, JointBar> {
  const x = cutPlace(cut);
  const found = byJoints(a).bars.filter(({ from, to }) => from[0] < x && x < to[0]);
  return Object.fromEntries(found.map((bar) => [bar.kind, bar])) as Record<JointKind, JointBar>;
}
