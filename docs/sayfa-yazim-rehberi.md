# Sayfa yazım rehberi

Bu rehber, on birinci ve sonraki kavram sayfalarını yazacak kişi ya da ajan içindir. İlk on sayfada gerçekten yapılmış hataları ve onlardan çıkan kuralları toplar. Amaç aynı hataları yeniden yapmamaktır.

Rehber şunlar değildir: kurulum belgesi, şablon başvurusu ya da mimari kayıt. Dosya düzeni, komutlar ve içerik alanları [README](../README.md) içindedir ("Yeni kavram eklemek", "Yeni simülasyon eklemek"); yeni sayfanın eklediği dosyaların listesi sonda, "Yeni sayfa hangi dosyaları ekler" başlığındadır. Kararların gerekçesi ADR'lerdedir: simülasyon sözleşmesi [ADR-0002](adr/0002-ikinci-simulasyon.md), iki katman ve süre [ADR-0003](adr/0003-iki-katman.md), test katmanları [ADR-0004](adr/0004-test-butcesi.md), geniş ekran [ADR-0005](adr/0005-genis-ekran-duzeni.md), sayfa başına bütçe [ADR-0006](adr/0006-sayfa-basina-test-butcesi.md), simülasyonsuz sayfa [ADR-0007](adr/0007-simulasyonsuz-sayfa.md), alt simge [ADR-0009](adr/0009-alt-simge.md). Rehber ile ADR çelişirse ADR geçerlidir.

Her kuralın altında nedeni durur. "Nasıl korunur" satırı yalnızca depoda gerçekten bir denetim varsa yazılır; satır yoksa kuralı yazar ve doğrulayıcı tutar. Sayfaya özgü derleme testleri sayfa başına bir dosyadır (`tests/build/pages/<slug>.test.ts`; `<slug>`, adresin son parçası) ve yeni sayfaya kendiliğinden koşmaz: örnek alınır, yeni sayfa için yeniden yazılır. Aşağıda "Sifon'un derleme testi" gibi anılan dosyalar bunlardır; `content.test.ts` ve `dist.test.ts` ise her sayfada koşar. Belirli bir sayfanın sayıları (24,5 Pa gibi) kural değil örnektir. Sayfaların kısa adları: Hidrostatik, Süreklilik, Bernoulli, Üç basınç (Statik, Dinamik ve Durma Basıncı), Venturi, Pitot, Sifon, Eğri jet (Eğri Akım Çizgileri ve Coanda Etkisi), Kanat, Günlük (Günlük Hayatta Bernoulli). "Izgara", sayfadaki kontrollerin ulaşabildiği bütün durumlardır. "Gösteri sonu", kapı cevaplandıktan sonra oynayan gösterinin bittiği durumdur.

Kurallarda geçen öbür terimler:

- **Doğrulayıcı:** sayfayı yazmamış, bağımsız inceleyen kişi ya da ajan. Derlemedeki içerik denetimi hep `validate.ts` diye anılır.
- **Hakem:** içeriği yayından önce onaylayan alan uzmanı. **Hakem notu**, ona bırakılan ve öğrencinin görmediği yorumdur (3.7).
- **Lede:** sayfanın açılış cümlesi; ön bilgideki `hook` alanı.
- **Cümle tablosu:** derleme testinde, her çekirdek cümlesini onun doğruluğunu bir durumda sınayan işlevle eşleyen liste (3.1).
- **Fikstür:** sayfanın uçtan uca testlere verdiği kayıt (`tests/e2e/support/pages/<slug>.ts`). Sayfa başına testler ondan kendiliğinden gelir.
- **Ayrılan yer:** laboratuvar ve quiz canlanmadan önce onlar için boş tutulan, `pnpm reserve` ile ölçülen yükseklik.
- **Bozma:** testin gerçekten koruduğunu görmek için ürünü geçici olarak yanlış yapmak (8.3).

## 1. Fikir ve görüntü

**1.1 Sayfayı, tek bir duran karede hareketsiz okunan tek bir fikir üzerine kur; öbür sayfaların görüntüsünü tekrar etme.**
- Neden: Kanat'ta yüzeye dik basınç okları önerildi ve alınmadı, çünkü Eğri jet'in görüntüsüydü. Yerine kanatta ikiye bölünen duman çizgisi seçildi.
- Nasıl korunur: `tests/e2e/kanat-lab.spec.ts` ve `egri-lab.spec.ts`, hareket azaltılmışken gösteri sonunun durağan bir kare olduğunu ve ana öğeyi taşıdığını sınar.

**1.2 Görüntüye çalışan bir denemede karar ver, kâğıtta değil.**
- Neden: Kanat'ta eşit geçiş kuramının taşıması ikinci bir ok olarak düşünülmüştü; denemede 3-4 piksellik bir leke çıktı ve yazıya çevrildi. Eğri jet'te geniş ekranın üst yarısının boş kaldığı da denemede görüldü.

**1.3 Ana etkiyi telefonda ölç: 390 px'te açılışta en az 40 CSS pikseli ya da gözle görülür bir oran farkı olsun.**
- Neden: Pitot'un ilk tasarımı su ile yağ arasındaki yüzde 5'lik sapmaya dayanıyordu; telefonda 18 pikseldi ve tasarım baştan yapıldı. Eğri jet ve Kanat gösteri sonu için ayrı ölçüt koydu: 390 px'te en az 60, 320 px'te en az 48 piksel (Eğri jet'te bu ölçüt açılış ölçütünün yerini aldı).
- Nasıl korunur: `tests/unit/walljet-view.test.ts` ve `airfoil-view.test.ts` bu boyları ölçer; `siphon-view.test.ts` tepenin kaç piksel yükseldiğini sabitler.

**1.4 Bir büyüklüğü gösteren çizimi pikselle orantılı, sıfırını fiziksel, ölçeğini sabit tut.**
- Neden: Kaydırıcı oynarken değişen ölçek, fizik değişmemişken çizimi oynatır. Hidrostatik'te farkın taraması F sütununun üstüne çizilince sabit kalması gereken sütun uzuyor görünüyordu.
- Nasıl korunur: görünüm birim testlerindeki "ölçek sabit" ve "pikselle orantılı" denetimleri (`siphon-view`, `walljet-view`, `airfoil-view`). Tam ölçeği ızgaranın en büyük durumundan al.

**1.5 Aralığın uçlarını, sıfırı ve eksi değerleri de çiz ve bak.**
- Neden: Kanat'ta sırtüstü kanadın en büyük aşağı taşımasında okun ucu telefonda tuvalden taşıyordu. Sifon'da çıkış yüzeyin üstündeyken deliğin dikdörtgeni çeperin tepesini siliyordu.
- Nasıl korunur: `airfoil-view.test.ts` ("ucu her durumda tuvalin içinde"), `siphon-view.test.ts` ("ağzın altında kalır").

**1.6 Gösteri sonu karesini fikri taşıyacak biçimde seç.**
- Neden: Öğrencinin kapıdan sonra gördüğü ilk kare odur; görevlere de oradan başlar. Dönüş ziyareti de aynı durumda açılır.
- Nasıl korunur: gösteri sonunu sınayan üçüncü test, `sifon-lab`, `egri-lab` ve `kanat-lab` spec dosyalarında.

**1.7 Tutamaç, ok ve etiket fikri taşıyan öğeyi örtmesin; 390 ve 320 px'te ve uçlarda da.**
- Neden: Üç basınç'ta dar boğazda tutamaç, durma tüpünün akışa bakan ağzını örtüyordu; o ağız sayfanın ana fikriydi. Sifon'da tepe tutamacı kırmızı sınır çizgisinin ve zikzak kesiğin üstüne biniyordu.
- Nasıl korunur: `siphon-view.test.ts` ("tepe tutamacı kırmızı tavan çizgisini ve zikzak kesiği örtmez").

**1.8 Etiketleri saf bir işlevde yerleştir ve çakışmayı bütün ızgarada sına: kilitli ve açık, dar ve geniş tuval, dar ve geniş yazı.**
- Neden: Pitot'ta sınanan dört genişlik 1024 px'lik pencerenin tuvalini kapsamıyordu; "durma deliği" yazısı hız okunun üstüne biniyordu, ok da engel listesinde yoktu.
- Nasıl korunur: `labels.ts` dosyaları (`siphon`, `walljet`, `airfoil`) ve görünüm birim testleri; üç yazı ölçüsü `tests/unit/support/text-measure.ts` içindedir. Gerçek yazı tipiyle 320 px'i spec dosyası sınar.

**1.9 Şeklin içini de engel say; birlikte okunan iki yazıyı birbirine bağla.**
- Neden: Kanat'ta engel yalnızca ana hattı kapsıyordu. "L′ 65 N/m" yazısı bütünüyle kanadın içine çizildi, test geçti; ona ait kuram yazısı da tuvalin sağ kenarına koptu.
- Nasıl korunur: `airfoil-view.test.ts` (kanadın gövdesine nokta-çokgen denetimi; "eşit geçiş yazısı L′ yazısına bağlı").

**1.10 Geniş ekranda sahne kutusunu doldur; açılış ve gösteri sonu karelerini 1280x800'de ölç.**
- Neden: Sifon'un sabit ölçeği açılış karesinin üst yarısını boş bıraktı. Kanat'ta kutunun oranı bu yüzden sahnenin oranından alındı. Öncelik 1.4'tedir: boşluğu kutu oranıyla ve sahnenin yerleşimiyle azalt, ölçeği durumdan duruma değiştirme. Buna karşın kalan boşluk kabul edilmiş sınırdır (bölüm 11).
- Nasıl korunur: `airfoil-view.test.ts` ("sahne iki ekseni doldurur"); kutu oranları simülasyonun klasöründeki `stage.ts` dosyasındadır.

## 2. Tahmin kapısı ve kilitli kapının altı

**Canlı anlatımlı sayfada bu bölüm nasıl okunur.** Ön bilgisinde `story` taşıyan sayfada (README, "Önce izle") kapı anlatımdan sonra gelir ve izleneni hatırlatır. O sayfada giriş cümlesi, anlatım, formül ve gövde cevabı söyleyebilir; "cevabı önceden verme" kuralları (2.2, 2.3) yalnızca anlatımsız sayfalar içindir. Yerine şunlar geçerlidir:

- Anlatım gerçek nesnelerle kurulur, eksenli grafik yoktur. Her adımda bir şey hareket eder ve o adımın cümlesini gösterir.
- Hareketin oranları modelden hesaplanır: dar yerde su, kesitin tersinin oranında hızlanır; derindeki delikten çıkan su gerçekten daha uzağa gider.
- Altyazı en çok iki kısa cümledir, ekranda görüneni anlatır. Terim ilk geçtiği yerde aynı cümlede açıklanır.
- Basitleştirmek serbesttir, yanlış söylemek değildir: "hız arttığı için basınç düşer" anlatımda da yasaktır.
- Formüldeki her sembol dersin sözlüğündedir; `says`, formülü okumadan da anlaşılan tek cümledir.

**2.1 Yanlış sezgiyle doğru cevaplanabilen kapı sorma.**
- Neden: Eğri jet için önerilen dirsek sahnesi elendi, çünkü sorusu merkezkaç sezgisiyle de doğru biliniyordu. Böyle bir kapı yanılgıyı açığa çıkarmaz.

**2.2 Kapının doğru seçeneğini çekirdekte aynen yazma; hiçbir cümle cevabı sonucuyla vermesin.**
- Neden: Kapı yalnızca simülasyonu kilitler, altındaki metin okunur. Eğri jet'in gövdesindeki "düz bir masanın üstünde aynı jet hiçbir şey kaldırmaz" yan cümlesi kapının cevabıydı ve çıkarıldı. Cevabın yönünü sezdirmek kabul edilmiş sınırdır (bölüm 11).
- Sınır nerede: cümleyi kapının sorusunun hemen altına koyup oku. Hem kapıda sorulan durumu ya da değişikliği (aynı düzenekte ya da eşinde) anıyor hem de sorulan büyüklüğe ne olduğunu söylüyorsa yasaktır. İkisinden biri eksikse, yani öğrencinin genel ilişkiyi kapının durumuna kendisinin uygulaması gerekiyorsa, kabul edilir. Kural çekirdek içindir (gövde, formül notu, "Akılda kalsın"). Derinleş'in gerçek dünya kartı cevabı içerebilir (Eğri jet'in kâğıt kartı böyledir); oradaki yanılgı kartları için 2.4 geçerlidir.
  - Yasak: Eğri jet'in kapısı düz masadaki deliğin ne okuduğunu sorar; "düz bir masanın üstünde aynı jet hiçbir şey kaldırmaz" aynı masanın sonucudur.
  - Kabul edilen: Sifon'un kapısı tepe 8 m'ye çıkınca hızın ne olacağını sorar; "Akılda kalsın"daki "tepe hızın değil basıncın hesabına girer" yönü sezdirir, ama sorulan değişikliği ve sonucunu anmaz. Aynı kartta "tepe yükselince hız değişmez" yazsaydı yasak olurdu.
