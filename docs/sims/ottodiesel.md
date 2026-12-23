# Simülasyon notu: `ottodiesel` (Otto ve Diesel çevrimleri)

Otto ve Diesel Çevrimleri sayfasının simülasyonu (2026-12-23): aynı P-v diyagramında üst üste iki hava çevrimi, altında iki hacim cetveli, yanında (telefonda altta) iki verim çubuğu.

**Neden yeni simülasyon.** Hacmi ve basıncı eksenlerinde taşıyan bir çevrim yoktu: `carnot` ve `rankine` T-s diyagramı çizer, `phasechange` suyun tek bir ısıtma yolunu gösterir. Sıkıştırma oranı da hiçbirinde yoktur.

**Görüntü.** İki siluet aynı eğriden tırmanır; Otto dik bir duvarla sivri, Diesel düz bir çatıyla kesik biter. Cetvel en büyük hacmi r eşit dilime böler, dolu ilk dilim sıkışmış havanın yeridir; noktalı kılavuz onu çevrimin 2. köşesine bağlar.

**Karar.** Fizik `src/lib/physics/ottodiesel.ts`, tanım `src/lib/sim/ottodiesel.sim.ts`, görünüm `src/components/sims/ottodiesel/`. Kontroller: Otto'nun sıkıştırma oranı (6-12, adım 1), Diesel'inki (10-22, adım 1), iki çevrimin de aldığı ısı (400-1200 kJ/kg, adım 100). İki çevrim her zaman birlikte çizilir.

**Model.** Soğuk hava standardı: ideal gaz, γ = 1,4, cv = 0,718 kJ/kg·K, 300 K ve 100 kPa'dan başlayan 1 kg hava. Birim testi verimi iki ayrı yoldan daha hesaplar (kapalı formül ve sayısal ∮P dv); görünüm testi çizilen siluetin alanını net işle karşılaştırır.

**Aralıkların gerekçesi.** Otto 12'de kesilir, çünkü benzinli motorda daha yükseği vuruntu yapar ve model vuruntuyu bilmez. 10-12 ortak aralıktır: kapının sorduğu eşit oran kurulabilir. En yüksek basınç 9,93 MPa'dır (Otto, 12, 1200 kJ/kg); basınç ekseni bu yüzden 0-10 MPa'da sabittir.

**Açılış.** Diesel 16'da açılır, tipik oranları kuran hazır ayarlarda 18'dir. Açılış da 18 olsaydı ikinci görev (Otto 12 iken Diesel önde) açılıştan tek kaydırıcıyla bitiyordu.

**"Diesel önde" bayrağı.** `ahead`, verimlerin tabloda yazılan bir ondalıklı değerlerini karşılaştırır: 12'ye 17 ve 800 kJ/kg'da ikisi de %63,0 yazılır, Diesel önde sayılmaz.

**Telefonda ana etki.** 390 px'te gösteri sonunda duvarın tepesi çatıdan yaklaşık 95 piksel yüksektir, çatı 30 piksel uzundur; gösteri çatıyı 60 piksel indirir. Verim çubuklarının farkı yaklaşık 15 pikseldir, değerleri yanında yazar.

**Renklerin anlamı.** Carnot ve Rankine ile aynı: turuncu (`--c-dynamic`) alınan ısı, mavi (`--c-static`) atılan ısı, yeşil (`--c-elevation`) iş. Isı alınıp verilmeyen iki eğri ile cetvelin dolu dilimi yazı rengindedir. Çevrimleri renk değil çizgi biçimi (Otto sürekli, Diesel kesikli) ve ad ayırır.

**Kilit.** Kapı kapalıyken çevrimler, cetveller, çubukların dolgusu ve bütün sayılar yoktur; boş eksenler ve boş çubuk çerçeveleri durur.

**Bilinen sınırlar.** Vuruntu, ısı kaybı, gaz değişimi, sıcaklıkla değişen özgül ısı ve karma çevrim modelde yoktur. Isının atıldığı iniş gerçek ölçekte 3-10 pikseldir, 6 piksel kalınlıkta çizilir. Duvar ile çatı kesişince ısı okları kenarların uzun parçasına kayar; 16 piksellik boş parçası kalmayan çatıya (küçük ısı, yüksek oran) ok çizilmez.
