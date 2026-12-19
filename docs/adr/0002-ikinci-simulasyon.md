# ADR-0002: İkinci simülasyon ve genel katmanın ayıklanması

Tarih: 2026-11-30. Durum: kabul edildi.

## Bağlam

[ADR-0001](0001-mimari.md) tek simülasyonla (Venturi) yazıldı ve bir borç bıraktı: sayfa şablonu, sayfa betiği, stil dosyası ve uçtan uca testler o simülasyonun geçerlilik bayraklarını, vurgulanan terimlerini, ölçülmüş yüksekliklerini ve sayfasının adresini tanıyordu. Soyutlama tek örnekten kurulmamıştı; "ikinci simülasyon başlarken" kurulacaktı.

İkinci kavram sayfası Hidrostatik Basınç, ikinci simülasyon terazi üstünde duran basamaklı bir depodur. Bu kayıt, o sayfa eklenirken genel katmanda alınan kararları, bilinçli olarak dokunulmayan yerleri ve uygulamada öğrenilenleri toplar. Yeni bir simülasyon eklerken izlenecek liste README'de, "Yeni simülasyon eklemek" başlığındadır.

## Karar

| Konu | Karar |
| --- | --- |
| Vurgulanan terimler | Site genelinde tek tür sözlüğü (`src/lib/sim/terms.ts`); her simülasyon çiziminin gösterebildiği türleri ve o sayfadaki adlarını bildirir (`SimDefinition.highlights`) |
| Modelin geçerliliği | `SimDefinition.validity`: bayrak kimlikleri, etkilenen büyüklükler ve not metni. İsteğe bağlı; yoksa model her durumda geçerlidir |
| Adalar için ayrılan yükseklik | Sabit genişlik merdiveni (11 kademe), kavram başına ölçülmüş değerler (`src/data/island-reserve.json`), `pnpm reserve`; 320-800 px'te iki yazı tipinde ±%15 sözleşmesi, `pnpm reserve --check`. Sonradan: 12 kademe (960 px eklendi), süpürme 1440 px'e dek (ADR-0005) |
| Görünümlerin ortak kabuğu | `src/components/sims/shared/`: araç çubuğu, sürükleme tutamacı, tuval yardımcıları. Görünüm kaydı `views.ts` içinde, simülasyon kayıt defterinden ayrı |
| Durağan sahnenin çizimi | Canvas 2D, çizim döngüsü yok: durum değişince tek kare |
| Uçtan uca testler | Kavram başına bir fikstür (`tests/e2e/support/concepts.ts`); ortak testler fikstür listesinde döner |
| Sabitler ve biçim | Yerçekimi ivmesi site genelinde 9,81 m/s²; sayılar ondalık değere göre, yarım sıfırdan uzağa yuvarlanır; seçenek etiketleri de değer ile birimi bağlar |

## Kararların gerekçeleri

**Terim sözlüğü site genelinde, adlar simülasyona özgü.** Terimler beş ayrı yerde yazılıydı (şablon, KaTeX makroları, stil, Venturi çiziminin vurgu türü, çizimin yanındaki düğmenin yazısı) ve bir uçtan uca test ikisini karşılaştırıyordu. Şimdi türler (`static`, `dynamic`, `elevation`) ve makroları tek dosyadadır; aynı tür her sayfada aynı renktedir. Simülasyon yalnızca hangilerini çizebildiğini ve ne dediğini söyler: Venturi "statik basınç" der, depo "basınç" ve "sıvı sütunu". İçerik doğrulayıcı, formülün yalnızca çizimin gösterebildiği terimleri renklendirmesine izin verir; karşılığı olmayan bir vurgu düğmesi derleme hatasıdır. Hidrostatik sayfa yeni tür eklemedi: iki rengi, götürdüğü Bernoulli sayfasındakilerle aynıdır.

