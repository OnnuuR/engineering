import { spinPull, type Vector } from '@/lib/physics/balancing';
import { BALANCING_RANGES, ROTOR, heavySide, type BalancingParams } from '@/lib/sim/balancing.sim';
import { COMPACT_STAGE_BELOW } from '../stage';

/**
 * Sahnenin saf yerleşimi: aynı rotorun iki görünüşü. Uçtan bakış rotora sol uçtan bakar; onun sağ yanı, yandan bakanın
 * bulunduğu yandır. Telefonda uçtan bakış üstte, yandan bakış altta; genişte ikisi yan yana ve milin ekseni aynı
 * yüksekliktedir: bir kütle iki görünüşte de aynı hizada durur.
 *
 * Bütün ölçekler sabittir: ok boyu çekişle, uzaklıklar milimetreyle orantılıdır. Ağırlıkların boyu, milin kalınlığı ve
 * kütle merkezinin kaçıklığı ölçekli değildir.
 */
export interface Layout {
  width: number;
  height: number;
  compact: boolean;
  /** Yazı boyu ve satır aralığı [px] */
  font: number;
  line: number;
  /** 1 mm'nin ve 1 N'un boyu [px]; iki görünüşte aynı */
  perMm: number;
  perN: number;
  /** Uçtan bakış: dönme ekseni */
  end: { x: number; y: number };
  /** Yandan bakış: sol yatağın ortası */
  side: { x: number; y: number };
  /** Yazıların başladığı yerler: uçtan bakışın başlığı ve ölçüleri, yandan bakışın başlığı; ölçü çizgisi, yatak adları */
  text: { end: { x: number; y: number }; facts: { x: number; y: number }; side: { x: number; y: number }; dims: number; bearings: number };
}

/** Disklerin yarıçapı [mm] */
export const DISC = 120;
/** Çizilebilecek en büyük çekiş [N]: en yüksek hızda, fazlalıklar aynı yanda. Okun ölçeği ondan alınır. */
const MOST = spinPull(ROTOR.excess / 1000, ROTOR.radius / 1000, (BALANCING_RANGES.speed.max * Math.PI) / 30);
/** Dönme yönünü gösteren yayın diskten uzaklığı ve ucunun payı [px] */
export const TURN_GAP = 7;
const REACH = 12;

export function computeLayout(width: number, height: number): Layout {
  const compact = width < COMPACT_STAGE_BELOW;
  const font = width < 640 ? 12 : 13;
  const line = font + 6;
  // Ölçü çizgisi ve yazısı, iki satır yatak yazısı
  const below = 14 + font + 2 * line + 6;
  if (compact) {
    const perMm = Math.min((width - 68) / ROTOR.span, 0.5);
    const reach = DISC * perMm + REACH;
    const end = { x: 4 + reach, y: 4 + reach };
    const title = end.y + reach + 6 + font / 2;
    const top = title + 1.5 * line + 4;
    const half = (height - below - top) / 2;
    const facts = end.x + reach + 8;
    return {
      width,
      height,
      compact,
      font,
      line,
      perMm,
      perN: half / MOST,
      end,
      side: { x: (width - ROTOR.span * perMm) / 2, y: top + half },
      text: {
        end: { x: facts, y: end.y - 2 * line },
        facts: { x: facts, y: end.y },
        side: { x: 6, y: title },
        dims: top + 2 * half + 7,
        bearings: height - 6 - font / 2 - line,
      },
    };
  }
  const perMm = (width - 150) / 840;
  const reach = DISC * perMm + REACH;
  const top = 14 + 1.5 * line + 8;
  const half = (height - below - top) / 2;
  const y = top + half;
  const left = 14 + 2 * reach + 26 + 36;
  return {
    width,
    height,
    compact,
    font,
    line,
    perMm,
    perN: half / MOST,
    end: { x: 14 + reach, y },
    side: { x: left, y },
    text: {
      end: { x: 14, y: 14 },
      facts: { x: 14, y: y + reach + line },
      side: { x: left - 36, y: 14 },
      dims: top + 2 * half + 7,
      bearings: height - 6 - font / 2 - line,
    },
  };
}

/** Mil boyunca `station` metredeki kesitin yandan bakıştaki yeri [px] */
export const stationX = (l: Layout, station: number): number => l.side.x + station * 1000 * l.perMm;
/** Eksenden `radius` metre uzakta, `angle` açısındaki noktanın uçtan bakıştaki yeri [px]; açı saat yönünün tersine artar. */
export const endPoint = (l: Layout, radius: number, angle: number): [x: number, y: number] => [
  l.end.x + radius * 1000 * l.perMm * Math.cos(angle),
  l.end.y - radius * 1000 * l.perMm * Math.sin(angle),
];
/** Aynı noktanın yandan bakıştaki yüksekliği [px] */
export const sideY = (l: Layout, radius: number, angle: number): number => l.side.y - radius * 1000 * l.perMm * Math.sin(angle);
/** Nokta milin, yandan bakana yakın yanında mı */
export const inFront = (angle: number): boolean => Math.cos(angle) > -1e-9;

/** Rotorla dönen vektörün o andaki düşey bileşeni: yandan bakışta görünen parça */
export const verticalOf = ([x, y]: Vector, turn: number): number => x * Math.sin(turn) + y * Math.cos(turn);

/** Hareket gerçeğinden bu kadar kat yavaş oynar: 3000 d/dk ekranda iki saniyede bir turdur. */
export const SLOW_MOTION = 100;
/** Sol fazlalık yukarıda: kilitli kapının, gösterinin ve durağan karenin konumu [rad] */
export const UPRIGHT = Math.PI / 2;
/** Duran rotorun ağır yanını alta getirme süresinin ölçeği [s]; bu dönüş yalnızca resimdir. */
const SWING = 0.4;

const wrap = (angle: number): number => Math.atan2(Math.sin(angle), Math.cos(angle));

/** Duran rotorun ağır yanı alta geldiğinde sol fazlalığın açısı; statik dengede her konum olur (`null`). */
function restingTurn(params: BalancingParams): number | null {
  const heavy = heavySide(params);
  return params.speed > 0 || heavy === null ? null : -Math.PI / 2 - heavy;
}

/** Ekranda `dt` saniye sonraki konum: rotor modeldeki hızının yüzde biriyle döner; duruyorsa ağır yanı alta iner. */
export function advance(params: BalancingParams, turn: number, dt: number): number {
  if (params.speed > 0) return wrap(turn + (((params.speed * Math.PI) / 30) * dt) / SLOW_MOTION);
  const rest = restingTurn(params);
  if (rest === null) return turn;
  const left = wrap(rest - turn);
  return Math.abs(left) < 1e-3 ? wrap(rest) : wrap(turn + left * (1 - Math.exp(-dt / SWING)));
}

/** Rotor kendi başına yer değiştirecek mi? Değiştirmeyecekse çizim döngüsü durur. */
export const isMoving = (params: BalancingParams, turn: number): boolean => params.speed > 0 || advance(params, turn, 1) !== turn;

/** Hareket oynatılmazken çizilen konum: dönen ya da statik dengedeki rotor `turn` konumunda kalır, duran dengesiz rotorun ağır yanı alttadır. */
export const settled = (params: BalancingParams, turn: number): number => restingTurn(params) ?? turn;
