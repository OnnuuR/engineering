import { describe, expect, it } from 'vitest';
import {
  MAX_PICKS,
  PASSES,
  answersOf,
  feedbackOf,
  pick,
  readAttempt,
  replyOf,
  resultOf,
  serialize,
  tally,
  verdictOf,
  type Attempt,
  type ClassifyData,
} from '@/lib/content/classify';

const criteria: ClassifyData['criteria'] = [
  { id: 'akis', title: 'Aynı akış mı?', question: '', verdict: 'misattributed' },
  { id: 'enerji', title: 'Enerjisi aynı mı?', question: '', verdict: 'misattributed' },
  { id: 'neden', title: 'Nedeni belli mi?', question: '', verdict: 'partial' },
];
const reasons = { akis: 'Akış gerekçesi.', enerji: 'Enerji gerekçesi.', neden: 'Neden gerekçesi.' };
const single = { stops: ['neden'], laterNo: [], reasons };
const double = { stops: ['enerji', 'akis'], laterNo: ['neden'], reasons };
const passing = { stops: [], laterNo: [], reasons };

const OPTIONS = [...criteria.map((c) => c.id), PASSES];
const start: Attempt = { picks: [], outcome: 'open' };
const play = (item: { stops: string[] }, ...ids: string[]): Attempt => ids.reduce((attempt, id) => pick(criteria, item, attempt, id), start);

describe('cevap ve hüküm', () => {
  it('hüküm, takılınan sorudan türer; hiçbirinde takılmayan örnek ilkeyle açıklanır', () => {
    expect(verdictOf(criteria, single)).toBe('partial');
    expect(verdictOf(criteria, double)).toBe('misattributed');
    expect(verdictOf(criteria, passing)).toBe('genuine');
  });

  it('birden çok doğru soru, içerikteki yazılış sırasıyla değil ölçütün sırasıyla gelir', () => {
    expect(answersOf(criteria, double)).toEqual(['akis', 'enerji']);
    expect(answersOf(criteria, passing)).toEqual([PASSES]);
  });
});

describe('seçim', () => {
  it('ilk seçimde bilinen, ikinci seçimde bulunan ve bulunamayan örnek ayrılır', () => {
    expect(play(single, 'neden').outcome).toBe('first');
    expect(play(single, 'akis')).toEqual({ picks: ['akis'], outcome: 'open' });
    expect(play(single, 'akis', 'neden')).toEqual({ picks: ['akis', 'neden'], outcome: 'second' });
    expect(play(single, 'akis', PASSES)).toEqual({ picks: ['akis', PASSES], outcome: 'missed' });
    expect(play(passing, PASSES).outcome).toBe('first');
  });

  it('doğru sayılan her soru tek başına yeter', () => {
    expect(play(double, 'akis').outcome).toBe('first');
    expect(play(double, 'enerji').outcome).toBe('first');
    expect(play(double, 'neden', 'enerji').outcome).toBe('second');
    expect(play(double, 'neden', PASSES).outcome).toBe('missed');
  });

  it('bitmiş örnekte, yinelenen ve tanınmayan seçimde durum aynı nesnedir (kayda bir şey yazılmaz)', () => {
    for (const done of [play(single, 'neden'), play(single, 'akis', 'neden'), play(single, 'akis', PASSES)]) {
      for (const id of OPTIONS) expect(pick(criteria, single, done, id)).toBe(done);
    }
    const once = play(single, 'akis');
    expect(pick(criteria, single, once, 'akis')).toBe(once);
    expect(pick(criteria, single, once, 'yok')).toBe(once);
  });
});

