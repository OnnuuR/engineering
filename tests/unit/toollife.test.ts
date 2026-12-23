import { describe, expect, it } from 'vitest';
import { bestLife, bestSpeed, cutMinutes, partsPerHour, sampleHour, toolLife, type Tool } from '@/lib/physics/toollife';
import { PATH, toollifeSim } from '@/lib/sim/toollife.sim';
import type { SimParams } from '@/lib/sim/types';

/** Karbür ve yüksek hız çeliği; sabitler burada elle yazılır, üründen alınmaz. */
const CARBIDE: Tool = { constant: 500, exponent: 0.25 };
const HSS: Tool = { constant: 70, exponent: 0.125 };
const CHANGES = Array.from({ length: 10 }, (_, i) => i + 1);
const SPEEDS = Array.from({ length: 41 }, (_, i) => 100 + 10 * i);

/** İkinci yol: bir parçanın süresi, kesme ile o parçaya düşen uç değişimidir. */
const partsByTime = (speed: number, change: number, tool: Tool) => {
  const cutting = 120 / speed;
  const life = 10 ** (Math.log10(tool.constant / speed) / tool.exponent);
  return 60 / (cutting + (change * cutting) / life);
};
/** Hızı tarayarak bulunan tepe */
function scan(change: number, tool: Tool, from: number, to: number) {
  let peak = { speed: 0, parts: 0 };
  for (let speed = from; speed <= to; speed += 0.01) {
    const parts = partsByTime(speed, change, tool);
    if (parts > peak.parts) peak = { speed, parts };
  }
  return peak;
}

describe('Taylor denklemi', () => {
  it('elle hesaplanan ömürler; v·Tⁿ her hızda C verir', () => {
    // 5⁴, 2,5⁴, 2⁴, 1,25⁴, 1
    expect([100, 200, 250, 400, 500].map((speed) => toolLife(speed))).toEqual([625, 39.0625, 16, 2.44140625, 1].map((life) => expect.closeTo(life, 9)));
    for (const speed of SPEEDS) expect(speed * toolLife(speed) ** 0.25).toBeCloseTo(500, 9);
    expect(toolLife(40, HSS)).toBeCloseTo(87.96, 2);
    expect(toolLife(50, HSS)).toBeCloseTo(14.76, 2);
  });

  it('karbürde hız %25 artınca ömür %41 kalır, iki katına çıkınca 16da birine iner; yüksek hız çeliğinde 256da birine', () => {
    for (const speed of [100, 180, 250]) {
      expect(toolLife(1.25 * speed) / toolLife(speed)).toBeCloseTo(0.4096, 9);
      expect(toolLife(speed) / toolLife(2 * speed)).toBeCloseTo(16, 9);
    }
    expect(toolLife(20, HSS) / toolLife(40, HSS)).toBeCloseTo(256, 9);
  });
});

describe('bir saat', () => {
  it('elle hesaplanan parça sayıları (t_d = 4 dk, kesme yolu 120 m)', () => {
    expect([100, 200, 250, 270, 400, 500].map((speed) => Math.round(partsPerHour(speed, 4, 120) * 10) / 10)).toEqual([49.7, 90.7, 100, 100.7, 75.8, 50]);
    // 16 + 4 ve 1 + 4 dakikalık çevrimler
    expect([cutMinutes(16, 4), cutMinutes(1, 4)]).toEqual([48, 12]);
    // Uç 1 dakikada değişseydi hız iki katına çıkınca parça artardı.
    expect([partsPerHour(250, 1, 120), partsPerHour(500, 1, 120)].map((parts) => Math.round(parts))).toEqual([118, 125]);
  });

  it('parça başına süreden hesap aynı sayıyı verir', () => {
    for (const tool of [CARBIDE, HSS]) for (const change of CHANGES) for (const speed of SPEEDS) expect(partsPerHour(speed, change, 120, tool)).toBeCloseTo(partsByTime(speed, change, tool), 9);
  });

  it('en çok parça T = (1/n − 1)·t_d iken çıkar: bağıntı ile tarama aynı tepeyi bulur', () => {
    for (const change of CHANGES) {
      const peak = scan(change, CARBIDE, 100, 500);
      expect(bestSpeed(change)).toBeCloseTo(peak.speed, 1);
      expect(partsPerHour(bestSpeed(change), change, 120)).toBeCloseTo(peak.parts, 6);
      expect(bestLife(change)).toBeCloseTo(3 * change, 9);
      expect(toolLife(bestSpeed(change))).toBeCloseTo(3 * change, 9);
      // Tepede saatin dörtte üçü kesmeye kalır; uç değişimi ne kadar sürerse sürsün.
      expect(cutMinutes(bestLife(change), change)).toBeCloseTo(45, 9);
    }
    expect([1, 4, 10].map((change) => Math.round(bestSpeed(change)))).toEqual([380, 269, 214]);
    const slow = scan(4, HSS, 20, 70);
    expect(bestLife(4, HSS)).toBeCloseTo(28, 9);
    expect(bestSpeed(4, HSS)).toBeCloseTo(slow.speed, 1);
    expect([Math.round(bestSpeed(4, HSS)), Math.round(slow.parts)]).toEqual([46, 20]);
  });
});

