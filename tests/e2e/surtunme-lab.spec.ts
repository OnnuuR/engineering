import { LEGEND } from '@/components/sims/capstan/text';
import { expect, test, type Page } from './support/test';
import { predictOn, slider } from './support/concepts';
import { openDoors } from './support/doors';
import { SURTUNME, wrap } from './support/pages/surtunme-kayis-kama-vida';
import { applyWideText } from './support/wide-text';

/**
 * Halat babası görünümünün yalnızca tarayıcıda görülen yanları. Kalınlığın ölçeği, sarımlar ve yazıların bütün ızgarada
 * çakışmaması birim testlerindedir (`capstan-view.test.ts`); burada gerçek yazı tipiyle yazılar ve tablo, çizilen halatın
 * kalınlığı, elin yanı ve renkler, iki görev fareyle ve klavyeyle, kilitli kapı ile gösteri sonunun durağan karesi sınanır.
 * Beklenen sayılar elle yazılmıştır.
 */
const svg = (page: Page) => page.locator('[data-sim-stage] > svg');
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const taskState = (page: Page, index: number) => page.locator('.challenges li').nth(index).locator('.state');
/** Tablonun değerleri: sarım açısı, değen halat, el, bir turun çarpanı, oran, sürtünme, kütle, yük */
const cells = async (page: Page) => (await page.locator('.readout tbody td').allTextContents()).map(squash);
/** Çizimdeki yazılar; çarpanlar yükten ele doğru dizilir. */
const texts = async (page: Page): Promise<{ hand?: string; load?: string; mass?: string; thing?: string; factors: string[] }> => {
  const entries = await svg(page).locator('[data-label]').evaluateAll((nodes) => nodes.map((node) => [node.getAttribute('data-label')!, node.textContent!.replace(/\s+/g, ' ').trim()] as const));
  const factors = entries.filter(([id]) => id.startsWith('factor')).map(([, text]) => text);
  return { ...Object.fromEntries(entries.filter(([id]) => !id.startsWith('factor'))), factors };
};

/**
 * Çizilenin kendisi, dolgulardan ölçülür: babanın sol kenarından geçen sarımlar, halatın iki ucundaki kalınlık [px], elin
 * babaya göre yeri ve önde mi arkada mı çizildiği, asılı şey ve iki rengin açıklama listesindeki karşılığı.
 */
const scene = (page: Page) =>
  svg(page).evaluate((root) => {
    const el = root as unknown as SVGSVGElement;
    const drum = el.querySelector<SVGPathElement>('[data-drum]')!;
    const { x: left, width } = drum.getBBox();
    const axis = left + width / 2;
    const ropes = (name: string) => [...el.querySelectorAll<SVGPathElement>(`[data-rope="${name}"]`)];
    const thickness = (path: SVGPathElement, x: number) => {
      const box = path.getBBox();
      let count = 0;
      for (let y = box.y - 1; y <= box.y + box.height + 1; y += 0.1) if (path.isPointInFill(Object.assign(el.createSVGPoint(), { x, y }))) count++;
      return count / 10;
    };
    const tail = ropes('tail')[0]!;
    const lead = ropes('lead')[0]!;
    const middle = ({ x, width: w }: { x: number; width: number }) => x + w / 2;
    /** Yumruğun ve kolluğun çizimdeki yeri: kolluk babadan uzaktaysa kol halatı babadan uzağa çeker. */
    const place = (selector: string) => middle(el.querySelector(`[data-hand] ${selector}`)!.getBoundingClientRect()) - el.getBoundingClientRect().x;
    const [fist, cuff] = [place('.hand'), place('.cuff')];
    const hand = el.querySelector('[data-hand]')!;
    const swatch = (name: string) => getComputedStyle(document.querySelector(`.legend .swatch--${name}`)!).backgroundColor;
    const thing = el.querySelector('[data-thing]')!;
    return {
      passes: ropes('front').filter((path) => path.getBBox().x < left).length,
      free: thickness(tail, middle(tail.getBBox())),
      loaded: thickness(lead, axis + width),
      drum: width,
      side: fist < left ? 'solda' : fist > left + width ? 'sağda' : 'önünde',
      pulls: Math.abs(cuff - axis) > Math.abs(fist - axis) ? 'babadan uzağa' : 'babaya doğru',
      behind: Boolean(hand.compareDocumentPosition(drum) & Node.DOCUMENT_POSITION_FOLLOWING),
      thing: thing.getAttribute('data-thing'),
      ropeColor: [...ropes('front'), tail, lead].every((path) => getComputedStyle(path).fill === swatch('rope')),
      loadColor: getComputedStyle(thing.querySelector('.body')!).fill === swatch('load'),
    };
  });