**Geçerlilik bildirimdir, kod değil.** Sayfa betiği geçersiz durumu Venturi'nin üç bayrağından, şablon da üstü çizilecek değerleri üç kimlikten okuyordu. `validity` bunları veriye çevirir; betik ve şablon büyüklük adı bilmez. Hidrostatik depo alanı yazmaz: kaydırıcı aralıklarında model tam hidrostatiktir (12 m'de suyun sıkışması yüz binde 5, hava sütununun payı 141 Pa). Deponun iki bayrağı (kuvvet ağırlıktan büyük, küçük) bir gözlemdir; bilgi uyarısı açar, değerin üstünü çizmez.

**Ayrılan yükseklik ölçülür, yazılmaz.** Laboratuvarın ve quizin boyu içeriğe bağlıdır (görev metinleri, madde sayısı, seçenek uzunlukları); ikinci sayfanın değerleri ilkinden %15-40 büyüktür ve şablonda elle tutulan on bir kademe paylaşılamazdı. Merdiven tek listedir (320, 360, 375, 384, 412, 480, 504, 600, 640, 768, 1280 px); betik, şablonun medya sorguları ve testler aynısını okur. `scripts/measure-reserve.mjs` derlenmiş her kavram sayfasını her kademede iki yazı tipiyle (dar ve geniş) açar, iki ölçümün ortalamasının %98'ini rem olarak yazar. İki kademe arasında alttaki kademenin değeri geçerlidir; sözleşme, 320-800 px arasındaki her genişlikte ve iki yazı tipinde ayrılan yerin gerçek yüksekliğin ±%15'i içinde kalmasıdır. Bunu kademelerin kendisi değil sıklıkları taşır: ilk sekiz kademede Hidrostatik quizi, ara genişliklerde (ör. 720-767 px) dar yazı tipiyle %17 fazla ayrılıyordu ve 384, 504, 640 px kademeleri bu yüzden eklendi. Betik yazdıktan sonra 8 px aralıklı bir süpürmeyle sözleşmeyi doğrular, ihlali tablolar ve kademe önerir; `pnpm reserve --check` hiçbir şey yazmadan yalnızca denetler (geliştirici aracı, CI adımı değil). Uçtan uca test her kademenin başını ve son genişliğini CI'ın yazı tipiyle sınar. Değerler satır içi özel özelliklerle uygulanır; üretilen stil yoktur. Veri ön bilgide değil ayrı dosyadadır: sayılar yazılmaz, ölçülür, ve YAML'ı yeniden yazan bir betik yorumları silerdi. Eksik kayıt derlemeyi kırmaz (ölçüm derlenmiş sayfayı ister); birim testi ve her kademedeki yerleşim testi kırılır. İş akışı: içeriği yaz, `pnpm build`, `pnpm reserve`, dosyayı depoya ekle.

**Ortak kabuk, iki kayıt.** Çizimin altındaki satır (vurgu düğmesi, görev satırı, kullanım ipucu, isteğe bağlı duraklatma) laboratuvarın ve testlerin dayandığı davranıştır; `SimToolbar` her görünümde aynısını verir. Görünüm kaydı `ConceptLab.svelte` içinden `views.ts` dosyasına çıktı: kayıt defteri (`registry.ts`) derleme anında da yüklendiği için Svelte içe aktaramaz, iki liste ayrı kalır ve eşliklerini bir birim testi denetler.

**Durağan sahnede döngü yok.** ADR-0001 Canvas'ı parçacıklar için seçmişti. Durgun sıvıda hareket eden bir şey yoktur: görünüm tek bir etkiyle, parametre, boyut, vurgu ya da piksel oranı değişince kareyi eşzamanlı yeniden çizer. Açılış gösterisinde parametreyi kare kare laboratuvar yazar; animasyon odur. Duraklatma düğmesi, ekran dışında uyuyan döngü ve testlerin etrafından dolaştığı "eski kare" yarışı bu görünümde yoktur.