- Nasıl korunur: Eğri jet ve Kanat'ın derleme testlerindeki `lockedText` yasakları. Yeni sayfanın yasaklı sözcüklerini kendin yaz.

**2.3 Kapının cevabı olan büyüklüğü çekirdekte canlı değer olarak yazma.**
- Neden: Kapı kilitliyken canlı değerler gösteri sonunu gösterir. Venturi'de gövde "şu an 120,0 kPa" yazıyordu; bu, doğru seçeneğin geri bildirimindeki sayıydı.
- Nasıl korunur: Sifon, Eğri jet ve Kanat'ın derleme testleri gövdedeki `<Canli id="…">` kimliklerini sabitler.

**2.4 Kapının çeldiricisine bağlı yanılgı kartında doğru seçeneği yazma ve o kartı listenin başına koyma.**
- Neden: Derinleş kapıları kilitliyken de açılır ve kapalı kapının özeti ilk yanılgının adını gösterir. Sifon'da özet "Yüksek tepe sifonu yavaşlatır" diyerek bir seçeneği eliyordu. Sıra değişti, ama kartın içi cevabı vermeyi sürdürdü.
- Nasıl korunur: Sifon, Eğri jet ve Kanat'ın derleme testlerindeki `gateMisconceptions` denetimleri.

**2.5 Kapının cevabını kilitli tuvalde, tabloda ve ekran okuyucu metninde gizle; bulanıklığa güvenme.**
- Neden: Pitot'ta bulanık tuvalde turuncu bandın bittiği yer seçiliyordu ve cevabın yönünü veriyordu. Şimdi cevabı taşıyan ok, işaret ve sayı kilitliyken hiç çizilmez, tablo "—" yazar.
- Nasıl korunur: `egri-lab.spec.ts` ve `kanat-lab.spec.ts` içindeki kilitli kapı testi tuvalin kaydını ve piksel rengini okur. Kilit görünüme `locked` özelliğiyle gelir (`src/components/learn/types.ts`).

**2.6 Açılış cümlesi fiziksel olarak savunulabilir olsun, soruyu kursun, cevabı söylemesin ve yanlış seçeneğe itmesin.**
- Neden: Venturi'nin ilk cümlesi debiyi "akışa hiçbir şey sokmadan" ölçmekten söz ediyordu; oysa ölçer borunun kendisini daraltır.
- Nasıl korunur: "giriş cümlesi tahmin sorusunun cevabını önceden söylemez" testi (`content.test.ts`). Test, kapı seçeneklerinin sözcüklerini her sayfada arar; elle seçilen yasaklı sözcükleri ve cümlenin kurduğu soruyu ise sayfanın fikstüründen okur (`lede` alanı; boş bırakma). Fiziksel doğruluğu test denetlemez.

## 3. Çekirdek metin

**3.1 Her çekirdek cümlesini, ulaşılabilen her durumda sına.**
- Neden: Kanat'ta "Kanat çevresindeki havayı saptırır" cümlesi taşımanın sıfır olduğu üç durumda yanlıştı. Kapı açıklaması, görev, ipucu ve başarı cümleleri de bu kurala girer.
- Nasıl korunur: Sifon, Eğri jet ve Kanat'ın derleme testlerindeki cümle tablosu. Tabloda olmayan cümle de, metinde kalmamış tablo satırı da testi düşürür. Yeni sayfaya aynı tabloyu yaz. Örnek: Eğri jet ve Kanat'taki "çekirdeğin her cümlesi, kapının açıklamaları ve görev cümleleri ulaşılabilen her durumda doğrudur" testi.

**3.2 Çekirdeği yanlışlayan kontrolü açma.**
- Neden: Akışkan seçimi ya da "Gelişmiş" altındaki bir kontrol, cümlelerin sınanacağı durumları çoğaltır. "Gaz" ve "hava" sözcükleri çekirdekte ancak her cümle havada da doğruysa geçer; Üç basınç ve Venturi bu yüzden onları çekirdekte kullanmaz.
- Nasıl korunur: Üç basınç'ın derleme testi ("çekirdekte gaz ve hava yoktur") ve Venturi'deki karşılığı.

**3.3 Modelin geçersiz olduğu yerde kesin sayı ya da kesin olgu yazma: aralığı geçerlilik sınırında kes ya da değeri "—" yapıp nedenini söyle.**
- Neden: Sifon'un fikri sınırın kendisiydi; geçersiz bölge kaldı, hız ve tepe basıncı orada "—" oldu ve "koptu" denmedi. Eğri jet'te geçersiz bölgede sarılmış jet çizmek yapışmayı varmış gibi gösteriyordu; aralık kesildi. Görev koşulları da geçerlilik bayrağına bağlanır.
- Nasıl korunur: Sifon'un dört bölge testi, Eğri jet'in ince jet sınırı ve Kanat'ın Mach testi (derleme testleri).

**3.4 Modelin varsaydığını modelin sonucu gibi sunma; varsayım ve yazı çizimle de çelişmesin.**
- Neden: Kanat modeli akışın firar kenarından düzgün ayrıldığını varsayar; yüzeyi neden izlediğini hesaplamaz. Sayfa bunu bir cümleyle söyler. Modelden türetilip sınanmayan sayısal iddia (ör. momentum akısıyla taşıma) yazılmadı. Sifon'da "tepe buraya çıkamaz" yazısı, tepe çizginin üstünde çizilebildiği için kaldırıldı.

**3.5 Neden ile birlikte değişimi ayır; iki geçerli anlatımdan birini "doğru açıklama" ilan etme.**
- Neden: "Hız basıncı düşürür" sayfaların çürüttüğü yanılgıdır ve düzeltme cümlelerine kolayca geri sızar. Kanat'ta Bernoulli ile Newton aynı akışın iki anlatımıdır.
- Nasıl korunur: Eğri jet ve Kanat'ın derleme testlerindeki yasaklı nedensellik kalıpları.

**3.6 Genel cümle eklerken aynı kartın ve sayfanın öbür cümleleriyle çelişip çelişmediğine bak.**
- Neden: Eğri jet'in bir kartı önce yüzeye yalnızca çarpan jetin bastırdığını, iki cümle sonra içbükey yüzeyin çarpma olmadan itildiğini söylüyordu. Kanat'ta koşulu silinen "duman çizgisi kopar" cümlesi, "parçalar hizalandı" diyen görev onayıyla çelişti.

**3.7 Bir büyüklüğe tek ad ver; adı metinde, tabloda, lejantta, görevde ve paylaşılan kartta aynı kullan.**
- Neden: Pitot'ta "fark" hem basınç farkı hem hız farkıydı. Eğri jet'te aynı kuvvet bir yerde iter, bir yerde çekerdi. Kanat'ta "firar kenarı" paylaşılan kartta "arka kenar"dı.
- Hakem notu: doğrulanmamış her terim ya da iddia için MDX ön bilgisinde ya da kart ve yanılgı YAML dosyasında, ilgili alanın üstüne `# HAKEM: …` diye başlayan bir YAML yorumu yaz. `>-` ile açılan metnin içine yazma: orada `#` yorum değildir, sayfaya çıkar. Not üç şey söyler: şüpheli terim ya da iddia, varsa alternatif adı, bakılacak kaynağın türü. Örnek `egri-akim-cizgileri.mdx` içindedir (`# HAKEM: "çaydanlık etkisi" adı ve Coanda'nın dar anlamı kaynakla doğrulanmalı.`). Yorum sayfaya çıkmaz; görünen metne, gövdeye ya da kaynak listesine not yazma. Notları teslim raporunda da say.

**3.8 Öbür sayfaların söylediğini tekrar etme, üstüne kur; onlarla çelişen kartı düzelt.**
- Neden: Bernoulli'nin üflenen kâğıt kartı "Coanda etkisi" adını basınç farkına veriyordu ve Eğri jet ile çelişiyordu. Tek cümlesi düzeltildi ve kart yeni sayfaya bağlandı.
- Nasıl korunur: bağ `applications[].see` alanıyla kurulur ve `src/lib/content/validate.ts` içinde doğrulanır (gövdeden bağ: 3.11). Çelişkiyi test bulmaz.

