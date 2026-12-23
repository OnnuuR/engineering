# Simülasyon notu: `casting` (kum kalıpta katılaşma ve besleyici)

Katılaşma: Chvorinov Kuralı ve Besleyici sayfasının simülasyonu (2026-12-23): altta levha, üstünde kısa boyunla bağlı silindir besleyici, yanında iki katılaşma süresinin çubukları.

**Neden yeni simülasyon.** `thermalwall` sürekli rejimde duran bir duvarı gösterir; zamanla ilerleyen bir katılaşma cephesi, kalan sıvı ve onun söndüğü yer hiçbir simülasyonda yoktu. `ironcarbon` katılaşan alaşımın fazlarını çizer, süresini ve yerini değil.

**Görüntü: son damla.** Katı kabuk her yüzeyden içeri yürür, turuncu sıvı küçülür; son sıvı nerede söndüyse orada koyu bir boşluk açılır. Besleyici küçükken boşluk levhadadır, yeterince büyüyünce besleyiciye geçer. Çubuklar aynı şeyi zamanda söyler: boşluk, uzun çubuğun bittiği yerdedir.

**Karar.** Fizik `src/lib/physics/casting.ts`, tanım `src/lib/sim/casting.sim.ts`, görünüm `src/components/sims/casting/`. Kontroller: geçen süre (0-12 dk, adım 0,1), besleyicinin çapı D (0-12 cm, adım 0,5; 0 besleyici yok demektir), levhanın kalınlığı t (2-5 cm, adım 0,5). Aralıkların sonu birbirine bağlıdır: 12 cm'lik besleyici, 5 cm'lik levhaya tam yeten çaptır ve 12 dk'da katılaşır.

**Model.** Levha 20 × 20 × t cm, besleyici boyu çapına eşit silindir; bütün yüzeyler soğur sayılır, boyun hesaba girmez.

- Katılaşma modülü M = V/A: levhada 20t/(40 + 4t), besleyicide D/6. Süre B·M², B = 3 dk/cm² (çelik ve kum kalıp için temsilî; sürelerin oranını etkilemez).
- Katı payı, geçen süre bölü katılaşma süresinin kareköküdür. Kabuk her yüzeyde aynı kalınlıktadır: levhada (20 − 2x)²(t − 2x) = (1 − f)·400t, silindirde (D − 2x)³ = (1 − f)·D³.
- Boşluğun yeri modül oranından çıkar: 1'in altında levha, 1,2 ve üstünde besleyici. Arada (22 tasarım) yer kesin sayılmaz: iki parçada da kesik çizgiyle çizilir, tablo "yeri kesin değil" yazar. Modüllerin tam eşit olduğu üç tasarım (2/5, 2,5/6 ve 5/10 cm) da bu aralıktadır.
- Tablo süreleri 0,1 dk'ya yuvarlar ve kaydırıcı da bu adımdadır: parça, sürenin yazılan değerine gelince bütünüyle katı sayılır (5,33 dk'lık besleyici 5,3'te).

**Çizimin temsilî yanları.** Boşluğun hangi parçada olduğu modeldendir, boyu ve biçimi temsilîdir. Boy, elipsoit sayılınca eksilen hacmin tamamını verir (besleyicisiz levhada 24 cm³). Yetersiz besleyici ise katılaşana kadar levhayı besler: 4 cm'lik levhada 8 cm'lik besleyici 5,3 dk'da katılaşır, o anda levhanın %93'ü katıdır ve beslenemeyen küçülme çizilen 48 cm³ değil 3,2 cm³'tür. Boy buna göre hesaplanmaz: sahne boşluğun nerede açıldığını anlatır, ne kadar büyük olduğunu değil. Önce katılaşan besleyicinin kendi içinde kalan boşluk da çizilmez. Lejant ve sayfanın varsayımları bunları söyler. Boyundaki sıvı yol, önce katılaşan parçayla birlikte kapanır; bu bir çizim kabulüdür, süreye etkisi yoktur.

**Ölçek.** Santimetre her durumda aynı pikseldir ve en yüksek döküme (5 cm levha, 1 cm boyun, 12 cm besleyici) göre seçilir: 390 px telefonda 16 px, 320 px telefonda 12,6 px. Küçük dökümlerde kumun üstü boş kalır; ölçek bunun için değişmez. 760 px'ten geniş tuvalde çubuklar kesitin yanına geçer.

**Renklerin anlamı.** Turuncu (`--c-dynamic`) sıvı metal, gri (`--c-loss`) katı metal, koyu dolgu çekme boşluğu; sarı (`--warn`) geçen süre. Boşluğun kenarı parçadaysa kırmızı (`--bad`), besleyicideyse beyazdır; yeri çizimin kendisi de söyler. Çubuklar aynı renklerle geçen süreyi katı, kalanı sıvı gösterir.

**Kilit.** Kapı iki ayrı parçayı sorar; bu yüzden kilitliyken boyun yoktur ve ikisi de bütünüyle sıvıdır. Kabuk, boşluk, çubuklar, yazılar ve "besleyici" adı çizilmez; tablo yalnızca kapının andığı hacimleri yazar.

**Bilinen sınırlar.** Besleme uzaklığı, besleyicinin hacim ölçütü (yeterince sıvısı var mı), boynun kendi modülü, metal kalıp ve grafitli dökme demirin genleşmesi modelde yoktur; ilk ikisi ile son ikisi sayfanın "Nerede bozulur?" bölümündedir. Eğri yüzeyde ısı kuma biraz daha kolay yayılır: gerçek silindir, kuralın verdiği süreden biraz erken katılaşır.
