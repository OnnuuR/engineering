# Simülasyon notu: `workenergy` (frenleyen iki araba)

İş-Enerji İlkesi sayfasının simülasyonu (2026-12-23): aynı çizgide frene basan iki özdeş araba ve metre metre azalan kinetik enerjileri.

**Neden yeni simülasyon.** Var olanların hiçbirinde bir kuvvetin yaptığı iş yol boyunca birikmez; iki cismi aynı noktada karşılaştıran bir sahne de yoktur.

**Karar.** Fizik `src/lib/physics/workenergy.ts`, tanım `src/lib/sim/workenergy.sim.ts`, görünüm `src/components/sims/workenergy/`. Üç kontrol de birincildir: fren çizgisinden sonraki yol x (0-80 m, adım 0,1), alttaki arabanın geliş sürati v₁ (30-90 km/h, adım 1), sürtünme katsayısı μ (0,40-0,90, adım 0,05). Üstteki araba hep 50 km/h ile gelir. "Gelişmiş" bölümü yoktur.

**Zaman kontrol değildir.** x iki araba için ortaktır: karşılaştırma aynı anda değil aynı noktada yapılır. Kapının yaygın yanlışı (70 − 50 = 20 km/h) aynı an için doğrudur; 50 ile gelen durduğu anda öbürü 20 km/h ile gider, ama engeli 9,8 m geçmiştir. Gösteri iki arabayı yan yana yürüttüğü için sahne bir yarış gibi okunabilir; lejantın son satırı bunu önler ("aynı anda değil, aynı noktada"). Duran arabanın yeri x değil kendi durma yoludur; tuvalin ekran okuyucu metni de onu söyler. Sahne kendiliğinden oynamaz, duraklatma düğmesi yoktur.

**Engel.** Üstteki arabanın durduğu yerdedir ve μ ile birlikte yer değiştirir. Alttaki arabanın oradaki sürati √(v₁² − 50²) olduğu için μ onu değiştirmez; birim testi bütün aralıkta aynı değeri ister. Çizimde engel yalnızca yeri gösterir, alttaki araba ona çarpmadan sürer (sayfanın varsayımlarında yazar).

**Model varsayımları.** Düz ve yatay yol, tutunma sınırında sabit fren kuvveti (F = μmg), tepki süresi ve hava direnci yok. Kütle 1200 kg'dır ve yalnızca kJ değerlerini belirler; kütle kontrolü bu yüzden yoktur, enerji ekseni böylece sabit kalır. μ değerleri (kuru yol 0,80, ıslak yol 0,40) örnek kabuldür.

**Çizim.** Metre başına bir çubuk: altı kalan kinetik enerji, üstü frenin aldığı; toplam boy geliş enerjisidir. Geçilmemiş metrede yalnızca kalacak enerji, soluk çizilir. Yol (80 m) ve enerji (375 kJ) ölçekleri sabit ve ortaktır, bu yüzden iki rampa her durumda paraleldir. Yoldaki çentikler süratin 10'ar km/h düştüğü yerlerdir; durmaya doğru sıklaşırlar. Arabalar ölçekli değildir, konumu ön tampon söyler. Kilitliyken çubuk, rampa, çentik, ok ve değer çizilmez.

**Telefonda ana etki.** 390 px'te gösteri arabaları 42 px yürütür; engelde üstteki çubuk sıfıra inerken alttakinden 54 px kalır.

**Renklerin anlamı.** Turuncu (`--c-dynamic`) kinetik enerji, gri (`--c-loss`) frenin aldığı, beyaz (`--text`) sürat, kırmızı (`--bad`) engel.

**Bilinen sınırlar.** Ölçek 80 m için sabit olduğundan kuru yolda geniş ekranın sağ yarısı boş kalır. Eğim, hava direnci, yol boyunca değişen kuvvet ve dönen parçaların enerjisi modelde yoktur; Derinleş'te anılır. Kilitlenip kayan lastikte düşen sürtünme anılmaz.