**3.9 İşaret değiştiren büyüklüğü metinde yönüyle ya da mutlak değeriyle yaz; yönü iki kez söyleme.**
- Neden: Kanat'ta "Şu an taşımanın büyüklüğü 771 N/m" cümlesi aşağı taşımada da doğru kalır; yönü tablo ve ok söyler ("259 N/m aşağı", "−259 N/m aşağı" değil).

**3.10 Çekirdeği en çok 420 s için tasarla; her metin değişikliğinden sonra süreyi yeniden ölç.**
- Neden: Derleme sınırı 480 s'dir. Hidrostatik'te 0,9 s pay kaldı, eklenen tek cümle sınırı aşabilir. Son dört sayfa 420 s hedefiyle yazıldı; eklenen sözcüğün karşılığı aynı yerden kısılır.
- Nasıl korunur: `src/lib/content/reading-time.ts` süreyi hesaplar, 480 s'yi aşan sayfa derlenmez. Son üç sayfada 420 s testi vardır ("çekirdek süresi en çok 420 s").

**3.11 Yeni sayfaya var olan bir sayfadan en az bir yol aç: ön koşul satırı, bir kartın `see` alanı ya da gövdede var olan bir sözcük (`[sözcük](/makine/<ders>/<konu>/<sayfa>/)`).**
- Neden: Sayfalar aynı anda, birbirine dokunmadan yazıldı; 72 sayfanın 39'una yalnızca konu listesinden varılıyordu. İyi bağ, okuyanın "bunun nasılı nerede?" diye sorduğu cümleden çıkar ve hedef tam onu anlatır; yalnızca aynı sözcüğün geçmesi yetmez. Kaynak cümle hedefle çelişmesin ve hedefin kapısının cevabını söylemesin: Gerilme-Şekil Değiştirme'nin sac kartı, bağlandığı Geri Yaylanma'nın kapısını cevaplıyordu ve kısaltıldı. Dislokasyon'un kapısını iki ayrı sayfanın tel kartı cevaplıyordu; yasak yalnızca birinin testine yazılınca öbürü gözden kaçtı.
- Nasıl korunur: `tests/build/dist.test.ts` ("her kavram sayfasına konu dizini dışında en az bir yol çıkar"). İyi bir kaynak yoksa sayfa oradaki `UNLINKED` listesine nedeniyle yazılır. Gövdedeki adres elle yazılır; aynı dosya her birinin derlenmiş bir sayfaya gittiğini sınar. Çelişkiyi test bulmaz. Kapının yasaklı sözcüklerini hedefin testine yaz ve ona bağlanan bütün kartlarda koştur (`incomingCards`; örnek: `dislokasyon-ve-peklesme.test.ts`).

**3.12 Büyüklüğün alt simgesini LaTeX'teki gibi ayrı yaz (`T_H`); sayfa onu gerçek alt simge olarak çizer.**
- Yazım: harf ya da sözcük alt çizgiyle (`T_H`, `σ_akma`), tek başına rakam `₁` ile (`v₁`, `Fe₃C`), harfle yan yana rakam yine alt çizgiyle (`r_b1`, `h_2s`). Virgül, boşluk ya da üssü taşıyan alt simge süslü parantez ister: `p_{2,mutlak}`, `σ_{x′}`; MDX gövdesinde kaçışla, `σ_\{x′\}`. Ek kesmeyle ayrılır (`T_H'yi`), sıradaki çarpan noktayla (`ω_n·t`). Yerleşik adlar bitişik kalır: Re, Ma, Bi, NTU, COP, `ρg`, `ΔT`.
- Simge her yerde formüldekidir: formül `η_C` diyorsa tabloda, çizimde ve görevin kısa satırında yalın `η` yazma. Yalın `η` aynı sayfada başka bir şeyi (herhangi bir makinenin verimini) anlatabilir.
- Neden: Aynı büyüklük formülde alt simgeli, kaydırıcıda "TH", çizimde "T_H" idi; öğrenci üçünün aynı şey olduğunu kendisi çıkarıyordu. Carnot'nun tablosu Carnot verimine `η`, PID'ninki kalıcı hataya `e` diyordu; ikisi de aynı sayfada başka bir büyüklüğün simgesiydi.
- Kendiliğinden çizilen yerler: ön bilgi, gövde, kartlar, yanılgılar ve simülasyon tanımının `label`, `symbol`, `hint` alanları. Meta açıklaması ile fare ipucu düz yazıya çevrilir. Kavramın adı (`title`) kırıntıda ve listelerde düz basılır: alt çizgi taşıyamaz, `L₁₀` diye yazılır (şema reddeder).
- Senin çizdirdiğin tek yer görünümün kodudur: tablo ve lejantta `{@render symbols(…)}`, tuvalde `writeLabel` (ölçüsü `measureIn`), SVG'de `svgText`; `aria-label` ve özet `symbolText`ten geçer. Adın ardından aynı satırda başka bir öğe geliyorsa boşluk metnin içindedir (`src/components/ui/symbols.svelte.ts`).
- Nasıl korunur: `content.test.ts` kaynağı, `dist.test.ts` derlenmiş sayfayı, `a11y-axe.spec.ts` açık sayfayı ve tuvali sayfanın kendi formülleriyle karşılaştırır; `sim-contract.test.ts` tanımdaki simgede bitişik harf bırakmaz; kaydeden tuval ham `F_c` çizen görünümü düşürür. Simgeyle aynı yazılan sözcük ("en" ile `e_n`) `tests/build/support/symbols.ts` içindeki `SAME_AS_WORD` listesine sayfanın adıyla yazılır. Sayfanın hiçbir yerinde alt simgeli yazılmamış büyüklüğü ve alt simgesi düşürülmüş olanı (`η_C` yerine `η`) ortak testler bulmaz; ikincisini sayfanın derleme testinde formüle bağla (örnek: `carnot-cevrimi.test.ts`).

## 4. Görevler ve hazır ayarlar

**4.1 Görevin tamamlandığı durumları ızgarada say; açılıştan ve gösteri sonundan en az dört beş kaydırıcı değeri tamamlasın.**
- Neden: Üç basınç'ta dar bir hedef penceresi 59 giriş hızının 36'sında hiçbir boğaz alanıyla tutmuyordu. Öbür kontrolün her değerinde de, hedef fiziksel olarak ulaşılabiliyorsa bir çözüm olmalı. Kanat'ın ikinci görevi bilinçli istisnadır: tek durum tamamlar, ama hedef görünür ve yuvarlak bir değerdir (0°).
- Nasıl korunur: Süreklilik, Üç basınç, Venturi, Pitot, Sifon, Eğri jet ve Kanat'ın görev testleri (`tests/build/pages/`). Son üçü hem ızgarada tamamlayan durumları hem açılıştan ve gösteri sonundan tamamlayan değerleri sabitler; örnek olarak onları al. Venturi ve Pitot tamamlayan adımların listesini, Süreklilik görevlerin hedef değerlerini sabitler; Üç basınç yalnızca en az bir çözüm arar. Hidrostatik'in ilk görevi `tests/unit/hydrostatic-sim.test.ts` içinde sayılır (58 durum). Bernoulli'nin böyle bir testi yoktur.

**4.2 Izgarayı yalnızca sayfada gerçekten kontrol olan parametreler üzerinde döndür.**
- Neden: Sifon'da derinlik kaydırıcısı ön bilgiden silinince görev ulaşılamaz oluyordu, ama derleme ve birim testleri geçiyordu.
- Nasıl korunur: derleme testlerindeki `grid` işlevleri kontrol olmayan parametreyi açılış değerinde tutar (`controls.has`).

**4.3 Hedefi ve başarı cümlesini mutlak değerle yaz; her görevi hem açılıştan hem gösteri sonundan dene.**
- Neden: Venturi'de "farkı iki katına çıkar" görevi, gösteriden sonra farkı yarıya indirtiyordu ve başarı cümlesi yanlış oluyordu.
- Nasıl korunur: "görevler mutlak hedefli" testleri (`tests/build/pages/`).