describe('kayıt', () => {
  it('ulaşılabilen her durum yazılıp okununca aynı kalır; ilk seçim silinmez', () => {
    for (const item of [single, double, passing]) {
      for (const first of OPTIONS) {
        const one = play(item, first);
        expect(readAttempt(criteria, item, serialize(one))).toEqual(one);
        for (const second of OPTIONS) {
          const two = pick(criteria, item, one, second);
          expect(readAttempt(criteria, item, serialize(two))).toEqual(two);
          expect(two.picks[0]).toBe(first);
          expect(two.picks.length).toBeLessThanOrEqual(MAX_PICKS);
        }
      }
    }
    expect(serialize(play(single, 'akis', 'neden'))).toBe('akis/neden');
  });

  it('bozuk ya da eski kayıt: geçersiz, yinelenen ve artık seçimler atılır', () => {
    const read = (stored: string | undefined) => readAttempt(criteria, single, stored);
    for (const empty of [undefined, '', '/', 'yok', 'constructor']) expect(read(empty)).toEqual(start);
    expect(read('yok/akis/akis')).toEqual({ picks: ['akis'], outcome: 'open' });
    expect(read('akis/enerji/neden')).toEqual({ picks: ['akis', 'enerji'], outcome: 'missed' });
    expect(read('neden/akis')).toEqual({ picks: ['neden'], outcome: 'first' });
  });
});

describe('sayaç', () => {
  it('görev sayacı yalnızca ilk seçimde bilinenleri sayar', () => {
    const attempts = [start, play(single, 'akis'), play(single, 'neden'), play(single, 'akis', 'neden'), play(single, 'akis', PASSES)];
    expect(tally(attempts)).toEqual({ done: 3, first: 1 });
    expect(tally([])).toEqual({ done: 0, first: 0 });
  });
});

describe('metin', () => {
  it('sorunun cevabı seçimin doğruluğundan ayrıdır: takılınan soru da, ondan sonraki "hayır" da "Hayır"dır', () => {
    expect(['akis', 'enerji', 'neden'].map((id) => replyOf(double, id))).toEqual(['Hayır', 'Hayır', 'Hayır']);
    expect(['akis', 'enerji', 'neden'].map((id) => replyOf(single, id))).toEqual(['Evet', 'Evet', 'Hayır']);
    expect(['akis', 'enerji', 'neden'].map((id) => replyOf(passing, id))).toEqual(['Evet', 'Evet', 'Evet']);
  });

  it('geri bildirim seçilen sorunun cevabı ve gerekçesidir: soru numarası, gidilecek yön ve doğru cevap söylemez', () => {
    // Doğru sorudan önceki ve sonraki soruya aynı biçimde cevap verilir: cümlenin kalıbı yönü ele vermez.
    const middle = { stops: ['enerji'], laterNo: [], reasons };
    expect(feedbackOf(criteria, middle, 'akis')).toBe('“Aynı akış mı?” sorusunun cevabı “evet”. Akış gerekçesi.');
    expect(feedbackOf(criteria, middle, 'neden')).toBe('“Nedeni belli mi?” sorusunun cevabı “evet”. Neden gerekçesi.');
    expect(feedbackOf(criteria, middle, PASSES)).toBe('Üç sorudan en az birinin cevabı “hayır”.');
    // Cevabı "hayır" olduğu hâlde yanlış sayılan seçim nedenini söyler.
    expect(feedbackOf(criteria, { ...middle, laterNo: ['neden'] }, 'neden')).toBe(
      '“Nedeni belli mi?” sorusunun cevabı “hayır”, ama aranan ilk “hayır”dır. Neden gerekçesi.',
    );
  });

  it('sonuç, öğrencinin bulduğu soruyu ve gerekçesini anlatır; öbür doğru soruyu ve onun gerekçesini de verir', () => {
    expect(resultOf(criteria, single, ['akis', 'neden'])).toEqual({ headline: '3.\u00a0soruda takılıyor.', reason: 'Neden gerekçesi.' });
    expect(resultOf(criteria, double, ['enerji'])).toEqual({
      headline: '2.\u00a0soruda takılıyor (1.\u00a0soru da doğru cevaptır).',
      reason: 'Akış gerekçesi. Enerji gerekçesi.',
    });
    expect(resultOf(criteria, double, ['neden', PASSES])).toEqual({
      headline: '1.\u00a0soruda takılıyor (2.\u00a0soru da doğru cevaptır).',
      reason: 'Akış gerekçesi. Enerji gerekçesi.',
    });
    expect(resultOf(criteria, passing, ['akis', PASSES])).toEqual({ headline: 'Üç sorudan da geçiyor.', reason: '' });
  });
});
