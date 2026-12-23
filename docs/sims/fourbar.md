# Dört çubuk simülasyonu (`fourbar`)

## Neden yeni simülasyon

Var olan simülasyonların hiçbirinde mafsallı kapalı bir zincir, dönebilirlik sınırı ya da çubuk boylarının karşılaştırılması yoktur. Çizimin kendisi hesaptan gelir: uçların yolları hareketin gerçekten gezdiği yaylardır.

## Kapsam ve model

- Giriş `a`, biyel `b`, çıkış `c`, sabit çubuk `d`. Konum iki dairenin kesişimidir (kapalı biçim). Köşegen `e² = a² + d² − 2ad·cos θ`; zincir `|b − c| ≤ e ≤ b + c` iken kurulur. Girişin dönebildiği aralık bu iki uçtan çıkar; çıkışınki mekanizma öbür uçtan okunarak.
- Tür, Grashof eşitsizliği (`s + l` ile `p + q`) ve en kısa çubuğun yerinden bulunur: krank-sarkaç (en kısa girişte ya da çıkışta), çift krank, çift sarkaç, üçlü sarkaç. Eşitlik ayrı türdür ("değişim noktalı") ve uyarı verir. Birim testi türü, girişi 0-360° tarayarak bulunan dönebilirlikle ızgarada karşılaştırır.
- **Hareket sürekli bir eğridir, zincir hiç atlamaz.** Giriş tam dönüyorsa açı sabit hızla artar ve kuruluş biçimi değişmez. Giriş salınıyorsa açı sınırları arasında kosinüsle gider gelir; sınırda biyel ile çıkış düz dizilir (ölü konum) ve zincir öbür yana geçer. Bu iki varsayımla olur: girişi sınırda yön değiştiren bir motor sürer (çizimin altındaki ipucu ve varsayımlar), zincir düz konumu ataletiyle geçer (varsayımlar). Hep aynı yöne dönen motor sınırda zorlanır; bunu yanılgı kartı söyler. Böylece en kısa çubuk çıkıştayken çıkışın gerçekten tam döndüğü görülür (dikiş makinesi pedalı). Her sınırda aynı kuruluşa geri dönülseydi çıkış yarım turda kalır, tabloyla çelişirdi.
- Değişim noktasında çizim düz geçen yolu gösterir; uyarı ikinci yolu söyler.
- Aktarma açısı biyel ile çıkış arasındaki dar açıdır: `cos μ = (b² + c² − e²)/(2bc)`, 90°'yi aşarsa 180°'den farkı. En küçüğü, tam dönen girişte e'nin iki ucunda; salınan girişte hep 0°.
- 3, 6, 5, 7 cm: s + l = 10, p + q = 11; çıkış 74° salınır, en küçük aktarma açısı 41,4°. Çıkış 3 cm olunca p + q = 9 ve giriş 246° salınır.

## Aralıklar

Giriş 2-7,6 cm, öbürleri 3-7,6 cm, adım 0,2 cm. En uzun çubuk her durumda öbür üçünün toplamından kısadır: kurulamayan zincir ulaşılamaz. Eşitlik 10⁻⁹ cm payla sınanır.

## Çizim ve renkler

- Mavi giriş, turuncu biyel, yeşil çıkış, gri sabit çubuk; terazide aynı renk aynı çubuktur.
- Uçların yolu kendi renginde yaydır: tam turda daire, salınımda iki ucu çentikli yay.
- Terazinin kolları çubukların kendisidir, uç uca: solda en uzun ile en kısa, sağda öbür ikisi. Eğim cm başına 8°'dir ve 20°'de dayanır.
- Aktarma açısının yayı çıkış ekleminde: beyaz, 40°'nin altında kırmızı ve yazıda "düşük". Geniş açıda biyelin uzantısı kesikli çizilir.
- İki ölçek de en uzun çubuktan gelir ve hiçbir kontrolle değişmez. En büyük zincir kutuyu doldurur; açılıştaki zincir bu yüzden kutunun ortasında yer yer boşluk bırakır.
- Kilitliyken yol, sınır, aktarma açısı ve değer yoktur; terazi yataydır.

## Bilinen sınırlar

- Kütle, sürtünme, mafsal boşluğu ve çubukların çarpışması yoktur. Girişin salınma hızı temsilidir.
- Birbirinin aynasındaki iki kuruluştan yalnızca biri çizilir; boylar değişince hareket en yakın konumdan sürer, eksenin altındaki salınım aralığına düşen giriş üsttekine alınır.
- Biyel eğrisi, hız ve ivme çözümü modelde yoktur.
