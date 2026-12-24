# Simülasyon notu: `streakline` (baca dumanı)

Akım Çizgisi sayfasının simülasyonu (2026-12-24): tepeden bakılan bir haritada bir baca, dumanı, ilk çıkan topun yolu ve o anki akım çizgileri.

**Neden yeni simülasyon.** Var olan akış görünümlerinin (Venturi, süreklilik borusu, sifon, jet, kanat, sınır tabaka) hepsi daimidir: akım çizgisi, yörünge ve iz çizgisi orada tek bir çizgidir ve ayrıldıkları gösterilemez. Kanadın dumanı da daimi akışta ilerler. Burada akış zamanla değişir; üç çizgi aynı karede üç ayrı yerdedir.

**Karar.** Fizik `src/lib/physics/streakline.ts`, tanım `src/lib/sim/streakline.sim.ts`, görünüm `src/components/sims/streakline/`. İki kontrol de birincildir: geçen süre t (0-20 s, adım 0,1) ve rüzgârın döndüğü açı θ (0-180°, adım 15); 2613 durum. Gösteri t'yi 0'dan 20 saniyeye götürür. Adım 0,1 s'dir ki gösteri takılmadan aksın; görevlerin aralıkları bu yüzden 21 ve 51 değer taşır.

**Model.** Rüzgâr her an haritanın her yerinde aynıdır, hızı hep 2 m/s'dir. İlk 10 s doğuya eser, sonra bir anda θ kadar (saat yönünün tersine; 90° kuzey) döner ve öyle kalır. Dönüş anının kendisi ilk rüzgâra sayılır. t₀ anında çıkan topun yeri r(t₀, t) = ∫ V dt'dir: t₀ sabitken yörünge, t sabitken iz çizgisi çizilir. İlk topun yolu A (20 m doğuya) sonra B, duman B sonra A'dır; ikisi hep aynı boydadır (V·t) ve bir paralelkenar kapatır. Birim testi topların yerini ürün kodundan bağımsız, rüzgârı küçük zaman adımlarıyla toplayarak bulur ve üçünün üst üste geldiği durumları çizgilerin kendisinden çıkarır.

**Üç biçim.** Duman nokta dizisi, topun yolu düz çizgi, akım çizgileri kesikli çizgidir; ayrım yalnızca renge kalmaz ve üst üste geldiklerinde de üçü seçilir. Bacadan geçen akım çizgisi öbürlerinden kalın ve parlaktır, çünkü öbür iki çizgi yalnızca onunla karşılaştırılır. Dumanda her saniye çıkan bir top vardır; ilk rüzgârda çıkanlar soluktur, köşe bu yüzden iki tonun sınırındadır.

**Yönler.** Kapı, metin ve özet yönü pusulayla söyler ("kuzeye"), "yukarı" demez: haritada yukarı, dumanın yükselmesiyle karışırdı. Üstteki rüzgâr günlüğü iki rüzgârın yönünü, süresini ve o an hangisinin estiğini gösterir.

**Ölçek.** Haritanın eni 60 m'dir (180°'de duman bacanın 20 m batısına, 0°'de 40 m doğusuna uzanır), boyu 20 m; ölçek ve bacanın yeri kaydırıcılarla değişmez. Gösteri sonunda iki L'nin kenarı 390 px'te 102, 320 px'te 79, 1280 px'te 264 pikseldir.

**Yazılar ve oklar.** "ilk top" her zaman topun üstündedir: topun yolu ve duman ona hiçbir durumda yukarıdan gelmez. "duman" ve "topun yolu" önce kapattıkları paralelkenarın dışına yazılır ki hangi çizginin adı oldukları karışmasın. Bu ikisi ile "akım çizgisi" yer bulamazsa yazılmaz (dumanın çok kısa olduğu ilk saniyeler); lejant üçünü de söyler. Akım çizgilerinin okları çizginin ortasındadır; orada duman, topun yolu ya da ilk topun adı varsa çizgi boyunca kayar.

**Renklerin anlamı.** Turuncu (`--c-dynamic`): hız, yani o anki rüzgâr ve akım çizgileri. Pembe (`--c-mark`): işaretli ilk top ve yolu; Süreklilik sayfasındaki işaretli dilimle aynı anlamda, izlenen aynı akışkan parçasıdır. Beyaz (`--text`): duman. Gri: baca, pusula, ölçek ve o an esmeyen rüzgâr.

**Kilit.** Kapının cevabı dumanın biçimidir. Kapı kapalıyken yalnızca soruda verilenler çizilir: rüzgâr günlüğü, pusula, baca ve ölçek. Duman, topun yolu ve akım çizgileri çizilmez, tablo "—" yazar.

**Bilinçli istisna.** İkinci görevi yalnızca θ = 0° tamamlar (t için 51 değer): üç çizginin dönüşten sonra da üst üste kalmasının tek yolu rüzgârın dönmemesidir ve görevin öğrettiği budur. Aynı durum 10. saniyeden önce de kurulur, ama duman o zaman en çok 20 m'dir; 25 m sınırı bu kolay yolu, 35 m sınırı da görevin gösteri sonundan tek dokunuşla bitmesini önler.

**Bilinen sınırlar.** Rüzgâr yerden yere değişmez: akım çizgileri hep koşut doğrulardır, kıvrılan bir akış gösterilmez. Dönüş anidir, dumanın köşesi bu yüzden keskindir. Duman yayılmaz ve yükselmez. 180°'de duman kendi üstüne katlanır; iki kat ancak iki tonun üst üste gelmesinden seçilir, özet bunu sözle söyler. Rüzgâr doğuya ya da batıya eserken haritanın üst yarısında yalnızca akım çizgileri vardır.
