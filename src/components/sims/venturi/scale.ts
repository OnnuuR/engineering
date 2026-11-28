/**
 * Basınç grafiğinin düşey ölçeği.
 *
 * Sorun: boğaz daraldıkça dinamik basınç, girişteki toplam basıncın onlarca
 * katına çıkabilir. Sabit ölçekte sütunlar taşar ve oranlar yanlış görünür;
 * sürekli otomatik ölçekte ise kaydırıcıyı oynatırken hiçbir şeyi değişmeyen
 * giriş sütunu da kıpırdar ve kafa karıştırır.
 *
 * Çözüm: ölçek kademelidir (x1, x2, x4, ...). Eşik aşılınca grafik bir kademe
 * "uzaklaşır"; geri dönüş daha düşük bir eşikte olur (histerezis), böylece
 * eşik civarında gidip gelirken ölçek titremez. Her kademede oranlar doğrudur.
 */
export const MAX_ZOOM = 4096;

/** Grafiğin gösterdiği toplam aralık, toplam basıncın katı olarak (x1 kademesinde). */
const BASE_SPAN = 1.5;
/** Aralığın üstte boş bırakılan kesri (toplam basınç çizgisinin etiketi için). */
const TOP_MARGIN = 0.06;
/** Bir kademe yakınlaşmak için, alt kademenin sınırına bu oran kadar yaklaşılmalı. */
const ZOOM_IN_HYSTERESIS = 0.8;

export interface ChartScale {
  /** Grafiğin üst kenarındaki basınç [Pa] */
  top: number;
  /** Üst kenardan alt kenara basınç aralığı [Pa] */
  range: number;
}

/** Verilen kademede grafiğin sığdırabildiği en büyük dinamik basınç [Pa]. */
function capacity(total: number, zoom: number): number {
  return (1 - TOP_MARGIN) * BASE_SPAN * total * zoom;
}

/**
 * Gereken kademe. `current` verilirse histerezis uygulanır: uzaklaşma hemen,
 * yakınlaşma ancak değer alt kademeye rahatça sığınca olur.
 *
 * @param total toplam basınç p + ½ρv² [Pa], > 0
 * @param largestDynamic istasyonlardaki en büyük dinamik basınç [Pa]
 */
export function requiredZoom(total: number, largestDynamic: number, current = 1): number {
  if (!(total > 0) || !Number.isFinite(largestDynamic)) return 1;
  let zoom = 1;
  while (zoom < MAX_ZOOM && largestDynamic > capacity(total, zoom)) zoom *= 2;
  if (zoom >= current) return zoom;
  // Yakınlaşma: her kademe için, alt kademenin sınırının belirgin biçimde altına inilmiş olmalı.
  let candidate = current;
  while (candidate > zoom && largestDynamic < capacity(total, candidate / 2) * ZOOM_IN_HYSTERESIS) candidate /= 2;
  return candidate;
}

/** Toplam basınç çizgisi üst kenarın hemen altında kalacak şekilde, verilen aralıkla ölçek. */
export function scaleFromRange(total: number, range: number): ChartScale {
  return { top: total + TOP_MARGIN * range, range };
}

export function chartScale(total: number, zoom: number): ChartScale {
  return scaleFromRange(total, BASE_SPAN * total * zoom);
}

/** Basınç değerinin grafikteki konumu: 0 = üst kenar, 1 = alt kenar (sınırlanmamış). */
export function positionOf(pressure: number, scale: ChartScale): number {
  return (scale.top - pressure) / scale.range;
}
