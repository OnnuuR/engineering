# Simülasyon notu: `mobility` (serbestlik derecesi)

Serbestlik Derecesi: Grübler sayfasının simülasyonu (2026-12-23): gövdeyle birlikte kapalı bir çubuk halkası, isteğe bağlı bir ara çubuk, biyelin ortasında bir kalem ve altında sayım satırı.

**Neden yeni simülasyon.** `fourbar` tek bir zincirin boylarını değiştirir; çubuk sayısı ve serbestliği hep aynıdır (F = 1). Buradaki konu çubuk ve mafsal sayısıdır: zincir kilitlenir, tek ya da iki motorla yürür. Dört çubuğun boyları (3, 6, 5, 7 cm) ve konumu `physics/fourbar.ts` içinden gelir.

**Karar.** Fizik `src/lib/physics/mobility.ts`, tanım `src/lib/sim/mobility.sim.ts`, görünüm `src/components/sims/mobility/`. Kontroller: halkadaki çubuk (3-5, gövde dahil), ara çubuk, eşit ve paralel kollar. Son anahtar açılınca halka dörde döner; halka değişince kapanır (`normalize`). Ulaşılan sekiz zincir vardır.

**İki ayrı hesap.** Sayım (`countOf`) yalnızca uzuv ve mafsal sayısını bilir: n = halka + ara çubuk, j = halka + 2 × ara çubuk, F = 3(n − 1) − 2j. İz (`traceOf`) zincirin gerçek konumlarından çıkar. `actualMobility` genel boylarda sayımdır (eksi sayımda 0), eşit ve paralel kollarda 1'dir; birim testi onu her zincirde mafsal kısıtlarının türev matrisinin rankından bulur. İkisi yalnızca eşit ve paralel kollara ara çubuk takılınca ayrılır (`special`): sayım 0, gerçek 1.

**Boylar.** Beşinci çubuk (3 cm) biyel ile çıkış arasına girer; üçlü halkada biyel gövdeye bağlanır. Ara çubuk 6,4 cm'dir, girişte gövde mafsalından 1, öbür kolda 4 cm uzağa takılır. Dört çubuğa giriş 99°'deyken oturur ve onu orada kilitler (aynı kuruluşta öbür yeri 350°'dir, çizim onu kullanmaz); beşliyle birlikte 1-6,4-4-7 cm'lik ikinci bir dört çubuk kurar ve giriş tam döner. Üçgende 2,98 cm, eşit ve paralel kollarda 7 cm'dir (iki kolda da 1,5 cm).

**Leke.** Kalemin iki motorla gidebildiği bölge kapalı biçimde sınanır (`penMargin`): girişin ucu gövde mafsalından ve kalemden 3'er cm uzakta olmalı, biyelin öbür ucu çıkış mafsalından 2-8 cm uzakta kalmalıdır. Çevresi 0,1 cm'lik ağda izlenir, kesim noktaları ikiye bölerek bulunur: zincir tam uzandığında sınır değeri çok dik değişir ve doğrusal ara değer orada görünür bir diş bırakıyordu. Alan 59,5 cm²'dir; çizgiler 14,8, 15,4 ve 18,8 cm'dir. İzler bir kez hesaplanıp saklanır; en pahalısı olan leke, gösteri ona varmadan, öğrenci soruyu okurken boşta hazırlanır.

**İki motorun hareketi örnektir.** Girişin ve biyelin açıları bağımsız iki salınımdır; beşinci çubuk ile çıkış hiçbir anda düz dizilmediği için zincir sıçramadan bölgenin iki yarısını da gezer, ama her noktasına uğramaz. Leke gidilen yolu değil, gidilebilen yerlerin tümünü gösterir. Tek motorda giriş sabit hızla döner (6 s'de bir tur).

**Duran kare.** Tek motorlu zincirler ara çubuğun oturduğu açıda durur: çubuk takılıp çıkınca kare yerinde kalır. Tek motorlu iki zincir arasında girişin açısı korunur; öbür değişmelerde hareket duran kareden başlar, o anda hareket sürüyorsa çizim oraya atlar (`motion.ts`).

**Çizim.** İki ölçek de sabittir: mekanizmanınki bütün zincirlerin gezdiği alandan (13 x 13,15 cm), sayımınki en kalabalık durumdan (15 boncuk) gelir. Açılıştaki dört çubuğun üstünde bu yüzden boşluk kalır. Her hareketli çubuk üç boncuk getirir, her mafsal sıradaki ikisini siler; hangi boncuğun silindiğinin fiziksel anlamı yoktur, bu yüzden boncuklar renksizdir ve çubuğun rengi üstlerindeki şeritte durur. Kalan her boncuğun altında bir motor vardır. Sayım eksiyse son mafsal boş bir yeri siler (kırmızı). Mekanizmadaki motorlar gerçek serbestlik kadardır: `special` durumunda mekanizmada bir motor varken sayımda hiç motor kalmaz.

**Telefonda ana etki.** 390 px'te (çizim 332 px, 24,5 px/cm) çizgi 130 x 106 px, leke 179 x 257 px; 320 px'te 102 x 82 ve 140 x 201 px.

**Renklerin anlamı.** Dört Çubuk sayfasındaki gibi mavi giriş, turuncu biyel, yeşil çıkış, gri gövde. Sarı (`--warn`) sonradan eklenen çubuk: beşinci çubuk ve ara çubuk. Pembe (`--c-mark`) kalem ve izi. Beyaz halka mafsal, beyaz daire içindeki M motor. Kilitliyken iz, motor ve sayım çizilmez.

**Bilinen sınırlar.** Çubuklar çizimde birbirinin üstünden geçer; çarpışma, kütle, sürtünme ve mafsal boşluğu yoktur. Paralelkenar düz dizildiği anda (0° ve 180°) iki yoldan birine sapabilir; çizim paralel kalan yolu gösterir. Halka altı ve daha çok çubuk taşıyamaz: `solve` onları sayar ("Sıra sende" böyle hesaplanır), izini söylemez. Kızak ve kayan yüzey (kam) çizilmez, sayfada anlatılır.

**Kapının figürü yok.** İki ekleme yan yana bir figürle de sorulabilirdi; kapı figürlerinin kaydı ortak bir dosyadır ve yeni sayfa yalnızca yeni dosya ekler. Bu yüzden soru iki eklemeyi adıyla anlatır (halkaya giren, iki kolu bağlayan), A ve B harfleri kullanılmaz.
