/**
 * Site kimliği tek yerde durur. "Mühendislik Atlası" bir çalışma adıdır;
 * marka kararı verildiğinde yalnızca bu dosya ve `public/` altındaki simgeler değişir.
 */
export const SITE = {
  name: 'Mühendislik Atlası',
  shortName: 'Müh. Atlası',
  tagline: 'Mühendislik teorisini izleyerek değil, oynayarak öğren.',
  description:
    'Makine mühendisliği teorisi için etkileşimli simülasyonlar, yanılgı çürütmeleri ve aralıklı tekrar. Türkçe, ücretsiz, çevrim dışı çalışır.',
  locale: 'tr',
  themeColor: '#0b1020',
  backgroundColor: '#0b1020',
} as const;

/** Yeni gelenin yönlendirildiği kavram (`canonical_id`): ana sayfadaki düğme ve boş tekrar kuyruğu. */
export const START_CONCEPT = 'me.fluid-mechanics.fluid-statics.hydrostatic-pressure';
