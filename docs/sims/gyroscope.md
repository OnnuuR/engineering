# Dönen teker simülasyonu (`gyroscope`)

Kullanan sayfa: Jiroskopik Etki.

## Neden yeni simülasyon

Var olan simülasyonların hepsi düzlemdedir. Burada üç doğrultu birden gerekir: ağırlık aşağı çeker, momenti yatay ve mile diktir, tekerin ekseni yatay düzlemde yana döner. Bunu tek bir düzlem çizimi gösteremez; sahne yandan ve üstten iki bakıştır.

## Kapsam ve model

- Direğin tepesindeki mafsala milinin tek ucundan oturan, hızla dönen teker. Teker sabittir: 2,5 kg, kütlesi 0,28 m yarıçaplı çemberinde, I = m·k² = 0,196 kg·m², ağırlık 24,5 N.
- `M = m·g·d`, `H = I·ω`, `Ω = M/H = g·d/(k²·ω)`: kütle sadeleşir. Mil yatay kalırken düzgün presesyonda bağıntı kesindir (birim testi simetrik cismin tam denklemiyle doğrular).
- Yönler elle seçilmez. `M = r × W`, dolanmanın işareti `(H × M)_z / H²`den çıkar: H oku tekere doğru bakıyorsa mil üstten bakınca saat yönünün tersine, tekerin tersine bakıyorsa saat yönünde dolanır. Yön, çizilen oka göre adlandırılır: ok iki durumda da mafsaldan başlar.
- Birim testi aynı dolanmayı ikinci bir yoldan bulur: `dH/dt = r × W` adım adım toplanır; okun boyu değişmez, 1 s sonunda döndüğü açı Ω'dır. Sağ el kuralı da çemberin tek tek kütlelerinden (Σ r × m·v) sınanır.
- Aralıklar: ω 20-60 rad/s (1 adım), d 0,05-0,20 m (0,01 adım), iki dönme yönü: 1312 durum. M 1,23-4,91 N·m, Ω 0,10-1,25 rad/s, bir tur 5,0-60,3 s.
- Gösteri ω'yı 30'dan 60 rad/s'ye çıkarır (d = 0,15 m): M 3,68 N·m kalır, Ω 0,63'ten 0,31 rad/s'ye, bir saniyelik dilim 35,8°'den 17,9°'ye iner, bir tur 10,0 s'den 20,1 s'ye çıkar.
- Model her durumda geçerlidir; uyarı yoktur. Ω/ω en çok 0,063'tür. ω = 0'a yakın bölge kapalıdır: orada mil yatay kalmaz, teker düşer.

## Çizim ve renkler

- Üstten bakış bir saat kadranıdır. Mavi H oku mafsaldan uzanan ibredir; turuncu yay, ağırlığın momentinin ok ucunu 1 saniyede ittiği yoldur; aralarındaki dilim boyalıdır. Dilimin açısı yay bölü ibredir: çizim Ω = M/H bağıntısının kendisidir. Beyaz çentikler ok ucunun her saniye vardığı yerdir; sayıları bir turun saniyesine eşittir.
- Dilim yerinde durur ve mil sağdayken başlayan bir saniyeyi gösterir; moment ise mille birlikte döner. Dolanan H okunun ucundaki kısa turuncu ok momentin o andaki yönüdür (`M = r × W`: hep mile dik, üstten bakışta tekerin yönünden 90° saat yönünün tersine). Boyu sabittir, büyüklüğü göstermez. Durağan karede çizilmez: orada dilimin yayı zaten okun ucundan başlar.
- İki bakışta tek bir ok ölçeği ve tek bir uzunluk ölçeği vardır; durumla değişmezler. 390 px'lik telefonda gösteri H okunu 65'ten 130 px'e, 320 px'te 50'den 100 px'e uzatır; yay 41 ve 31 px'te kalır.
- Yandan bakışta göz mafsal yüksekliğindedir ve tekerin dış yüzünü biraz görür (22°); yatay mil bu yüzden her anda yatay çizilir. Teker üstten bakışta yukarıdayken direğin arkasından, aşağıdayken önünden geçer.
- Yeşil: mafsalın tepkisi. Turuncu (yandan): ağırlık. İkisi eşit boydadır (24,5 N). Pembe: tekerin kendi dönme yönü.
- Mil gerçek hızıyla dolanır. Tekerin kendi dönmesi 10 kat yavaş çizilir; gerçek hızında teller seçilmez. Kontrol değişince mil olduğu yerden sürer. Dilim, çentikler ve bütün yazılar yerinde durur; "H" ve "M" harfleri dilimin kenarındadır. Teker öbür yana geçince kuvvetlerin yazısı oklarından uzakta kalır; yazı bu yüzden yönü de söyler ("yukarı", "aşağı").
- Hareket azaltılmışken ve kapı kilitliyken mil sağa bakar ve durur. Kilitliyken H oku, dilim, kuvvetler, çentikler ve değerler çizilmez; tabloda "—" yazar.
- Sürükleme tutamacı yoktur; her kontrol kaydırıcıda ya da düğmededir.

## Bilinen sınırlar

- Durgun bırakılan milin başlangıçtaki sallantısı (nütasyon) çizilmez. Izgaradaki en büyük eğilme 7,1° (20 rad/s; 0,20 m), gösterinin başında 1,9° olurdu.
- Mafsal ve hava sürtünmesi, tekerin yavaşlaması ve milin alçalması modelde yoktur; Derinleş'te anlatılır.
- Çizimdeki mafsal tepkisi düşeydir. Dolanan tekeri çember üstünde tutan yatay kuvvet (en çok 0,8 N) çizilmez.
- Eğik mil (topaç) modelde yoktur; Derinleş hızlı tekerde dolanma hızının yaklaşık aynı kaldığını söyler.