**4.4 Hedef cümlesi koşulu aynen anlatsın ve öğrencinin çizimde gördüğüyle uyuşsun; başarı cümlesi tamamlayan her durumda doğru olsun.**
- Neden: Üç basınç'ta görev "sol tüpü boşalt" diyordu; tüp gerçekten boşalınca görev tamamlanmıyordu, tamamlandığında tüpte su duruyordu.
- Nasıl korunur: onay cümlelerini tamamlayan her durumda sınayan testler (Üç basınç, Venturi ve Pitot'un derleme testleri).

**4.5 Koşulu, tablodaki yuvarlanmış değerle hiçbir durumda çelişmeyecek biçimde seç.**
- Neden: Pitot'ta tablo "20,0 m/s" yazarken "en az 20" görevi tamamlanmıyordu. Eğri jet'te tablo "25 Pa" yazarken "25'in altı" görevi tamamlanıyordu; eşik 24,5 Pa oldu.
- Nasıl korunur: Pitot, Sifon, Eğri jet ve Kanat'ın görev testleri ham koşul ile biçimlenmiş değeri bütün ızgarada karşılaştırır.

**4.6 Hiçbir hazır ayar, ızgaranın hiçbir durumundan bir görevi tamamlamasın.**
- Neden: Hazır ayar atladığı kontrolü öğrencinin değerinde bırakır, bu yüzden sonuç başlangıca bağlıdır. Sifon'da "Tepe 8 m" bir kenar durumda birinci görevi tamamlıyordu ve kaldırıldı.
- Nasıl korunur: Sifon, Eğri jet ve Kanat'ta her hazır ayarı her durumdan başlatan testler. `validate.ts` yalnızca açılışı ve gösteri sonunu denetler.

**4.7 Hazır ayar, sabit kaldığını göstereceği şeyi oynatmasın; sayfadaki kontrol ise o parametreyi atla.**
- Neden: Venturi'nin "Hat basıncı iki katı" ayarı giriş hızını da değiştiriyordu; ibre sıçrıyor, öğrenci dersin tersini görüyordu.
- Nasıl korunur: `validate.ts`, kontrol olmayan parametrenin atlanmasını ve değerin kırpılmasını derleme hatası sayar.

**4.8 Fikri hazır ayarın açıklamasına yaslama.**
- Neden: Açıklama dokunmatik ekranda görünmez, yalnızca `title` olarak durur. Venturi'de ayarın neyi gösterdiğini söyleyen tek cümle oradaydı.

**4.9 Görevi gösteri sonundan tek dokunuşla tamamlanır bırakma; gösteriyi de görevin hedefinde bitirme.**
- Neden: Kanat'ın eski ikinci görevi ("en az 300 N/m") gösteriden sonra yalnızca simetrik kanat seçilince tamamlanıyordu ve değiştirildi.
- Nasıl korunur: koşul açılışta ya da gösteri sonunda sağlanıyorsa `validate.ts` derlemeyi durdurur. Tek dokunuşu yalnızca sayım gösterir.

**4.10 İpucu gerçekten ekranda olan bir şeyi göstersin ve tek biçimde okunsun.**
- Neden: Sifon'un ipucu "sınır, tepe ile çıkış arasındadır" diyordu; çizimdeki sınır çizgisi ise tepenin üstündeydi. "Tepe ile çıkış arası en çok yaklaşık 10 m olabilir" biçimine döndü.

## 5. Quiz, kartlar ve yanılgılar

**5.1 Her yanılgıyı bir madde sınasın ve o yanılgıya sahip öğrencinin vereceği cevap seçeneklerde bulunsun.**
- Neden: Pitot'un ikinci maddesi "gösterge gerçek hızı okur" yanılgısına bağlıydı, ama seçeneklerde gerçek hız yoktu. Kanat'ın üçüncü maddesinin bir ara sürümünü yanılgı sahibi de doğru cevaplardı.
- Nasıl korunur: `validate.ts` yalnızca bağın varlığını denetler; bağın anlamını doğrulayıcı okur.

**5.2 Maddeyi yeni bir durumda sor: kapıyı, simülasyonun kolunu, görevin az önce yaptırdığını ya da başka bir sayfanın maddesini tekrar etme.**
- Neden: Eğri jet'in üçüncü maddesi yarıçap büyüyünce farkın ne olacağını soruyordu; birinci görev bunu yeni yaptırmıştı. Yerine iki düzeneğin karşılaştırması geldi. Yine de madde çekirdekten cevaplanabilmelidir (README). Kanat'ın üçüncü maddesinin ilk sürümü, Bernoulli'nin son maddesini (kimliği `q6`; aynı yanılgı, aynı soru: akışkanı ne hızlandırır?) başka bir düzenekte soruyordu ve değiştirildi.
- Nasıl yapılır: maddenin `misconception` kimliğini `src/content/cards/` içinde ara; aynı yanılgıya bağlı eski maddeleri ve bilgi kartlarını oku. Düzeneği değiştirmek yetmez, soru da farklı olmalı. Bunu test bulmaz.

**5.3 Doğru cevabı çekirdekte, ipucunda, hazır ayar açıklamasında ya da kartta aynen yazma; bir ilişkiyi üç yerde aynı sözlerle tekrar etme.**
- Neden: Eğri jet ve Kanat'ta bazı doğru seçenekler gövdeden ya da yanılgı kartından neredeyse kopyaydı; madde kavramayı değil metni tanımayı ölçüyordu. Sifon'da dört kat derinlik ile iki kat hız ilişkisi maddede, bilgi kartında ve yanılgı kartında birden vardı.
- Nasıl korunur: son üç sayfanın quiz testleri doğru seçeneği gövdede ve "Akılda kalsın"da arar. İpucu, tablo ve Derinleş kartlarına elle bak.

**5.4 Doğru seçeneği uzunluğuyla ya da biçimiyle ele verme.**
- Neden: Pitot'ta doğru seçenek en uzundu. Kanat'ın bir ara sürümünde yalnızca doğru seçenek gerekçesizdi. Seçenekler benzer uzunlukta ve aynı yapıda olsun.
- Nasıl korunur: Pitot, Sifon, Eğri jet ve Kanat'ta uzunluk testi (`correctLength`). Biçim farkını test görmez.

**5.5 Yarı doğru çeldirici yazma; sorunun varsayımlarını soruda söyle.**
- Neden: Sifon'da "hortumu alçaktan geçiririm" seçeneği, açıklamaya sürtünme girince yarı doğru oluyordu. Pitot'ta "dış basınçla orantılıdır" sabit sıcaklıkta doğruydu. Eğri jet'te levhanın uzunluğunun sabit olduğu söylenmeyince kuvvet sorusu belirsizdi.

**5.6 Açıklamada yanılgıya pay bırakma.**
- Neden: Kanat'ta "taşımanın geri kalanını saptırma verir" cümlesi, taşımanın yüzde 8'i yol farkından geliyormuş gibi okunuyordu. Yanlış kuramın sayısı gerçek kuvvetin parçası değildir.
- Nasıl korunur: Kanat'ın derleme testinde, birinci maddedeki "geri kalan" yasağı.

**5.7 Quiz seçeneğine bir hazır ayar düğmesinin adını verme; "A:" gibi etiketi değerinden koparma.**
- Neden: Kanat'ta "Sıfır taşıma" hem düğme hem seçenekti; ekran okuyucuda ve testte iki öğe çıkıyordu. Eğri jet'te 320 px'te "A:" satır sonunda kalıyordu; araya bölünemez boşluk konur.

## 6. Derinleş

**6.1 Çözümlü örneği sabit sayılarla yaz; hiçbir cümlesi "şu an simülasyonda" demesin ve sayıları başka sayfanınkini tekrar etmesin.**
- Neden: Venturi'nin örneği göstergenin 187,5 kPa okuduğunu olgu gibi yazıyordu; öğrenci o an 30 ya da 120 kPa görüyordu.

**6.2 Her çarpanı birimiyle yaz ve her simgeyi ilk kullandığı yerde tanımla.**
- Neden: Sifon'da "1000 × 9,81 × 4,0 Pa" yazımı "4,0 Pa" diye okunuyordu. Kanat'ın türetiminde a ve β hiç tanımlanmamıştı; "bu kanatta" sözü de üç kanatlı sayfada belirsizdi.

**6.3 Türetimin sonucunu olduğu kadar gerekçesini de sına.**
- Neden: Kanat'ta varış farkının ilk gerekçesi ters işaret veriyordu. Eleştirmen buldu, gerekçe sayfaya girmeden yeniden türetildi.

**6.4 Yaklaşık eşitliği "eşittir" diye, mutlak ile gösterge basıncını tek sözcükle yazma.**
- Neden: Eğri jet'te "logaritma t/R'ye eşittir" yalnızca ince jette yaklaşık doğrudur. Sifon'un kartında "basınç dört katıdır" yalnızca gösterge basıncı için doğruydu.

**6.5 Gerçek dünya kartında modelin neyi açıklayıp neyi açıklamadığını ayır; doğrulanmamış genelleme yazma.**
- Neden: Eğri jet'ten saç kurutma makinesindeki top kartı çıktı, çünkü açıklaması tartışmalıydı. Kanat'ta "akrobasi uçakları simetrik kanatlıdır" yerine "simetrik profilli bir kanat" dendi. Hüküm [planın](PLAN.md) gerçek, kısmi ve yanlış atfedilen ayrımına uyar.

**6.6 "Nerede bozulur?" cümlesini ulaşılabilen her yönde düşün.**
- Neden: Kanat'ta ayrılma yalnızca üst yüzey için yazılmıştı; aralığın eksi ucunda alt yüzeyde olur.

**6.7 Kaynak uydurma: baskı, sayfa, cilt ya da yıl emin değilsen yazılmaz.**
- Neden: Son sayfalarda yalnızca planın adını verdiği ya da depoda bulunan kaynaklar kullanıldı. "Kaynak doğrulanmalı" notu öğrenciye gösterilmez; hakem notuna yazılır (3.7).

## 7. Simülasyon kodu

**7.1 Çizim yetiyorsa seçenek ekle; yeni büyüklük ya da kontrol gerekiyorsa yeni simülasyon yaz.**
- Neden: Plan Sifon için var olan simülasyona seçenek öngörmüştü; serbest jet, tepe basıncı ve buhar sınırı hiçbirinde yoktu ve dördüncü simülasyon gerekti. Üç basınç, Venturi ve Pitot'un ana farkı çizimdi, seçenek yetti (Pitot'un birkaç ek büyüklüğü yalnızca kendi tanımındadır).
- Nasıl korunur: seçenek sözleşmesi `viewOptions` ve `forView` (`src/lib/sim/types.ts`); gerekçe ADR-0002 eklerinde. Adımlar sondaki "Var olan simülasyonu kullanan sayfa" listesindedir.

**7.2 Fiziği saf işlevlerde yaz ve ikinci bir yoldan doğrula.**
- Neden: Kanat'ta yüzey basıncının integrali ile ρV∞Γ, Eğri jet'te iki uç hız profili ile ince jet formülü karşılaştırıldı. Tek yoldan hesaplanan sayı kendi hatasını göstermez.
- Nasıl korunur: `tests/unit/airfoil.test.ts`, `walljet.test.ts`, `siphon.test.ts`.

**7.3 Yerleşimi, çizimi ve metni saf modüllere ayır; bileşen yalnızca durumu okuyup çizdirsin.**
- Neden: Çakışma, orantı ve kilit ancak o zaman tarayıcısız, bütün ızgarada sınanır. Çakışma kutusunun payı ile çizimin payı da tek kaynaktan gelsin.
- Nasıl korunur: `geometry.ts`, `labels.ts`, `renderer.ts`, `text.ts` düzeni ve kaydeden sahte tuval (`tests/unit/support/recording-canvas.ts`).

**7.4 Çizimi belirlenimli yap: aynı durum aynı kareyi versin, rastgelelik kullanma.**
- Neden: Kanat'ın zerreleri saf bir işlevden gelir; hareket azaltılmış kare bu yüzden sabittir ve sınanabilir.
- Nasıl korunur: son üç spec dosyası, gösteri sonu karesinin özetini aradan zaman geçtikten sonra yeniden karşılaştırır.

**7.5 Sayısal izlemede adımı küçült; zerreyi ya da çizgiyi yüzeyde takılı bırakma.**
- Neden: Kanat'ın denemelerinde sabit adımla izlenen zerre burunda, bazı akım çizgileri gövdede takılıyordu. Adım yarılama ikisini de çözdü.
- Nasıl korunur: `tests/unit/airfoil.test.ts` bunu bütün durumlarda denetler.

