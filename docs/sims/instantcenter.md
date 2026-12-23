# Simülasyon notu: `instantcenter` (telli tekerin tek karesi)

Ani Dönme Merkezi sayfasının simülasyonu (2026-12-23): yolda giden telli bir teker, yerde duran makineyle 1/50 s pozla çekilmiş tek kare.

## Neden yeni simülasyon

Coriolis'in tablasında dönme merkezi sabittir ve dönen cismin üstünde başka bir cisim yürür; dört çubuk mekanizması çubukların açılarını çözer. Hiçbirinde hem ilerleyen hem dönen tek bir cismin hız alanı ve gezen bir dönme merkezi yoktur.

## Fikir ve görüntü

Bulanıklık hızın kendisidir. Teller pozun 45 anında üst üste çizilir: yavaş parça aynı yere yığılıp netleşir, hızlı parça yayılıp solar. Tel uçlarının izi tek çizgidir; opaklığı, ucun bir yerde geçirdiği süredir. Net bölgenin ortası ani dönme merkezidir (C). C'nin halkası, hıza dik iki doğru ve hız okları fotoğrafın üstüne konur; araç satırındaki düğme onları kaldırıp yalnızca fotoğrafı ve P noktasını bırakır.

Gösteri, kilitli ve kayan tekeri (bütün izler eşit) yuvarlanmaya getirir: C yerin çok altından yükselir, net bölge değme noktasında doğar.

## Kapsam ve model

- Tekerin yarıçapı r = 0,50 m, poz 1/50 s; ikisi de sabittir ve lejantta yazar. Göbek hep sağa gider, teker hep saat yönünde döner.
- `v_P = v_G + ω × GP`. C göbeğin v/ω altındadır; ω = 0'da yoktur (uzaklıklar sonsuzdur, tablo "—" yazar). Birim testi yeri zamanın işlevi olarak ayrıca yazar; hızı ve ivmeyi merkezi farkla, izi küçük adımların toplamıyla ölçüp karşılaştırır.
- Kontroller: ω (0-16 rad/s, 1), v (1-6 m/s, 0,5), P'nin çemberdeki yeri φ (0-360°, 15°; tepeden, dönme yönünde). Her v'nin yuvarlanma karşılığı (ω = 2v) kaydırıcıdadır.
- Durumlar: ωr = v kaymadan yuvarlanma, ωr > v patinaj (C tekerin içinde), ωr < v frende kayma (C yolun altında), ω = 0 kilitli teker.
- Yuvarlanmada (v = 5 m/s) izler: tepedeki uç 200 mm, göbek 100 mm, değme noktası 5 mm.

## Kararlar

- **İşaretleri gizleme düğmesi bir parametre değildir.** Hiçbir okumayı değiştirmez ve hazır ayarlardan etkilenmez; görünümün kendi durumudur. Araç satırının iki durumlu düğmesini (duraklatma düğmesinin yeri) kullanır: telefonda çizim ile üç kaydırıcı yine aynı ekrandadır.
- **Tek ölçek.** 10 m/s'lik ok tekerin yarıçapı boyundadır; ölçek durumla değişmez.
- **Dönme yönü** Coriolis sayfasındaki gibi soluk bir yay ve ω harfiyle gösterilir; yay yalnızca yönü söyler, boyu değişmez. Teker dönmüyorsa çizilmez.
- **C çizimin altına inerse** yakınlaştırma yapılmaz: aşağı bakan bir ok ve uzaklığı yazar.
- **Kesikli doğru** düşey çaptaki üç okun ucundan ve C'den geçer. Üst, göbek ve alt noktanın hız dikmeleri çakıştığı için C'yi orada bu doğru verir.
- Teller 5° kaydırılmıştır: değme noktasının yanındaki net tel, düşey doğrunun altında kalmaz.
- **Teller tek tek boyanır.** On altı teli tek bir yol olarak boyamak kareyi dört kat pahalılaştırıyordu; gösteri yavaş telefonda takılırdı.
- Sahne kendiliğinden oynamaz; her durumun tek bir karesi vardır.

## Renklerin anlamı

Beyaz: teller ve uçları (fotoğraf). Turuncu: yere göre hız ve P noktası. Pembe: C ve hıza dik doğrular. Soluk gri: yol, çember ve dönme yönü.

## Bilinen sınırlar

- Çember kendi üstünde kaydığı yerlerde (tepede ve yerde) net görünür; hızı teller ve uçları gösterir.
- Kayan kilitli tekerde yatay teller kendi boylarınca kaydığı için ince kalır; bütün uçların izi yine eşittir.
- 1 m/s'lik ok telefonda 10 pikseldir; P noktasının dairesinden az taşar. Değeri yazıda ve tabloda okunur.
- Yalnızca hızlar: C'nin ve noktaların ivmesi çizilmez, sayfada türetimde ve bir quiz maddesinde geçer.
- Tekeri kaydıran ya da döndüren kuvvetler ve lastiğin ezilmesi modelde yoktur.
