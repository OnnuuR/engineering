# Kristal yapı simülasyonu (`crystal`)

## Neden yeni simülasyon

Var olan simülasyonların hiçbirinde atom dizilişi yoktur. Demir-karbon diyagramı ferriti ve östeniti ad olarak kullanır, yapılarını göstermez.

## Kapsam ve model

- Atomlar eş ve sert bilyelerdir; uzunluklar atom yarıçapı R cinsindendir. Yığın üst üste katlardan kurulur.
- Sıkı kat, aralığı 2R olan üçgen örgüdür. Üç yeri vardır: A (0; 0), B (R/√3; R) ve C (2R/√3; 0); kat aralığı 1,633R. SPH dizisi ABAB, YMK dizisi ABCABC. HMK katı kenarı a = 4R/√3 olan kare örgüdür (aynı kattakiler değmez), öbür kat (a/2; a/2) kayar, kat aralığı a/2.
- Doluluk oranı = bilyenin hacmi / (kattaki payı × kat aralığı): HMK 0,680, YMK ve SPH 0,740. Birim testi aynı sayıyı birim hücreden de bulur.
- Işık geçen alan, hiçbir bilyeye değmeden alttan üste çıkan düşey yolların payıdır (1; 2; 3 ve daha çok kat): SPH %9,3; 2,4; 2,4, YMK %9,3; 2,4; 0, HMK %41,1; 3,8; 3,8. Kapalı biçim daire örtüşmelerinden gelir, birim testi nokta sayarak denetler.
- Sıkı kat yönü, bir bilyenin altı komşusunu birden taşıyan düzlemlerin sayısıdır; komşu konumlarından hesaplanır: YMK 4, SPH 1, HMK 0. Kayma sistemi = yön × 3 doğrultu: YMK 12, SPH 3.
- Komşu sayısı, doluluk oranı ve sıkı kat yönü büyük bir kristal içindir; kat kaydırıcısı onları değiştirmez. Tabloda "(büyük kristal)" yazar.
- Kafes kenarı ve yoğunluk örnek metallerindir (demir 0,124 nm, alüminyum 0,143 nm, magnezyum 0,160 nm). "Sıra sende" onları sorar; tabloda ve çizimde yazılmazlar, cevap sızmasın diye.

## Aralıklar

Kat sayısı 1-6, üç yapı, birim hücre anahtarı: 36 durum. Model hepsinde geçerlidir, uyarı bölgesi yoktur. Yapı ve kat sayısı ayrık seçimler olduğundan görevlerin çözümü azdır: ışığı en çok 3 katla kesen tek durum YMK'nin 3 katıdır, ikinci görevi HMK'nin 3, 4 ve 5 katı tamamlar.

## Çizim ve renkler

- Üstte ışık masası tepeden, altta aynı yığın yandan, bir bilye sırası boyunca. İki görünüşün yatay ekseni aynı yöndür. Yandaki ışınlar tepedeki ışık noktalarının hizasındadır.
- Işık noktası ayrıca çizilmez: cam bütünüyle parlaktır, bilyeler örter, açık kalan yer görünür. Birim testi açık kalan payı çizilen dairelerden ölçüp tablodaki yüzdeyle karşılaştırır. Çevresindeki parıltı yalnızca vurgudur.
- Gri A, yeşil B, pembe C katı; renk ve harf iki görünüşte aynıdır. Mavi ve turuncu bilerek yoktur: malzeme sayfalarında ferritin ve östenitin renkleridir. Tepeden görünüşte katlar loştur ki ışık öne çıksın.
- Beyaz düz çizgi yandan görünen sıkı kattır: en alttaki kat ve YMK'nin 70,5° yatan eğik sırası. SPH'de aynı sıra zikzak yapar. HMK'de çizgi yoktur. YMK'nin dört sıkı kat yönünden öbür ikisi bu bakışta çizgi gibi görünmez; çizgi sayısı tablodaki yön sayısıyla karışmasın diye açıklama listesi bunu yazar.
- İki kata dek YMK ile SPH piksel piksel aynı çizilir; sütun sayısı bu yüzden iki yapıda ortaktır.
- Birim hücre eğik çizimdir, ölçeği üç yapıda aynıdır, bilyeler arası görünsün diye yarıçapları küçüktür. YMK'nin B ve C katları küpün içinde üçgen olarak görünür: sıkı katlar hacim köşegenine diktir. İki üçgen birbirine koşuttur, tek yöndür; eğik çizimde iki yön gibi durduğu için anahtarın altındaki ipucu bunu söyler.
- Ölçekler yapıya ve kat sayısına bağlı değildir. Geniş ekranda birim hücre açılınca yandan görünüş küçülüp ona yer açar; telefonda yalnızca sütun sayısı azalır.
- Telefonda (390 px) bilyenin yarıçapı 29 piksel, ışık noktası 9 pikseldir. Gösteri yığını 90 pikselden çok yükseltir; altı katta YMK'nin tepesi 40 piksel yana kayar, SPH'ninki 8.
- Kapı kilitliyken iki katlı açılış yığını durur. Üçüncü kat, birim hücre, hükümler ve değerler çizilmez.

## Bilinen sınırlar

- Işık yalnızca katlara dik tutulur; eğik bakış çizilmez. Yığın eğilince her kat, yüksekliği çarpı tan(eğim) kadar yana kayar. Işık noktaları bu yüzden dik bakışa bağlıdır: altı katlı SPH 4° eğilince hangi yana eğilirse eğilsin kararır (3°'de henüz kararmaz, iki katlı yığın 4°'de de geçirir).
- YMK'nin karanlığı ise dik bakışa bağlı değildir: altı katlı yığın hemen her yönden karanlıktır. Yalnızca bilye sıraları boyunca, dikten 35,3° eğik bakınca alanının %1,7'si açılır (açıklığın iç yarıçapı 0,06R). HMK de hacim köşegeni boyunca, dikten 54,7° eğik bakınca %3,0 geçirir. Yandan görünüşte bu aralıklar bir pikselden küçüktür.
- SPH'de yükseklik/kenar oranı ideal alınır (1,633). Magnezyum buna yakındır, çinko (1,86) değildir.
- Kayma çizilmez: çizgiler yalnızca kaymanın olabileceği katları gösterir. HMK'nin kayma düzlemleri, ikizlenme ve titanyum gibi SPH metallerin başka düzlemlerde kayması modelde yoktur.
- Atom yarıçapı yapıya göre değişmez. Demirin 912 °C'deki dönüşümünde yarıçap büyür; quiz açıklaması bunu söyler, sayısını derleme testi ölçülen yarıçaplardan bulur.