**7.6 Hareketli sahnede parametre değişince bekleme sayacını sıfırla.**
- Neden: Kanat'ın denemesinde öğrenci açıyı değiştirince sonuç karesi hemen kaybolabiliyordu. Artık her ayarın sonucu en az 2,5 s kalır.
- Nasıl korunur: `airfoil-view.test.ts` ("duman döngüsü") ve `kanat-lab.spec.ts`.

**7.7 Ağır hesabı ilk çizimin önüne koyma; önce ucuz kareyi çiz, gerisini boşta hazırla.**
- Neden: Kanat'ta ilk çizim dumanın hesabını bekliyordu ve yavaşlatılmış işlemcide 200 ms ölçütünü yedi koşunun beşinde aştı. Şimdi önce dumansız kare çizilir. Ölçümü makine boştayken al; yük altındaki sayı bağlayıcı değildir.

**7.8 Sayfaya özgü aralığı ve büyüklüğü sayfanın kendi tanımına koy, paylaşılan tanımı genişletme.**
- Neden: Venturi için suyun basınç aralığı 400 kPa'ya çıkarılınca Bernoulli'nin kaydırıcısı da değişti. Aralık sayfaya özgü tanıma taşındı.
- Nasıl korunur: `forView`; `tests/unit/venturi-probes.test.ts` seçeneksiz çizimin çağrı dökümünü sabitler.

**7.9 Ortak renk ve yardımcıyı `src/components/sims/shared/` içinden al; yalnızca dosya içinde kullanılan adı dışa aktarma.**
- Neden: Sifon zemin rengini elle kopyalamıştı; ortak renk değişseydi delik lekeye dönerdi. Kanat'ta yaklaşık 25 ad gereksiz yere dışa açıktı.

**7.10 `normalize` değeri hem aralığa hem adıma oturtsun.**
- Neden: Kanat'ta açı aralığa sıkıştırılıyor ama adıma oturmuyordu; ara değer önbelleğe yeni anahtar ekleyebilirdi.

## 8. Testler

**8.1 Metindeki her sayıyı modele bağla.**
- Neden: Üç basınç'ta quiz açıklamalarındaki, ipucundaki ve gerçek dünya kartındaki bazı sayılar değiştirilince bütün testler geçiyordu.
- Nasıl korunur: `content.test.ts` içindeki `scanNumbers` kapıyı ve hazır ayar açıklamalarını her sayfada tarar. Geri kalan metin için sayfanın kendi testini yaz; modelin yazmadığı sayıyı nedeniyle fikstürün `unmodeled` alanına koy.

**8.2 Bir metni koruyan test o metni okusun: sayıları, doğru seçeneğin kimliğini, her seçeneğin tam metnini ve yön sözcüklerini.**
- Neden: Eğri jet'te bir döngü yalnızca modeli hesaplıyordu. Kart "iki katına" yerine "dört katına" yazınca, açıklama "küçülür" yerine "büyür" deyince testler yeşil kaldı.
- Nasıl korunur: örnek, Kanat'ın "quiz maddeleri METİNLERİYLE modelden" testi: yön sözcükleri modelin eğiliminden türer.

**8.3 Her yeni testi ürünü bir kez bozarak dene; yön bildiren cümlede sözcüğü ters çevir.**
- Neden: Düşmeyen test korumaz. Bağımsız doğrulayıcıların test bulgularının çoğu böyle bir bozmayla çıktı. Hangi bozmanın hangi testi düşürdüğünü raporda yaz.

**8.4 Beklenen değeri ürünün aynı işlevinden alma; kendiliğinden doğru olan denetim yazma.**
- Neden: Sifon'da zikzak testi çizimi değil geometri işlevini okuyordu, engel kutuları da ürünün kendi listesinden geliyordu; ikisi de bozulunca test geçti. Kanat'ta bir denetim taşıma sıfırken her zaman doğruydu.
- Nasıl korunur: örnek, `siphon-view.test.ts` ve `walljet-view.test.ts` (çizim kaydından, engel listesinden bağımsız).

**8.5 Saf işlevi sınadıktan sonra görünümün onu gerçekten kullandığını da sına.**
- Neden: Aynı açık dört sayfada çıktı: Üç basınç'ta çizim seçeneğinin yolu, Venturi'de kayıp bildirimi, Pitot'ta kilidin tuvale geçişi, Eğri jet'te ekran okuyucu özeti. Bağlantı koparılınca testler geçiyordu.
- Nasıl korunur: fikstürün `legend` ve `tableEnd` alanları, `dist.test.ts` içindeki çizim seçeneği testi, spec dosyalarının kilit ve özet adımları. Var olan teste adım ekle, yeni test açma.

**8.6 Tuvali okuyan uçtan uca testte önce tuvali ekrana getir.**
- Neden: Ekran dışındaki tuval çizilmeyebilir; test eski ya da boş kareyi okur.
- Nasıl korunur: `scrollIntoViewIfNeeded` kalıbı (`kanat-lab.spec.ts`).

**8.7 Uçtan uca bozma denemesini yeniden derleyerek, `CI=1` ile ve boş bir portta koş.**
- Neden: `CI` yokken Playwright açık kalmış sunucuyu yeniden kullanır ve bozulmamış derlemeyi sınar. Ayrı port `E2E_PORT` ile verilir.
- Nasıl korunur: `playwright.config.ts` içindeki `reuseExistingServer`. Örnek: `pnpm build && CI=1 E2E_PORT=5010 pnpm test:e2e -g "kanat"`.

**8.8 Büyük ızgara testinde ihlalleri bir listede topla, her karşılaştırmada `expect` çağırma.**
- Neden: Pitot'un çakışma testi 5 s'lik sınıra dayanıyordu ve paralel koşuda rastgele düşüyordu.
- Nasıl korunur: `tests/unit/venturi-pitot.test.ts` içindeki `failures` kalıbı.

**8.9 Test bütçesinde kal: sayfa 8, yeni simülasyon 5 uçtan uca test ekler; gerisi birim ve derleme testidir.**
- Neden: Sekiz test fikstürden kendiliğinden gelir. Simülasyonun beş testinin ikisi de kendiliğinden gelir, üçü görünümün spec dosyasına yazılır.
- Nasıl korunur: `pnpm test:budget` (`scripts/test-budget.mjs`). Hiçbir test atlanmaz, kapatılmaz ya da zayıflatılmaz.

**8.10 Derleme testi, kapının tek doğru seçeneğini modelden türetsin.**
- Neden: İki sayfada `correct: true` yanlış seçeneğe taşındı ve hiçbir test düşmedi.
- Nasıl korunur: örnek, `rezonans-ve-faz.test.ts` ("kapının tek doğru seçeneği gösteri sonundaki modelin söylediğidir") ve `euler-burkulmasi.test.ts`. Doğru seçeneklerin listesini bütünüyle karşılaştır: tek öğeli olmalı ve kimliği modelin sonucundan çıkmalı.

**8.11 Derleme testi, her hazır ayarın durumunu ve açıklamasındaki sayıları modelden hesaplayıp karşılaştırsın; hazır ayar, sayfanın kendi geçerlilik koşulunun içinde kalsın.**
- Neden: Euler sayfasında bir hazır ayar akmayı aşıyordu; sayfa ise elastik burkulmayı anlatır.
- Nasıl korunur: `content.test.ts` açıklamadaki sayıları her sayfada tarar; durumu ve koşulu sayfanın kendi testi sınar (örnek `euler-burkulmasi.test.ts`, "hazır ayarlar: …").

**8.12 Çizimin yönü ya da biçimi kritik bir bilgi taşıyorsa birim testi onu kaydeden tuvalle sınasın.**
- Neden: Mohr'da 2θ yayının yönü, burkulmada lama kesitinin yönü testsizdi; ikisi de ters çizilebilirdi.
- Nasıl korunur: örnek, `mohr-view.test.ts` ("yaylar saat yönünün tersine") ve `buckling-view.test.ts` ("lama kesiti"); tuval `tests/unit/support/recording-canvas.ts` içindedir.

## 9. Erişilebilirlik

**9.1 Eksi değer alabilen kontrolü sözle okut; adı eksi değerde yanlış olmasın.**
- Neden: Sifon'da "yüzeyin altındaki derinliği" kaydırıcısı "−0,5 m" okunuyordu. Şimdi "yüzeyin 0,5 m üstünde", Kanat'ta "burun 8° yukarı" denir.
- Nasıl korunur: tanımdaki `valueText`, fikstürün `demo.valueText` alanı ve `siphon-view.test.ts`.

**9.2 Ekran okuyucu özeti her kontrolün değişikliğini yansıtsın; test her kontrolü oynatsın.**
- Neden: Eğri jet'te test yalnızca yarıçapı oynatıyordu; hızı yok sayan özet geçerdi.
- Nasıl korunur: `airfoil-view.test.ts` ("özet her kontrolü söyler") ve `egri-lab.spec.ts` içindeki kaydırıcı testi.

**9.3 Ekran okuyucu metnini tam cümleyle ve renk adı vermeden yaz.**
- Neden: Kanat'ın ilk metni "üstteki 17,2 ms önce." diye yüklemsiz bitiyor ve "Pembe ok" diyordu.

**9.4 Hareket azaltılmış kareyi ayrıca tasarla.**
- Neden: Üç basınç'ta durağan karede hız okları tüplerin yatay kollarının arkasında kalıyordu; hareket olmayınca hız neredeyse görünmüyordu.

**9.5 Tezgâhın son kontrolünün altında yeterince içerik bırak; klavyeyle 1280x800 ve 1024x768'de dene.**
- Neden: Geniş düzende klavyeyle son ipucuna gidilince yapışık çizim üst çubukların altına itilebiliyordu. Sifon bunu tabloya bir satır ekleyerek çözdü, Eğri jet'te laboratuvara bir geri kaydırma eklendi.
- Nasıl korunur: `tests/e2e/layout-robustness.spec.ts`, klavye odağı testi (her sayfada). Test, çizimle birlikte ekrana sığan kontrolde çizimin hiç örtülmemesini ister; sığmayan kontrolün sınırı bölüm 11'dedir.

**9.6 Geniş metin aralığında ve %200 yazıda dene.**
- Neden: Tarayıcı CSS harf aralığını tuval yazısına da uygular; etiketler genişler. Kanat bu yüzden yazı ölçüsü değişince yeniden yerleşir.
- Nasıl korunur: `site-text-spacing.spec.ts`, `layout-robustness.spec.ts` ve görünümün 320 px testi.

## 10. Süreç

