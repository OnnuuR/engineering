import { describe, expect, it } from 'vitest';
import { VIEWS, collectStages, collectViews } from '@/components/sims/views';
import { SIM_KEYS } from '@/lib/sim/registry';

describe('görünüm kaydı', () => {
  it('kayıt defterindeki her simülasyonun bir görünümü vardır; fazlası da yoktur', () => {
    // Tanımı olup görünümü olmayan simülasyonun sayfası derlenir ama laboratuvarı açılmaz;
    // tanımsız bir görünüm ise hiçbir sayfadan çağrılamayan ölü koddur.
    expect(Object.keys(VIEWS).sort()).toEqual([...SIM_KEYS].sort());
  });

  it('görünümün anahtarı klasörünün adıdır', () => {
    expect(collectViews({ './mohr/MohrView.svelte': 1, './wallJet/WallJetView.svelte': 2 })).toEqual({ mohr: 1, wallJet: 2 });
  });

  it('klasörüyle eşleşmeyen ya da ikinci bir görünüm dosyası hatadır', () => {
    expect(() => collectViews({ './mohr/CircleView.svelte': 1 })).toThrow(
      './mohr/CircleView.svelte: klasörün görünümü ./mohr/MohrView.svelte adını taşımalı',
    );
    expect(() => collectViews({ './mohr/MohrView.svelte': 1, './mohr/SideView.svelte': 2 })).toThrow('./mohr/SideView.svelte');
  });
});

describe('çizim alanı kutularının toplanması', () => {
  const box = { ratio: 0.5, min: 200, max: 400 };

  it('kutunun anahtarı klasörünün adıdır', () => {
    expect(collectStages({ './mohr/stage.ts': box }, ['mohr'])).toEqual({ mohr: box });
  });

  it('kutusu olmayan görünüm ve görünümü olmayan kutu hatadır', () => {
    expect(() => collectStages({ './mohr/stage.ts': box }, ['mohr', 'siphon'])).toThrow('./siphon/stage.ts yok');
    expect(() => collectStages({ './mohr/stage.ts': box, './statics/stage.ts': box }, ['mohr'])).toThrow('"statics" klasöründe görünüm yok');
  });

  it('`stage` adlı dışa aktarımı olmayan dosya hatadır', () => {
    expect(() => collectStages({ './mohr/stage.ts': undefined }, ['mohr'])).toThrow('./mohr/stage.ts: "stage" adlı dışa aktarım yok');
  });
});
