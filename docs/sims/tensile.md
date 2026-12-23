# Çekme deneyi simülasyonu (`tensile`)

## Neden yeni simülasyon

Var olan simülasyonların hiçbirinde akan bir malzeme, yük bırakılınca kalan bir uzama ya da gerilme-şekil değiştirme eğrisi yoktur. Mohr dairesi gerilmenin yönünü, burkulma kararlılığı anlatır; ikisi de malzemeyi elastik alır.

## Kapsam ve model

- Fizik `src/lib/physics/tensile.ts`, tanım `src/lib/sim/tensile.sim.ts`, görünüm `src/components/sims/tensile/`.
- Gerilme hep ilk kesite göredir (σ = F/A₀), uzama ilk boya göre (ε = ΔL/L₀). Akmaya kadar σ = E·ε. Sonra gerçek gerilme `K·ln(1 + ε)ⁿ` ile artar; K, akma noktasındaki süreklilikten çıkar. Tepe kendiliğinden `ln(1 + ε) = n`de belirir.
- Tepeden sonra uzama yalnızca boyundadır. Boyun ilk boyun %20'sidir, çubuk boyundaki gerçek uzama 0,5 olunca kopar. İkisi de seçimdir, ölçüm değildir. Boynun dışı, düşen kuvvetle elastik olarak geri çekilir.
- Yük her yerden E eğimiyle iner: kalıcı uzama = ε − σ/E. Gerçek metalde bu eğim akmadan sonra bir miktar küçülür; model bunu almaz.
- Kopan çubukta yük sıfırdır, uzama kalıcı uzamadır. Yeniden akma gerilmesi tanımsızdır ("—").
- Üç malzeme temsilîdir, tablo değeri değildir:

| Malzeme | E | Akma | n | Akmada uzama | Çekme dayanımı | Tepede uzama | Kopma anında uzama |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Alüminyum | 70 GPa | 280 MPa | 0,15 | %0,40 | 417 MPa | %16,2 | %25,8 |
| Çelik | 200 GPa | 280 MPa | 0,15 | %0,14 | 487 MPa | %16,2 | %25,9 |
| Yüksek dayanımlı çelik | 200 GPa | 560 MPa | 0,10 | %0,28 | 727 MPa | %10,5 | %21,3 |

İlk iki satırın akması, son iki satırın E'si aynıdır: rijitlik ile dayanım ayrı ayrı değişir.

## Kontroller ve aralıklar

- **Çekme**: çubuğun yük altında vardığı en büyük uzama. Akma yakınında 0-2 (adım 0,02), bütün eğride 0-26 (adım 0,5). Yakındaki adım, üç malzemenin akma uzamasını da kaydırıcının üstüne düşürür.
- **Yükün bırakılan payı**: 0-100, adım 1. Geri alınması yeniden çekmedir: nokta aynı doğrudan çıkar.
- **Bakış** değişince deney %1,5 uzamadan, yük üstündeyken baştan başlar; bu değer iki ölçeğin de adımındadır.
- Durum yalnızca bu iki sayıdan çıkar, geçmiş tutulmaz. Çekmeyi azaltmak bu yüzden "geri dönmek" değil, daha az çekilmiş yeni bir çubuktur. Yük bırakılmışken çekmeyi artırmak, çubuğu o uzamaya çekip yeniden bırakmaktır: nokta eksende kayar, eğriye çıkmaz.
- Yeniden çekmenin yolunu ve yeni çubuğun ne zaman başladığını bakışın altındaki ipucu söyler. Payın kendi `hint` alanına yazılamaz: ortak kontroller (`ParamControls.svelte`) kaydırıcının altında ipucu göstermez.

## Çizim ve renkler

- İki sabit yatay ölçek (0-%2 ve 0-%28), iki bakışta aynı düşey ölçek (0-750 MPa). Alüminyumda grafiğin üst yarısının boş kalması bundandır.
- Akma yakınında alttaki, çubuğun yalnızca sağ ucudur; eksenle aynı ölçekte uzar, ucu hep noktanın altındadır. Bütün eğride çubuğun tamamı görünür; uzaması ve incelmesi büyütülmez, çapı ise boyuna göre ölçekli değildir.
- Mavi şerit: elastik yol; ilk rampa ile iniş yolu aynı kalınlıkta, paraleldir. Pembe: kalıcı uzama. Turuncu: çubuğun durumu, boyunda en ince kesit ve oradaki gerçek gerilme. Yeşil halka: yeni akma noktası. Çarpı: kopma.
- Telefonda (390 px) gösteri noktayı 100 pikselden çok indirir, çubuğun ucunu 60 pikselden çok geri çeker. İki paralel çizginin arasında 135 pikselden geniş bir boşluk kalır; 320 px'te 100 pikselden geniştir.
- Kilitliyken eğri yalnızca varılan noktaya kadar çizilir; iniş yolu, yeni akma, kalıcı ve elastik pay, sayılar çizilmez.
- "kopma" yazısı yer yoksa atlanır; çarpının anlamı lejanttadır.

## Bilinen sınırlar

- Akma sahanlığı, ters yönde akmanın düşmesi (Bauschinger), sıcaklık ve hız yoktur; sayfa bunları "Nerede bozulur?" altında anar.
- Boyundaki gerçek gerilme ortalamadır; boynun üç eksenli gerilme düzeltmesi yapılmaz.
- Kopma anındaki uzama ile kopan çubukta ölçülen kalıcı uzama elastik pay kadar ayrılır (alüminyumda %25,8 ve %25,3); çizim ve tablo ikincisini yazar.
