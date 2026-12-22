import { ARM, loadMoment, solveArm } from '@/lib/physics/arm';
import { formatNumber, joinValue } from '@/lib/format';
import { balancedOf, cutsOf, FAULTS, faultOf, isolated, PULL_RANGE, SITES, type Fault, type FreebodyParams } from '@/lib/sim/freebody.sim';

const n0 = (v: number): string => formatNumber(v, 0);
export const newtons = (v: number): string => joinValue({ value: n0(v), unit: 'N' });

export interface Verdict {
  tone: 'ok' | 'bad' | 'warn';
  title: string;
  why: string;
}

/** Yükü eksik diyagramın verdiği halat çekmesi */
function wrongTension(p: FreebodyParams): string {
  const arm = { ...ARM, weight: p.other === 'arm' ? ARM.weight : 0, load: p.hang === 'down' ? ARM.load : 0 };
  return `halat ${newtons(solveArm(p.d, arm).tension)} çıkar, gerçekte ${newtons(solveArm(p.d).tension)}`;
}

/**
 * Bırakılan diyagramın sonucu. İlk bırakışta yalnızca kusurun TÜRÜ söylenir (`named` yok); aynı kusurla ikinci
 * bırakışta hangi kesimde olduğu ve nedeni. Böylece eleyerek bitirmek her yanlışta en az iki bırakış ister.
 */
export function verdictOf(p: FreebodyParams, named: boolean): Verdict {
  const fault = faultOf(p);
  if (!fault) return { tone: 'ok', title: 'Kol duruyor: diyagram tamam.', why: 'Üç bilinmeyeni üç denge denklemi verdi. Oklar artık ölçekli; tabelayı kaydır.' };
  const stands = 'Kol duruyor, ama sonuç yanlış.';
  if (!named) {
    const { kind } = FAULTS[fault];
    if (kind === 'wrong') return { tone: 'bad', title: 'Bu, kolun diyagramı değil.', why: 'Kola böyle etkimeyen bir ok var. Her okta sor: kim uyguluyor, kime, hangi yönde?' };
    if (kind === 'missing') return { tone: 'bad', title: 'Kol yerinde durmuyor.', why: 'Gerekli bir tepki eksik. Kolun nereye gittiğine bak: onu ne durdururdu?' };
    return { tone: 'warn', title: stands, why: `Çizilmemiş bir yük var: ${wrongTension(p)}. Bunu denklemler haber vermez.` };
  }
  const slanted = { tone: 'bad', title: 'Kesim 2: halat o yönde çekemez.', why: 'Halat yalnızca kendi boyunca çeker; bu halat eğik.' } as const;
  const TEXT: Record<Fault, Verdict> = {
    pinMoment: { tone: 'bad', title: 'Kesim 1: mafsal moment uygulayamaz.', why: 'Mafsal kolun dönmesine karşı koymaz. Moment uygulayan bağ ankastredir.' },
    ropeVertical: slanted,
    ropeAxial: slanted,
    ropePush: { tone: 'bad', title: 'Kesim 2: halat itemez.', why: 'Halat yalnızca çeker: kola uyguladığı kuvvet koldan uzağa bakar.' },
    hangUp: { tone: 'bad', title: 'Kesim 3: bu kuvvet kola etkimez.', why: 'Kol askıyı yukarı çeker; o ok askının diyagramındadır. Askının kola uyguladığı eş ve zıt kuvveti ara.' },
    hangBoth: { tone: 'bad', title: 'Kesim 3: biri kola etkimez.', why: 'Etki ile tepki iki ayrı cisme etkir. Yukarı olanı kol askıya uygular; o ok askının diyagramındadır.' },
    otherSign: { tone: 'bad', title: 'Tabelanın ağırlığı kola etkimez.', why: 'Dünya tabelayı çeker, tabela da askıyı. Kola bu yük 3 numaralı kesimden gelir.' },
    noLoads: { tone: 'warn', title: stands, why: 'Hiç yük yok. Kola ne asılı? Kolun kendi ağırlığı nerede?' },
    bothNone: { tone: 'bad', title: 'Kol bütünüyle düşüyor.', why: 'Kesim 1 ve 2 boş: kolu tutan bir kuvvet yok.' },
    ropeNone: { tone: 'bad', title: 'Kolun boştaki ucu düşüyor.', why: 'Kesim 2 boş: ucu yukarı tutan bir kuvvet yok.' },
    pinNone: { tone: 'bad', title: 'Mafsal ucu düşüyor.', why: 'Kesim 1 boş: halat iki yükün yalnızca bir kısmını taşır.' },
    pinUp: { tone: 'bad', title: 'Kol duvara doğru kayıyor.', why: "Halat eğik, kolu yatayda da çeker. Kesim 1'de onu karşılayan bir kuvvet yok." },
    armNone: { tone: 'warn', title: stands, why: `Kolun kendi ağırlığı yok: ${wrongTension(p)}. Ağırlık için bir bağ kesmen gerekmez.` },
    hangNone: { tone: 'warn', title: stands, why: `Kesim 3 boş, tabelanın yükü yok: ${wrongTension(p)}.` },
  };
  return TEXT[fault];
}

