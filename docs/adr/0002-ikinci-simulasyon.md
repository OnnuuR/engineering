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
| Adalar için ayrılan yükseklik | Sabit genişlik merdiveni (8 kademe), kavram başına ölçülmüş değerler (`src/data/island-reserve.json`), `pnpm reserve` |
| Görünümlerin ortak kabuğu | `src/components/sims/shared/`: araç çubuğu, sürükleme tutamacı, tuval yardımcıları. Görünüm kaydı `views.ts` içinde, simülasyon kayıt defterinden ayrı |
| Durağan sahnenin çizimi | Canvas 2D, çizim döngüsü yok: durum değişince tek kare |
| Uçtan uca testler | Kavram başına bir fikstür (`tests/e2e/support/concepts.ts`); ortak testler fikstür listesinde döner |
| Sabitler ve biçim | Yerçekimi ivmesi site genelinde 9,81 m/s²; sayılar ondalık değere göre, yarım sıfırdan uzağa yuvarlanır; seçenek etiketleri de değer ile birimi bağlar |

## Kararların gerekçeleri

**Terim sözlüğü site genelinde, adlar simülasyona özgü.** Terimler beş ayrı yerde yazılıydı (şablon, KaTeX makroları, stil, Venturi çiziminin vurgu türü, çizimin yanındaki düğmenin yazısı) ve bir uçtan uca test ikisini karşılaştırıyordu. Şimdi türler (`static`, `dynamic`, `elevation`) ve makroları tek dosyadadır; aynı tür her sayfada aynı renktedir. Simülasyon yalnızca hangilerini çizebildiğini ve ne dediğini söyler: Venturi "statik basınç" der, depo "basınç" ve "sıvı sütunu". İçerik doğrulayıcı, formülün yalnızca çizimin gösterebildiği terimleri renklendirmesine izin verir; karşılığı olmayan bir vurgu düğmesi derleme hatasıdır. Hidrostatik sayfa yeni tür eklemedi: iki rengi, götürdüğü Bernoulli sayfasındakilerle aynıdır.

**Geçerlilik bildirimdir, kod değil.** Sayfa betiği geçersiz durumu Venturi'nin üç bayrağından, şablon da üstü çizilecek değerleri üç kimlikten okuyordu. `validity` bunları veriye çevirir; betik ve şablon büyüklük adı bilmez. Hidrostatik depo alanı yazmaz: kaydırıcı aralıklarında model tam hidrostatiktir (12 m'de suyun sıkışması yüz binde 5, hava sütununun payı 141 Pa). Deponun iki bayrağı (kuvvet ağırlıktan büyük, küçük) bir gözlemdir; bilgi uyarısı açar, değerin üstünü çizmez.

**Ayrılan yükseklik ölçülür, yazılmaz.** Laboratuvarın ve quizin boyu içeriğe bağlıdır (görev metinleri, madde sayısı, seçenek uzunlukları); ikinci sayfanın değerleri ilkinden %15-40 büyüktür ve şablonda elle tutulan on bir kademe paylaşılamazdı. Merdiven tek listedir (320, 360, 375, 412, 480, 600, 768, 1280 px); betik, şablonun medya sorguları ve testler aynısını okur. `scripts/measure-reserve.mjs` derlenmiş her kavram sayfasını her kademede iki yazı tipiyle (dar ve geniş) açar, iki ölçümün ortalamasının %98'ini rem olarak yazar. Değerler satır içi özel özelliklerle uygulanır; üretilen stil yoktur. Veri ön bilgide değil ayrı dosyadadır: sayılar yazılmaz, ölçülür, ve YAML'ı yeniden yazan bir betik yorumları silerdi. Eksik kayıt derlemeyi kırmaz (ölçüm derlenmiş sayfayı ister); birim testi ve her kademedeki yerleşim testi kırılır. İş akışı: içeriği yaz, `pnpm build`, `pnpm reserve`, dosyayı depoya ekle.

