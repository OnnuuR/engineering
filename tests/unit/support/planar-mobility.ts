/**
 * Düzlemsel, pimli bir düzeneğin gerçek serbestliği; Grübler sayımından bağımsız yol. Her hareketli uzvun üç bilinmeyeni
 * (vx, vy, ω) vardır; bir pimde buluşan uzuvların hızı aynıdır. Serbestlik, bilinmeyenlerden bu denklemlerin rankı
 * çıkarılınca kalandır: birbirinin sonucu olan denklemler (eşit ve paralel kollar) böyle ayrılır.
 */
export interface Pin {
  at: readonly [x: number, y: number];
  /** Pimde buluşan uzuvlar; 0 gövdedir, hareketliler 1'den başlar */
  links: readonly number[];
}

export function mobilityByRank(pins: readonly Pin[]): { links: number; joints: number; mobility: number } {
  const links = new Set(pins.flatMap((pin) => pin.links)).size;
  const unknowns = 3 * (links - 1);
  const pairs = pins.flatMap(({ at, links: [first, ...others] }) => others.map((other) => ({ at, a: first!, b: other })));
  const rows = pairs.flatMap(({ at: [x, y], a, b }) => {
    const [vx, vy] = [new Array<number>(unknowns).fill(0), new Array<number>(unknowns).fill(0)];
    for (const [link, sign] of [[a, 1], [b, -1]] as const) {
      if (link === 0) continue;
      const k = 3 * (link - 1);
      vx[k] = sign;
      vx[k + 2] = -sign * y;
      vy[k + 1] = sign;
      vy[k + 2] = sign * x;
    }
    return [vx, vy];
  });
  let rank = 0;
  for (let column = 0; column < unknowns && rank < rows.length; column++) {
    let best = rank;
    for (let r = rank; r < rows.length; r++) if (Math.abs(rows[r]![column]!) > Math.abs(rows[best]![column]!)) best = r;
    if (Math.abs(rows[best]![column]!) < 1e-7) continue;
    [rows[rank], rows[best]] = [rows[best]!, rows[rank]!];
    for (let r = rank + 1; r < rows.length; r++) {
      const factor = rows[r]![column]! / rows[rank]![column]!;
      for (let c = column; c < unknowns; c++) rows[r]![c]! -= factor * rows[rank]![c]!;
    }
    rank++;
  }
  return { links, joints: pairs.length, mobility: unknowns - rank };
}
