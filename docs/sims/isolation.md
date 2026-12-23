# Simülasyon notu: `isolation` (titreşim yalıtımı)

İletilebilirlik ve Titreşim Yalıtımı sayfasının simülasyonu (2026-12-23): yaylı ve sönümleyicili ayaklar üstündeki cihaz, düşey sarsılan zemin, ikisinin genlik çubukları ve iletilebilirlik eğrisi.

**Neden yeni simülasyon.** `resonance` genliği sabit bir kuvvetle zorlanan kütleyi çözer; sahnesi, faz kadranı, büyüklükleri (M ve φ) ve sönüm aralığı ona göredir. Burada zorlama tabandan gelir, okunan büyüklük T'dir ve fikir iki sönüm eğrisinin kesişmesidir. Fiziğin çekirdeği ise ortaktır: `physics/isolation.ts`, `physics/resonance.ts` içindeki genlik oranını ve fazı içe aktarır.

**Karar.** Fizik `src/lib/physics/isolation.ts`, tanım `src/lib/sim/isolation.sim.ts`, görünüm `src/components/sims/isolation/`. Kontroller: frekans oranı (0,10-3,50, adım 0,05) ve sönüm oranı (0,20-1,00, adım 0,05). Zeminin genliği sabittir ve kontrol değildir; bütün büyüklükler onun katıdır.

**Model.** m·x″ + c·(x′ − y′) + k·(x − y) = 0, y = Y·cos ωt; kalıcı rejimde T = X/Y = √(1 + (2ζr)²)/√((1 − r²)² + (2ζr)²). x ve y denge konumundan ölçülür, yukarı artı (dersin ortak kuralı). Aynı oran, sabit zemindeki makinenin zemine ilettiği kuvvet için de geçerlidir; birim testi ikisini de hareket denklemini adım adım çözerek doğrular. Bölgeyi (`isolates`) T değil r belirler: r = 1,40 ve ζ = 1,00'de T 1,0045'tir ve tabloda "1,00" yazar.

**Aralıkların gerekçesi.** Sönüm 0,10'dan değil 0,20'den başlar: 0,10'da eğrinin tepesi 5,12 olur ve aynı ölçekte r = 3'ün çubuğu telefonda seçilmez. Frekans aralığı Rezonans sayfasınınkidir.

**Çizim: makas.** Bütün sönüm eğrileri (√2; 1) noktasından geçer; orada bir vida durur. Soluk eğri hep ζ = 0,20'nindir, dolu eğri şimdiki sönümündür: sönüm artınca vidanın solunda iner, sağında kalkar. İki yan iki tondadır ve üstlerinde "büyütür" ile "yalıtır" yazar. Çubukların ölçeği eğrinin T ekseniyle aynıdır; genişte çubuklar eğrinin tabanına oturur, cihazın çubuğunun tepesi eğrideki noktayla aynı yüksekliktedir.

**İkinci ölçek.** Sahnedeki hareket çubuklardan küçük, ama aynı oranda çizilir: cihaz zeminin T katı oynar. Sahne, en büyük genlikte (T = 2,73) cihazın tuvalde kalacağı kadar yer ayırır; bu yüzden öbür durumlarda üstü boştur.

**Hareket.** Ekranda doğal frekans iki saniyede bir turdur (Rezonans sayfasındaki gibi); zemin r katı hızla sarsılır, cihaz fazıyla birlikte modeldeki yerindedir. Faz sayfada anlatılmaz. Hareket azaltılmışsa zemin ve cihaz denge konumunda durur, genlikleri çubuklar söyler. Piston, silindirin içinde kalsın diye strokunun tamamı silindirin boyuna sığdırılarak çizilir.

**Telefonda ana etki.** 390 ve 320 px'te gösteri cihazın çubuğunu yaklaşık 12 pikselden 38 piksele çıkarır, eğrinin tepesini yaklaşık 97 piksel indirir.

**Renklerin anlamı.** Mavi (`--c-static`) zemin: üst yüzü, çubuğu ve eğrideki T = 1 çizgisi. Turuncu (`--c-dynamic`) cihaz: tablası, çubuğu ve T eğrisi; soluk eğri aynı rengin yarı saydamıdır. Kırmızı ve yeşil ton bölgelerin zeminidir, sözle de yazılır.

**Kilit.** Kapı kapalıyken cihaz, çubuğu, bölgeler, iki eğri, vida, nokta ve değerler çizilmez; tablonun bütün satırları "—" yazar.

**Bilinen sınırlar.** Geçici hareket, esneyen cihaz ya da döşeme, yana yatma, doğrusal olmayan ayak ve lastiğin hızla orantılı olmayan sönümü modelde yoktur; sayfanın Derinleş bölümünde anılır. Statik çökme simülasyonun büyüklüğü değildir (model boyutsuzdur); çözümlü örnekte elle hesaplanır.