**Fikstür, sayfanın testlerce bilinen yüzüdür.** Adres, kapının cevapları, kaydırıcı adları, gösterinin hedefi, quizin çözümü ve simülasyona özgü uç durumlar tek nesnededir. Her kavram sayfasında geçerli olması gereken testler (axe taraması, büyütülmüş yazıda taşma, yapışkan çubuklar, ayrılan yükseklik, metin aralığı, çevrim dışı açılış, giriş cümlesinin cevabı ele vermemesi) liste üzerinde döner. Ortak adaları (laboratuvar, quiz, tekrar) ayrıntısıyla sınayan dosyalar tek sayfa üzerinden koşmayı sürdürür: aynı testleri iki sayfada koşmak süreyi büyütür, yeni kod sınamazdı. Yeni görünümün kendi, daha küçük sözleşme testi vardır.

**Tek g, okul yuvarlaması, bağlı etiketler.** Sayfa "her metre 9,81 kPa" der; ekrandaki sayı elle hesabı basamağına kadar tutmalıdır. Yerçekimi ivmesi bu yüzden site genelinde 9,81 oldu (9,80665 idi); iki sayfa aynı basıncı iki ayrı su sütununa çevirmez. Bedeli: Venturi'nin `headDrop` değeri her durumda %0,034 küçüldü. Biçimlendirici saklanan ikili değere değil ondalık değere göre yuvarlar: 49,05 "49,0" değil "49,1", 14,715 "14,71" değil "14,72" yazılır. Seçenek etiketleri (`predict.options`, `ask.options`, quiz seçenekleri) şemada `prose()` dönüşümünden geçer; "Yaklaşık 29 kN" satır sonunda bölünmez.

## Simülasyonun kendi kararları

**Basamaklı depo.** Gövde (2 m², 1 m) ve kesiti ayarlanan üst bölüm. Çeperler ya düşey ya yataydır: tabandan başka sıvıya düşey kuvvet uygulayan tek çeper yatay parçadır ve kuvveti öğrencinin elle yapabildiği tek çarpımdır. Model F − W farkını çıkarmadan değil o çeperden hesaplar; paradoksun çözümü bir değişmez testidir. Sıvılar su ve benzindir; cıva, 12 m'lik tank ölçeğinde 1,6 MPa verir ve eksenleri kademeli olmaya zorlardı.

**Eksenler sabit.** Basınç 125 kPa, kuvvet 520 kN tam ölçeklidir. Kademeli ölçek, öğrenci üst bölümün kesitini oynatırken üçgeni ya da F sütununu sıçratırdı; fiziksel hiçbir şey değişmemişken küçülen sütun sayfanın anlattığının tersini söyler. Sayfanın tek iletisi bir testtir: kesit bütün aralığında değişirken basınç bölgesi ve F sütunu pikseli pikseline aynı kalır.

**Basınçlar iki ondalıklı kPa.** `pressure` türü 58,9 kPa yazardı; metin 58,86 kPa der. İki ondalık, yazılan sayıların birbirine çarpılarak tuttuğunu güvenceye almaz (222 durumun 110'unda p × 2 m², F'den son basamakta ayrılır). Çözümlü örnek bu yüzden her satırı verilenlerden hesaplar ve bir kez yuvarlar; okuma tablosu yüzey basıncını 101,325 kPa diye üç ondalıkla yazar ki satırlar yazılan basamağa kadar toplansın.

**Etiketlerin yeri sabit.** Çakışmayı önleyen bir mantık yoktur; her etiketin yeri en uzun yazısına göre seçildi ve uçtan uca bir test bunu beş genişlikte, uç durumlarda sınar. Dar sahnede yalnızca görevlerin dayandığı etiketler (F, W, F/W, taban basıncı, h, V) ve "1 atm" kılavuzu çizilir, ayrıca sıvının adı ve cetvelin iki ucu: öğrenci kaydırıcıyı oynatırken okuma tablosuna inemez, sıvının seçimi de "Gelişmiş" altında kapalı kalabilir. 760 px'ten geniş sahnede bileşim ortadaki 760 px'lik bir banda yerleşir; bölgeler sahnenin kesirleriyle yayılsa depo, üçgen ve sütunlar birbirinden kopardı.

