import { expect, test, type Page } from './support/test';
import { computeLayout, crestHandle, outletHandle, py, type Layout } from '@/components/sims/siphon/geometry';
import { CEILING_CLEARANCE, obstacles } from '@/components/sims/siphon/labels';
import { LEGEND } from '@/components/sims/siphon/renderer';
import { siphonRegion, siphonSim, siphonText, type SiphonParams } from '@/lib/sim/siphon.sim';
import { canvas, digestPixels, recordCanvas, recordedFrame, type Frame } from './support/canvas';
import { openGateAfterDemoOf, predictOn, slider } from './support/concepts';
import { SIFON } from './support/pages/torricelli-ve-sifon';
import { applyWideText } from './support/wide-text';

/**
 * Sifon görünümünün yalnızca tarayıcıda görülen üç yanı. Yerleşimin saf modülden gelen gerçekleri
 * (yazıların ızgaranın her durumunda dört genişlikte, sabit ölçümle çakışmaması; tavan çizgisi, kesikli
 * hortum, geçersizde jet yok) birim testlerindedir (`tests/unit/siphon-view.test.ts`); burada gerçek yazı
 * tipiyle yazılar ve tablo, tutamaçların laboratuvarla bağı (fare ve klavye, iki görev) ve kilitli kapı ile
 * gösteri sonunun durağan karesi sınanır.
 */

const crestSlider = (page: Page) => slider(page, SIFON, 0);
const dropSlider = (page: Page) => slider(page, SIFON, 1);
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const solved = (state: SiphonParams) => siphonSim.solve({ ...state });

type Rect = Pick<Frame['texts'][number], 'left' | 'right' | 'top' | 'bottom'>;
const overlap = (a: Rect, b: Rect, slack: number) =>
  Math.min(a.right, b.right) - Math.max(a.left, b.left) > slack && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > slack;

/** Simülasyonu öğrencinin kontrolleriyle duruma getirir. */
async function setState(page: Page, state: SiphonParams): Promise<void> {
  await dropSlider(page).fill(String(state.drop));
  await crestSlider(page).fill(String(state.crest));
}

/** Tuvalin CSS boyutundaki yerleşim: görünümün kullandığı saf işlevle. */
async function layoutOf(page: Page): Promise<Layout> {
  const box = await canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
  return computeLayout(box.width, box.height);
}

/** İki tutamacın görünen çemberlerinin merkezi, tuvale göre [CSS px]; kilitliyken boş. */
const gripsOf = (page: Page) =>
  page.locator('.handle').evaluateAll((handles) =>
    handles.map((el) => {
      const stage = (el.closest('.stage') as HTMLElement).querySelector('canvas') as HTMLCanvasElement;
      const a = el.getBoundingClientRect();
      const b = stage.getBoundingClientRect();
      return { x: a.left + a.width / 2 - b.left, y: a.top + a.height / 2 - b.top };
    }),
  );

/** Tablonun dört değeri (ekran okuyucu eki hariç): delik, sifon, tepe basıncı, tepe ile çıkış arası. */
const tableOf = (page: Page) =>
  page
    .locator('.readout tbody tr td')
    .evaluateAll((cells) =>
      cells.map((cell) =>
        Array.from(cell.childNodes)
          .filter((node) => !(node instanceof Element && node.classList.contains('sr-only')))
          .map((node) => node.textContent ?? '')
          .join(''),
      ),
    );

/** Tuval yazısının kimliği (`labels.ts`): metninden ve yerinden. */
function idOf(text: Frame['texts'][number], l: Layout): string {
  if (text.text.startsWith('tepe: ')) return 'pCrest';
  if (text.text.startsWith('h = ')) return 'drop';
  if (text.text.startsWith('buhar basıncı')) return 'ceiling';
  const left = text.right <= l.ox;
  if (text.text === 'akış yok') return left ? 'noFlowHole' : 'noFlowSiphon';
  if (/m\/s$|—$/.test(text.text)) return left ? 'vHole' : 'vSiphon';
  return text.text;
}

/**
 * Uç durumlar: açılış, gösteri sonu, sınıra yakın, iki geçersiz durum (biri en derin çıkışla), akış yok,
 * en hızlı akan durum (sınıra yakın) ve en alçak tepe ile en sığ çıkış.
 */
const STATES: ReadonlyArray<SiphonParams> = [
  { crest: 2, drop: 1 },
  { crest: 8, drop: 1 },
  { crest: 8.4, drop: 1 },
  { crest: 9.5, drop: 1 },
  { crest: 10, drop: 2.5 },
  { crest: 2, drop: -0.5 },
  { crest: 7.2, drop: 2.5 },
  { crest: 1, drop: 0.1 },
];