**10.1 Uygulamadan önce birbirinden farklı tasarımları çalışan denemelerle karşılaştır, bağımsız bir eleştirmene okut ve kararı yaz; denemeyi ürüne olduğu gibi taşıma.**
- Neden: Pitot'un su ve yağ fikri, Eğri jet'in dirseği ve Kanat'ın basınç okları bu turda elendi. Sifon'un elenen kadran göstergesi, anahtarı ve testleri ürüne alınmadı. Ana dal ilerlediyse paylaşılan dosyaları elle birleştir.

**10.2 Sayfayı, onu yazmamış birine doğrulat; fiziği ayrı hesaplasın, sayfayı tarayıcıda kullansın, ürünü bozsun.**
- Neden: Birim ve derleme testleri yeşilken kanadın içindeki yazı, kopuk test bağları ve cevabını veren quiz maddeleri böyle bulundu.

**10.3 Düzeltmeyi de bağımsız incelet.**
- Neden: Kanat'ta en ağır bulgu düzeltme turunda doğdu: yeni quiz açıklaması yanlış fizik ima ediyordu ve test o cümleyi harfi harfine sabitlemişti. Eğri jet ve Sifon'da "kapandı" denen bazı maddeler yarım kapanmıştı.

**10.4 "Geçiyor" deme, koş ve çıktıyı yaz.**
- Neden: Sifon'un ilk turunda "derleme geçiyor" dendi, altı derleme testi kırıktı.
- Sıra: yeni sayfada önce `pnpm build && pnpm reserve`, laboratuvarın veya quizin boyu değiştiyse `pnpm build && pnpm reserve --page <slug>`; ayrılan yer kaydı olmayan sayfada `pnpm test` düşer (12.9). Sonra `pnpm check`, `pnpm test`, `pnpm build`, `pnpm test:dist`, `pnpm test:budget` (beşini bu sırayla `pnpm verify` koşar), `pnpm reserve --check --page <slug>` ve sayfanın uçtan uca testleri. Bütün sayfaları açan `pnpm reserve --check`, yalnızca ortak kod ya da şablon değiştiyse gerekir; uçtan uca testlerin tamamını CI koşar. `pnpm verify` içindeki derleme atlanmaz: ölçülen değerler sayfaya onunla girer.

**10.5 Karar belgesindeki ve rapordaki sayıyı da modele karşı sına.**
- Neden: Kanat'ın kararı yol oranını 1,0157 yazıyordu, model 1,0155 verdi. Sifon'un tasarım raporunda da iki yanlış vardı; sayfa onlardan kopyalansaydı hata yayımlanırdı.

**10.6 Paylaşılan bir dosyaya dokununca öbür sayfaların testlerini de koş ve bu etkiyi yaz.**
- Neden: Yanılgı kartları, `format.ts`, simülasyon tanımları ve şablon birden çok sayfayı besler. Kanat'ta terim değişikliği Bernoulli'nin kartına ve konu dosyasına da uzandı.

**10.7 Laboratuvarın ya da quizin boyu değişince ayrılan yeri yeniden ölç; yalnızca kendi sayfanı.**
- Neden: Ayrılan yer ölçülmüş veridir; madde değişince eskiyebilir. Kanat'ın yeni maddeleri quiz satırının yeniden ölçülmesini gerektirdi. Bütün sayfaları yük altında yeniden ölçmek ise öbür sayfaların değerlerini nedensiz oynatıyordu; üç dalda elle geri alındı.
- Nasıl korunur: `pnpm reserve` yalnızca dosyası olmayan sayfayı, `pnpm reserve --page <slug>` yalnızca o sayfayı ölçer; öbür dosyalara dokunmaz. Sonra `pnpm reserve --check --page <slug>`. `--all` yalnızca merdiven ya da şablonun boyu değişince koşulur.

## 11. Site düzeyinde kabul edilmiş sınırlar

Bunlar bilinir ve sayfa içinde çözülmeye çalışılmaz. Değiştirmek şablon ya da site işidir. Kapı, ayrılan yer ve klavye odağı sınırlarının ayrıntısı ADR-0002'de, "Kabul edilen sınırlar" başlığındadır.

- **Kilitli kapının altındaki metin cevabın yönünü sezdirir.** Çekirdek ve Derinleş kapı açılmadan okunur. Çekirdeğin gizlenmesi şimdilik yapılmayacak; 2.2, 2.3 ve 2.4 yine geçerlidir.
- **Kilitliyken canlı değerler gösteri sonunu gösterir.** "Şu an" sözü o anda bulanık tablodaki değerle uyuşmayabilir.
- **Yanılgı etiketi quizde soru başınadır, seçenek başına değil.** Başka bir hatayla yanlış cevap veren öğrenci de sorunun etiketini görür.
- **Sabit ve orantılı ölçek en küçük durumlarda birkaç piksellik ok verir, bazı geniş ekran karelerinde boşluk bırakır** (Eğri jet, Sifon). Ölçek bunun için değiştirilmez.
- **Geniş ama alçak ekranda klavye odağı çizimin üstünü örtebilir.** Kontrol ile çizim ekrana birlikte sığmıyorsa kontrol bütünüyle görünür, çizimin yalnızca sığmayan üst kısmı çubukların altında kalır. ADR-0002'deki ölçümler kontroller çizimin altındayken alındı; geniş ekranda kontroller artık çizimin yanındadır (ADR-0005), kural ise sürer (9.5).
- **Daha önce gelmiş öğrencinin laboratuvarı ayrılan yerden uzundur**; ölçüm ilk ziyarete göredir.
- **Bir görevin tamamlandığı anda kare 50 ms'yi aşabilir.** Kartın kilidini açan iş şablondadır; Kanat'ın sürükleme ölçütü bu anı saymaz.
- **Küçük yardımcıların (`clamp`, `boxOf` gibi) görünümler arasındaki kopyaları** ayrı bir temizlik işidir.
- **%200 yazıda okuma tablosu kendi kutusu içinde yana kayabilir;** sayfa taşmaz.

## 12. Derlemeyi ve testleri kıran bilinen tuzaklar

- **12.1 KaTeX'te Türkçe harf.** Matematik kipinde ASCII dışı harf derlemeyi durdurur; Türkçe sözcüğü `\text{}` içine yaz (`src/lib/math/katex-options.ts`, `strict`).
- **12.2 Sayı ile birim arasındaki boşluk.** Sıradan boşlukla yaz ("5 kPa"): YAML metnini şema, MDX gövdesini derlemedeki `remarkTieUnits` dar bölünemez boşluğa (U+202F) çevirir. Elle bağlanan tek yer simülasyon tanımındaki metinlerdir (`hint` alanı; `tieUnits` ile). Sayı ile birim ayrı biçimdeyse ("**5** kPa") bağlanmaz ve derleme testi düşer. Listede olmayan birimi hiçbir şey bağlamaz ve hiçbir test yakalamaz; yeni birim iki satırdır: `src/lib/units.ts` içindeki `UNITS` listesinde ve `tests/unit/format.test.ts` içindeki örneklerde, ikisinde de sıradaki yerine. Fikstürün `units` alanını hiçbir test okumaz; onu doldurmak yetmez.
- **12.3 Çift oran.** "Saniyede 2 L/s" yazımı derleme testinde düşer.
- **12.4 Tire.** İçerikte ve arayüz metinlerinde uzun tire (U+2014) ve kısa tire (U+2013) yasaktır; aralığı klavyedeki tire tuşunun verdiği karakterle (U+002D, "-") yaz. Eksi işareti (U+2212, "−") yasak değildir. Değeri olmayan okumanın tek başına "—" işareti serbesttir.
- **12.5 Hazır ayar açıklamasındaki sayı.** Simülasyon o ayarda, atlanan kontrolün her değerinde aynı sayıyı göstermelidir.
- **12.6 "Sıra sende" cevabı.** Modelin biçimlendirdiği cevap, alanın kabul payı içinde kalmalıdır. Soruyu yazarken doğru cevaba en yakın iki yanlış yolu da hesapla. Biri payın içine düşüyorsa önce veriyi değiştir (rastlantı payla çözülmez), yetmezse payı daralt, ama doğru yoldan gidip yuvarlayanı eleme. Hemen üstteki çözümlü örneğin ve kapının sayısı da yanlış yoldur: kopyalanınca doğru çıkmamalıdır. Yanlış yolları ve kaba yuvarlamaları `tests/build/wrong-answers.test.ts` tablosuna satır olarak ekle; örneğin sayısını aynı dosya kendisi arar.
- **12.7 Kapı etiketleri ile açılış cümlesi.** Seçeneklerdeki beş ve daha çok harfli sözcüklerin ilk beş harfi açılış cümlesinde geçemez. Yasaklı kısa sözcük seçerken alt dizelere dikkat et: "az", "yazar" içinde de geçer.
- **12.8 Betikle çalışan düğme.** `dist.test.ts` her sayfada en az bir tane ister: formülde vurgu terimi, gövdede hazır ayar düğmesi ya da `preset` taşıyan bir gerçek dünya kartı.
- **12.9 Ayrılan yer kaydı.** Yeni sayfa için `pnpm reserve` koşulmadıysa `tests/unit/reserve.test.ts` düşer.
- **12.10 Fikstür ve derleme testi.** Derlenmiş sayfanın fikstür dosyası yoksa `pnpm test:budget` ve derleme testleri, `tests/build/pages/<slug>.test.ts` dosyası yoksa derleme testleri düşer. Fikstürdeki `sim`, içerikteki ve derlenmiş sayfadaki simülasyonla aynı olmalıdır; simülasyonsuz sayfada `null` yazılır. Quiz ya da lejant değişince fikstürdeki düğme adları da değişir.
- **12.11 Eski `dist/`.** Derleme testleri ve bütçe bekçisi, kaynaktan eski derlemeyle koşmaz; önce `pnpm build`. Şema ya da dönüşüm değiştiyse `pnpm build --force`.
- **12.12 Sınırlar.** Görev ipucu en çok 35, hazır ayar açıklaması en çok 25 sözcüktür. "Akılda kalsın" en az üç farklı türde veri ister. İlk formül `depth: true` taşıyamaz.

## Yeni sayfa için denetim listesi

Teslimden önce işaretle. Parantezdeki sayı kuralın numarasıdır.

