# Simülasyon notu: `manometer` (U borulu manometre)

Manometreler sayfasının simülasyonu (2026-12-24): sol kolu bir gaz tankına bağlı, sağ kolu havaya açık U boru. Öğrenci gazın basıncını, manometre sıvısını ve açık kolun eğimini seçer; borunun içinde yürüyen bir dalgıç bulunduğu yerin basıncını okur.

**Neden yeni simülasyon.** `hydrostatic` tek bir deponun tabanındaki kuvveti, `venturi` hazır bir farkı gösteren ibreyi anlatır. İki kolda aynı düzeyi karşılaştırmak, iki sıvıyı aynı basınçla sınamak ve kolu yatırmak hiçbirinde yoktu.

**Karar.** Fizik `src/lib/physics/manometer.ts`, tanım `src/lib/sim/manometer.sim.ts`, görünüm `src/components/sims/manometer/`. Üç kontrol de birincildir: gazın gösterge basıncı p (−3 ile 3 kPa, adım 0,1), sıvı (su 1000, manometre yağı 800, cıva 13.600 kg/m³) ve açık kolun yatayla açısı θ (10-90°, adım 5); 3111 durum. Sabitler kontrolün ipucunda, tablonun altında ve varsayımlarda yazar: kollar 400 mm ve eş kesitli, dik kolda her birinde 200 mm sıvı, dirsek 45 mm derin.

**Model.** Yüzeylerin düşey farkı h = Δp/(ρ_m·g)'dir. Sıvının miktarı sabit olduğundan soldaki yüzeyin indiği kadar sağdaki kendi kolu boyunca ilerler: y_sol = (400·sin θ − h)/(1 + sin θ), h burada işaretlidir. Birim testi yüzeylerin yerini formülsüz de bulur: tanktan açık yüzeye milimetre milimetre yürür, orada sıfır çıkan yeri arar. Gazın sütunu ve yüzey gerilimi yoktur.

| Durum | Koşul | Çizim ve tablo |
| --- | --- | --- |
| Okunur | öbür durumlar | çizgi, h, yatık kolda L |
| Soldaki yüzey açık kolun ağzından yukarıda | p < 0 ve y_sol > 400·sin θ | h var, L "—": fark kol boyunca ölçülemez |
| Taşıyor | h > 400·sin θ | gaz dirseği aşar, sıvı damlar; p dışında her değer "—" |

Taşma bir hata değil, eğik kolun bedelidir: aynı boydaki kol yattıkça daha küçük basınç ölçer. Sayfa bunu "Nerede bozulur?" bölümünde sayıyla söyler.

**Yürüyüşün hesabı.** Tablonun ilk dört satırı sayfanın kuralıdır: gazın basıncı, dibe inerken eklenen, yüzeye çıkarken çıkan, açık yüzeyde sıfır. Basıncın adımı 0,1 kPa olduğundan ekrandaki yuvarlanmış sayılar da her durumda sıfırda kapanır (birim testi).

**Çizim.**

- Ölçek sabittir ve hiçbir kontrolle değişmez. Telefonda onu 10°'ye yatan kolun boyu belirler: 390 px'te 0,52, 320 px'te 0,37, 1280 px'te 0,75 px/mm. Gösterinin sonunda iki yüzeyin arası sırasıyla 105, 76 ve 154 pikseldir.
- Borunun kalınlığı ve dalgıç ölçekli değildir. Yüzey, eğik kolda ve dirsekte borunun eksenine dik çizilir, düzeyi eksendeki nokta söyler; öğrenci bunu tablonun altındaki notta okur. Yatay kesilseydi, boru olduğundan kalın çizildiği için, yatık kolun ağzından taşardı: 390 px'te, 10°'de iki yüzey eşitken kolun 341. milimetresindeki yüzey alt çeperde 440. milimetreye uzanırdı; kol 400 mm'dir.
- Yatay çizgi alçak yüzeyin düzeyinde, bir dalgıçtan öbürüne uzanır. Açık kolun dışına çıkmaz: orada aynı düzeyde havanın basıncı vardır. h çubuğunun dibine sağdaki dalgıçtan ince, kesikli bir hiza çizgisi uzanır. Sağdaki yüzey yukarıdayken L, h ve bu çizgi bir dik üçgen kurar; soldaki yukarıdayken h yatık kolda iki kolun arasına, dik kolda sağa geçer.
- Yazılar gösterdikleri şeyin yanındaki en yakın boş yere konur (`labels.ts`). Basınçlar, h ve yatık kolda okunabilen L her durumda yazılır; 12 pikselden kısa L'nin yalnızca oku çizilmez. "hava" ve açık yüzeyin sıfırı sığmazsa düşer; θ'nın yayı ile yazısı ya birlikte çizilir ya birlikte düşer.

**Dalgıç.** Tanktan başlar, gazın içinden iner, dipten geçer, sağ kolda çıkar ve açık yüzeyde durur; çizginin iki ucunda bekler. Basıncı göğsündeki pembe noktanın yerinde okur, sayı telefonda üstteki, geniş ekranda soldaki göstergededir. Çizginin iki ucunda soluk birer eş bekler. Hareket azaltılmışsa yürüyen dalgıç yoktur: iki eş tam görünür, gösterge ortak basıncı yazar.

**Renklerin anlamı.** Mavi (`--c-static`) su, sarı ve gri yalnızca bu görünümün yağı ile cıvası. Uçuk mavi (`--c-static-pale`) basınç yazıları ve yatay çizgi, yeşil (`--c-elevation`) h, turuncu (`--c-dynamic`) L, sarı (`--warn`) taşma.

**Kilit.** Kapının cevabı gazın basıncının havanınkine göre yönüdür. Kapı kapalıyken yalnızca düzenek çizilir (iki yüzey aynı düzeyde); basınçlar, çizgi, ölçüler, dalgıçlar ve gösterge yoktur, tablo "—" yazar.

**Not ile fark.** Sayfa notu her basınçta 10-90° arası eğim istiyordu; 400 mm'lik kolda bu mümkün değildir (10°'de su 0,6 kPa'ya kadar ölçülür). Aralık kesilmedi, taşma ayrı bir durum oldu. İkinci görev önerisi (iki sıvıyla 150 mm'nin iki yanı) sıvı değişmeden de tamamlanıyordu; yerine soldaki yüzeyi yukarı çıkarma görevi geldi.

**Bilinen sınırlar.** Yüzeylerin üstünde yalnızca gaz vardır; üstte su varken yapılan hesap (ρ_m − ρ) metinde ve çözümlü örnekte kalır. Kolların çapı değiştirilemez; çapın farka girmediği metinde ve quizde sorulur. Sıvı yeni düzeyine salınmadan, bir anda gelir.