**Kapının figürü, tezgâhta önizleme yok.** Sorunun düzeneği (dik çeperli depo ve ilk metresinden yukarısı ince boru olan depo) ilk sürümde 14 satırlık bir cümleydi; kilitli tezgâhta kesikli çizilen boru da bulanıklığın ve kilit iletisinin altında seçilmiyordu. Kapı artık isteğe bağlı bir figür taşır: içerikteki `predict.figure` anahtarı `src/components/learn/gate-figures/index.ts` kaydındaki durağan bir SVG bileşenine çözülür, doğrulayıcı bilinmeyen anahtarı derleme hatası sayar. Aynı bileşen şablonun JavaScript'siz kapısında ve canlanan kapıda çizilir; canlanırken yeri değişmez. Figür yalnızca sorunun verdiklerini (iki ağırlık) taşır, sağdaki tabanın kuvveti bir soru işaretidir. Figürsüz kavramın kapısı eskisi gibidir.

## Bilinçli olarak dokunulmayanlar

- **Gösteri sözleşmesi.** Gösteri tek bir sayısal parametreyi tek bir hedefe kaydırır. Deponun şekli bu yüzden bir sayıdır (üst bölümün kesit alanı), seçenek değil.
- **Ortak adalar.** `ParamControls`, `Challenges`, `Quiz`, `FadedExample`, koşul değerlendirici ve depo Venturi mantığı taşımıyordu; davranışları değişmedi. İki istisna da yerleşimdedir ve aşağıda anlatılır: tahmin kapısının ve görev sorusunun cümle uzunluğundaki seçenekleri.
- **İki görünümde yinelenen parçalar.** Okuma tablosunun stili ve ekran okuyucu özeti, çizim alanının boyut ve piksel oranı gözlemcisiyle boyuta göre çizen etki, `.stage` kutusu, gösterge ve renk örneği stilleri, uyarı kutusu, `td wbr` kuralı ve vurgu işlevi her iki görünümde ayrı ayrı yazılıdır. Biçimleri benzer ama aynı değildir (biri kesitleri sütunlar, öteki derinlikleri satırlar); iki örnekten ortak biçim çıkarmak yanlış soyutlama olurdu. Üçüncü görünümde hangisinin gerçekten ortak olduğu belli olur; o zaman ortaklaştırılır. (Sonradan: üçüncü görünümden önce aynı olan parçalar `src/components/sims/shared/` altına alındı; neyin görünümde kaldığı README'de, "Yeni simülasyon eklemek".)
- **Yeni terim türü.** Atmosfer basıncı, yüzey, ağırlık ve ivme için ayrı renkler önerildi ve reddedildi. Yeni tür sözlüğe bir satır ve bir renk kuralıdır; ihtiyaç doğunca eklenir.
- **Düzlem yüzeylere etkiyen kuvvet ve Pascal ilkesi** bu sayfada yoktur; kendi kavram sayfalarını bekler.

## Uygulamada öğrenilenler

**Tuval yazısı CSS'in metin aralığını izler.** Chromium, tuval öğesine uygulanan `letter-spacing` ve `word-spacing` değerlerini tuvale çizilen yazıya da uygular (bağlamın kendi `letterSpacing` özelliği "0px" gösterse de). Metin aralığını genişleten kullanıcının (WCAG 1.4.12 değerleriyle) tuvaldeki etiketleri de yaklaşık üçte bir genişler. Etiket testi bu yüzden iki ayrı genişlemeyle koşar: ölçümü %25 büyütülmüş yazı tipi ve genişletilmiş metin aralığı. Sabit yerler ikisini de taşır.

**Cümle uzunluğundaki seçenekler ortak adalarda iki kusuru ortaya çıkardı.** Tahmin kapısı seçenekleri yan yana, en az 8rem'lik sütunlara koyuyordu; Bernoulli'nin tek sözcüklük cevaplarında doğrudur. Bu sayfanın seçenekleri birer cümledir ve telefonda altı satıra bölünüyordu. `PredictGate` uzun etiket görünce seçenekleri tam genişlikte alt alta dizer; kısa etiketli kapı değişmedi. Görev sorusunun seçenekleri ise en uzun sözcüklerinden dar olamıyordu: iki kat büyütülmüş yazıda "ağırlığının" sözcüğü 360 px'lik telefonda bütün sayfayı yana taşırdı. Kusur ilk sayfada da vardı, kısa seçenekler onu gizliyordu; yakalayan, her kavram sayfasında dönen büyütülmüş yazı testidir. O düzeltme (`min-width: 0`) Bernoulli sayfasının görünümünü de değiştirdi: 320 px'te iki kat yazıda "2 katına" seçenekleri artık sayfayı taşırmıyor, ama "katına" sözcüğü üç satıra bölünüyordu. Asıl darlık görev kutusundaydı: numara dairesi ve aralığı metin sütununu en uzun seçenek sözcüğünden dar bırakıyordu. Kutu dar olunca (`@container`, 12em) metin artık numaranın altından başlar ve kutunun bütün genişliğini kullanır; seçenekler alt alta dizilir. Varsayılan yazıda iki sayfanın görünümü değişmez. **Güncelleme:** kural sonra genelleşti. Düğme benzeri yazıda (kapı, hazır ayar, görev ve quiz seçenekleri) bir sözcük yalnızca sayfanın sütunundan genişse bölünebilir. Sayfa (`body`) bir sorgu kabıdır; 16em'den dar sayfada kenar payı yarıya iner, tezgâhın, kapının, görev kutusunun, quiz kartının ve düğmelerin yan payları küçülür. Alt alta dizilen kapı seçenekleri esnek sütunda değil tek sütunlu ızgaradadır: Chromium esnek sütundaki düğmeyi içeriğine göre boyutlandırıyor, 320 px'te seçenekler sayfayı taşırıyordu. Kural, her kavram sayfasında 320 ve 360 px'te iki kat yazıyla tek bir testte sınanır.

**F sütununa farkın taraması da çizilmez.** İlk sürümde fark kısa sütunun üstüne taranıyordu: üst bölüm genişken tarama F sütununun üstünde büyüyor, öğrencinin "F sütunu" diye gördüğü şey A₂ ile uzuyordu; test ise yalnızca dolu kısmı karşılaştırdığı için bunu kaçırıyordu. Fark artık her iki yönde W sütunundadır (tavanda W'nin üstünde, basamakta W'nin üst kısmı) ve test F sütununun bütün dikdörtgenini, üstündeki boşlukla birlikte karşılaştırır. Aynı nedenle basamaktaki sıvı açık bir örtüyle değil seyrek bir taramayla ayrılır: örtü orayı daha sığ bir derinliğin tonuna boyuyordu.

**Ok uçları piksel değil çizim çağrısı olarak sınanır.** Basınç işaretleri telefondaki sahnede 7 px boyundadır (420 px'lik sahnede yaklaşık 10 px); yönlerini pikselden okumak piksel oranına ve kenar yumuşatmaya bağlı kalırdı. Test kaydedicisi doldurulan yolları da kaydeder; işaretlerin yeri ve yönü oradan okunur.

## Tasarımdan kalıcı sapmalar

Sayfa, kendi tasarım belgesinden (bölüm D) niyeti koruyarak şu noktalarda ayrıldı; sonraki okuyucu bunları hata saymasın:

- **Terazinin tablası** depo tabanının çeperine değer (tabandan 2 px aşağıda başlar); belgedeki sabit oran değil. Tablanın ortasında belgenin anlatmadığı bir gösterge penceresi (ibresiyle) vardır; pencere olmadan tabla bir kaide gibi okunuyordu.
- **"Tavan" ve "basamak" etiketi ile değeri** geniş sahnede taralı parçanın üzerine değil W sütununun altına, taralı bir renk örneğiyle birlikte, W'nin sol kenarından başlayıp sağa uzanan iki satır olarak yazılır. F sütunu ve altındaki satırlar her A₂'de aynıdır. Etiket her geniş sahnede, tavan ya da basamak bir kuvvet taşıdıkça yazılır; A₂ ya da h değişirken kaybolup yeniden çıkmaz. Yerleşim W'den sağ kenara iki satırın DejaVu Sans'taki genişliğini (78 px) ayırır: en dar geniş sahnelerde (yaklaşık 630 px'e kadar) sütunlar bu yüzden grafiğe doğru kayar, 540 px'ten dar sahnede biraz daralır. Daha geniş bir yazı tipinde iki satır yerine sığana dek küçülür.
- **Serbest yüzey üçgeni** (∇) tutamacın yanına sığmıyorsa çizilmez: telefonda üst bölüm yaklaşık 1,9 m²'den dardır, yani gösterinin bittiği durumda üçgen yoktur. Yüzey çizgisi her durumda çizilir.
- **Düzey çizgisi.** Depodan ölçü çizgisine uzanan noktalı bir çizgi eklendi (belgede yok). Başlangıcı A₂'ye bağlıdır ama B bölgesine girmez; çizgi ölçü çizgisinin yanındaki sabit ucundan çizildiği için A₂ değişirken kesikler kaymaz.
- **Dışa açılan adlar.** `wedgeWidth`, `barHeight`, `PRESSURE_FULL_SCALE` ve `FORCE_FULL_SCALE` belgenin listelediği gibi `renderer.ts` içinden değil `geometry.ts` içinden açılır; çizim ve yerleşim testleri oradan okur.
- **Yuvarlama.** Biçimlendirici, ölçeklenmiş değer bir çift duyarlıklı sayının tam sayı sınırını (yaklaşık 9 × 10^15) aşınca yuvarlamayı bırakır ve değeri `Intl`e verir (`src/lib/format.ts`). Sitenin hiçbir sayısı oraya yaklaşmaz; koruma yalnızca yanlış sayı ya da "∞" yazılmasını önler.
- **Sahne genişlikleri.** Kenarlardaki iki sınır genişlik 300 ve 260 px'tir (belgenin 328 ve 288 px'i değil); birim testinin genişlik listesi ikisini de kapsar.

## Kabul edilen sınırlar

Üçü de bilinen ve bu sürümde değiştirilmeyen şablon düzeyi davranışlardır; yeni bir kavram sayfası da bunları devralır.

**Kapı cevaplanmamışken kapının altındaki metin cevabı taşır.** Tahmin kapısı cevaplanana dek simülasyon kilitlidir, ama sayfanın altındaki metin (çözümlü örnek, yanılgı kartları, canlı değerler) gösterinin vardığı durumu söyler: Hidrostatik sayfada dik çeperli depo değil ince borulu depo. Bu durum kapının cevabını içerir; kapıyı atlayıp aşağı inen öğrenci cevabı okuyabilir. Canlı değerleri gizlemek sorunu kapatmazdı: çözümlü örnek ve yanılgı kartları aynı olguları durağan metin olarak söyler. Kapıyı gerçekten kapatmak içerik düzeyinde (cevabın sayfanın altında hiç yazılmaması) bir karardır ve içeriğin öğretim işlevine zarar verir. Test, kapı kapalıyken canlı değerlerin derleme anı durumunu gösterdiğini sınar; metnin cevabı taşıdığı kabul edilmiştir.

**Daha önce gelmiş öğrencinin laboratuvarı ayrılan yerden uzundur.** Ayrılan yer ilk ziyaretteki (kapı kilitli) yüksekliğe göre ölçülür. Kapısı cevaplanmış öğrencinin laboratuvarı görev satırı ve açık kontroller yüzünden daha uzundur; canlanınca sayfa uzar. Bir çapayla (`#ornek` gibi) açılan sayfada hedef, adalar büyürken kayabilir. Ölçümü cevaplanmış kapıya göre yapmak ilk ziyareti, yani sayfayı çoğunlukla ilk kez açan öğrenciyi bozardı; bu yüzden ilk ziyaret ölçülür ve ikincisi sınır olarak kabul edilir.

**Geniş ama alçak ekranda klavye odağı çizimin üstünü örtebilir.** Tezgâhtaki her kontrol, çizimin üst kenarına uzanan bir kaydırma payı taşır: Tab ile gelinen kontrolün üstünde çizim de görünür. Kontrol ile çizim yapışkan çubukların altına birlikte sığmıyorsa kural şudur: kontrol bütünüyle görünür, çizimin yalnızca sığmayan üst kısmı çubukların altında kalır. Kontroller çizimin altına dizildiği için bu, alçak ekranlarda çizimden uzaktaki kontrollerde olur. Ölçülen durumlar (çubukların altında kalan çizim yüksekliği; çubukların alt kenarı 57 px):

| Kontrol | 1280x800 | 1024x768 |
| --- | --- | --- |
| Hidrostatik: "Gelişmiş" altındaki sıvı seçimi | 37 px | 69 px |
| Bernoulli: hazır ayar düğmeleri ve "Sıfırla" | 17 px | 49 px |
| Bernoulli: "Gelişmiş" | 82 px | 114 px |
| Bernoulli: "Gerçek akışkan (difüzör kaybı)" | 120 px | 152 px |
| Bernoulli: giriş basıncı p₁ kaydırıcısı | 157 px | 189 px |

Öteki kontrollerde çizim örtülmez. Sınırı kaldıracak olan bir yerleşim değişikliğidir: geniş ekranda kontrollerin çizimin altına değil yanına alınması. Laboratuvarın geniş ekrandaki yerleşimine bu sürümde dokunulmadı. Uçtan uca test kuralın kendisini sınar: sığan kontrolde çizimin hiçbir pikseli örtülmez, sığmayan kontrol ekranın altına oturur.

## Sonuçlar

- Yeni simülasyonun parçaları yine üç dosya ailesi (fizik modeli, `SimDefinition`, görünüm) ve iki kayıt satırıdır; bu kez iş bununla ve bir ölçümle (`pnpm reserve`) biter. Şablon, sayfa betiği ve stil dosyası hiçbir simülasyonun adını bilmez.
- Yeni kavram sayfası ortak testlerin hepsini bir fikstürle alır. İki sayfayla uçtan uca koşu 828 testtir (`playwright test --list`; atlananlar dahil); ikinci sayfa eklenirken koşu 520 testten 704 teste çıkmıştı. Tek işte koşan CI bu yüzden sınırına (15 dakika) yaklaşmıştı; uçtan uca testler artık üç parçaya bölünmüş, parçalar paralel koşar ve her biri CI'da yaklaşık 5 dakika sürer (`.github/workflows/ci.yml`); her işin sınırı 10 dakikadır. Üçüncü sayfa eklenmeden önce bir parçanın süresi yeniden ölçülmelidir. Sonradan: ADR-0004 ile liste 247 teste indi ve uçtan uca testler iki parçada koşar.
- Sitenin başlangıç noktası öğrenme sırasındaki ilk kavramdır: ana sayfa ve boş tekrar kuyruğu artık Hidrostatik Basınç sayfasına götürür. Bernoulli sayfasındaki ön koşul adı bağlantı oldu.
- Sayfa `review` durumundadır. Hakemin bakacağı yerler: "basınç göstergesi" terimi ve benzinin 750 kg/m³ değeri. Sürüm 2'de sayfa kısaldı; doğrulanmamış iki eğitim araştırması kaynağı kaynak listesinden çıktı.

## Ek: sayfa düzeyinde çizim seçeneği (2026-12-19)

**Bağlam.** Dördüncü sayfa, Statik, Dinamik ve Durma Basıncı, plan gereği Katman B'dir: yeni simülasyon getirmez, Bernoulli sayfasının Venturi modelini kullanır. Sayfanın dersi ise sütun grafiğiyle değil ölçme aletiyle anlatılır: her kesitte çepere açılan delikten bağlı bir tüp (statik basınç) ve ağzı akışa dönük bir tüp (durma basıncı). Aynı model, farklı bir çizim.

**Karar.** Kavramın ön bilgisi çizime sayfa düzeyinde bir seçenek verebilir: `sim.view` (bugün tek seçenek, `probes`). Simülasyon tanıdığı seçenekleri bildirir (`SimDefinition.viewOptions`) ve her seçenek için sayfada sabit kalması gereken parametreleri sayar (`fixed`; Venturi'nin ölçme tüplerinde akışkan ve p₁, çünkü tüplerin ölçeği sabittir ve p₁ + ½ρv₁,max² üstünden kurulur). İçerik doğrulayıcı bilinmeyen seçeneği, sabit parametrenin kontrol olmasını ve bir hazır ayarın onu açılış değerinden başka bir değere götürmesini derleme hatası sayar. Şablon seçeneği adaya yalnızca verilmişse geçirir, görünüm `SimViewProps.options` ile okur. Seçenek verilmeyen sayfada çizim eski yoldan geçer: tuvale yapılan çağrıların dökümü seçenekten önceki sürümün dökümüne sabitlenmiştir (`tests/unit/support/venturi-closed-path.json`, `tests/unit/venturi-probes.test.ts`); Bernoulli sayfasının görüntüsü piksel düzeyinde aynıdır.

**Neden ayrı bir ADR değil, bu kaydın eki.** Karar, bu kaydın kurduğu simülasyon ile görünüm sözleşmesinin bir genişlemesidir (bildirim veride, görünüm yalnızca okur; `highlights` ve `validity` gibi). Yeni bir katman, yeni bir yerleşim ya da test bütçesi kuralı getirmez.

**Neden ayrı bir simülasyon değil.** İkinci bir kayıt aynı modeli ve tanımı yineler, görünümünün sözleşme testleriyle test bütçesine `SIM_BASINA` payını da eklerdi ([ADR-0006](0006-sayfa-basina-test-butcesi.md)). Seçenekli sayfa yalnızca sayfa başına payı alır (8 test). Tüplerin kendi gerçekleri (sıfır çizgisinden yüksekliğin gösterge basıncıyla orantısı, kavitasyon yokken üç durma düzeyinin eşitliği, sol tüpün ancak p < 0 iken boş kalması, durumdan bağımsız ölçek, yazıların çakışmaması) tarayıcısız birim testindedir.

**Ayrılan yüksekliğe 588 px kademesi.** Sayfanın iki birincil kaydırıcısı 576 px'te yan yana durur (568 px'te alt alta); 588 px'te de çizim alanı dar orandan geniş orana geçer (iç genişlik 520 px). Laboratuvar 504 ile 599 px arasında 1470 px'ten 1225 px'e iner ve 504 px kademesinin değeri 588-599 px'te gerçek yüksekliğin 1,19 katını ayırıyordu. Merdivene 588 px (36.75rem) kademesi eklendi, merdiven 13 kademedir; öbür sayfaların var olan kademelerdeki değerleri yeniden ölçümde değişmedi.

**Bilinçli olarak dokunulmayanlar.** Seçenek sayfanındır, öğrencinin değil: arayüzde bir anahtar olarak görünmez ve sayfanın ömrü boyunca değişmez. Seçeneği tanımayan görünüm onu yok sayar. Planlı Pitot Tüpü sayfası aynı çizimi kullanırsa sınır şimdiden çizilidir: bu sayfa üç basıncın tanımını ve iki tüpün farkını anlatır; sıkıştırılabilirlik, Pitot-statik sonda ve hata kaynakları o sayfanın işidir.
