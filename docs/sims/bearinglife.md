# Simülasyon notu: `bearinglife` (rulman ömrü)

Rulman Ömrü: L₁₀ sayfasının simülasyonu (2026-12-23): 100 eş rulmanlık pano ve altında zaman cetveli.

**Neden yeni simülasyon.** `fatigue` tek bir parçanın ömrünü bir eğriden okur. Burada anlatılan, aynı koşuldaki eş parçaların farklı zamanlarda yorulması ve L₁₀'un tek bir parçanın değil, bir topluluğun ömrü olmasıdır; bir topluluğu gösteren hiçbir simülasyon yoktu.

**Karar.** Fizik `src/lib/physics/bearinglife.ts`, tanım `src/lib/sim/bearinglife.sim.ts`, görünüm `src/components/sims/bearinglife/`. Üç kontrol de birincildir: yük P (2-10 kN, adım 0,1), devir sayısı n (600-3000 d/dk, adım 120), geçen süre (0-30.000 saat, adım 500). Rulman sabittir: C = 30 kN, örnek değer. "Gelişmiş" bölümü ve uyarı yoktur; C/P bütün aralıkta 3 ile 15 arasındadır, yük C'nin yarısını hiç aşmaz. Yükün adımı 0,1'dir, çünkü gösterinin ara kareleri de adıma oturur; 0,5'lik adımda bayrak beş sıçrayışta gelirdi.

**Model.**

- L₁₀ = (C/P)³ milyon devir (bilyalı rulman); saat olarak 10⁶·L₁₀/(60·n).
- Sağlam kalması beklenen pay 0,9^((t/L₁₀)^1,5): Weibull dağılımı. L₁₀ anında yorulmuş pay eğim ne olursa olsun %10'dur. Öbür bütün sayılar eğime bağlıdır: L₁₀'un 8 katında eğim 1,5 ile 91, 10/9 ile 65 rulman. Sayfa bu yüzden 91'i yalnızca panoda gösterir, çekirdek metinde genel bir gerçek gibi yazmaz; eğim varsayımlarda yazar ve hakem notu taşır.
- Pano beklenen sayıyı en yakın tam sayıya yuvarlar; rastgele çekiliş yapmaz.
- Kaydırıcı, ömrün ortasında yapılan bir değişiklik değildir: pano, baştan beri o yükte ve o hızda çalışmış 100 rulmanı gösterir. Yük gerçekten 20.000. saatte artsaydı o anda yeni rulman yorulmazdı. Bunu "Geçen süre" kontrolünün ipucu söyler.
- Denetim değerleri: 2,5 kN ve 1440 d/dk'da 1728 milyon devir, 20.000 saat; 5 kN'da 216 milyon devir, 2500 saat; 2,5 kN ve 2880 d/dk'da yine 1728 milyon devir, 10.000 saat. 20.000 saat sonunda sırayla 10, 91 ve 26 rulman yorulmuştur. Saat olarak ömür bütün aralıkta 150 ile 93.750 arasındadır.

**Çizim.**

- Telefonda 10 × 10, geniş ekranda 20 × 5 rulman. Çalışan rulman mavi bilezikler (`--c-static`) ve dolanan beyaz bilyelerdir; yorulanın bilyeleri kalkar, bilezikleri söner, üstüne kırmızı çarpı (`--bad`) gelir. Fark renkten bağımsız da okunur.
- Yorulma sırası tohumu sabit, karışık bir dizidir: aynı durum hep aynı kareyi verir, yük geri alınınca aynı rulmanlar yeniden döner. Tohum, açılıştaki 10 çarpı iki düzende de dağınık görünsün diye seçildi.
- Cetvelin ölçeği sabittir. Pembe bayrak (`--c-mark`) L₁₀ ömrü, beyaz çubuk (`--text`) geçen süre, ucundaki üçgen imleçtir. L₁₀ 30.000 saati aşınca bayrağın yerini sağ uçtan dışarı bakan ok alır, değer yazılı kalır.
- Ana etki (yük 2,5'ten 5 kN'a): bayrak 390 px'lik telefonda 181, 320 px'likte 140 px sola gider, panoda 81 rulman daha söner.
- Dönüş gerçeğin 48'de biri hızla, devir sayısıyla orantılıdır (1440 d/dk'da iki saniyede bir tur); bilyeler iç bileziğin yaklaşık 0,4 katı hızla dolanır. Hareket azaltılmışsa kare durağandır.
- Kilitliyken pano sağlam görünür; çarpı, bayrak, imleç ve sayı çizilmez, tablo "—" yazar.

**Bilinen sınırlar.** Yalnızca yuvarlanma yorulması hesaplanır: kir, su, yetersiz yağ, eğri montaj ve değişen yük modelde yoktur, Derinleş'te anılır. Eşdeğer yük, makaralı rulmanın 10/3'lük üssü ve başka güvenilirlikler de yalnızca Derinleş'tedir. Yeni standartların yorulma sınırı yükü ve yağlama katsayısı hesaba katılmaz. Yorulan rulman panoda durur; gerçekte önce sesi ve titreşimi artar, bir süre daha döner.