**Ortak kabuk, iki kayıt.** Çizimin altındaki satır (vurgu düğmesi, görev satırı, kullanım ipucu, isteğe bağlı duraklatma) laboratuvarın ve testlerin dayandığı davranıştır; `SimToolbar` her görünümde aynısını verir. Görünüm kaydı `ConceptLab.svelte` içinden `views.ts` dosyasına çıktı: kayıt defteri (`registry.ts`) derleme anında da yüklendiği için Svelte içe aktaramaz, iki liste ayrı kalır ve eşliklerini bir birim testi denetler.

**Durağan sahnede döngü yok.** ADR-0001 Canvas'ı parçacıklar için seçmişti. Durgun sıvıda hareket eden bir şey yoktur: görünüm tek bir etkiyle, parametre, boyut, vurgu ya da piksel oranı değişince kareyi eşzamanlı yeniden çizer. Açılış gösterisinde parametreyi kare kare laboratuvar yazar; animasyon odur. Duraklatma düğmesi, ekran dışında uyuyan döngü ve testlerin etrafından dolaştığı "eski kare" yarışı bu görünümde yoktur.

**Fikstür, sayfanın testlerce bilinen yüzüdür.** Adres, kapının cevapları, kaydırıcı adları, gösterinin hedefi, quizin çözümü ve simülasyona özgü uç durumlar tek nesnededir. Her kavram sayfasında geçerli olması gereken testler (axe taraması, büyütülmüş yazıda taşma, yapışkan çubuklar, ayrılan yükseklik, metin aralığı, çevrim dışı açılış, giriş cümlesinin cevabı ele vermemesi) liste üzerinde döner. Ortak adaları (laboratuvar, quiz, tekrar) ayrıntısıyla sınayan dosyalar tek sayfa üzerinden koşmayı sürdürür: aynı testleri iki sayfada koşmak süreyi büyütür, yeni kod sınamazdı. Yeni görünümün kendi, daha küçük sözleşme testi vardır.

**Tek g, okul yuvarlaması, bağlı etiketler.** Sayfa "her metre 9,81 kPa" der; ekrandaki sayı elle hesabı basamağına kadar tutmalıdır. Yerçekimi ivmesi bu yüzden site genelinde 9,81 oldu (9,80665 idi); iki sayfa aynı basıncı iki ayrı su sütununa çevirmez. Bedeli: Venturi'nin `headDrop` değeri her durumda %0,034 küçüldü. Biçimlendirici saklanan ikili değere değil ondalık değere göre yuvarlar: 49,05 "49,0" değil "49,1", 14,715 "14,71" değil "14,72" yazılır. Seçenek etiketleri (`predict.options`, `ask.options`, quiz seçenekleri) şemada `prose()` dönüşümünden geçer; "Yaklaşık 29 kN" satır sonunda bölünmez.

## Simülasyonun kendi kararları

**Basamaklı depo.** Gövde (2 m², 1 m) ve kesiti ayarlanan üst bölüm. Çeperler ya düşey ya yataydır: tabandan başka sıvıya düşey kuvvet uygulayan tek çeper yatay parçadır ve kuvveti öğrencinin elle yapabildiği tek çarpımdır. Model F − W farkını çıkarmadan değil o çeperden hesaplar; paradoksun çözümü bir değişmez testidir. Sıvılar su ve benzindir; cıva, 12 m'lik tank ölçeğinde 1,6 MPa verir ve eksenleri kademeli olmaya zorlardı. Barometre sayısı öğrenciye "mm cıva" okumasıyla ulaşır.

**Eksenler sabit.** Basınç 125 kPa, kuvvet 520 kN tam ölçeklidir. Kademeli ölçek, öğrenci üst bölümün kesitini oynatırken üçgeni ya da F sütununu sıçratırdı; fiziksel hiçbir şey değişmemişken küçülen sütun sayfanın anlattığının tersini söyler. Sayfanın tek iletisi bir testtir: kesit bütün aralığında değişirken basınç bölgesi ve F sütunu pikseli pikseline aynı kalır.