/** Birbirine, halata, babaya, ele ya da yüke binen, çizimden taşan, 12 px'ten küçük ya da halesi arkasında durmayan yazılar. */
const textProblems = (page: Page) =>
  svg(page).evaluate((root) => {
    const el = root as unknown as SVGSVGElement;
    const frame = el.getBoundingClientRect();
    const boxes = [...el.querySelectorAll<SVGTextElement>('[data-label]')].map((node) => {
      const b = node.getBoundingClientRect();
      // Satır kutusunun üstündeki ve altındaki boşluk yazı değildir.
      const pad = b.height * 0.2;
      return { text: node.textContent!, size: parseFloat(getComputedStyle(node).fontSize), left: b.left, right: b.right, top: b.top + pad, bottom: b.bottom - pad };
    });
    const solids = ['drum', 'hand', 'thing'].map((name) => ({ text: name, ...el.querySelector(`[data-${name}]`)!.getBoundingClientRect().toJSON() })) as Array<(typeof boxes)[number]>;
    const ropes = [...el.querySelectorAll<SVGPathElement>('[data-rope]')];
    const found: string[] = [];
    // Hale, yazıdan önce çizilen kopyasıdır: yazının kendi çizgisi olsaydı alt simgeninki tabanın kenarını örterdi.
    for (const node of el.querySelectorAll('[data-label]')) {
      if (getComputedStyle(node).stroke !== 'none' || !el.querySelector(`use[href="#${node.id}"] ~ [id="${node.id}"]`)) found.push(`${node.textContent}: halesi`);
    }
    boxes.forEach((a, i) => {
      if (a.size < 12) found.push(`${a.text}: ${a.size} px`);
      if (a.left < frame.left || a.right > frame.right || a.top < frame.top || a.bottom > frame.bottom) found.push(`${a.text} taşıyor`);
      for (const b of [...boxes.slice(i + 1), ...solids]) {
        if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1) found.push(`${a.text} ile ${b.text}`);
      }
      for (let x = a.left + 1; x < a.right; x += 3) {
        for (let y = a.top + 1; y < a.bottom; y += 2) {
          const at = Object.assign(el.createSVGPoint(), { x: x - frame.left, y: y - frame.top });
          if (ropes.some((path) => path.isPointInFill(at))) return void found.push(`${a.text} halatın üstünde`);
        }
      }
    });
    return found;
  });

/** Kapıyı açar ve gösterinin sonunu bekler (ortak yardımcı tuval arar; burada çizim SVG'dir). */
async function openAfterDemo(page: Page): Promise<void> {
  await page.goto(SURTUNME.url);
  await predictOn(page, SURTUNME);
  await svg(page).scrollIntoViewIfNeeded();
  await expect(slider(page, SURTUNME)).toHaveValue(SURTUNME.demo.value);
}