- [ ] Gösteri sonu karesi hareketsizken fikri gösteriyor; başka sayfanın görüntüsü değil (1.1, 1.6).
- [ ] Ana etki 390 ve 320 px'te ölçüldü ve yazıldı (1.3).
- [ ] Ölçek sabit, sıfır fiziksel; aralığın uçlarına görüntüyle bakıldı (1.4, 1.5).
- [ ] Tutamaç, ok ve yazı çakışmaları bütün ızgarada sınandı (1.7, 1.8, 1.9).
- [ ] 1280x800'de sahne kutuyu dolduruyor (1.10).
- [ ] Kilitli sayfanın görünen metni baştan sona okundu; cevap aynen ya da sonucuyla yazmıyor (2.2, 2.3, 2.4).
- [ ] Kilitli tuval, tablo ve ekran okuyucu metni cevabı taşımıyor (2.5).
- [ ] Açılış cümlesi fiziksel olarak savunulabilir; fikstürün `lede` alanı yazıldı (2.6).
- [ ] Cümle tablosu yazıldı; her çekirdek cümlesi her durumda doğru (3.1, 3.3).
- [ ] Çekirdeği yanlışlayan kontrol açılmadı (3.2).
- [ ] Nedensellik dili doğru: hız basıncın nedeni diye yazılmıyor; genel cümleler aynı kartın ve sayfanın öbür cümleleriyle çelişmiyor (3.5, 3.6).
- [ ] Terimler tek; öbür sayfaların kartlarıyla çelişki yok; doğrulanmamış terimler hakem notunda (3.7, 3.8).
- [ ] Simgeler formüldeki gibi alt simgeli yazıldı; çizimdeki alt simge 320 px'te okunuyor (3.12).
- [ ] Çekirdek süresi ölçüldü ve en çok 420 s (3.10).
- [ ] Var olan bir sayfadan yeni sayfaya en az bir bağ açıldı; kaynak cümle hedefin kapısının cevabını söylemiyor (3.11).
- [ ] Görev ızgaraları açılıştan ve gösteri sonundan sayıldı; tek dokunuşla biten görev yok (4.1, 4.3, 4.9).
- [ ] Hedef cümlesi koşulu aynen anlatıyor; başarı cümlesi görevi tamamlayan her durumda doğru (4.4).
- [ ] Ham koşul ile tablodaki yuvarlanmış değer her durumda aynı sonucu veriyor (4.5).
- [ ] Hiçbir hazır ayar hiçbir durumdan görev tamamlamıyor ve sabit kalması gerekeni oynatmıyor (4.6, 4.7).
- [ ] Her yanılgının maddesi gerçekten onu sınıyor; maddeler yeni durum soruyor, başka sayfanın maddesini tekrar etmiyor (5.1, 5.2, 5.3).
- [ ] Seçenekler benzer uzunlukta ve yapıda; çeldirici yarı doğru değil; açıklama yanılgıya pay bırakmıyor (5.4, 5.5, 5.6).
- [ ] Çözümlü örnek sabit sayılı, birimleri açık (6.1, 6.2).
- [ ] Gerçek dünya kartları modelin sınırını söylüyor; uydurma kaynak yok (6.5, 6.7).
- [ ] Metindeki her sayı ve yön sözcüğü teste bağlı; her yeni test bir bozmayla düştü (8.1, 8.2, 8.3).
- [ ] Beklenen değerler ürünün sınanan işlevinden gelmiyor; kendiliğinden doğru denetim yok (8.4).
- [ ] Kapının doğru seçeneği ve hazır ayarların durumu modelden türetildi; hazır ayarlar geçerlilik koşulunun içinde (8.10, 8.11).
- [ ] Kritik bilgi taşıyan yön ve biçim kaydeden tuvalle sınandı (8.12).
- [ ] Görünümün saf işlevlere bağı ve kilit tarayıcıda sınandı (8.5).
- [ ] Eksi değerler sözle okunuyor; özet her kontrolle değişiyor (9.1, 9.2).
- [ ] Klavyeyle 1280x800 ve 1024x768'de gezildi; %200 yazı ve geniş aralık denendi (9.5, 9.6).
- [ ] Bağımsız doğrulama yapıldı; düzeltmeler de ayrıca incelendi (10.2, 10.3).
- [ ] Paylaşılan bir dosya değiştiyse öbür sayfaların testleri koşuldu ve etki yazıldı (10.6).
- [ ] `git status --short` yalnızca yeni dosyaları, yeni sayfaya bağ veren sayfayı ve `wrong-answers.test.ts` dosyasını gösteriyor (3.11, 12.6, "Yeni sayfa hangi dosyaları ekler").
- [ ] Ayrılan yer yalnızca bu sayfa için ölçüldü; bütün komutlar koşuldu ve çıktıları yazıldı (10.4, 10.7).

## Yeni sayfa hangi dosyaları ekler

Hepsi yeni dosyadır. `<slug>` adresin son parçası (ör. `mohr-dairesi`), `<ad>` simülasyonun anahtarıdır (ör. `mohr`).

Her sayfa:

- `src/content/concepts/tr/<disiplin>/<ders>/<konu>/<slug>.mdx` ve aynı yolda `src/content/cards/tr/…/<slug>.yaml`
- `src/content/misconceptions/<yanılgı>.yaml`: yalnızca yeni yanılgılar
- `src/data/island-reserve/<kavram kimliği>.json`: `pnpm reserve` yazar
- `tests/e2e/support/pages/<slug>.ts`: fikstür
- `tests/build/pages/<slug>.test.ts`: sayfanın derleme testleri

Yeni simülasyon getiren sayfa ayrıca:

- `src/lib/physics/<ad>.ts` ve `tests/unit/<ad>.test.ts`
- `src/lib/sim/<ad>.sim.ts`
- `src/components/sims/<ad>/`: `<Ad>View.svelte`, `stage.ts` ve saf modüller; `tests/unit/<ad>-view.test.ts`
- `tests/e2e/<kısa ad>-lab.spec.ts`
- `docs/sims/<ad>.md`: kapsam, model varsayımları, renk anlamları, bilinen sınırlar

Var olan dosyalardan yalnızca ikisi değişir: yeni sayfaya bağ veren sayfa (3.11) ve "Sıra sende" satırının girdiği `tests/build/wrong-answers.test.ts` (12.6). Kayıt defteri, görünümler, fikstür listeleri ve bütçe yeni dosyaları dizinden bulur. Görünümün `<style>` bloğu kendi JavaScript parçasında iner ve öbür sayfalara girmez; ayrı `.css` dosyası içe aktarma, o her kavram sayfasına yazılır (`shared/sim-view.css` dışında; `tests/build/styles.test.ts` sınar). Tanım ve fizik de yalnızca kendi sayfalarına iner; başka bir simülasyonun `.sim.ts` dosyasını içe aktarma, `await import()` ile de: o tanım da sayfaya inerdi (`tests/build/sim-chunks.test.ts` sınar). İki simülasyonun ortak fiziği `src/lib/physics/` altındadır. README'ye ve ADR'lere sayfa satırı ya da sayı yazılmaz.

Kavram konusunun listesinde (`src/content/topics/…`, `concepts`) yoksa liste değişmez; sayfa yerini ön bilgisinde bildirir: `listing.after` ardına gireceği kavramın kimliği, `listing.title_en` İngilizce adıdır. Listede olan kavramda alan yazılmaz.

`status: draft` sayfa yalnızca içerik dosyalarıyla durabilir: fikstür ve ölçüm `review` ile birlikte eklenir (taslağın fikstürü testi düşürür), derleme testi taslakta isteğe bağlıdır.

Seyrek istisnalar: yeni bir ders açılıyorsa dersin dosyasına (`status: active`), yeni bir birim gerekiyorsa iki dosyaya (12.2) birer satır girer. Var olan simülasyona yeni `sim.view` seçeneği eklemek de o simülasyonun dosyalarını değiştirir (aşağıda). Eski bir sayfadan yeni sayfaya bağ açmak şarttır (3.11), paylaşılan yanılgı kartını güncellemek (aşağıda, 6. adım) değildir; ikisini de ayrı bir commit yap. Paylaşılan bir dosyaya dokunduysan 10.6 geçerlidir.

## Var olan simülasyonu kullanan sayfa

Üç basınç, Venturi ve Pitot böyle yapıldı: Bernoulli'nin simülasyonunu birer `sim.view` seçeneğiyle kullanırlar. Çizim, aralık, akışkan ve büyüklükler olduğu gibi yetiyorsa 1-3. adımlar atlanır. Çizim yetip öbürlerinden biri değişiyorsa 1. ve 2. adım yine gerekir: `forView` tanımı `sim.view` seçeneğine göre seçer.

1. **Seçeneği aynı adla üç yerde bildir.** Sayfa onu ön bilgide açar: `sim.view: { <seçenek>: true }`. Şemada ya da tanımda olmayan seçenek derlemede düşer. Şema değiştiği için `pnpm build --force` ile derle (12.11).
   - Simülasyonun tanımı (`src/lib/sim/<ad>.sim.ts`), `viewOptions`: sayfada sabit kalacak parametreler (`fixed`), birlikte açılamayacağı seçenekler (`excludes`).
   - İçerik şeması (`src/content.config.ts`): `sim` şemasının katı `view` nesnesi.
   - Görünüm sözleşmesi (`src/components/learn/types.ts`): `SimViewOptions` türü.
2. **Sayfaya özgü aralık, akışkan ya da büyüklük** gerekiyorsa `forView` ile seçilen ayrı tanıma koy; paylaşılan tanımı genişletme (7.8). `tests/unit/` içinde bu tanımın aralığını ve öbür tanımların yeni değerleri reddettiğini sına (örnek `pitot-sim.test.ts`).
3. **Çizim:** simülasyonun klasöründe ayrı bir modül (örnek `src/components/sims/venturi/pitot.ts`) ve kendi birim testi (`tests/unit/venturi-pitot.test.ts`). Modülü görünüme bağla: bileşen (`VenturiView.svelte`) seçeneği `options` özelliğinden okur; çizimi (`renderer.ts`), lejantı, tabloyu, ekran okuyucu metnini, tutamacı ve kilidi ona göre seçer (8.5). Seçenek kapalıyken öbür sayfaların değişmediğini göster: seçeneksiz çizimin çağrı dökümü önceki sürümle aynı kalmalı (`venturi-probes.test.ts` ve `venturi-meter.test.ts`, "seçenek kapalıyken"). Başka bir simülasyona ilk seçeneği ekliyorsan bu dökümü değişiklikten önce al.
4. **İçerik ve derleme testleri:** aşağıdaki listenin 6. adımı. Seçeneğin şablondan laboratuvara ulaştığını `dist.test.ts` her sayfada sınar.
5. **Fikstür:** aşağıdaki 7. adım. `legend` ve `tableEnd` seçeneğe özgü olsun; seçenek görünüme ulaşmazsa bunlar düşer (8.5).
6. **Uçtan uca test yazılmaz.** Sayfa yalnızca fikstürden gelen 8 testi ekler; simülasyonun 5'i eklenmez. Kilitli tuval gibi ek denetimi fikstürün `states` listesine bir durum olarak koy; gerisi birim ve derleme testidir. `states` kapı açıldıktan sonra koşar; kilitli sayfayı yeni bir tarayıcı bağlamında aç (örnek: Pitot'un "kapı kilitliyken okumalar görünmez" durumu).
7. **Kalanı ortaktır:** birim (12.2), eski sayfaların bağları, bütçe, ayrılan yer ve belgeler; aşağıdaki listenin 6. ve 9-11. adımları. Yeni simülasyonun neden gerekmediğini ve seçeneğin kararlarını `docs/sims/<ad>.md` dosyasına yaz (yoksa ekle).

