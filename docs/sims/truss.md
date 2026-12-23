# Simülasyon notu: `truss` (kafes köprüde kesim yöntemi)

Kafes Sistemler: Kesim Yöntemi sayfasının simülasyonu (2026-12-23): dört gözlü köprü, bir düşey kesim, kesilen üç çubuk ve moment noktasına saplanan raptiye.

**Neden yeni simülasyon.** `beam` dolu kirişi keser ve iç kuvveti V ile M olarak verir; `freebody` tek bir kolu bağlarından ayırır. Çubuklardan kurulan, kesilince üç eksenel kuvvet bırakan ve moment noktasını öğrenciye seçtiren bir sahne yoktu.

**Görüntü.** Köprü kesilir, sağ parça uzaklaşır ve solar. Sol parçanın üç kesik ucundan üç ok çıkar. Aranmayan iki çubuğun kesiştiği yere bir raptiye saplanır: o iki ok soluklaşır, doğruları raptiyeden geçer, geriye tek belirgin ok ve tek bilinmeyenli bir denklem kalır. Çapraz aranırken raptiye yoktur; onun yerine çaprazın düşey bileşeni çizilir.

**Karar.** Fizik `src/lib/physics/truss.ts`, tanım `src/lib/sim/truss.sim.ts`, görünüm `src/components/sims/truss/`. Kontroller: kesilen çapraz (2-7, soldan), aranan çubuk (üst başlık, çapraz, alt başlık), yükün yeri (3, 6 ya da 9 m); 54 durum. Kesimin yeri metreyle değil çaprazın sırasıyla verilir: metre yazsaydı moment kolu sanılabilirdi, oysa kol raptiyenin yeridir. Uçtaki iki çapraz seçilemez, çünkü oradan geçen kesim üst başlığı kesmez.

**Model.** Göz 3 m, yükseklik 2 m, açıklık 12 m, yük 24 kN; çapraz 1,5-2-2,5 üçgenidir (sin θ = 0,8). Kuvvet, yöntemin kendisiyle bulunur: aranmayan iki doğrunun kesiştiği noktaya göre moment, paralelseler onlara dik denge. Birim testi 54 sonucu 9 düğümün 18 denge denkleminin birlikte çözümüyle karşılaştırır (`tests/unit/support/truss-joints.ts`); derleme testi de aynı çözümü kullanır. Model her durumda geçerlidir, uyarı yoktur. Sol parçadaki dış kuvvetlerin raptiyeye göre momenti her durumda saat yönündedir: tablo ile ekran okuyucu metni onu yönüyle, tuvaldeki denklem (saat yönünün tersi artı) eksiyle yazar.

**Yerleşim.** Üstte bütün köprü durur: moment kolları (raptiyeden sol tepkiye ve sol parçadaki yüke) orada ölçülür, aranan türdeki çubukların kalınlığı kuvvetleriyle orantılıdır. Altta kesimin iki yanı büyütülmüştür. Kesim çizgisi büyütmede hep aynı yerdedir, köprü altından kayar. Telefonda denklem alt başlığın altında, geniş ekranda büyütmenin yanındadır. Raptiye, sağ parça ayrılmış olsa da sol parçanın koordinatlarındadır; iki doğru orada kesişir.

**Ölçek.** Bir çerçevede bütün kuvvet oklarının kN başına boyu aynıdır ve durumla değişmez; birim, 22,5 kN'luk çapraz okunun yarım yüksekliğe sığmasından çıkar. 390 px telefonda 15 kN'luk çapraz oku 41 piksel, 36 kN'luk başlık oku 98 pikseldir; 320 px'te 31 ve 75. En küçük kuvvetin (4,5 kN) oku telefonda 12 pikseldir. Üstteki köprünün dış kuvvet okları kendi ölçeğindedir.

**Renklerin anlamı.** Turuncu (`--c-dynamic`) çekme, mavi (`--c-static`) basma, beyaz yük ve tepkiler, pembe (`--c-mark`) raptiye ile moment kolları, sarı (`--warn`) kesim. Kesimin sarısı ve sağ parçanın soluk çizilmesi kiriş sayfasındaki gibidir. İşaret renkten başka okun yönüyle ve "çekme", "basma" sözüyle de okunur.

**Hareket.** Durum adım adım değişir, çizim arayı 0,65-1,25 s'de kayarak kapatır. Kayarken çizilen kuvvetler ve yazılar o anda kesilen çubuklarındır; kesim tam düğümdeyken hemen sağındaki çubuklar sayılır. Hareket azaltılmışsa kayma yoktur. Sürekli hareket olmadığından duraklatma düğmesi de yoktur.

**Kilit.** Kapı çaprazların kuvvetini sorar: kapalıyken köprü bütündür; kesim, raptiye, renkli çubuklar, oklar ve denklem çizilmez, tabloda yalnızca sol tepki yazar.

**Bilinen sınırlar.** Tek yük, alt düğümlerde ve düşeydir; ağırlık, düğümler arasına gelen yük, dört çubuktan geçen kesim, burkulma ve köprünün eğilmesi modelde yoktur, sayfanın Derinleş bölümünde anlatılır. Yalnızca sol parça hesaplanır; sağ parçanın dengesi aynı sonucu verir.