test('320 px, gerçek yazı tipiyle ve geniş metin aralığıyla: yazılar çakışmaz ve taşmaz; değerler tablodakidir; sarımlar, halatın kalınlığı ve el durumu gösterir', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openAfterDemo(page);
  // [tur, μ, çap] → değen halat, oran, kütle, yük, asılı şey, çarpanlar (yükten ele)
  const states: Array<[[string, string, string], string, string, string, string, string, string[]]> = [
    [['2', '0.3', '40'], '2,51 m', '43,4', '442 kg', '4338 N', 'at', ['×6,6', '×6,6']],
    [['3', '0.4', '60'], '5,65 m', '1881,5', '19.179 kg', '188.150 N', 'kamyon', ['×12,3', '×12,3', '×12,3']],
    [['2.5', '0.4', '60'], '4,71 m', '535,5', '5459 kg', '53.549 N', 'kamyon', ['×12,3', '×12,3', '×3,5']],
    [['0.5', '0.1', '20'], '0,31 m', '1,4', '14 kg', '137 N', 'bavul', ['×1,4']],
    [['1.5', '0.3', '20'], '0,94 m', '16,9', '172 kg', '1690 N', 'piyano', ['×6,6', '×2,6']],
    [['3', '0.3', '40'], '3,77 m', '285,7', '2912 kg', '28.568 N', 'kamyonet', ['×6,6', '×6,6', '×6,6']],
    [['1', '0.35', '60'], '1,88 m', '9,0', '92 kg', '902 N', 'insan', ['×9,0']],
  ];
  const slopes: number[] = [];
  for (const wide of [false, true]) {
    if (wide) await applyWideText(page);
    for (const [state, contact, ratio, mass, load, thing, factors] of states) {
      const where = `${state.join(' ')}${wide ? ' geniş aralık' : ''}`;
      await wrap(page, state, new RegExp(`^${load.replace('.', '\\.').replace(' ', '\\s')}$`));
      await expect.poll(async () => (await cells(page)).slice(1), { message: where }).toEqual([contact, '100 N', (await cells(page))[3], ratio, (await cells(page))[5], mass, load]);
      await expect.poll(async () => (await texts(page)).factors, { message: where }).toEqual(factors);
      const drawn = await texts(page);
      // Dar yerde adsız, yalnızca sayıyla yazılabilir; sayı tablodakidir.
      expect(drawn.hand, where).toMatch(/^(T1 = )?100 N$/);
      expect(drawn.load?.replace(/^T2 = /, ''), where).toBe(load);
      expect(drawn.mass, where).toBe(mass);
      expect(drawn.thing, where).toContain(thing);
      await expect.poll(() => textProblems(page), { message: where }).toEqual([]);

      const { passes, free, loaded, side, pulls, behind, thing: hung, ropeColor, loadColor } = await scene(page);
      const whole = !state[0].endsWith('.5');
      expect({ passes, side, pulls, behind, hung, ropeColor, loadColor }, where).toEqual({ passes: factors.length, side: whole ? 'solda' : 'sağda', pulls: 'babadan uzağa', behind: !whole, hung: thing, ropeColor: true, loadColor: true });
      // Yük tarafı kalındır; fark, tablodaki oranın logaritmasıyla orantılıdır.
      expect(loaded, where).toBeGreaterThan(free);
      slopes.push((loaded - free) / Math.log(Number(ratio.replace(',', '.'))));
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), where).toBe(0);
    }
  }
  // Oranı 1,4 olan durumda fark yarım pikselin altındadır; orantı öbürlerinde ölçülür.
  const measured = slopes.filter((_, i) => i % states.length !== 3);
  expect(Math.max(...measured) / Math.min(...measured), measured.join(' ')).toBeLessThan(1.12);
});

