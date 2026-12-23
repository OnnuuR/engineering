# Simülasyon notu: `beam` (kirişte kesme kuvveti ve eğilme momenti)

Kesme Kuvveti ve Eğilme Momenti Diyagramları sayfasının simülasyonu (2026-12-23): basit mesnetli kiriş, altında V ve M diyagramları, üçünü birden kesen tek çizgi.

**Neden yeni simülasyon.** `freebody` bir cismin dışındaki kuvvetleri gösterir; cismin içini kesip her kesitteki iç kuvveti veren, bunu boy boyunca çizen bir simülasyon yoktu. `buckling` kolonun yalnızca burkulma biçimini çizer.

**Görüntü.** Kesim boya rulosu gibi sağa yürür ve V'nin altını boyar; alttaki kalem boyanan alan kadar yükselir. Boya sıfırın altında renk değiştirir, M eğrisi aynı yerde aynı renge döner. Kesim oraya varınca noktalı bir çizgi V'nin sıfırını M'nin tepesine bağlar. Kalemden çıkan ok, kesimin hemen sağındaki V'yi eğim olarak gösterir.

**Karar.** Fizik `src/lib/physics/beam.ts`, tanım `src/lib/sim/beam.sim.ts`, görünüm `src/components/sims/beam/`. Kontroller: kesimin yeri x (0-6 m, adım 0,1), yük (yayılı, tekil, ikisi), tekil yükün yeri a (1-5 m, adım 0,5). Yalnızca yayılı yük varken a etkisizdir; kontroller bileşeni ortak olduğundan görünüm kaydırıcıyı kendi stiliyle gizler (`boiling`de olduğu gibi).

**Model.** Boy 6 m, tekil yük 12 kN, yayılı yük 2 kN/m: iki yükün toplamı eşittir, bu yüzden "aynı yük ortada toplanınca moment iki katıdır" doğrudan okunur (18 ve 9 kN·m). Alan, M'den ayrı bir yoldan (V'nin doğrusal parçalarının yamuk alanı) hesaplanır; tablo ikisini alt alta yazar, birim testi çizilen boyanın alanını kalemin yüksekliğiyle karşılaştırır.

**Aralıkların gerekçesi.** a'nın 1 ve 5 m olduğu iki uçta V tekil yükün altında işaret değiştirmez, tepe yayılı yükün altına kayar (2 ve 4 m, 16 kN·m). İkinci görev buna dayanır; 1,5 ve 4,5 m'de tepe hâlâ yükün altındadır.

**Tekil yükün altı.** V orada iki değerlidir: tablo ve tuval "8,0 → −4,0 kN" yazar, rulo iki değeri birden kaplar. Kesimin yüzündeki V oku yükün hemen solundaki değeri çizer; yük bu yüzden sağ parçada sayılır ve soluktur. Sol parçada belirgin çizilen kuvvetler böylece her kesimde dengededir; yalnızca 2 pikselden kısa V oku (0,8 kN'dan azı) çizilmez.

**İşaret kuralı.** V, kesimin sol parçasının yüzünde aşağı doğruysa; M, kirişin altını çekiyorsa artıdır. Artı M yukarı çizilir ki V eğim olarak okunsun. İnşaat kaynakları artı momenti çoğunlukla aşağı, çekilen yana çizer; bu, hakem notudur ve sayfanın varsayımlarında yazar.

**Ölçek.** V ve M bantlarında 1 kN ile 1 kN·m aynı sayıda pikseldir ve 19 yük durumunun en büyüklerine göre sabittir (16 kN, 27 kN·m). Kuvvet okları (yükler, tepkiler, yüzdeki V) tek ölçektedir: kN başına 2,5 piksel; 2 kN'luk ok bu yüzden çok kısadır. Yayılı yükün okları ve M yayı ölçekli değildir. 390 px telefonda gösteri M'nin tepesini 40 pikselden çok yükseltir ve kirişin 268 pikselini boyar.

**Renklerin anlamı.** Turuncu (`--c-dynamic`) yükler, mavi (`--c-static`) mesnet tepkileri ve V'nin artı bölümü (V, sol tepkiyle başlar), pembe (`--c-mark`) V'nin eksi bölümü, sarı (`--warn`) kesim, beyaz M'nin kalemi. Kirişin ve kesimin rengi Serbest Cisim Diyagramı sayfasındakilerdir. Renkten bağımsız işaretler: boyanan parçaların içinde "+" ve "−", sıfırın üstü ve altı.

**Kilit.** Kapı kapalıyken kesim, boya, M bandı, kalem ve M'yi söyleyen üç tablo satırı yoktur; V çizgisi, yükler ve tepkiler durur, çünkü kapı V'nin sıfır olduğu kesiti sorar.

**Bilinen sınırlar.** Konsol ve ankastre uç, kuvvet çifti, birden çok tekil yük ve kirişin eğilmesi modelde yoktur. Sahne durağandır; yalnızca gösteri sırasında kesim kendiliğinden yürür ve kaydırıcı adımlarına oturur.
