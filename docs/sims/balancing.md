# Simülasyon notu: `balancing` (iki diskli rotor)

Dengeleme sayfasının simülasyonu (2026-12-23): iki yatakta dönen rijit bir rotorun uçtan ve yandan görünüşü; her diskinde bir fazlalık vardır, öğrenci hızı, fazlalıkların arasındaki açıyı ve takılacak ağırlığı seçer.

**Neden yeni simülasyon.** Var olanların hiçbirinde milin boyunca dağılmış dönen kütle yoktur. `couple` duran bir levhanın iki kuvvetini tek noktada toplar; `flywheel` dönen enerjiyi, `resonance` ile `isolation` tek yönlü titreşimi anlatır. Burada asıl olan, aynı rotorun iki görünüşünün iki ayrı şey söylemesidir.

**Karar.** Fizik `src/lib/physics/balancing.ts`, tanım `src/lib/sim/balancing.sim.ts`, görünüm `src/components/sims/balancing/`. Üç kontrol de birincildir: dönme hızı ω (0-3000 d/dk, adım 100), iki fazlalığın arasındaki açı φ (0-180°, adım 15), takılan ağırlık (yok; tek, milin ortasında; iki, disklerde); 1209 durum. Sabitler lejantta, ölçü çizgisinde, kontrolün ipucunda ve varsayımlarda yazar: yatak arası 600 mm, diskler 100 ve 500 mm'de, fazlalıklar 50 g ve eksenden 100 mm uzakta.

**Model.** Her kütle mili bulunduğu yana m·r·ω² ile çeker; çekişler kaldıraç kuralıyla yataklara paylaşılır (R_sol = Σ F(1 − x/L), R_sağ = Σ F·x/L). Statik denge Σ m·r = 0, dinamik denge ayrıca Σ m·r·x = 0'dır; ikisi de hıza bağlı değildir ve hız sıfırken de yazılır. Tek ağırlık toplamı, iki ağırlık iki toplamı da sıfırlar. Tablodaki M, çekişler milin ortasına taşınınca geriye kalan çifttir: R = |ΣF/2 ± M/L|. Rotor ortasına göre bakışık olduğundan iki yatağın çekişi her durumda eşit büyüklüktedir. Birim testi aynı sonucu ikinci yoldan, kütlelerin konumlarının sayısal türeviyle bulur. Rotorun kendi ağırlığı hesapta yoktur.

**Not ile fark.** Sayfa notu "fazlalıklar milin farklı yerlerindeyse geriye bir kuvvet çifti kalır" diyordu; koşulsuz doğru değildir. Aynı yandaki iki eş fazlalık milin ayrı yerlerindedir, ama ortaya takılan tek ağırlık onları bütünüyle dengeler. Sayfa bunu "kalabilir" ya da "genellikle" diye, görev de açıyla anlatır.

**İki görünüş, iki denge.** Uçtan bakış (sol uçtan) kütle merkezini, yani statik dengeyi gösterir; yandan bakış yatakların çekişini, yani dinamik dengeyi. Yatak okları uçtan bakışta çizilmez: orada fazlalıkların üstüne biner ve "uçtan bakınca dengeli" görüntüsünü bozardı. İkisinin milimetre ölçeği aynıdır, genişte eksenleri aynı yüksekliktedir: bir kütle iki görünüşte aynı hizada durur. Uçtan bakışın sağ yanı yandan bakana yakındır; kütle diskin arkasına geçince disk onu örter. Sağ fazlalık soldakinden saat yönünde φ kadar ötede çizilir: durağan karede ara açılarda da diskin önünde kalır.

**Ok ve şerit.** Ok, yatağın çekişinin o andaki düşey parçasıdır; soluk şeridin yarı boyu çekişin kendisidir, yatağın altındaki sayı da onundur. Ara açıda okların boyu bir anda farklı, yönleri ters olabilir; şeritleri ve sayıları hep eşittir. Lejant ve varsayımlar bunu öğrenciye de söyler. Ölçek sabittir ve ızgaranın en büyük çekişinden (493,5 N) alınır.

**Telefonda ana etki.** Gösteri sonunda okların her biri (329,0 N) 390 px'te 49, 320 px'te 53, 1280 px'te 91 pikseldir.

**Hareket.** Rotor saat yönünün tersine, gerçeğinden yüz kat yavaş döner: 3000 d/dk ekranda iki saniyede bir turdur. Lejantın son satırı bunu söyler. Hız sıfırken ağır yan alta iner (raylardaki deneme); bu dönüş temsilidir. Statik dengedeki rotor bırakıldığı konumda kalır ve çizim döngüsü durur. "Görüntüyü durdur" düğmesi yalnızca kareyi dondurur, rotorun hızını değiştirmez; adı bu yüzden "dönmeyi" demez. Hareket azaltılmışsa sol fazlalık yukarıdadır; dengesiz rotor dururken ağır yan alttadır.

**Renklerin anlamı.** Kırmızı (`--bad`) fazlalık, yeşil (`--c-elevation`) takılan ağırlık, mavi (`--c-static`) milin yatağı çekişi, beyaz (`--text`) kütle merkezi. Fazlalık daire, ağırlık karedir; soldaki dolu, sağdaki boştur: uçtan bakışta üst üste gelince ikisi de seçilir ve ayrım yalnızca renge kalmaz.

**Kilit.** Kapının cevabı yatakların birbirine göre çekildiği yöndür. Kapı kapalıyken oklar ve şeritler çizilmez, yatakların değeri ve dinamik denge "?" yazar; soruda yazan duruş (karşılıklı fazlalıklar) ile statik denge görünür. Tablonun bütün satırları "—" yazar.

**Bilinen sınırlar.** Esneyen mil ve kritik hız modelde yoktur (Mil Kritik Hızı sayfasının konusu). İşaretlerin boyu yalnızca birbirine göre anlamlıdır, kütle merkezinin kaçıklığı çok büyütülmüştür. Bakışık olmayan rotorda iki yatağın çekişi farklı olurdu; çözümlü örnek bunu iki düzlemin payıyla anlatır.