test('iki görev: kaygan halat fareyle daha çok sarılır, kısa halat klavyeyle ince babaya sarılır; "Kalın baba" yükü değiştirmez', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openAfterDemo(page);
  const load = async () => (await cells(page)).at(-1);
  /** Fareyle kaydırıcının tutamacını hedef değerin yerine sürükler. */
  const drag = async (index: number, to: number) => {
    const target = slider(page, SURTUNME, index);
    await target.scrollIntoViewIfNeeded();
    const [min, max, value, box] = [Number(await target.getAttribute('min')), Number(await target.getAttribute('max')), Number(await target.inputValue()), (await target.boundingBox())!];
    const at = (v: number) => box.x + 8 + ((v - min) / (max - min)) * (box.width - 16);
    await page.mouse.move(at(value), box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(at(to), box.y + box.height / 2, { steps: 8 });
    await page.mouse.up();
  };
  // Görev 1: μ düşünce iki tur yetmez; üç tur aynı yükü geri getirir (0,20 × 3 = 0,30 × 2).
  expect(await load()).toBe('4338 N');
  await drag(1, 0.2);
  await expect(slider(page, SURTUNME, 1)).toHaveValue('0.2');
  await expect.poll(load).toBe('1235 N');
  await expect(taskState(page, 0)).not.toHaveText('✓');
  await drag(0, 3);
  await expect.poll(load).toBe('4338 N');
  await expect(taskState(page, 0)).toHaveText('✓');
  await expect(taskState(page, 1)).not.toHaveText('✓');

  // "Kalın baba": çizimde baba bir buçuk kat genişler, yük ve halatın kalınlığı aynı kalır, değen boy uzar.
  const before = await scene(page);
  await page.locator('.controls').getByRole('button', { name: 'Kalın baba', exact: true }).click();
  await expect(slider(page, SURTUNME, 2)).toHaveValue('60');
  await expect.poll(async () => (await cells(page))[1]).toBe('5,65 m');
  const after = await scene(page);
  expect(after.drum / before.drum).toBeCloseTo(1.5, 1);
  expect([after.loaded, after.free, after.thing, await load()]).toEqual([before.loaded, before.free, 'at', '4338 N']);

  // Görev 2: klavyeyle. İnce baba (20 cm), bir buçuk tur: 0,94 m halat; μ = 0,20 yetmez, 0,30 yeter.
  const press = async (index: number, key: string, times: number) => {
    await slider(page, SURTUNME, index).focus();
    for (let i = 0; i < times; i++) await page.keyboard.press(key);
  };
  await press(2, 'ArrowLeft', 2);
  await press(0, 'ArrowLeft', 3);
  await expect.poll(async () => [(await cells(page))[1], await load()]).toEqual(['0,94 m', '659 N']);
  await expect(taskState(page, 1)).not.toHaveText('✓');
  await press(1, 'ArrowRight', 2);
  await expect.poll(load).toBe('1690 N');
  await expect(taskState(page, 1)).toHaveText('✓');
  // Ekran okuyucu özeti üç kontrolün de son değerini söyler.
  await expect(page.locator('.view > [role="status"]')).toHaveText(
    /halat 1,5\stur sarılı\. Baba 20\scm çapında, sürtünme katsayısı 0,30\. .* 1690\sN: 172\skg, bir piyano kadar\. .* 6,6 katına çıkarır; babaya değen halat 0,94\sm\.$/,
  );

  // "Sıra sende": yük 2314 N. Türkçe binlik noktasıyla yazan da doğru cevap vermiştir; on katı yine yanlıştır.
  await openDoors(page);
  const answer = page.locator('.faded input').nth(1);
  await answer.scrollIntoViewIfNeeded();
  await expect(answer).toBeEnabled();
  await answer.fill('23.140');
  await answer.press('Enter');
  await expect(page.locator('.faded').getByText('Tutmadı.')).toBeVisible();
  await answer.fill('2.314');
  await answer.press('Enter');
  await expect(page.locator('.faded header .tag')).toHaveText('1 / 2');
});

