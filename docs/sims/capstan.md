# Halat babası simülasyonu (`capstan`)

Kullanan sayfa: Sürtünme: Kayış, Kama, Vida.

## Neden yeni simülasyon

Serbest cisim diyagramının (`freebody`) ve levhanın (`couple`) sahnesinde sürtünme yoktur. Bu sayfanın fikri, sarım açısı büyüdükçe çekmenin üstel büyümesidir: sarılan bir halat, onu çeken bir el ve büyüyen bir yük ister. Kama ve vida simülasyona girmez; çekirdekte bir paragraf, Derinleş'te çözümlü örnek ve kartlarla anlatılır.

## Kapsam ve model

- Rıhtımdaki babaya sarılı halat. El boştaki ucu hep 100 N ile çeker (T₁). Öbür uç, serbest dönen bir makaradan aşağı döner ve yükü asılı tutar. Büyüklükler kaymanın eşiğini verir: T₂, halat kaymadan asılabilecek en büyük ağırlıktır.
- `T₂ = T₁·e^(μβ)`, `β = 2π·tur`; bir turun çarpanı `e^(2πμ)`, değen boy `β·D/2`, kütle karşılığı `T₂/9,81`. μ = 0,3 iken bir tur 659 N, iki tur 4338 N, üç tur 28 568 N; yarım tur 2,57 kat.
- Birim testi aynı yükü ikinci bir yoldan bulur: `dT = μ·T·dβ` dilimleri toplanır, üstel işlev kullanılmaz.
- Aralıklar: tur 0,5-3 (0,5 adım), μ 0,10-0,40 (0,05 adım), çap 20, 40, 60 cm: 126 durum. Oran 1,37 ile 1881, yük 137 N ile 188 kN arasındadır.
- Model her durumda geçerlidir; uyarı yoktur.

## Çizim ve renkler

- Baba yandan ve biraz yukarıdan görülür (derinlik 0,3 kat yassı). Sarımlar gerçekte olduğu gibi yan yanadır; bir turun çizimdeki boyu sabittir. Tam turda el yükün karşı yanında, yarım turda yükle aynı yandadır ve babanın arkasından çeker: halatın dönüş açısı neyse odur. Tur değişince el babanın çevresini dolanır.
- Halatın kalınlığı çekmenin logaritmasıyla doğrusal artar (telefonda 100 N'da 3, ızgaranın en büyük yükünde 14 px): eşit çarpan, eşit kalınlaşma. Ölçek durumla değişmez.
- Yüke giden halat babanın ön yüzünden çıkar ve ön yüz bütün çaplarda aynı yerdedir. Çap değişince yalnızca baba genişler; sarımların yüksekliği, kalınlığı, el ve yük kıpırdamaz.
- Her sarımın yanında çekmeyi kaç katına çıkardığı yazar (yarım kalan turda yarım turunki). Geniş çizimde, sığıyorsa, sarımların arasında halatın oradaki çekmesi de yazar.
- Yükün resmi kütleye en yakın gündelik şeydir: bavul, insan, piyano, at, otomobil, kamyonet, kamyon (`things.ts`). Resimler ölçekli değildir; büyüklüğü sayı söyler.
- Turuncu: halat ve çekmeler (derste kuvvetlerin rengi). Açık gri: yük. Beyaz: turların çarpanı.
- Telefonda gösteri bir sarım ekler (33 px), yük tarafındaki halatı 5,8'den 8,5 piksele, yük resminin enini 26'dan 74 piksele çıkarır; 320 px'te 31 px, 4,5'ten 6,7'ye ve 21'den 58'e.
- Kapı kilitliyken açılış durumu çizilir: bir turun yükü sorunun kendisinde yazdığı için görünür. Çarpanlar, oran ve sürtünme çizilmez, tabloda "—" yazar.
- Sürekli hareket yoktur, duraklatma düğmesi de yoktur. Sürükleme tutamacı yoktur; her kontrol kaydırıcıdadır.

## Bilinen sınırlar

- Model halatın kopacağı çekmeyi, bükülme sertliğini ve kayarken ısınmasını bilmez; sayfa bunları "Nerede bozulur?" içinde söyler.
- Şeylerin kütleleri kabaca yuvarlaktır (kamyonet 3 ton, at 450 kg dolayında); hakem notu vardır.
- Tabloda ve çizimde yalnızca kaymanın eşiği vardır. Eşiğin altındaki denge (tutma aralığı) metinde anlatılır, simülasyonda ayarlanmaz.
