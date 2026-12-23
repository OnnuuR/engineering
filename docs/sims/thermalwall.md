# Isıl direnç simülasyonu (`thermalwall`)

Kullanan sayfa: Isıl Direnç Devreleri. Var olan simülasyonların hiçbirinde sıcaklık, ısı akısı ya da seri direnç yoktur; bu yüzden yeni bir model ve görünüm gerekti.

## Kapsam ve model

Dört seri direnç: iç film (1/h), tuğla (L/k), yalıtım (L/k), dış film (1/h). Birim alan için q = (T_iç − T_dış)/ΣR; arayüz sıcaklıkları içeriden dışarıya T − q·R ile bulunur (`src/lib/physics/thermalwall.ts`). Birim testi aynı sıcaklıkları düğümlerdeki akı dengesinden, toplam direnci kullanmadan yinelemeyle yeniden bulur.

Varsayımlar: sürekli rejim, tek boyut, sabit k, ışınım film katsayısının içinde. Isıl köprü, temas direnci ve silindirik katman yalnızca sayfanın "Nerede bozulur?" bölümünde anlatılır.

| Büyüklük | Değer |
| --- | --- |
| İç sıcaklık | 20 °C (sabit) |
| İç film, tuğla, yalıtım | 8 W/(m²·K), 0,7 W/(m·K), 0,035 W/(m·K) (sabit) |
| Tuğla kalınlığı | 10-40 cm, adım 1 |
| Yalıtım kalınlığı | 0-5 cm, adım 0,5 |
| Dış sıcaklık | −15 ile 10 °C, adım 1 |
| Dış film ("Gelişmiş") | 10-40 W/(m²·K), adım 5 |

Sabitler tipik, yuvarlatılmış değerlerdir; hakem notu sayfanın ön bilgisindedir. Yalıtım 5 cm'de kesilir: 10 cm'de en uzun zincir 3,65 m²·K/W olurdu ve sabit ölçekte yalıtımsız duvarın zinciri telefonda 37 px'e inerdi (5 cm'lik aralıkta 60 px). Dış sıcaklık iç sıcaklığın hep altındadır; akı işaret değiştirmez, model her durumda geçerlidir.

## Çizim

Üstte duvar kesiti: yatayda gerçek kalınlık, düşeyde sıcaklık. Altta direnç zinciri: yatayda direnç. Aynı katman iki yerde aynı renktedir; ince yalıtımın zincirdeki uzun parçası sayfanın fikridir. Bütün ölçekler sabittir.

- Pembe: sıcaklık çizgisi ve sıcaklık yazıları.
- Turuncu: ısı akısı; okun kalınlığı q ile orantılıdır, en büyük akıda 34 px.
- Gri: tuğla. Yeşil: yalıtım. Mavi: yüzey filmleri.

Kapı kilitliyken sıcaklık çizgisi, ok, zincir ve bütün okumalar gizlidir.

## Bilinen sınırlar

- Filmlerin kesitteki genişliği temsilîdir; açıklama satırı bunu söyler. Zincirdeki uzunlukları gerçektir.
- En küçük akıda (kalın, yalıtımlı duvar, 10 °C) ok 1-2 px kalınlığa iner; başı değişmez.
- 390 px'te tuğlayı iki katına çıkarmak zinciri 38 px uzatır (1,6 katı). Bu, 40 px ölçütünün altındadır; oran farkı ölçütüyle kabul edildi.
