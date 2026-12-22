import { PASSES_NAME, quizOf, type ClassifyFixture } from '../fixture';

export const GUNLUK: ClassifyFixture = {
  key: 'gunluk',
  url: '/makine/akiskanlar-mekanigi/bernoulli/gunluk-hayatta-bernoulli/',
  topicUrl: '/makine/akiskanlar-mekanigi/bernoulli/',
  id: 'me.fluid-mechanics.bernoulli.everyday-gallery',
  sim: null,
  title: 'Günlük Hayatta Bernoulli: Doğru ve Yanlış Örnekler',
  gate: { correct: 'Daha yüksek', wrong: 'Daha düşük', correctId: 'yuksek' },
  classify: [
    {
      id: 'vantilator',
      title: 'Vantilatörün rüzgârı',
      answers: ['2 Enerjisi aynı mı?'],
      verdict: 'Yanlış atfedilir',
      replies: ['Evet', 'Hayır', 'Hayır'],
      feedback: [
        '“Aynı akış mı?” sorusunun cevabı “evet”. Hava arkadan gelir',
        '“Hızın nedeni belli mi?” sorusunun cevabı “hayır”, ama ilk “hayır” bu değil. İki yer arasında dar geçit yok',
      ],
      result: ['2. soruda takılıyor.', 'Hava yolda fandan enerji alır.', 'fandan uzakta basınç'],
      between: 'arada fan: enerji ekler',
      mark: 'machine',
    },
    {
      id: 'donen-top',
      title: 'Dönen top',
      answers: ['3 Hızın nedeni belli mi?'],
      verdict: 'Kısmen',
      replies: ['Evet', 'Evet', 'Hayır'],
      feedback: ['cevabı “evet”. Topla birlikte gidersen', 'cevabı “evet”. Arada fan ya da pompa yok'],
      result: ['3. soruda takılıyor.', 'İki yanda geçit aynı', 'hız farkının nedenini söylemez'],
      between: 'tek akış, ama neden hızlı?',
    },
    {
      id: 'kapak',
      title: 'Daralmış kalp kapağı',
      answers: [PASSES_NAME],
      verdict: 'Gerçekten bu ilke',
      replies: ['Evet', 'Evet', 'Evet'],
      feedback: ["cevabı “evet”. Kan 1'den 2'ye akar.", 'cevabı “evet”. Yol kısa ve akış hızlanıyor'],
      result: ['Üç sorudan da geçiyor.', 'Kan atımlı akar'],
      between: 'tek akış, dar geçit',
    },
    {
      id: 'kurutma',
      title: 'Saç kurutma makinesinde top',
      answers: ['1 Aynı akış mı?', '2 Enerjisi aynı mı?'],
      verdict: 'Yanlış atfedilir',
      replies: ['Hayır', 'Hayır', 'Hayır'],
      feedback: ['cevabı “hayır”, ama ilk “hayır” bu değil. Jeti dar bir geçit değil', 'Üç sorudan en az birinin cevabı “hayır”.'],
      result: ['1. soruda takılıyor (2. soru da doğru cevaptır).', 'iki ayrı havadır.', 'fan ona enerji verir.', 'Jetin topu neden sardığı'],
      between: 'ayrı hava, arada fan',
      mark: 'break',
    },
    {
      id: 'meme',
      title: 'Yangın hortumunun memesi',
      answers: [PASSES_NAME],
      verdict: 'Gerçekten bu ilke',
      replies: ['Evet', 'Evet', 'Evet'],
      feedback: ['cevabı “evet”. Su hortumdan', 'cevabı “evet”. Meme kısa ve düzgün'],
      result: ['Üç sorudan da geçiyor.', 'Daralma suyu hızlanmaya zorlar'],
      between: 'tek akış, dar geçit',
    },
  ],
  quiz: {
    total: 3,
    numeric: false,
    async solve(page) {
      const quiz = quizOf(page);
      await quiz.getByRole('button', { name: /^2\sm\/s/ }).click();
      await quiz.getByRole('button', { name: /^Hayır: tepki/ }).click();
      await quiz.getByRole('button', { name: /^Boğazdan önce/ }).click();
    },
    wrong: [/^9,2/, /^Hayır: taşıma/, /^Düşük basınç/],
  },
  flashcards: 4,
  fadedFields: 1,
  // Doğru cevabın ve iki yanlışın sözcükleri; cümle sayfanın sorusunu kurar, ölçütü anmaz.
  lede: { forbidden: ['düşük', 'yüksek', 'aynı', 'basınç'], asks: 'hangisinde bu doğru?' },
  units: /\d\u202f(?:m\/s|Pa|kPa|mmHg)(?!\p{L})/u,
};