test('320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: yazılar çakışmaz, engellere ve tavan çizgisine binmez; değerler tablodakidir', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await openGateAfterDemoOf(page, SIFON);

  for (const spacing of [false, true]) {
    if (spacing) await applyWideText(page);
    for (const state of STATES) {
      const where = `${JSON.stringify(state)}${spacing ? ', geniş aralık' : ''}`;
      await setState(page, state);
      const q = solved(state);
      const region = siphonRegion(q);
      const values = ['vHole', 'vSiphon', 'pCrest', 'pCrestGauge', 'crestAboveOutlet'].map((id) => siphonText(q, id));
      // Tablo modelin bu durumdaki yazısını taşır; geçersizde ve akış yokken sayı yerine "—".
      await expect.poll(async () => (await tableOf(page)).map(squash), { message: where }).toEqual(values.map(squash));
      // Görünmeyen tuval çizilmez: kayıt okunmadan önce tuval ekrana getirilir.
      await canvas(page).scrollIntoViewIfNeeded();
      await expect
        .poll(async () => (await recordedFrame(page)).texts.some((text) => squash(text.text) === squash(`tepe: ${values[2]}`)), {
          message: where,
        })
        .toBe(true);
      const frame = await recordedFrame(page);
      const l = await layoutOf(page);
      const texts = frame.texts.map((text) => ({ ...text, id: idOf(text, l) }));
      const byId = (id: string) => texts.filter((text) => text.id === id).map((text) => squash(text.text));

      // Tuvaldeki değerler tablonun değerleridir: delik, sifon (geçersizde "V = —"), tepe ve h.
      if (region === 'noFlow') {
        expect([byId('vHole'), byId('vSiphon'), byId('noFlowHole'), byId('noFlowSiphon')], where).toEqual([[], [], ['akış yok'], ['akış yok']]);
      } else {
        expect(byId('vHole'), where).toEqual([squash(values[0]!)]);
        expect(byId('vSiphon'), where).toEqual([squash(region === 'invalid' ? `V = ${values[1]}` : values[1]!)]);
        expect(byId('drop'), where).toEqual([squash(`h = ${siphonText(q, 'drop')}`)]);
      }
      expect(byId('ceiling'), where).toEqual(region === 'noFlow' ? [] : ['buhar basıncı']);

      // Tutamaçlar görünümün hesapladığı yerde (engel listesi de oradan): tepe ve çıkış.
      const grips = await gripsOf(page);
      const expected = [crestHandle(l, state.crest), outletHandle(l, state.drop)];
      expect(grips.map((g) => [Math.round(g.x), Math.round(g.y)]), where).toEqual(expected.map((g) => [Math.round(g.x), Math.round(g.y)]));

      const found: string[] = [];
      const blocks = obstacles(l, { ...state, locked: false, ceiling: q.ceiling as number, region });
      const ceilingY = py(l, q.ceiling as number);
      texts.forEach((a, i) => {
        for (const b of texts.slice(i + 1)) if (overlap(a, b, 0.5)) found.push(`"${a.text}" ile "${b.text}"`);
        for (const o of blocks) {
          if (o.only && !o.only.includes(a.id)) continue;
          if (o.except?.includes(a.id)) continue;
          if (overlap(a, o.box, 0.5)) found.push(`"${a.text}" ${o.name} üstünde`);
        }
        // T25: tavan çizgisinin ±4 px'i kendi yazısı dışında boştur (engel listesinden bağımsız ölçü).
        if (region !== 'noFlow' && a.id !== 'ceiling' && a.top < ceilingY + CEILING_CLEARANCE && a.bottom > ceilingY - CEILING_CLEARANCE) {
          found.push(`"${a.text}" tavan çizgisine binmiş`);
        }
        if (a.left < -0.5 || a.right > frame.width + 0.5 || a.top < -0.5 || a.bottom > l.height + 0.5) found.push(`"${a.text}" tuvalden taşıyor`);
        if (a.squeezed) found.push(`"${a.text}" sıkıştırılmış`);
      });
      expect(found, where).toEqual([]);
      if (!spacing) {
        const tableOverflow = await page
          .locator('.readout')
          .first()
          .evaluate((el) => (el.querySelector('table') as HTMLElement).scrollWidth - el.clientWidth);
        expect(tableOverflow, where).toBeLessThanOrEqual(0);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), where).toBe(0);
    }
  }
});

