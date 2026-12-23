# Mil kritik hızı simülasyonu (`whirl`)

Mil Kritik Hızı sayfasının simülasyonu: iki yatak arasında, ortasında bir yanı ağır disk taşıyan çelik mil. Yandan ve uçtan bakış ile devrin kritik hıza göre yerini gösteren bir hız şeridi.

## Neden yeni simülasyon

`resonance` düşey salınan bir kütleyi ve iki eğriyi çizer; dönen mili, milin çapını ve yatak aralığını bilmez. Kritik hızın sayfası bunları ister. Ortak olan yalnızca fiziktir: eğilme ve açı `physics/resonance.ts` işlevlerinden gelir. Genlik ve faz eğrileri burada çizilmez, sayfa Rezonans ve Faz'a bağ verir.

## Kapsam ve model

- Düzgün dönüş. İki ucu mafsallı, kütlesiz milin ortasında 30 kg'lık disk; `k = 48EI/L³`, `ω_kr = √(k/m)`. E = 200 GPa, sönüm oranı 0,10 her devirde aynı.
- `y/e = q²·M(q, ζ)`, `φ` Rezonans sayfasının faz açısı, kütle merkezinin eksene uzaklığı `OG/e`. Aynı `y/e`, M'nin `1/q` oranındaki değeridir: iki tepenin boyu (5,03) bu yüzden eşittir. Birim testi üçünü hareket denklemini zamanda çözerek ikinci bir yoldan doğrular.
- Kaçıklığın sayısı verilmez; eğilme onun katı olarak okunur. Kaçıklık küçülünce (dengeleme) eğilme aynı oranda küçülür, tablodaki kat değişmez.
- Açılış (750 d/dk; 30 mm; 0,8 m): kritik hız 1505 d/dk, y/e 0,33, φ 8°. Kritik hızda 5,00 ve 90°. Gösteri sonu (4500 d/dk): 1,12, 176°, OG/e 0,15.
- φ > 90° yalnızca kritik hızın üstünde; bu, sönümden bağımsızdır. Kapının cevabı bu yüzden sönümün değerine bağlı değildir.

## Aralıklar

Devir sayısı 0-6000 d/dk (adım 50), mil çapı 20-40 mm (adım 1), yatak aralığı 0,5-1,0 m (adım 0,05): 27951 durum. Kritik hız 479 ile 5416 d/dk arasındadır. Milin kütlesini yok saymak kritik hızı %1,0 ile %7,7 fazla gösterir (Rayleigh: mil kütlesinin 17/35'i diske eklenir). En yumuşak milin ikinci kritik hızı 9500 d/dk'nın üstündedir: iki yarım dalgalı biçimde disk düğümdedir ve yalnızca yatar. Dönmeyen milde bu yatma biçimi 3000-5000 d/dk'ya düşerdi, ama dönüşle eş zamanlı savrulmada ince diskin jiroskop etkisi yatmayı sertleştirir (kutupsal atalet momenti çapsalın iki katıdır); alt sınır çıplak milinkidir. Model her durumda geçerlidir; geçerlilik bildirimi yoktur.

Hız oranı 0,80 ile 1,20 arasındayken tasarım uyarısı çıkar. Uyarı tablonun yazdığı orana bakar. %20'lik pay hakem onayı bekler.

## Çizim ve renkler

- Yandan bakışta mil boyu, mil çapı ve disk (200 mm çap, 120 mm en) aynı gerçek ölçektedir. Milin biçimi ortasından yüklü mafsallı milin elastik eğrisidir, yarım sinüs değil.
- Eğilme ile kaçıklık iki bakışta da aynı sabit katla büyütülür; ölçek 5,03 kaçıklığa göre seçilmiştir. Bu yüzden kritik hızdan uzakta kavis küçük görünür ve geniş ekranda boşluk kalır. Uçtan bakışta diskin boyu temsilidir.
- Yandan bakan kişi uçtan bakışın solundadır: iki bakışta yükseklikler aynıdır. Ağır yanın işareti arkaya geçince içi boş çizilir.
- Dönüş 100 kat yavaştır (1500 d/dk ekranda dört saniyede bir tur). Dönüş durdurulunca, hareket azaltılmışken ve kapı kilitliyken kavis hep yukarıdadır; iki hız ancak böyle karşılaştırılır.
- Mavi (`--c-static`) mil ve y; turuncu (`--c-dynamic`) ağır yan, G ve φ; soluk mavi kavisin dönerken taradığı yer; beyaz (`--text`) dönme ekseni ve devir; pembe (`--c-mark`) kritik hız ile 0,8-1,2 bandı.
- Kapı kilitliyken turuncu hiçbir şey çizilmez; y, φ ve OG/e yazılmaz.
- Gösteri 390 px'te ağır yanın işaretini 40 px indirir; kritik hızda kavis 57 px açılır.

## Bilinen sınırlar

- Yataklar rijittir; jiroskop etkisi, ikinci kritik hız, yağ filmi savurması ve kritik hızdan geçerkenki geçici hareket yoktur. Gösteri devri değiştirirken her karede o devrin düzgün dönüşünü çizer.
- 1500 d/dk kritik hızın 5 d/dk altındadır: orada tablo hız oranını 1,00, açıyı 88° yazar.
- "N/mm" ortak birim listesinde değildir; sayıya bağ, listedeki "N" üzerinden kurulur.