## Simülasyonsuz sayfa (Katman C)

Bugün tek örneği Günlük'tür ve planda başkası yoktur ([ADR-0007](adr/0007-simulasyonsuz-sayfa.md)). Önce simülasyonun gerçekten gereksiz olduğunu göster: kavramın değişen bir büyüklüğü varsa bu bölüm sana göre değildir.

Adımlar:

1. **Ölçüt:** en çok üç soru; cevabı "evet" olan iddia geçer, ilk "hayır"da takılır. Alanlar `src/content.config.ts` içindeki `classify` tanımındadır.
2. **Ölçütü sına:** içeriği yazmadan önce ölçütü depodaki bütün gerçek dünya kartlarına (`applications`) ve sayfada geçmeyen en az on örneğe harfiyen uygula. Hükmü kartın `verdict` alanıyla karşılaştır; ayrışan her satırın nedeni yazılı olsun.
3. **Örnekler:** hükmü tartışmasız olanları seç. Takıldığı sorudan sonra cevabı yine "hayır" olan sorular `laterNo` alanına yazılır; bileşen her sorunun cevabını bu iki alandan yazar. Her örneğin üç gerekçesi (`reasons`), bir şeması (`src/components/learn/classify-figures/`) ve cevabı söylemeyen bir `alt` metni olur.
4. **Kalan içerik:** modele dayanan alan yazılamaz; çözümlü örneğin ve quizin cevapları sabittir (`value`), "Sıra sende" `given: {}` yazar. Her sayıyı sayfanın derleme testinde (örnek `tests/build/pages/gunluk-hayatta-bernoulli.test.ts`) `src/lib/physics/` işlevleriyle yeniden hesapla.
5. **Fikstür:** `tests/e2e/support/pages/<slug>.ts` içinde bir `ClassifyFixture`, `sim: null` ile; `PAGES`e girer, `CONCEPTS`e girmez. Uçtan uca test yazılmaz: 8 test döngülerden gelir. Alıştırmayı yürüten adımlar `answerCase` ve `finishCases`tir.
6. **Derleme testleri:** `tests/build/pages/<slug>.test.ts` zorunludur; `lede` fikstürdedir (2.6).
7. **Ortak adımlar:** ayrılan yer ve belgeler, aşağıdaki listenin 10. ve 11. adımları.

Günlük'te gerçekten yapılmış hatalar ve çıkan dersler:

- **Soru "var mı" değil "kuruyor mu" diye sorar.** İlk ölçüt "yolda dar geçit, yükseklik farkı ya da durma noktası var mı" diyordu. Kanadın, topun ve uçurtmanın önünde de durma noktası vardır; ölçüt üçünü de "gerçekten bu ilke" sayıyordu. Son söz, hız farkını bunlardan birinin kurup kurmadığını sorar.
- **Ölçüt niyetle değil sözcükleriyle sınanır.** "Uzun boru yoksa" diyen soru şırınga iğnesini geçiriyordu: iğne kısadır, ama incedir ve sürtünme kaybı dinamik basıncın 21 katıdır. "Fan ya da pompa" diyen soru da türbini geçiriyordu. Yazan kişi bu boşlukları görmez, çünkü niyetini bilir; tablo gösterir.
- **Karşılaştırılan iki yer örneğin parçasıdır.** Aynı vana, önü ile dar aralığı karşılaştırılırsa geçer, önü ile ardı karşılaştırılırsa takılır. Yerler seçimden önce şemada ve metinde bellidir.
- **Körlemesine tıklama öğretmez.** Yalnızca hüküm soran alıştırma üç düğmeyi deneyerek biter. Öğrenci takıldığı soruyu seçer, iki hakkı vardır, sayaca ilk seçim girer. İlk yanlıştan sonra yalnızca seçilen sorunun gerekçesi yazılır, cevap gösterilmez. `validate.ts` hep aynı düğmeye basanın örneklerin yarısından çoğunu bilmesini reddeder.
- **Seçimin işareti sorunun cevabı gibi okunur.** Düğmenin adı evet/hayır sorusudur; yanındaki ✓ "evet" demekti, oysa doğru seçim cevabı "hayır" olan soruydu. Cevap ("Aynı akış mı? Hayır") ile seçimin işareti ("✓ seçimin doğru") ayrı ve sözle yazılır. Cevabı "hayır" olan ama ilk "hayır" olmayan soru yanlış sayılınca geri bildirim bunu da söyler.
- **Genel nedensellik cümlesi koşuluyla yazılır.** "Akışkanı basınç farkı hızlandırır" yatay akışta doğrudur; dik boruda suyu ağırlığı hızlandırır. Ortak yanılgı kartı koşulsuzdu ve sayfanın kapısıyla çelişiyordu.
- **Tek doğru cevabı olmayan örnek ya düşer ya iki cevabı da kabul eder.** Saç kurutma makinesindeki top iki soruda takılır; `stops` ikisini de taşır, sonuç iki gerekçeyi de yazar. Rüzgârda dışarı çekilen perdede ise iki yerin aynı akışta olup olmadığı olaya bağlıdır; o örnek sayfaya girmez.
- **Eski sayfalar ölçütle çelişebilir.** Bernoulli sayfasının kavitasyon kartı pervane kanadını "gerçekten bu ilke" sayıyordu, kanat kartları ise "kısmen". Örnek yarı kapalı vanayla değişti.
- **Düğmenin adı görünen yazının tamamıdır.** Koşul düğmenin üstünde duruyor ama adında geçmiyordu; axe taraması (`label-content-name-mismatch`) yakaladı.

## Yeni simülasyon eklerken

Ayrıntı README'de, "Yeni simülasyon eklemek" başlığındadır. `<ad>` simülasyonun anahtarıdır (ör. `siphon`, `walljet`, `airfoil`).

1. **Gerek var mı:** önce 7.1. Yalnızca çizim değişiyorsa bu listeyi değil, üstteki "Var olan simülasyonu kullanan sayfa" listesini izle.
2. **Fizik:** `src/lib/physics/<ad>.ts` ve `tests/unit/<ad>.test.ts`. Sabitler `src/lib/physics/constants.ts` içinden gelir.
3. **Tanım:** `src/lib/sim/<ad>.sim.ts`: parametreler, aralıklar, büyüklükler, gerekiyorsa `validity` ve `valueText`. Yeni birim varsa 12.2'deki iki dosya.
4. **Görünüm:** `src/components/sims/<ad>/`: `<Ad>View.svelte`, `geometry.ts`, `labels.ts`, `renderer.ts`, `text.ts`. Ortak parçalar `src/components/sims/shared/` içindedir. Sahne sürekli hareketliyse döngünün durumlarını da saf bir modülde tut (örnek `airfoil/loop.ts`; 7.6). Yazıları `measureIn` ölçer, `writeLabel` çizer (3.12). Birim testi `tests/unit/<ad>-view.test.ts`.
5. **Kayıt:** satır yazılmaz; tanım ve görünüm dosya adından bulunur. Klasöre kutu oranını veren `stage.ts` dosyasını ekle (`stage` dışa aktarımı). Eşlikleri `tests/unit/registry.test.ts`, `views.test.ts` ve `stage.test.ts` sınar.
6. **İçerik:** MDX `src/content/concepts/tr/…`, kartlar `src/content/cards/tr/…`, yanılgılar `src/content/misconceptions/`, kavram konusunun listesinde yoksa ön bilgide `listing`. Sayfanın derleme testleri `tests/build/pages/<slug>.test.ts` dosyasına yazılır; dosya zorunludur ve sayfanın kimliğini anar. Ayrı commit: konuyu önceden anan en az bir eski sayfayı yeni sayfaya bağla (3.11); isteğe bağlı olarak paylaşılan yanılgı kartını yeni terimlerle güncelle (3.7, 3.8).
7. **Fikstür:** `tests/e2e/support/pages/<slug>.ts`, tek bir `ConceptFixture` dışa aktarır; sayfaya özgü yardımcılar da orada durur. Türleri ve ortak yardımcıları `../fixture` yolundan al, `../concepts` yolundan değil: o dosya fikstürleri yükler, geri dönen içe aktarma yüklemeyi kilitler. Uyarı vermeyen simülasyonda `presets.alert`, uyarısız hazır ayarı olmayan sayfada `presets.calm` `null` olur. `sim` simülasyonun anahtarıdır, `lede` açılış cümlesi testini besler (2.6), `unmodeled` isteğe bağlıdır (8.1). `units` alanını hiçbir test okumaz: asıl denetim `PLAIN_UNIT` ile yapılır (12.2).
8. **Uçtan uca testler:** görünümün spec dosyasına (`tests/e2e/<kısa ad>-lab.spec.ts`) üç test: 320 px'te yazılar ve tablo değerleri; iki görev, fareyle ve klavyeyle; kilitli kapı ve durağan gösteri sonu.
9. **Bütçe:** `TABAN + SIM_BASINA × simülasyon + SAYFA_BASINA × sayfa`. Sayılar elle yazılmaz, `pnpm test:budget` derlenmiş sayfalardan hesaplar.
10. **Ayrılan yer:** `pnpm build && pnpm reserve`; yalnızca yeni sayfanın dosyası yazılır ve depoya eklenir (10.7).
11. **Belge:** `docs/sims/<ad>.md`: neden yeni simülasyon gerektiği, kapsam, model varsayımları ve aralık, renk anlamları, bilinen sınırlar. README ve ADR-0002 değişmez; şablonda bir şey değiştiyse kararı ayrıca yazılır.
