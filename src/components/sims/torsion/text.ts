import { formatById } from '@/lib/sim/display';
import { torsionSim } from '@/lib/sim/torsion.sim';
import type { SimQuantities } from '@/lib/sim/types';
import { TWIST_ZOOM } from './geometry';

/** Görünümün metinleri (saf): çizimin yazıları, tablo ve ekran okuyucu özeti. Sayılar modelin biçimiyle yazılır. */
const HIDDEN = '—';
const text = (q: SimQuantities, id: string): string => formatById(torsionSim, q, id);

/** Açıklama listesi; `swatch` görünümün stilindeki renk anahtarıdır. */
export const LEGEND = [
  { swatch: 'rings', text: 'Halkaların mavisi: dolu milde taşıdıkları tork payı, içten dışa %0,4, %5,9, %25,4 ve %68,4' },
  { swatch: 'shear', text: 'Kayma gerilmesi: okun boyu gerilmeyle orantılı; çubuk, aynı dış çaplı dolu mile oranı' },
  { swatch: 'twist', text: `Boya çizgisi: tork yokken düz; dönme çizimde ${TWIST_ZOOM} kat büyütülür` },
  { swatch: 'mass', text: 'Kalan kütle; iki çubukta da %100, aynı dış çaplı dolu mildir' },
] as const;

/** Bir yazının yazılışları, uzundan kısaya: sığan ilki çizilir; sonuncusu boşsa yazı atlanabilir. */
export type Variants = readonly [string, ...string[]];
export interface SceneTexts {
  section: Variants;
  length: Variants;
  torque: Variants;
  /** Kilitliyken yoktur: göbek, dönme ve çubuklar kapının cevabına değer */
  open: { core: Variants; coreMass: Variants | null; coreTorque: Variants | null; twist: Variants; mass: Variants; stress: Variants; solid: Variants } | null;
}

export function sceneTexts(q: SimQuantities, locked: boolean): SceneTexts {
  const hollow = (q.k as number) > 0;
  const [tau, mass] = [text(q, 'tau'), text(q, 'mass')];
  return {
    section: [`kesit, Ø${text(q, 'd')}`, 'kesit'],
    length: ['1 m boyunda', '1 m', ''],
    torque: [`T = ${text(q, 'torque')}`],
    open: locked
      ? null
      : {
          core: hollow ? [`çıkan göbek, Ø${text(q, 'bore')}`, 'çıkan göbek'] : ['göbek yerinde', 'dolu mil'],
          coreMass: hollow ? [`kütle payı ${text(q, 'coreMass')}`, `kütle ${text(q, 'coreMass')}`] : null,
          coreTorque: hollow ? [`tork payı ${text(q, 'coreTorque')}`, `tork ${text(q, 'coreTorque')}`] : null,
          twist: [`φ = ${text(q, 'phi')}`],
          mass: [`kalan kütle ${text(q, 'massPercent')} (${mass})`, `kalan kütle ${text(q, 'massPercent')}`],
          stress: Number.isFinite(q.tauPercent)
            ? [`en büyük kayma gerilmesi ${text(q, 'tauPercent')} (${tau})`, `en büyük kayma gerilmesi ${text(q, 'tauPercent')}`, `en büyük gerilme ${text(q, 'tauPercent')}`]
            : [`en büyük kayma gerilmesi ${tau}`, `en büyük gerilme ${tau}`],
          solid: ['aynı çapta dolu mil %100', 'dolu mil %100'],
        },
  };
}

interface ReadoutRow {
  id: string;
  label: string;
  symbol: string;
  /** Bu milin ve aynı dış çaplı dolu milin değeri */
  value: string;
  solid: string;
}

/** Kilitliyken bu milin değerleri gizlidir. */
export function readoutRows(q: SimQuantities, locked: boolean): ReadoutRow[] {
  return (['tau', 'phi', 'inertia', 'mass'] as const).map((id) => {
    const { label, symbol } = torsionSim.quantities[id]!;
    return { id, label, symbol, value: locked ? HIDDEN : text(q, id), solid: locked ? HIDDEN : text(q, `${id}Solid`) };
  });
}

/** Çizimin sözle karşılığı; ekran okuyucunun duyurusu da budur. */
export function stageLabel(q: SimQuantities, locked: boolean): string {
  const hollow = (q.k as number) > 0;
  const shaft = `1 m boyunda çelik mil: dış çap ${text(q, 'd')}, ${hollow ? `iç çap ${text(q, 'bore')}` : 'içi dolu'}; tork ${text(q, 'torque')}.`;
  if (locked) return `${shaft} Gerilme, göbek ve çubuklar tahminden sonra çizilir.`;
  const stress =
    q.torque === 0
      ? 'Tork yok: gerilme de dönme de sıfır.'
      : `Kayma gerilmesi merkezden dışarı yarıçapla doğru orantılı büyür, yüzeyde ${text(q, 'tau')} olur. Mil boydan boya ${text(q, 'phi')} döner.`;
  const core = hollow
    ? ` Çıkan göbeğin payı kütlede ${text(q, 'coreMass')}, torkta ${text(q, 'coreTorque')} idi. Aynı çapta dolu mile göre kalan kütle ${text(q, 'massPercent')}${q.torque === 0 ? '' : `, en büyük kayma gerilmesi ${text(q, 'tauPercent')}`}.`
    : ` Kütle ${text(q, 'mass')}.`;
  return `${shaft} ${stress}${core}`;
}
