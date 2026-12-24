import { describe, expect, it } from 'vitest';
import { isWithinTolerance } from '@/lib/format';
import { CONCEPTS, quantityOf, simOf } from './support/page';

/**
 * "Sıra sende" cevabının kabul payı, sık yapılan yanlış çözümü eler, doğru yoldan giderek yuvarlayanı elemez. Pay ikisini
 * ayıramıyorsa sorunun verisi değişir. `wrong`: yanlış yol ve vardığı sayı; `rounded`: doğru yolun kabaca yuvarlanmışı,
 * hesabı tam çıkan alanda cevabın kendisi. Satırlar sayfa adına göre sıralıdır.
 */
interface Row {
  page: string;
  field: string;
  wrong: Record<string, number>;
  rounded: number[];
}

const ROWS: Row[] = [
  {
    page: 'bode-diyagrami',
    field: 'inis',
    wrong: { 'ωₖ çözümlü örnekten alınır, 4,13 rad/s': 19.8, 'kareler ve kök atlanır, M = 1/11': 20.8 },
    rounded: [20, 20.1], // M = 0,10 ve M = 0,099
  },
  {
    page: 'buhar-sikistirmali-sogutma',
    field: 'qh',
    wrong: { "iş 0,75'e bölünmez, 1,25 ile çarpılır": 146.2, "100 kJ'ye h2s − h1 eklenir": 143.6 },
    rounded: [149, 150], // COP = 2,03 ve COP = 2
  },
  {
    page: 'carpisma',
    field: 'vuran',
    wrong: { 'kütle merkezine göre hızı yazılır, 0,2 × 35': 7, 'ayrılma hızı yazılır, 0,2 × 50': 10, 'momentum hız sanılır, 0,09 × 50': 4.5 },
    rounded: [8],
  },
  {
    page: 'carpisma',
    field: 'vurulan',
    wrong: { "ilk alandaki yanlış 7'ye 10 eklenir": 17, 'ayrılma hızı iki diske eşit bölünür, 15 + 5': 20, 'momentum hız sanılır, 0,21 × 50': 10.5 },
    rounded: [18],
  },
  {
    page: 'civata-on-yuku',
    field: 'cekme',
    wrong: { 'Φ = 1/7 alınır': 19.71, 'Φ = 1/5 alınır': 20.4 },
    rounded: [20, 20.04], // Φ = 0,17 ile 20,04
  },
  {
    page: 'civata-on-yuku',
    field: 'ayrilma',
    wrong: { 'bölünmez, ön yüke Φ kadarı eklenir': 21, 'Φ = 1/5 alınır': 22.5 },
    rounded: [21.7, 22], // 18/0,83 = 21,7
  },
  {
    page: 'demir-karbon-diyagrami',
    field: 'perlit',
    wrong: { '0,022 yalnız koldan çıkarılır': 76.1, '0,022 yalnız çizgiden çıkarılır': 81.3 },
    rounded: [78, 79], // 0,58/0,74 ve 0,58/0,738
  },
  {
    page: 'dislokasyon-ve-peklesme',
    field: 'dayanim',
    wrong: { 'aşılmaz engel bağıntısı yazılır, G·b/ℓ': 236, "σ₀ yerine yumuşak bakırın 36 MPa'sı eklenir": 252 },
    rounded: [237, 245], // türetimdeki r = 1,7·ℓ ile 237, çarpan 11 N/m alınınca 245
  },
  {
    page: 'dort-cubuk-mekanizmasi',
    field: 'toplam',
    wrong: { 'giriş ile biyel toplanır': 8, 'öbür ikisi toplanır': 12 },
    rounded: [9],
  },
  {
    page: 'dort-cubuk-mekanizmasi',
    field: 'aci',
    wrong: { 'üçgen dik sanılır, sin μ = 5/6': 56.4, '40° sınırı yazılır': 40, 'üçgen dik sanılır, tan μ = 5/6': 39.8 },
    rounded: [49.5, 49],
  },
  {
    page: 'egilme-gerilmesi-ve-tarafsiz-eksen',
    field: 'eksen',
    wrong: {
      'alanı ikiye bölen çizgi aranır': 25.7,
      'iki merkezin düz ortalaması alınır': 25,
      'yüksekliğin ortası yazılır': 30,
      'gövde 60 mm boyunca alınır, kesişen parça iki kez sayılır': 23.5,
    },
    rounded: [28, 27],
  },
  {
    page: 'egilme-gerilmesi-ve-tarafsiz-eksen',
    field: 'cekme',
    wrong: { 'eksen alanı ikiye bölen çizgidir, c = 34,3 mm': 16.1, 'c yüksekliğin yarısı alınır, 30 mm': 14.1, 'eksen düz ortalamadan alınır, c = 35 mm': 16.4 },
    rounded: [15, 15.5],
  },
  {
    page: 'egri-akim-cizgileri',
    field: 'dp',
    wrong: { 'yarıçapa jetin kalınlığı eklenir, 55 mm': 98.2, 'havanın yoğunluğu unutulur': 90 },
    // İkincisi türetimdeki logaritmalı bağıntıdan: pay bu yüzden daralmaz.
    rounded: [110, 102.9],
  },
  {
    page: 'egri-akim-cizgileri',
    field: 'f',
    wrong: { 'basınç farkı eğri yüzeyin alanıyla çarpılır': 216, 'yalnız gelen jete dik bileşen alınır': 193.7 },
    rounded: [210, 210.6],
  },
  {
    page: 'evolvent-disli',
    field: 'i',
    wrong: { 'oran eksen aralığıyla büyütülür': 2.54, '2 mm iki çarka yarımşar bölünür': 2.46, '2 mm büyük çarka yazılır': 2.56 },
    rounded: [2.5, 2.503],
  },
  {
    page: 'evolvent-disli',
    field: 'aci',
    wrong: { '2 mm büyük çarka yazılır, açı tek çarkla bulunur': 23.2, 'çözümlü örneğin açısı yazılır': 21.4, 'açı eksen aralığıyla büyütülür': 20.3 },
    rounded: [22.3, 22.8],
  },
  {
    page: 'hidrostatik-basinc',
    field: 'f',
    wrong: { 'derinlik yalnız borudaki 9 m sayılır': 132.4, 'gövde derinliğe eklenir, 11 m': 161.9 },
    rounded: [150],
  },
  {
    page: 'iletilebilirlik',
    field: 'gecen',
    wrong: { 'sönüm terimi kesrin altında unutulur': 0.343, 'aynı yanlış, iki ondalıkla': 0.34, "1,50'nin karesi alınmaz": 0.293 },
    rounded: [0.327, 0.33], // 1,8/5,5 = 0,327
  },
  {
    page: 'is-enerji-ilkesi',
    field: 'surat',
    wrong: { '10 m geliş süratiyle alınmış sayılır, 0,6 s': 47.3, 'yalnız giden enerjinin sürati yazılır, √(2μgx)': 39.1, 'süratin μ katı kalır sanılır': 36 },
    rounded: [45.2, 46.8],
  },
  {
    page: 'is-enerji-ilkesi',
    field: 'durma',
    wrong: { 'μ unutulur': 14.2, '½ unutulur': 47.2 },
    rounded: [23.1, 24],
  },
  {
    page: 'isil-direnc-devreleri',
    field: 'toplam',
    wrong: { 'dış film unutulur': 1.7, 'tuğla 26 cm sanılır': 1.68, 'iki filme de 8 yazılır': 1.82 },
    rounded: [1.73, 1.74], // iç film 0,12 ve 0,13
  },
  {
    page: 'isil-direnc-devreleri',
    field: 'aki',
    wrong: { 'dış film unutulur': 11.79, 'tuğla 26 cm sanılır': 11.91, 'iki filme de 8 yazılır': 10.98 },
    rounded: [11.4, 11.6], // U = 0,57 ve U = 0,58
  },
  {
    page: 'kavitasyon-ve-npsh',
    field: 'eldeki',
    wrong: { 'sınır 10 m sayılır, 10 − 3,5 − 1': 5.5, 'yük kaybı unutulur': 5.57, 'z + hL yerine gerekli NPSH düşülür': 6.07 },
    // Hava basıncını 100 kPa ya da g'yi 10 alan: soru ikisini de vermez, pay bu yüzden daralmaz.
    rounded: [4.43, 4.39],
  },
  {
    page: 'kavitasyon-ve-npsh',
    field: 'yukseklik',
    wrong: { 'eldeki NPSH yazılır': 4.57, 'sınır 10 m sayılır, 10 − 1 − 3': 6, "eldeki NPSH'den kayıp yeniden düşülür": 3.57 },
    rounded: [4.93, 4.89],
  },
  {
    page: 'kaynama-egrisi',
    field: 'yuzey',
    wrong: { 'çözümlü örneğin cevabı yazılır': 113, 'sıcaklık fazlası akıyla doğru orantılı sayılır': 117.2 },
    rounded: [114, 114.2], // ΔTe = 14 ve 14,2
  },
  {
    page: 'kutuplar-ve-sifirlar',
    field: 'sabit',
    wrong: { 'düşey yerin tersi alınır': 0.333, 'merkeze uzaklığın tersi alınır': 0.277, "s'li terimin katsayısının tersi alınır": 0.25 },
    rounded: [0.5],
  },
  {
    page: 'kutuplar-ve-sifirlar',
    field: 'periyot',
    wrong: { 'merkeze uzaklık kullanılır, 2π/√13': 1.74, "s'li terimin katsayısı kullanılır, 2π/4": 1.57 },
    rounded: [2.1, 2],
  },
  {
    page: 'merchant-dairesi',
    field: 'aci',
    wrong: { 'β = 0,50 radyan sanılır': 35.7, 'sin β = 0,50 sanılır': 35 },
    rounded: [36.5, 37], // β = 27° ile 36,5
  },
  {
    page: 'merchant-dairesi',
    field: 'kayma',
    wrong: { 'φ = 35,7° taşınır': 462.7, 'φ = 35° taşınır': 470.7 },
    rounded: [450, 458], // sin φ = 0,60 ve 0,59
  },
  {
    page: 'mohr-dairesi',
    field: 'r',
    wrong: { 'kayma da yarıya bölünür': 63.2, 'kayma unutulur': 60, 'fark yerine toplam alınır': 44.7 },
    rounded: [72, 70],
  },
  {
    page: 'mohr-dairesi',
    field: 's1',
    wrong: { 'kayma da yarıya bölünür, R = 63,2': 43.2, 'σy unutulur': 64.7, "C'de toplam yerine fark alınır": 132.1 },
    rounded: [52, 50],
  },
  {
    page: 'otto-ve-diesel-cevrimleri',
    field: 'rk',
    wrong: { 'T2 çözümlü örnekten alınır, 909 K': 2.314, 'sıkıştırma oranı 10 alınır': 2.58, 'ısı cv ile verilir': 2.94 },
    rounded: [2.37, 2.4], // 14^0,4 = 2,9 ile 2,37
  },
  {
    page: 'otto-ve-diesel-cevrimleri',
    field: 'eta',
    wrong: { 'T2 basınç oranının üssüyle bulunur': 55.1, 'ısı cv ile verilir': 54.8, 'T2 çözümlü örnekten alınır, 909 K': 59.9 },
    rounded: [56.7, 57], // rk = 2,4 ile 56,7
  },
  {
    page: 'perdovites',
    field: 'tasima',
    wrong: { 'taşımanın düşey bileşeni alınır, cos 10°': 1274, 'verilen cₗ yerine 2πα yazılır': 1332 },
    rounded: [1278, 1310], // sayfanın yazdığı 1,2 kPa ile 1278, cₗ = 1,07 ve 1220 Pa ile 1310
  },
  {
    page: 'pid-kontrol',
    field: 'e',
    wrong: { 'r hedefin kendisi sayılır': 30, 'paydadaki 1 unutulur': 33.3 },
    rounded: [25],
  },
  {
    page: 'pid-kontrol',
    field: 't',
    wrong: { 'r hedefin kendisi sayılır': 90, 'gösteri sonundaki sıcaklık yazılır': 100, 'paydadaki 1 unutulur': 86.7 },
    rounded: [95],
  },
  {
    page: 'rankine-cevrimi',
    field: 'x',
    wrong: { 'sf unutulur, s4/sg': 0.851, 'aynı yanlış, iki ondalıkla': 0.85, 'sf yalnız paydada unutulur': 0.772 },
    rounded: [0.839, 0.84],
  },
  {
    page: 'rankine-cevrimi',
    field: 'eta',
    wrong: { 'x4 = 0,851 taşınır': 35.1, 'h4 = x4·hg yazılır': 37 },
    rounded: [35.9, 36], // x4 = 0,84 ile 35,9
  },
  {
    page: 'rezonans-ve-faz',
    field: 'm',
    wrong: { "0,90'ın karesi alınmaz": 0.637, 'aynı yanlış, iki ondalıkla': 0.64, 'iki kare de alınmaz': 0.682 },
    rounded: [0.649, 0.65], // 1/1,54 = 0,649
  },
  {
    page: 'rezonans-ve-faz',
    field: 'phi',
    wrong: { "tanjanta 0,90'ın karesi yazılır": 147, 'kesrin yalnız altının karesi alınır': 150 },
    rounded: [144, 145], // 180 − 36 ve 180 − 35
  },
  {
    page: 'serbest-cisim-diyagrami',
    field: 't',
    wrong: { 'halat yalnız tabelanın ağırlığı kadar çeker': 240, 'moment alınmaz, kol için 120/0,6': 200, 'moment alınmaz, tabela için 240/0,6': 400 },
    rounded: [220],
  },
  {
    page: 'serbest-cisim-diyagrami',
    field: 'ax',
    wrong: { 'T yerine tabelanın ağırlığı alınır, 240 × 0,8': 192, 'moment alınmaz, 200 × 0,8': 160, 'moment alınmaz, 400 × 0,8': 320 },
    rounded: [176, 180],
  },
  {
    page: 'sinir-isi',
    field: 'p2',
    wrong: { 'çözümlü örneğin basıncı yazılır': 180, 'bitiş hacmi yerine hacim artışına bölünür': 300 },
    rounded: [200],
  },
  {
    page: 'sinir-isi',
    field: 'w',
    wrong: { 'orta hacimdeki basınç ΔV ile çarpılır': 60, 'uçların ortalama basıncı ΔV ile çarpılır': 80, 'P1·ΔV ln ile çarpılır': 131.8 },
    rounded: [66, 65.9],
  },
  {
    page: 'sonum-rejimleri',
    field: 'tasma',
    wrong: { '√(1 − ζ²) unutulur, 37,3': 37, 'kökü alınmaz, 34,7': 35 },
    rounded: [36, 36.6], // üs −0,9 ile 36,6
  },
  {
    page: 'takim-omru-taylor',
    field: 'parca',
    wrong: { 'değiştirme süresi ömrün içinde sayılır': 87.2, 'uç saatte bir kez değişir sanılır': 91.7 },
    rounded: [88, 89], // kesmeye saatin 0,88'i ve 0,89'u kalır
  },
  {
    page: 'venturi-etkisi',
    field: 'v1',
    wrong: { '1 − β⁴ bağıntısına alan oranı konur': 2.91, 'girişteki hız ihmal edilir': 2.905 },
    rounded: [2.995, 3], // 1 − (A₂/A₁)² = 0,94 ile 2,995
  },
  {
    page: 'venturi-etkisi',
    field: 'q',
    wrong: { '1 − β⁴ bağıntısına alan oranı konur': 14.55, 'girişteki hız ihmal edilir': 14.52 },
    rounded: [14.98, 15], // 1 − (A₂/A₁)² = 0,94 ile 14,98
  },
  {
    page: 'volan',
    field: 'alinan',
    wrong: { "motorun gücü 0,9 s'den bulunur": 2.67, 'motorun gücü kapıdaki 2 kW sanılır': 2.8 },
    rounded: [2.7],
  },
  {
    page: 'volan',
    field: 'son-hiz',
    wrong: { 'ilk alandaki yanlış 2,8 kJ ile hesaplanır': 136.3, '210 ortalama hız sayılır, motorun payı unutulur': 144.9, 'motorun payı unutulur': 129.4 },
    rounded: [139.7, 138.4],
  },
];

describe('"Sıra sende" kabul payı', () => {
  it.each(ROWS)('$page, $field: bilinen yanlış çözüm kabul edilmez, yuvarlayan elenmez', ({ page, field: id, wrong, rounded }) => {
    const concept = CONCEPTS.find((entry) => entry.id.endsWith(`/${page}`))!;
    const { given, fields } = concept.data.worked.faded;
    const field = fields.find((entry) => entry.id === id)!;
    const expected = simOf(concept).solve(given)[quantityOf(field)] as number;
    const accepted = (value: number) => isWithinTolerance(value, expected, field.tolerance);
    expect(Object.entries(wrong).filter(([, value]) => accepted(value)), `beklenen ${expected}`).toEqual([]);
    expect(rounded.filter((value) => !accepted(value)), `beklenen ${expected}`).toEqual([]);
  });
});