describe('şeritteki saat', () => {
  const total = (kind: 'cut' | 'change', life: number, change: number) =>
    sampleHour(life, change).filter((block) => block.kind === kind).reduce((sum, { from, to }) => sum + to - from, 0);

  it('250 m/dk: üç kez 16 ve 4 dakika; 500 m/dk: on iki kez 1 ve 4 dakika', () => {
    const lengths = (life: number) => sampleHour(life, 4).map(({ kind, from, to }) => [kind, Math.round((to - from) * 1e6) / 1e6]);
    expect(lengths(toolLife(250))).toEqual(Array.from({ length: 3 }, () => [['cut', 16], ['change', 4]]).flat());
    expect(lengths(toolLife(500))).toEqual(Array.from({ length: 12 }, () => [['cut', 1], ['change', 4]]).flat());
  });

  it('her durumda 60 dakikayı boşluksuz doldurur; kesme süresi vardiyanın ortalamasıdır ve o saatin gerçek bir parçası olabilir', () => {
    const wrong: string[] = [];
    for (const change of CHANGES)
      for (const speed of SPEEDS) {
        const life = toolLife(speed);
        const where = `${speed} m/dk, ${change} dk`;
        const blocks = sampleHour(life, change);
        if (Math.abs(total('cut', life, change) - (60 * life) / (life + change)) > 1e-4) wrong.push(`${where}: kesme süresi`);
        if (Math.abs(blocks[0]!.from) > 1e-6 || Math.abs(blocks.at(-1)!.to - 60) > 1e-4) wrong.push(`${where}: uçlar`);
        blocks.forEach(({ kind, from, to, worn }, i) => {
          const next = blocks[i + 1];
          if (next && (Math.abs(next.from - to) > 1e-4 || next.kind === kind)) wrong.push(`${where}: sıra ${i}`);
          const whole = kind === 'cut' ? life : change;
          const inside = i > 0 && i < blocks.length - 1;
          if (to - from > whole + 1e-6 || (inside && to - from < whole - 1e-6)) wrong.push(`${where}: boy ${i}`);
          // Aşınma, bölümün ömre oranıdır; yalnızca saatin sonunda kesilen bölümde sınırın altında kalır.
          if (Math.abs(worn - (kind === 'cut' ? (to - from) / life : 0)) > 1e-9 || (kind === 'cut' && inside && worn < 1 - 1e-6)) wrong.push(`${where}: aşınma ${i}`);
        });
      }
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  it('kayan nokta artığı tam sayıda çevrimi eksik saydırmaz', () => {
    for (const life of [16, 16 + 4e-15, 16 - 4e-15]) expect(sampleHour(life, 4)).toHaveLength(6);
  });
});

describe('toollife tanımı', () => {
  it('çözüm: yankılanan parametreler ve elle hesaplanan büyüklükler', () => {
    expect(PATH).toBe(120);
    expect(toollifeSim.solve({ speed: 250, change: 4 })).toEqual({
      speed: 250, change: 4, life: 16, cutTime: 48, changeTime: 12, parts: 100, bestSpeed: expect.closeTo(268.642, 3), bestLife: 12,
    });
    const end = toollifeSim.solve({ speed: 500, change: 4 }) as Record<string, number>;
    expect([end.life, end.cutTime, end.changeTime, end.parts]).toEqual([1, 12, 48, 50]);
  });

  it('kaydırıcıların ipucu modelin sabit tuttuklarını yazar ve kapının cevabını sezdirmez', () => {
    const hints = toollifeSim.params.map(({ hint }) => (hint ?? '').replace(/\s/g, ' '));
    expect(hints).toEqual([
      'Karbür uç, çelik parça: C = 500 m/dk, n = 0,25. Parça başına kesme yolu 120 m; ilerleme ve kesme derinliği sabit.',
      'Bu sürede tezgâh kesmez. Şerit, uzun bir vardiyanın ortalama bir saatidir.',
    ]);
    // Yazılan C ve n, modelin çözdüğü ömürlerin sabitleridir.
    const life = (speed: number) => (toollifeSim.solve({ speed }) as Record<string, number>).life!;
    expect(life(500)).toBeCloseTo(1, 9);
    expect(Math.log(2) / Math.log(life(200) / life(400))).toBeCloseTo(0.25, 9);
  });

  it('kesme süresi ile uç değiştirme süresi hep 60 dakikadır; hiçbir hız tepeden çok parça vermez', () => {
    const wrong = CHANGES.flatMap((change) =>
      SPEEDS.filter((speed) => {
        const q = toollifeSim.solve({ speed, change }) as Record<string, number>;
        const peak = partsByTime(q.bestSpeed!, change, CARBIDE);
        return Math.abs(q.cutTime! + q.changeTime! - 60) > 1e-9 || q.parts! > peak + 1e-9 || Math.abs((q.cutTime! * speed) / 120 - q.parts!) > 1e-9;
      }).map((speed) => `${speed}, ${change}`),
    );
    expect(wrong).toEqual([]);
  });

  it('etkileşim yolu aralığa ve adıma oturtur, hesap yolu değeri olduğu gibi çözer; bozuk değer', () => {
    expect(toollifeSim.normalize({})).toEqual({ speed: 250, change: 4 });
    expect(toollifeSim.normalize({ speed: 900, change: 0 })).toEqual({ speed: 500, change: 1 });
    expect(toollifeSim.normalize({ speed: 263, change: 6.4 })).toEqual({ speed: 260, change: 6 });
    expect(toollifeSim.normalize({ speed: Number.NaN }, { speed: 300, change: 7 })).toEqual({ speed: 300, change: 7 });
    expect((toollifeSim.solve({ speed: 50, change: 0.5 }) as Record<string, number>).life).toBeCloseTo(10_000, 6);
    const broken: SimParams[] = [{ speed: 0 }, { speed: 'hızlı' }, { change: -1 }, { change: Number.NaN }];
    for (const params of broken) expect(() => toollifeSim.solve(params)).toThrow(/toollife/);
    expect(() => toollifeSim.range('life', {})).toThrow(/toollife/);
  });
});