**Basınçlar iki ondalıklı kPa.** `pressure` türü 58,9 kPa yazardı; metin 58,86 kPa der. İki ondalık, yazılan sayıların birbirine çarpılarak tuttuğunu güvenceye almaz (222 durumun 110'unda p × 2 m², F'den son basamakta ayrılır). Çözümlü örnek bu yüzden her satırı verilenlerden hesaplar ve bir kez yuvarlar; okuma tablosu yüzey basıncını 101,325 kPa diye üç ondalıkla yazar ki satırlar yazılan basamağa kadar toplansın.

**Etiketlerin yeri sabit.** Çakışmayı önleyen bir mantık yoktur; her etiketin yeri en uzun yazısına göre seçildi ve uçtan uca bir test bunu beş genişlikte, uç durumlarda sınar. Dar sahnede yalnızca görevlerin dayandığı etiketler çizilir (F, W, F/W, taban basıncı, h, V, "1 atm"), ayrıca sıvının adı ve cetvelin iki ucu: öğrenci kaydırıcıyı oynatırken okuma tablosuna inemez, sıvının seçimi de "Gelişmiş" altında kapalı kalabilir. 760 px'ten geniş sahnede bileşim ortadaki 760 px'lik bir banda yerleşir; bölgeler sahnenin kesirleriyle yayılsa depo, üçgen ve sütunlar birbirinden kopardı.

**Kapının figürü, tezgâhta önizleme yok.** Sorunun düzeneği (dik çeperli depo ve ilk metresinden yukarısı ince boru olan depo) ilk sürümde 14 satırlık bir cümleydi; kilitli tezgâhta kesikli çizilen boru da bulanıklığın ve kilit iletisinin altında seçilmiyordu. Kapı artık isteğe bağlı bir figür taşır: içerikteki `predict.figure` anahtarı `src/components/learn/gate-figures/index.ts` kaydındaki durağan bir SVG bileşenine çözülür, doğrulayıcı bilinmeyen anahtarı derleme hatası sayar. Aynı bileşen şablonun JavaScript'siz kapısında ve canlanan kapıda çizilir; canlanırken yeri değişmez. Figür yalnızca sorunun verdiklerini (iki ağırlık) taşır, sağdaki tabanın kuvveti bir soru işaretidir. Figürsüz kavramın kapısı eskisi gibidir.

## Bilinçli olarak dokunulmayanlar

- **Gösteri sözleşmesi.** Gösteri tek bir sayısal parametreyi tek bir hedefe kaydırır. Deponun şekli bu yüzden bir sayıdır (üst bölümün kesit alanı), seçenek değil.
- **Ortak adalar.** `ParamControls`, `Challenges`, `Quiz`, `FadedExample`, koşul değerlendirici ve depo Venturi mantığı taşımıyordu; davranışları değişmedi. İki istisna da yerleşimdedir ve aşağıda anlatılır: tahmin kapısının ve görev sorusunun cümle uzunluğundaki seçenekleri.
- **Okuma tablosunun stili ve ekran okuyucu özeti** iki görünümde ayrı ayrı yazılıdır. Biçimleri farklıdır (biri kesitleri sütunlar, öteki derinlikleri satırlar); ortak biçim üçüncü görünümde belli olur.
- **Yeni terim türü.** Atmosfer basıncı, yüzey, ağırlık ve ivme için ayrı renkler önerildi ve reddedildi. Yeni tür sözlüğe bir satır ve bir renk kuralıdır; ihtiyaç doğunca eklenir.
- **Düzlem yüzeylere etkiyen kuvvet ve Pascal ilkesi** bu sayfada yoktur; kendi kavram sayfalarını bekler.

## Uygulamada öğrenilenler

**Tuval yazısı CSS'in metin aralığını izler.** Chromium, tuval öğesine uygulanan `letter-spacing` ve `word-spacing` değerlerini tuvale çizilen yazıya da uygular (bağlamın kendi `letterSpacing` özelliği "0px" gösterse de). Metin aralığını genişleten kullanıcının (WCAG 1.4.12 değerleriyle) tuvaldeki etiketleri de yaklaşık üçte bir genişler. Etiket testi bu yüzden iki ayrı genişlemeyle koşar: ölçümü %25 büyütülmüş yazı tipi ve genişletilmiş metin aralığı. Sabit yerler ikisini de taşır.

