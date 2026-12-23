# Simülasyon notu: `springback` (sac bükmede geri yaylanma)

Geri Yaylanma sayfasının simülasyonu (2026-12-23): aynı kalıpta bükülen üç sac, yük kalkınca arkadaki iletkide üç ayrı açıya döner.

**Neden yeni simülasyon.** `tensile` akmış bir çubuğun elastik payını tek eksende gösterir; `flexure` kesitteki elastik dağılışı çizer, akma ve kalıcı şekil değiştirme yoktur. Bükme yarıçapı, kalıbın açısı ve kalıptan çıkan sacın açısı hiçbirinde yoktu.

**Görüntü: tek kalıp, üç açı.** Yük dururken üç sac kalıpta aynı çizgidedir; çizgi üç renge sırayla bölünür. Yük kalkınca kollar ayrılır, kalıbın açısı kesik çizgi olarak yerinde kalır. Sac aşağı bükülür: kollar yukarı doğru yaylanır, açılma ağırlıkla (yumuşak metalin sarkmasıyla) karıştırılamaz.

**Karar.** Fizik `src/lib/physics/springback.ts`, tanım `src/lib/sim/springback.sim.ts`, görünüm `src/components/sims/springback/`. Kontroller: yükün bırakılan payı (0-100, adım 1; adı ve anlamı çekme deneyindekiyle aynı), kalıbın bükme yarıçapı Rₖ (10-40 mm, adım 2), kalıbın bükme açısı θₖ (80-120°, adım 1). Açı aralığının üst ucu 40 mm yarıçapta alüminyumu 90°'ye getiren kalıba (118,1°) yer bırakır.

**Model.** Dar şerit, saf eğilme, akınca gerilmesi artmayan metal; kalınlık t = 2 mm.

- x = (σ_akma/E)·(Rₖ/t); geriye kalan bölüm θₛ/θₖ = Rₖ/Rₛ = 1 − 3x + 4x³. Yarıçap kalınlığın ortasındadır, o çizginin boyu değişmez.
- Aynı pay, eğilme momenti kalınlık boyunca toplanıp M/(E·I) ile ikinci yoldan doğrulanır (`tests/unit/springback.test.ts`). x = 0,5'te akma yoktur, sac düzleşir.
- Yük bırakılırken eğrilik momentle birlikte doğrusal azalır; açı da bırakılan payla doğrusaldır.
- Malzemeler `tensile.ts` içindekilerdir. σ_akma/E: çelik %0,14, yüksek dayanımlı çelik %0,28, alüminyum %0,40.
- Aralıkta x en çok 0,08, dış yüzün uzaması en çok %10'dur. Bu yüzden uyarı ve geçerlilik bildirimi yoktur; çatlama hesaplanmaz.

| Kalıp | Çelik | Yüksek dayanımlı çelik | Alüminyum |
| --- | --- | --- | --- |
| 30 mm, 90° | 84,3° | 78,7° | 73,9° |
| 10 mm, 90° | 88,1° | 86,2° | 84,6° |
| 40 mm, 90° | 82,4° | 74,9° | 68,6° |
| 30 mm, 90° bükülü kalması için | 96,0° | 102,9° | 109,6° |

**Pekleşme.** Çekme deneyinin eğrileriyle toplanan moment geri yaylanmayı 1,2-1,8 katına çıkarır (en çok dar yarıçaptaki çelikte), sırayı değiştirmez; alüminyumun payı çeliğinkinin yaklaşık 2,4 katına iner (modelde 2,8-2,9). Model sayıyı küçük verir; sayfa bunu formülün notunda ve "Nerede bozulur?" altında söyler.

**Çizimin kararları.**

- Açı düz sacın yönünden (yatay sağ, 0°) aşağı doğru ölçülür; iletkinin sayıları bükme açısıdır, iç açı değil.
- İletkinin merkezi iki kolun uzantılarının kesiştiği köşedir. Üç sac bu köşeden hizalanır. Bükülmenin başladığı yer sabit tutulsaydı yarıçapı büyüyen sacın köşesi kayar, kolun ucu iletkide gösteri sonunda alüminyumda 1°, en uç ayarda 8° yanlış okunurdu. Bedeli: sac tutucuda gösteri sonunda 2,5 mm, en uçta 15,5 mm kaymış çizilir. Sayfanın varsayımları hizalamayı söyler.
- Ölçek yalnızca tuvalin boyundan gelir; kalınlık, yarıçap ve boylar aynı ölçektedir (390 px telefonda 1,5 px/mm). 390 px'te gösteri alüminyum kolun ucunu kalıbın çizgisinden 50, 320 px'te 36 pikselden çok açar.
- Uçtan halkaya inen ince çizgi okumayı kolaylaştırır: bükülen bölüm açılınca kolun ucu merkeze yaklaşır.
- "yük" oku kolu kalıba bastırır; boyu bırakılmamış payla orantılıdır. "geri yaylanma" oku kalıbın çizgisinden en çok dönen kola gider; yay okun başına sığmayacak kadar kısaysa ikisi de çizilmez (tablo değeri yazar).
- Açı satırları telefonda iletkinin altında, 700 px ve üstünde yanındadır.

**Renklerin anlamı.** Mavi (`--c-static`) çelik, pembe (`--c-mark`) yüksek dayanımlı çelik, turuncu (`--c-dynamic`) alüminyum; beyaz kesik çizgi kalıbın açısı. Çekme deneyinde malzemenin rengi yoktur, bu eşleme buranındır. Tablonun başlıkları aynı üç rengi taşır.

**Kilit.** Kapı kapalıyken üç sac kalıpta, üst üste çizilir; yazı ve geri yaylanma oku yoktur, tablo bütün hücrelerde "—" yazar.

**Bilinen sınırlar.** Pekleşme, geniş sacda yanlara daralamama, incelme ve orta çizginin içe kayması, çatlama, serbest bükme ve artık gerilmenin dağılışı modelde yoktur; ilk dördü ile serbest bükme sayfanın "Nerede bozulur?" bölümündedir.