test('tutamaçlar: gösteri sonundan fareyle çıkış indirilir (görev 1), klavyeyle tepe 8,5 m\'ye çıkarılır (görev 2); değer kaydırıcıya ve tabloya geçer', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openGateAfterDemoOf(page, SIFON);
  await expect(dropSlider(page)).toHaveValue('1');
  const tasks = page.locator('.challenges li');
  const row = (label: string) => page.locator('.readout tr', { has: page.locator('th', { hasText: label }) }).locator('td');

  // Fareyle bire bir: çıkışı 1,0 m'den 1,8 m'ye indiren yol, sahnenin sabit metre ölçeğinden.
  const l = await layoutOf(page);
  const handle = page.locator('.handle').nth(1);
  const before = (await handle.boundingBox())!;
  const x = before.x + before.width / 2;
  const y = before.y + before.height / 2;
  const path = 0.8 * l.scale;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + path, { steps: 8 });
  await page.mouse.up();
  await expect(dropSlider(page)).toHaveValue('1.8');
  const after = (await handle.boundingBox())!;
  expect(after.y - before.y).toBeCloseTo(path, 0);
  await expect(row('Sifondan çıkış hızı')).toHaveText(/^5,94\sm\/s$/);
  // `oninteract` çağrılmasaydı durum gösterinin kalıntısı sayılır, görev "hedefe kendin ulaş" derdi.
  await expect(tasks.first().locator('.state')).toHaveText('✓');
  await expect(tasks.first().locator('.given')).toHaveCount(0);

  // Klavyeyle: h 1,8'de tepe 8,5 m'ye çıkınca model geçersizdir; çıkış 1,0 m'ye yükseltilince sifon akar
  // (sınıra yakın: tepede 8,1 kPa, şüpheli bölgenin uyarısı).
  await crestSlider(page).focus();
  for (let i = 0; i < 5; i += 1) await page.keyboard.press('ArrowRight');
  await expect(crestSlider(page)).toHaveValue('8.5');
  await expect(page.locator('.alerts .alert--bad')).toBeVisible();
  await expect(tasks.nth(1).locator('.state')).not.toHaveText('✓');
  await dropSlider(page).focus();
  for (let i = 0; i < 8; i += 1) await page.keyboard.press('ArrowLeft');
  await expect(dropSlider(page)).toHaveValue('1');
  await expect(page.locator('.alerts .alert--warn')).toBeVisible();
  await expect(row('Tepede mutlak basınç')).toHaveText(/^8,1\skPa$/);
  // Gösterge basıncı atmosfere göre farktır: görev 2'nin "84 kPa'dan fazla altında" cümlesi bu satırda okunur.
  expect(squash(await row('Tepede gösterge basıncı').innerText())).toBe(squash(siphonText(solved({ crest: 8.5, drop: 1 }), 'pCrestGauge')));
  await expect(tasks.nth(1).locator('.state')).toHaveText('✓');
});

test('kilitli kapıda hız yazısı ve tutamaç yok; kapıdan sonra gösteri sonu durağan bir karedir: tepe 6 m yükselmiş, iki hız aynı, tepe basıncı düşmüş', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordCanvas(page);
  await page.goto(SIFON.url);
  await expect(page.locator('.gate')).not.toHaveClass(/answered/);
  await canvas(page).scrollIntoViewIfNeeded();
  // Kilitli: tepe basıncı yazılır (açılış durumu), hızlar yazılmaz; tutamaç yok.
  await expect.poll(async () => (await recordedFrame(page)).texts.map((text) => squash(text.text))).toContain('tepe: 71,9 kPa');
  expect((await recordedFrame(page)).texts.filter((text) => /m\/s$/.test(text.text))).toEqual([]);
  await expect(page.locator('.handle')).toHaveCount(0);

  // Kapı: hareket azaltılmışken gösteri parametreyi doğrudan hedefine getirir.
  await predictOn(page, SIFON);
  await canvas(page).scrollIntoViewIfNeeded();
  await expect(crestSlider(page)).toHaveValue('8');
  const drawn = async () => (await recordedFrame(page)).texts.map((text) => squash(text.text));
  await expect.poll(drawn).toContain('tepe: 13,0 kPa');
  expect((await drawn()).filter((text) => /m\/s$/.test(text))).toEqual(['4,43 m/s', '4,43 m/s']);
  // Çizimin altındaki açıklama, çizimin kullandığı sabitlerden gelen metindir.
  const legend = await page.locator('.legend[data-sim-key] li').allTextContents();
  expect(legend.map(squash)).toEqual(LEGEND.map(({ text }) => squash(text)));

  // Kare durağandır: sürekli hareket ve duraklatma düğmesi yok.
  const whole = async () => {
    const { width, height } = await canvas(page).evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }));
    return digestPixels(page, 0, 0, width, height);
  };
  const still = await whole();
  await page.waitForTimeout(400);
  expect(await whole()).toBe(still);
  await expect(page.getByRole('button', { name: /duraklat/i })).toHaveCount(0);

  // Ana etki (ders 15): tepe 2 m'den 8 m'ye çıkınca tepe tutamacı sabit ölçekte 6 m × ölçek yükselir
  // (390 px'te yaklaşık 167 CSS px); çıkış tutamacı yerinde kalır.
  const l = await layoutOf(page);
  const at8 = await gripsOf(page);
  await crestSlider(page).fill('2');
  await expect.poll(async () => (await gripsOf(page))[0]!.y).toBeGreaterThan(at8[0]!.y + 1);
  const at2 = await gripsOf(page);
  expect(at2[0]!.y - at8[0]!.y).toBeCloseTo(6 * l.scale, 0);
  expect(6 * l.scale).toBeGreaterThan(40);
  expect(at2[1]!.y).toBeCloseTo(at8[1]!.y, 1);
});
