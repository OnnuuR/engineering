import { regimeOf, type Regime } from '@/lib/physics/instantcenter';
import { formatById } from '@/lib/sim/display';
import { instantcenterSim, rimPlace, type InstantcenterParams } from '@/lib/sim/instantcenter.sim';
import type { SimQuantities } from '@/lib/sim/types';

/** Görünümün metinleri (saf). Kapı kilitliyken süratler, uzaklıklar ve C'nin yeri yazılmaz. */
export const HIDDEN = '—';

const text = (q: SimQuantities, id: string): string => (Number.isFinite(q[id]) ? formatById(instantcenterSim, q, id) : HIDDEN);

/** Tekerin durumu: çizimde ve özette aynı adla */
export const REGIMES: Readonly<Record<Regime, string>> = {
  rolling: 'kaymadan yuvarlanma',
  spinning: 'patinaj',
  skidding: 'frende kayma',
  locked: 'kilitli teker',
};

const regime = ({ omega, v }: InstantcenterParams): string => REGIMES[regimeOf(v, omega)];
const turning = (p: InstantcenterParams): boolean => p.omega > 0;

/** Çizimin üstündeki iki parça: tekerin durumu ve C'nin yeri */
export const statusLines = (p: InstantcenterParams, q: SimQuantities): [string, string] => [
  regime(p),
  turning(p) ? `C: göbeğin ${text(q, 'depth')} altında` : 'C yok: teker dönmüyor',
];

/** Değme noktasının kaydığı yön; duruyorsa boş */
const slide = (q: SimQuantities): '' | 'geriye' | 'ileri' => (q.backward ? 'geriye' : q.rolling ? '' : 'ileri');

/** Çizimdeki dört sürat, yazıldıkları sırayla: üst, göbek, P, alt. Alt noktanın yönü küçük okta zor seçilir, yazıda da durur. */
export function speedTexts(q: SimQuantities): string[] {
  const way = { '': '', geriye: ' ←', ileri: ' →' }[slide(q)];
  return [`üst ${text(q, 'top')}`, `göbek ${text(q, 'v')}`, `P ${text(q, 'pSpeed')}`, `alt ${text(q, 'bottom')}${way}`];
}

export interface ReadoutRow {
  id: string;
  label: string;
  distance: string;
  speed: string;
}

export function readoutRows(q: SimQuantities, locked: boolean): ReadoutRow[] {
  const row = (id: string, label: string, distance: string, speed: string, way = ''): ReadoutRow => ({
    id,
    label,
    distance: locked ? HIDDEN : text(q, distance),
    speed: locked ? HIDDEN : `${text(q, speed)}${way && `, ${way}`}`,
  });
  return [
    row('top', 'Üst', 'topDistance', 'top'),
    row('hub', 'Göbek G', 'depth', 'v'),
    row('p', 'P', 'pDistance', 'pSpeed'),
    row('bottom', 'Alt: değme noktası', 'bottomDistance', 'bottom', slide(q)),
  ];
}

/** P'nin hızının yönü sözle: "sağa ve aşağı". Bileşen yazılan basamakta sıfırsa anılmaz. */
function heading({ phi, omega, v }: InstantcenterParams): string {
  const turned = (phi * Math.PI) / 180;
  const [x, y] = [v + omega * 0.5 * Math.cos(turned), -omega * 0.5 * Math.sin(turned)];
  const part = (value: number, plus: string, minus: string) => (Math.abs(value) < 0.05 ? [] : [value > 0 ? plus : minus]);
  return [...part(x, 'sağa', 'sola'), ...part(y, 'yukarı', 'aşağı')].join(' ve ');
}

const SCENE = 'Yandan görünen telli bir teker düz yolda sağa gidiyor';

export function stageLabel(p: InstantcenterParams, q: SimQuantities, locked: boolean, marked: boolean): string {
  if (locked) return `${SCENE}. Tellerin bulanıklığı, hız okları ve ani dönme merkezi tahminden sonra görünür.`;
  const blur = turning(p) ? 'En uzun iz tepedeki tel uçlarında.' : 'Bütün tel uçlarının izi aynı uzunlukta.';
  const marks = !marked
    ? 'C ve hız okları gizli.'
    : `${statusLines(p, q)[1]}. ${turning(p) ? "Hız okları C'ye çizilen doğrulara dik." : 'Hız okları eşit ve paralel; onlara dik doğrular da birbirine paralel.'}`;
  return `${SCENE}${turning(p) ? ', saat yönünde dönüyor' : ''}. Durum: ${regime(p)}. ${blur} ${marks} Değerler tabloda.`;
}

export function summaryText(p: InstantcenterParams, q: SimQuantities, locked: boolean): string {
  const start = `Göbek ${text(q, 'v')} ile sağa gidiyor, teker ${turning(p) ? `saat yönünde ${text(q, 'omega')} ile dönüyor` : 'dönmüyor'}. P ${rimPlace(p.phi)}.`;
  if (locked) return start;
  const place = turning(p) ? `Ani dönme merkezi göbeğin ${text(q, 'depth')} altında.` : 'Ani dönme merkezi yok.';
  const way = heading(p);
  const probe = way === '' ? 'P o an duruyor.' : `P ${text(q, 'pSpeed')} ile ${way} gidiyor.`;
  const contact = q.rolling ? 'Değme noktası o an duruyor.' : `Değme noktası ${text(q, 'bottom')} ile ${slide(q)} kayıyor.`;
  return `${start} Durum: ${regime(p)}. ${place} ${probe} Üst nokta ${text(q, 'top')} ile sağa gidiyor. ${contact}`;
}