test('kilitli kapıda çarpan ve oran yok, bir turun yükü sorudaki gibi; gösteri sonu durağan bir karedir; tur değişince el babanın çevresini dolanır', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(SURTUNME.url);
  await expect(svg(page)).toBeAttached();
  expect(await texts(page)).toMatchObject({ hand: expect.stringMatching(/^(T1 = )?100 N$/), load: 'T2 = 659 N', mass: '67 kg', thing: 'bir insan kadar', factors: [] });
  expect(await cells(page)).toEqual(['6,28 rad', '1,26 m', '100 N', '—', '—', '—', '67 kg', '659 N']);
  await expect(svg(page)).toHaveAttribute('aria-label', /Turların etkisi tahminden sonra çizilir\.$/);
  // Kapının cevabı ve çarpan kilitli laboratuvarın hiçbir yerinde yazmaz.
  expect(await page.locator('.lab [data-sim-view]').evaluate((view) => view.outerHTML.replace(/\s+/g, ' '))).not.toMatch(/4338|43,4|6,6|×\d/u);

  await predictOn(page, SURTUNME);
  await svg(page).scrollIntoViewIfNeeded();
  await expect(slider(page, SURTUNME)).toHaveValue(SURTUNME.demo.value);
  await expect.poll(() => texts(page)).toMatchObject({ load: 'T2 = 4338 N', mass: '442 kg', thing: 'bir at kadar', factors: ['×6,6', '×6,6'] });
  expect(await cells(page)).toEqual(['12,57 rad', '2,51 m', '100 N', '6,6', '43,4', '4238 N', '442 kg', '4338 N']);
  expect((await page.locator('.legend[data-sim-key] li').allTextContents()).map(squash)).toEqual(LEGEND.map(({ text }) => squash(text)));
  const still = await svg(page).innerHTML();
  await page.waitForTimeout(400);
  expect(await svg(page).innerHTML()).toBe(still);
  await expect(page.getByRole('button', { name: /duraklat/i })).toHaveCount(0);

  // Hareket açıkken bir tur çözülür: el soldan başlar, babanın çevresini dolanıp sağdan geçer ve yine solda durur.
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const path = page.evaluate(
    () =>
      new Promise<number[]>((resolve) => {
        const seen: number[] = [];
        const drum = document.querySelector('[data-drum]')!.getBoundingClientRect();
        const read = () => {
          const hand = document.querySelector('[data-hand]')!.getBoundingClientRect();
          seen.push(hand.x + hand.width / 2 - (drum.x + drum.width / 2));
          if (seen.length < 150) requestAnimationFrame(read);
          else resolve(seen);
        };
        requestAnimationFrame(read);
      }),
  );
  await page.getByRole('button', { name: 'Tek tur', exact: true }).click();
  const seen = await path;
  await expect(slider(page, SURTUNME)).toHaveValue('1');
  const half = (await scene(page)).drum / 2;
  expect(seen[0]!).toBeLessThan(-half);
  expect(Math.max(...seen), 'el sağdan geçer').toBeGreaterThan(half);
  await expect.poll(async () => (await scene(page)).side).toBe('solda');
  await expect.poll(async () => (await scene(page)).passes).toBe(1);

  // Çizimin dörtte biri yukarı kaymışken bütün turlar gezilir: etiketler yer değiştirir ama tarayıcı onları çapa seçip
  // sayfayı kaydırıcıyı süren parmağın altından kaydıramaz (sim-view.css, `overflow-anchor`).
  const drift = await page.evaluate(async () => {
    const stage = document.querySelector('[data-sim-stage]')!;
    const turns = document.querySelector<HTMLInputElement>('.controls input[type=range]')!;
    window.scrollBy({ top: stage.getBoundingClientRect().top - 60 + stage.clientHeight / 4, behavior: 'instant' });
    const frames = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    await frames();
    const start = window.scrollY;
    let worst = 0;
    for (let value = Number(turns.min); value <= Number(turns.max); value += Number(turns.step)) {
      turns.value = String(value);
      turns.dispatchEvent(new Event('input', { bubbles: true }));
      await frames();
      worst = Math.max(worst, Math.abs(window.scrollY - start));
    }
    return worst;
  });
  expect(drift, 'sayfanın kendiliğinden kayması [px]').toBe(0);
});