/** Okuma tablosunun satırları; `null` değer "—" yazılır. Toplam, gösterilen terimlerden hesaplanır. */
export interface Row {
  id: string;
  name: string;
  symbol: string;
  sub: string;
  value: string | null;
}
export function readoutRows(p: FreebodyParams): Row[] {
  const known = balancedOf(p);
  const { tension: T, ax, ay } = solveArm(p.d);
  const [tx, ty, mt, m] = [0.8 * T, 0.6 * T, 1.2 * T, loadMoment(p.d)];
  const sum = (v: number) => n0(Math.abs(v) < 0.5 ? 0 : v);
  const row = (id: string, name: string, symbol: string, sub: string, value: string): Row => ({ id, name, symbol, sub, value: known ? value : null });
  return [
    row('t', 'Halatın çekmesi', 'T', '', newtons(T)),
    row('ax', 'Mafsal, yatay', 'A', 'x', newtons(ax)),
    row('ay', 'Mafsal, düşey', 'A', 'y', newtons(ay)),
    row('fx', '', 'ΣF', 'x', `${n0(ax)} − ${n0(tx)} = ${joinValue({ value: sum(ax - tx), unit: 'N' })}`),
    row('fy', '', 'ΣF', 'y', `${n0(ay)} + ${n0(ty)} − ${n0(ARM.weight)} − ${n0(ARM.load)} = ${joinValue({ value: sum(ay + ty - ARM.weight - ARM.load), unit: 'N' })}`),
    row('ma', '', 'ΣM', 'A', `${n0(mt)} − ${n0(m)} = ${joinValue({ value: sum(mt - m), unit: 'N·m' })}`),
  ];
}

/** Çizimin sözle karşılığı; ekran okuyucunun duyurusu da budur. Bırakışın kararı kendi canlı bölgesindedir. */
export function stageLabel(p: FreebodyParams, locked: boolean): string {
  const scene =
    'Yatay bir kol sol ucundan duvara mafsalla bağlı; sağ ucunu duvarın yukarısına çıkan eğik bir halat tutuyor, ' +
    `mafsaldan ${joinValue({ value: formatNumber(p.d, 1), unit: 'm' })} uzağa bir tabela asılı.`;
  if (locked || p.pull === PULL_RANGE.min) return `${scene} Kol yerinde.`;
  if (!isolated(p)) return `${scene} Kolun çevresindeki sınır ${cutsOf(p.pull)} bağı kesiyor.`;
  const picked = SITES.flatMap((site) => {
    const option = (site.options as ReadonlyArray<{ value: string; label: string }>).find((entry) => entry.value === p[site.id]);
    return option ? [`${site.name}: ${option.label.toLocaleLowerCase('tr')}`] : [];
  });
  const list = picked.length === 0 ? 'Diyagramda henüz kuvvet yok.' : `Diyagramda: ${picked.join('; ')}.`;
  const { tension, ax, ay } = solveArm(p.d);
  const values = balancedOf(p) ? ` Halat ${newtons(tension)}, mafsal yatay ${newtons(ax)}, düşey ${newtons(ay)}.` : '';
  return `${scene} Kol ayrıldı. ${list}${values}`;
}