**Cümle uzunluğundaki seçenekler ortak adalarda iki kusuru ortaya çıkardı.** Tahmin kapısı seçenekleri yan yana, en az 8rem'lik sütunlara koyuyordu; Bernoulli'nin tek sözcüklük cevaplarında doğrudur. Bu sayfanın seçenekleri birer cümledir ve telefonda altı satıra bölünüyordu. `PredictGate` uzun etiket görünce seçenekleri tam genişlikte alt alta dizer; kısa etiketli kapı değişmedi. Görev sorusunun seçenekleri ise en uzun sözcüklerinden dar olamıyordu: iki kat büyütülmüş yazıda "ağırlığının" sözcüğü 360 px'lik telefonda bütün sayfayı yana taşırdı. Kusur ilk sayfada da vardı, kısa seçenekler onu gizliyordu; yakalayan, her kavram sayfasında dönen büyütülmüş yazı testidir. O düzeltme (`min-width: 0`) Bernoulli sayfasının görünümünü de değiştirdi: 320 px'te iki kat yazıda "2 katına" seçenekleri artık sayfayı taşırmıyor, ama "katına" sözcüğü üç satıra bölünüyordu. Asıl darlık görev kutusundaydı: numara dairesi ve aralığı metin sütununu en uzun seçenek sözcüğünden dar bırakıyordu. Kutu dar olunca (`@container`, 12em) metin artık numaranın altından başlar ve kutunun bütün genişliğini kullanır; seçenekler alt alta dizilir. Varsayılan yazıda iki sayfanın görünümü değişmez.

**F sütununa farkın taraması da çizilmez.** İlk sürümde fark kısa sütunun üstüne taranıyordu: üst bölüm genişken tarama F sütununun üstünde büyüyor, öğrencinin "F sütunu" diye gördüğü şey A₂ ile uzuyordu; test ise yalnızca dolu kısmı karşılaştırdığı için bunu kaçırıyordu. Fark artık her iki yönde W sütunundadır (tavanda W'nin üstünde, basamakta W'nin üst kısmı) ve test F sütununun bütün dikdörtgenini, üstündeki boşlukla birlikte karşılaştırır. Aynı nedenle basamaktaki sıvı açık bir örtüyle değil seyrek bir taramayla ayrılır: örtü orayı daha sığ bir derinliğin tonuna boyuyordu.

**Ok uçları piksel değil çizim çağrısı olarak sınanır.** Basınç işaretleri 7 px boyundadır; yönlerini pikselden okumak piksel oranına ve kenar yumuşatmaya bağlı kalırdı. Test kaydedicisi doldurulan yolları da kaydeder; işaretlerin yeri ve yönü oradan okunur.

## Sonuçlar

- Yeni simülasyonun parçaları yine üç dosya ailesi (fizik modeli, `SimDefinition`, görünüm) ve iki kayıt satırıdır; bu kez iş bununla ve bir ölçümle (`pnpm reserve`) biter. Şablon, sayfa betiği ve stil dosyası hiçbir simülasyonun adını bilmez.
- Yeni kavram sayfası ortak testlerin hepsini bir fikstürle alır. İki sayfayla uçtan uca koşu 704 testtir ve dört çekirdekli bir makinede, CI'ın tarayıcısı ve yazı tipiyle yaklaşık 9 dakika sürer (tek sayfayla 518 test, 6 dakikaydı). CI işinin sınırı 15 dakikadır: üçüncü sayfa eklenmeden önce süre yeniden ölçülmelidir.
- Sitenin başlangıç noktası öğrenme sırasındaki ilk kavramdır: ana sayfa ve boş tekrar kuyruğu artık Hidrostatik Basınç sayfasına götürür. Bernoulli sayfasındaki ön koşul adı bağlantı oldu.
- Sayfa `review` durumundadır. Hakemin bakacağı yerler: "etkin basınç" ve "basınç göstergesi" terimleri, benzinin 750 kg/m³ değeri, iki eğitim araştırması kaynağının cilt ve sayfa bilgisi.
