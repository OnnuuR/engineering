// Siteyi USB ile bağlı gerçek bir Android telefonda gezer: kapıya dokunur, gösteriyi izler, kaydırıcıyı parmakla sürükler,
// soruları cevaplar, kartları kuyruğa ekler; kare hızını, taşmayı, klavyeyi ve hataları ölçüp ekran görüntülü bir rapor yazar.
// Çalıştırma (önce `pnpm build`):
//   pnpm phone                          her dersin ilk sayfası, telefonun Chrome'unda
//   pnpm phone --all                    bütün kavram sayfaları; --page <kavram> yalnızca adı verilenler (yinelenebilir)
//   pnpm phone --app <paket adı>        Chrome yerine telefonda kurulu, hata ayıklamaya açık uygulamada
// Telefonda yalnızca kendi açtığı sekmeyi sürer: öbür sekmelere dokunmaz, adreslerini hiçbir yere yazmaz. Hiçbir ayarı
// değiştirmez. Bitince yalnızca kendi yazdığı veriyi siler: uygulamada kayıtlı ilerleme varsa hiç başlamaz, hiçbir şey silmez.
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { preview } from 'astro';
import { conceptPages, DistError } from './dist-pages.mjs';
import * as inPage from './phone-page.mjs';
import { chooseDevice, findingsOf, frameStats, hasError, optionsOf, pagesToWalk, parseDevices, PhoneError, reportHtml, summaryOf } from './phone-report.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const CHROME = 'com.android.chrome';
/** Kavram sayfası olmayan, yalnızca açılıp taşması ve hataları okunan sayfalar. */
const PLAIN = ['/', '/makine/', '/tekrar/'];
/** Kaydırıcının sürüklenme süresi [ms] */
const DRAG_MS = 800;
/** Telefonun bir komuta yanıt vermesi için tanınan süre [ms]; aşan sayfa telefonu kilitlemiş sayılır. */
const REPLY_MS = 20_000;

// --- adb -----------------------------------------------------------------------------------------------------------

/** `adb` nerede? Sırayla: verilen yol, PATH, Android SDK'sının bilinen klasörleri. */
function findAdb(given) {
  const name = process.platform === 'win32' ? 'adb.exe' : 'adb';
  const { ANDROID_HOME, ANDROID_SDK_ROOT, LOCALAPPDATA } = process.env;
  const sdks = [ANDROID_HOME, ANDROID_SDK_ROOT, LOCALAPPDATA && path.join(LOCALAPPDATA, 'Android', 'Sdk'), path.join(homedir(), 'Library', 'Android', 'sdk'), path.join(homedir(), 'Android', 'Sdk')];
  const candidates = given ? [given] : [name, ...sdks.filter(Boolean).map((sdk) => path.join(sdk, 'platform-tools', name))];
  const found = candidates.find((file) => spawnSync(file, ['version']).status === 0);
  if (found) return found;
  throw new PhoneError(
    given
      ? `adb çalışmadı: ${given}`
      : 'adb bulunamadı. Kur ve yeni bir terminal aç: Windows `winget install Google.PlatformTools`, macOS `brew install android-platform-tools`, Linux `sudo apt install adb`.',
  );
}

function runAdb(file, args) {
  const { status, stdout, stderr, error } = spawnSync(file, args, { encoding: 'utf8', timeout: 20_000 });
  if (error || status !== 0) throw new PhoneError(`adb ${args.join(' ')} başarısız: ${(stderr || error?.message || stdout || '').trim()}`);
  return stdout.trim();
}

/**
 * Telefondaki tarayıcının (ya da uygulamanın) hata ayıklama ucunu bu bilgisayarın bir portuna bağlar. Kurduğu her bağlantının
 * geri alınışını kurar kurmaz `undo` listesine yazar: yarıda kesilen koşu da onları kaldırabilsin.
 */
async function attachPhone(options, site, undo) {
  const file = findAdb(options.adb);
  const device = chooseDevice(parseDevices(runAdb(file, ['devices', '-l'])), options.serial);
  const adb = (...args) => runAdb(file, ['-s', device.serial, ...args]);
  /** Sonucu önemsiz komut: başarısızlığı koşuyu durdurmaz. */
  const attempt = (...args) => void spawnSync(file, ['-s', device.serial, ...args], { timeout: 20_000 });
  const prop = (name) => adb('shell', 'getprop', name);

  // Ekranı uyandırır, kilidi açmaz. Kimi telefon (Xiaomi) `adb`nin tuşa basmasına ayrıca izin ister; ekran zaten açıksa gerekmez.
  attempt('shell', 'input', 'keyevent', 'KEYCODE_WAKEUP');
  if (!adb('shell', `pm path ${packageName(options.app ?? CHROME)} || true`)) {
    throw new PhoneError(options.app ? `"${options.app}" telefonda kurulu değil. Önce: adb install -r <dosya.apk>` : 'Telefonda Chrome kurulu değil. Uygulamayı sınamak için --app <paket adı> ver.');
  }
  const token = `telefon=${randomBytes(6).toString('hex')}`;
  let socket;
  if (options.app) {
    // `monkey` ile açılmaz: o, çıkarken telefonun "otomatik döndür" ayarını açık bırakır.
    const activity = adb('shell', 'cmd', 'package', 'resolve-activity', '--brief', '-c', 'android.intent.category.LAUNCHER', options.app).split(/\r?\n/).at(-1).trim();
    if (!activity.includes('/')) throw new PhoneError(`"${options.app}" içinde açılacak bir ekran bulunamadı.`);
    adb('shell', 'am', 'start', '-n', activity);
    const pid = await poll(() => pidOf(adb, options.app), 8000);
    if (!pid) throw new PhoneError(`"${options.app}" açılmadı.`);
    socket = `webview_devtools_remote_${pid}`;
  } else {
    adb('reverse', `tcp:${site.port}`, `tcp:${site.port}`);
    undo.push(() => attempt('reverse', '--remove', `tcp:${site.port}`));
    adb('shell', 'am', 'start', '-a', 'android.intent.action.VIEW', '-d', `http://localhost:${site.port}/?${token}`, '-p', CHROME);
    socket = (await poll(() => chromeSocket(adb), 8000)) ?? 'chrome_devtools_remote';
  }
  const port = adb('forward', 'tcp:0', `localabstract:${socket}`);
  undo.push(() => attempt('forward', '--remove', `tcp:${port}`));
  const endpoint = `http://127.0.0.1:${port}`;
  const own = (tab) => tab.type === 'page' && (options.app ? tab.url.startsWith('http') : tab.url.includes(token));
  const tab = await poll(async () => (await listTabs(endpoint)).find(own), 15_000);
  if (!tab) {
    throw new PhoneError(
      options.app
        ? 'Uygulamanın sayfasına bağlanılamadı. Uygulama hata ayıklamaya açık derlenmiş olmalı ve telefonun ekranında açık durmalı.'
        : "Telefonda sekme açılmadı. Telefonun kilidini aç; Chrome'u ilk kez kullanıyorsan bir kez elle açıp karşılama ekranını geç.",
    );
  }
  return {
    endpoint,
    tab,
    origin: options.app ? new URL(tab.url).origin : `http://localhost:${site.port}`,
    about: { phone: true, name: `${prop('ro.product.manufacturer')} ${prop('ro.product.model')}`, android: prop('ro.build.version.release'), app: options.app },
  };
}

const pidOf = (adb, name) => adb('shell', `pidof ${packageName(name)} || true`).split(/\s+/)[0];

/** Chrome'un hata ayıklama ucunun adı. Ad doluysa (telefonda ikinci bir tarayıcı) Chrome sonuna süreç numarasını ekler. */
function chromeSocket(adb) {
  const open = adb('shell', 'cat /proc/net/unix || true').split(/\s+/);
  return [`chrome_devtools_remote_${pidOf(adb, CHROME)}`, 'chrome_devtools_remote'].find((name) => open.includes(`@${name}`));
}

/** Betiğin kendisini telefonsuz sınamak için: bu bilgisayarda `--remote-debugging-port` ile açılmış bir tarayıcı. */
async function attachDesktop(options, site) {
  const origin = `http://localhost:${site.port}`;
  const response = await fetch(`${options.cdp}/json/new?${origin}/`, { method: 'PUT' });
  return { endpoint: options.cdp, tab: await response.json(), origin, about: { phone: false } };
}

/** Paket adı telefonun kabuğuna yazılır: başka hiçbir şey geçemez. */
function packageName(name) {
  if (!/^[\w.]+$/.test(name)) throw new PhoneError(`Geçersiz paket adı: ${name}`);
  return name;
}

/** Açık sekmeler; uç yanıt vermiyorsa boş liste. Süre sınırı şart: donmuş bir tarayıcı bağlantıyı kabul edip susabilir. */
async function listTabs(endpoint) {
  try {
    return await (await fetch(`${endpoint}/json/list`, { signal: AbortSignal.timeout(2000) })).json();
  } catch {
    return [];
  }
}

/** `read` doğru bir değer verene dek dener; süre dolarsa son değeri döndürür. */
async function poll(read, timeout, every = 200) {
  const end = Date.now() + timeout;
  for (;;) {
    const value = await read();
    if (value || Date.now() > end) return value;
    await sleep(every);
  }
}

// --- tarayıcı bağlantısı ---------------------------------------------------------------------------------------------

/** Bağlantı koptu ya da ekran kapandı: gezinti durur, o ana kadarki sayfalar raporlanır. */
class Stopped extends PhoneError {}
/** Telefon bir komuta `REPLY_MS` içinde yanıt vermedi: açık sayfa onu kilitledi. */
class Hung extends PhoneError {}

const LOST = 'Telefonla bağlantı koptu: kablo çıktı ya da sekme kapandı.';

/** Bir sekmenin DevTools bağlantısı. */
class Tab {
  #socket;
  #id = 0;
  /** Yanıt bekleyen komutlar ve olay bekleyenler: bağlantı kopunca hepsi aynı hatayla düşer. */
  #pending = new Map();
  #waiting = new Set();
  #listeners = new Map();

  static async open(url) {
    const tab = new Tab();
    tab.#socket = new WebSocket(url);
    await new Promise((resolve, reject) => {
      tab.#socket.onopen = resolve;
      tab.#socket.onerror = () => reject(new PhoneError('Tarayıcının hata ayıklama ucuna bağlanılamadı.'));
    });
    tab.#socket.onmessage = ({ data }) => tab.#receive(JSON.parse(data));
    tab.#socket.onclose = () => {
      for (const fail of [...[...tab.#pending.values()].map(({ reject }) => reject), ...tab.#waiting]) fail(new Stopped(LOST));
      tab.#pending.clear();
    };
    return tab;
  }

  #receive({ id, result, error, method, params }) {
    if (id === undefined) {
      for (const listener of this.#listeners.get(method) ?? []) listener(params);
      return;
    }
    const waiting = this.#pending.get(id);
    this.#pending.delete(id);
    if (error) waiting?.reject(new Error(error.message));
    else waiting?.resolve(result);
  }

  on(method, listener) {
    this.#listeners.set(method, [...(this.#listeners.get(method) ?? []), listener]);
  }

  /** `method` olayı bir kez gelene dek bekler. */
  once(method, timeout, late) {
    return new Promise((resolve, reject) => {
      const settle = (done) => (value) => {
        clearTimeout(timer);
        this.#waiting.delete(fail);
        this.#listeners.set(method, this.#listeners.get(method).filter((other) => other !== arrive));
        done(value);
      };
      const arrive = settle(resolve);
      const fail = settle(reject);
      const timer = setTimeout(() => fail(new Error(late)), timeout);
      this.#waiting.add(fail);
      this.on(method, arrive);
    });
  }

  send(method, params = {}, timeout = REPLY_MS) {
    if (this.#socket.readyState !== WebSocket.OPEN) return Promise.reject(new Stopped(LOST));
    const id = ++this.#id;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.#pending.delete(id);
        reject(new Hung(`telefon ${timeout / 1000} saniye yanıt vermedi (${method})`));
      }, timeout);
      const done = (settle) => (value) => {
        clearTimeout(timer);
        settle(value);
      };
      this.#pending.set(id, { resolve: done(resolve), reject: done(reject) });
      this.#socket.send(JSON.stringify({ id, method, params }));
    });
  }

  get open() {
    return this.#socket.readyState === WebSocket.OPEN;
  }

  /** `fn` işlevini sayfada çalıştırır; işlev kendi dışındaki hiçbir şeye başvuramaz. */
  async run(fn, ...args) {
    const { result, exceptionDetails } = await this.send('Runtime.evaluate', {
      expression: `(${fn})(${args.map((arg) => JSON.stringify(arg)).join(',')})`,
      awaitPromise: true,
      returnByValue: true,
    });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description?.split('\n')[0] ?? exceptionDetails.text);
    return result.value;
  }

  close() {
    this.#socket.close();
  }
}

// --- parmak ----------------------------------------------------------------------------------------------------------

const touch = (tab, type, ...points) => tab.send('Input.dispatchTouchEvent', { type, touchPoints: points });

/** Öğeyi ekrana getirir ve ortasına parmakla dokunur. */
async function tap(tab, selector) {
  const spot = await tab.run(inPage.spotOf, selector);
  if (!spot) throw new Error(`${selector} sayfada yok`);
  if (spot.cover) throw new Error(`${selector} dokunulamıyor: üstünü ${spot.cover} örtüyor`);
  await touch(tab, 'touchStart', spot.point);
  await sleep(60);
  await touch(tab, 'touchEnd');
}

/** Yatay sürükleme: parmak `from` noktasına basar, `DRAG_MS` içinde `to` noktasına gider. */
async function drag(tab, from, to) {
  await touch(tab, 'touchStart', from);
  const start = performance.now();
  for (let part = 0; part < 1; part = Math.min(1, (performance.now() - start) / DRAG_MS)) {
    await touch(tab, 'touchMove', { x: from.x + (to.x - from.x) * part, y: from.y });
    await sleep(6);
  }
  await touch(tab, 'touchMove', to);
  await touch(tab, 'touchEnd');
}

// --- sayfa ----------------------------------------------------------------------------------------------------------

/** Sayfayı açar; adalar canlanana dek (varsa) bekler. */
async function openPage(tab, url) {
  const loaded = tab.once('Page.loadEventFired', 30_000, 'sayfa 30 saniyede yüklenmedi');
  loaded.catch(() => {});
  const { errorText } = await tab.send('Page.navigate', { url }, 30_000);
  if (errorText) throw new Error(`sayfa açılmadı (${errorText})`);
  await loaded;
  if (!(await tab.run(inPage.visible))) throw new Stopped('Telefonun ekranı kapandı ya da sayfa arkada kaldı. Kilidi aç, tarayıcıyı önde bırak ve yeniden çalıştır.');
}

/** `read` sayfada doğru bir değer verene dek bekler. */
async function until(tab, timeout, fn, ...args) {
  return poll(() => tab.run(fn, ...args), timeout, 100);
}

/** Bir kavram sayfasında öğrencinin yolu. Alanlar sırayla dolar: adım düşerse sonrakiler boş kalır. */
async function walkConcept(tab, page, folder) {
  if (!(await until(tab, 15_000, inPage.settled))) throw new Error('laboratuvar ya da quiz açılmadı');
  page.ready = await tab.run(inPage.readyAt);

  const before = await tab.run(inPage.controlsState);
  await tap(tab, '.gate .options button');
  page.gate = Boolean(await until(tab, 4000, inPage.shown, '.gate .feedback strong'));
  if (!page.gate) return;

  if (page.sim) {
    const demo = await tab.run(inPage.watchDemo, before);
    page.demo = demo.state;
    page.demoFrames = frameStats(demo.stamps);
    page.bench = await tab.run(inPage.benchShortfall);
    await dragSlider(tab, page);
  } else {
    await tap(tab, '.case .option');
    page.exercise = Boolean(await until(tab, 3000, inPage.filled, '.case .result'));
  }
  page.shot = await screenshot(tab, folder, page.file);

  await answerQuiz(tab, page);
  if (page.quiz.answered === page.quiz.total) page.enrolled = await enroll(tab);
  await answerWorked(tab, page);
  Object.assign(page, await tab.run(inPage.overflow));
  page.tap = await tab.run(inPage.slowestTap);
}

/** İlk kaydırıcıyı parmakla bir ucundan öbürüne sürükler: parmağı izliyor mu, yerinde kalıyor mu, sonuç değişiyor mu, kaç kare/s? */
async function dragSlider(tab, page) {
  const slider = await tab.run(inPage.sliderSpot);
  if (!slider) {
    page.drag = null;
    return;
  }
  const { at, value, min, max, top } = slider;
  const [near, far] = value - min > max - value ? ['high', 'low'] : ['low', 'high'];
  await tab.run(inPage.recordFrames);
  await drag(tab, at.value, at[far]);
  const frames = frameStats(await tab.run(inPage.takeFrames));
  const after = await tab.run(inPage.sliderState);
  const goal = far === 'high' ? max : min;
  page.drag = {
    frames,
    followed: Math.abs(after.value - goal) <= 0.1 * (max - min),
    slipped: Math.abs(after.top - top),
    text: `${value} → ${after.value}, beklenen ${goal}`,
  };
  const one = await tab.run(inPage.outcome);
  await sleep(300);
  const still = (await tab.run(inPage.outcome)).picture === one.picture;
  // Kaydırıcı ilk sürüklemede yerinden oynadıysa parmak onu yeni yerinde tutar.
  const again = await tab.run(inPage.sliderSpot);
  await drag(tab, again.at[far], again.at[near]);
  await sleep(300);
  const two = await tab.run(inPage.outcome);
  // Kendiliğinden oynayan çizim her an başkadır; orada okuma tablosu karşılaştırılır.
  page.redrawn = still ? one.picture !== two.picture : one.readout !== two.readout;
}

/** Quizin her sorusunu cevaplar: seçeneklerde ilkine dokunur, sayı isteyende 1 yazar. Cevabın doğruluğu önemsizdir. */
async function answerQuiz(tab, page) {
  const kinds = await tab.run(inPage.quizKinds);
  page.quiz = { total: kinds.length, answered: 0 };
  for (const [index, kind] of kinds.entries()) {
    const item = `.quiz .items > li:nth-child(${index + 1})`;
    if (kind === 'choice') await tap(tab, `${item} .option`);
    else await typeAnswer(tab, page, `${item} input`);
    if (await until(tab, 3000, inPage.shown, `${item} .feedback strong`)) page.quiz.answered += 1;
  }
}

/** "Sıra sende": bölümü açar, ilk kutuya yazar. Ada ekrana gelince canlanır; kutu o ana dek kapalıdır. */
async function answerWorked(tab, page) {
  const box = '.faded input';
  if (!(await tab.run(inPage.reveal, box))) return;
  page.worked = false;
  if (!(await until(tab, 8000, inPage.enabled, box))) return;
  await typeAnswer(tab, page, box);
  page.worked = Boolean(await until(tab, 3000, inPage.shown, '.faded .feedback p'));
}

/** Kutuya dokunur, açılan klavyenin onu örtüp örtmediğine bakar, 1 yazıp gönderir ve klavyeyi kapatır. */
async function typeAnswer(tab, page, box) {
  const full = await tab.run(inPage.visibleHeight);
  await tap(tab, box);
  await sleep(900);
  const keyboard = await tab.run(inPage.keyboardOver, box, full);
  page.keyboard = page.keyboard === 'örttü' || keyboard === null ? page.keyboard : keyboard;
  await tab.send('Input.insertText', { text: '1' });
  const enter = { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 };
  await tab.send('Input.dispatchKeyEvent', { type: 'keyDown', text: '\r', ...enter });
  await tab.send('Input.dispatchKeyEvent', { type: 'keyUp', ...enter });
  await tab.run(inPage.closeKeyboard);
  await until(tab, 1500, inPage.keyboardClosed, full);
}

async function enroll(tab) {
  const button = '.quiz .enroll button';
  if (!(await until(tab, 4000, inPage.enabled, button))) return false;
  await tap(tab, button);
  return Boolean(await until(tab, 5000, inPage.shown, '.quiz .enroll .ok-text'));
}

/** O an ekranda görünenin görüntüsü; dosya adını döndürür. */
async function screenshot(tab, folder, file) {
  const { data } = await tab.send('Page.captureScreenshot', { format: 'jpeg', quality: 75 });
  await writeFile(path.join(folder, file), Buffer.from(data, 'base64'));
  return file;
}

/** Sayfanın yakalanmamış hataları ve konsola yazdıkları. */
function collectErrors(tab) {
  let errors = [];
  const add = (text) => errors.push(String(text).split('\n')[0].slice(0, 200));
  tab.on('Runtime.exceptionThrown', ({ exceptionDetails }) => add(exceptionDetails.exception?.description ?? exceptionDetails.text));
  tab.on('Runtime.consoleAPICalled', ({ type, args }) => type === 'error' && add(args.map((arg) => arg.value ?? arg.description ?? '').join(' ')));
  tab.on('Log.entryAdded', ({ entry }) => entry.level === 'error' && add(`${entry.text} ${entry.url ?? ''}`));
  return () => errors.splice(0);
}

/** Site sunucusunu durdurur. Telefonun açık bıraktığı bir bağlantı kapanışı uzatabilir; o beklenmez. */
const stopSite = (site) => Promise.race([site.stop().catch(() => {}), sleep(3000, undefined, { ref: false })]);

/** İnternet yokken de açılıyor mu? Site sunucusu durdurulur, çevrim içi açılmış ilk kavram sayfası yeniden istenir. */
async function offlineCheck(tab, site, page) {
  if (!page) return { ok: false, text: 'sınanmadı, çevrim içi açılan kavram sayfası yok' };
  if (!(await until(tab, 60_000, inPage.offlineReady))) return { ok: false, text: 'KURULAMADI, site 60 saniyede cihaza inmedi' };
  await stopSite(site);
  try {
    await openPage(tab, page.url);
    if (await until(tab, 10_000, inPage.settled)) return { ok: true, text: 'çalışıyor' };
    return { ok: false, text: 'AÇILMADI' };
  } catch (error) {
    if (error instanceof Stopped) throw error;
    return { ok: false, text: `AÇILMADI (${error.message})` };
  }
}

/** Sayfaları sırayla gezer; her sayfadan sonra `report.pages` büyür ve kaydedilir. Yarıda kalırsa nedenini `report.stopped` söyler. */
async function walk(tab, origin, plan, report, save) {
  const takeErrors = collectErrors(tab);
  for (const [index, { url, name, slug, concept }] of plan.entries()) {
    const page = { name, url: origin + url, concept, file: `${String(index + 1).padStart(2, '0')}-${slug}.jpg` };
    try {
      await openPage(tab, page.url);
      await tab.run(inPage.keepAwake);
      if (concept) {
        page.sim = await tab.run(inPage.hasSim);
        await walkConcept(tab, page, save.folder);
      } else {
        await sleep(400);
        Object.assign(page, await tab.run(inPage.overflow));
        page.shot = await screenshot(tab, save.folder, page.file);
      }
    } catch (error) {
      if (error instanceof Stopped) {
        report.stopped = `${name} sayfasında. ${error.message}`;
        return;
      }
      page.failure = error.message;
      // Kilitleyen betik durdurulur; telefon yine yanıt vermezse gezinti burada biter, ama sayfa adıyla rapora girer.
      if (error instanceof Hung && !(await unlock(tab))) report.stopped = `${name} sayfası telefonu kilitledi.`;
      // Yarım kalan dokunuş kaldırılmazsa sonraki sayfanın ilk dokunuşu ikinci parmak sayılır.
      else await touch(tab, 'touchCancel').catch(() => {});
    }
    page.errors = takeErrors();
    page.findings = findingsOf(page);
    report.pages.push(page);
    await save();
    const mark = hasError(page) ? '✗' : page.findings.length ? '!' : '✓';
    console.log(`${mark} ${String(index + 1).padStart(2)}/${plan.length} ${name}`);
    if (report.stopped) return;
  }
}

const unlock = (tab) => tab.send('Runtime.terminateExecution', {}, 5000).then(() => tab.run(inPage.visible)).then(() => true, () => false);

/**
 * Raporun yazılacağı klasör. Var olan bir klasör silinmez: önceki koşunun raporu varsa yalnızca o raporun kendi dosyaları
 * kaldırılır, başka bir şeyle doluysa komut durur.
 */
async function prepareFolder(folder) {
  await mkdir(folder, { recursive: true });
  if ((await readdir(folder)).length === 0) return;
  const old = await readFile(path.join(folder, 'rapor.json'), 'utf8').then(JSON.parse).catch(() => null);
  if (!Array.isArray(old?.pages)) throw new PhoneError(`${folder} boş değil ve içinde eski bir telefon raporu yok. --out ile boş ya da yeni bir klasör ver.`);
  const own = ['rapor.html', 'rapor.json', ...old.pages.map(({ file }) => file)];
  for (const name of own) await rm(path.join(folder, path.basename(name)), { force: true });
}

async function main() {
  const options = optionsOf(process.argv.slice(2));
  const concepts = pagesToWalk(options, await conceptPages());
  const slug = (url) => url.split('/').filter(Boolean).at(-1) ?? 'ana-sayfa';
  const plan = [
    ...PLAIN.map((url) => ({ url, name: url, slug: slug(url), concept: false })),
    ...concepts.map(([, url]) => ({ url, name: slug(url), slug: slug(url), concept: true })),
  ];
  const folder = path.resolve(options.out);

  // Boş bir port her koşuda yeni bir köken verir: önceki koşunun servis çalışanı eski sayfayı gösteremez.
  const site = await preview({ root: ROOT, logLevel: 'error', server: { host: '127.0.0.1', port: 0 } });
  const undo = [];
  let target;
  let tab;
  // Uygulamanın verisi öğrencinindir: ancak boş olduğu görüldükten sonra silinebilir. Chrome'daki köken bu koşunundur.
  let ours = !options.app;
  let cleaning;
  const cleanUp = () => (cleaning ??= (async () => {
    const connected = tab?.open === true;
    if (connected && ours) {
      // Çerezler listede yok: porta göre ayrılmazlar, başka bir `localhost` projesinin oturumunu da götürürlerdi.
      const storageTypes = 'local_storage,indexeddb,service_workers,cache_storage';
      await tab.send('Storage.clearDataForOrigin', { origin: target.origin, storageTypes }, 5000).catch(() => {});
    }
    if (target && !options.app) await fetch(`${target.endpoint}/json/close/${target.tab.id}`, { signal: AbortSignal.timeout(3000) }).catch(() => {});
    tab?.close();
    for (const action of undo.splice(0).reverse()) action();
    await stopSite(site);
    if (tab && !connected && target.about.phone) console.error('Bağlantı koptuğu için telefonda açılan sekme ve sitenin önbelleği kalmış olabilir; sekmeyi elle kapat.');
  })());
  process.once('SIGINT', () => void cleanUp().finally(() => process.exit(130)));

  try {
    target = options.cdp ? await attachDesktop(options, site) : await attachPhone(options, site, undo);
    await prepareFolder(folder);
    tab = await Tab.open(target.tab.webSocketDebuggerUrl.replace(/^ws:\/\/[^/]*/, target.endpoint.replace('http', 'ws')));
    for (const domain of ['Page', 'Runtime', 'Log']) await tab.send(`${domain}.enable`);
    if (!target.about.phone) {
      await tab.send('Emulation.setDeviceMetricsOverride', { width: 412, height: 785, deviceScaleFactor: 2.625, mobile: true });
      await tab.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
    }
    await tab.send('Page.addScriptToEvaluateOnNewDocument', { source: `(${inPage.watch})()` });
    await openPage(tab, `${target.origin}/`);
    if (options.app) {
      if (await tab.run(inPage.hasProgress)) {
        throw new PhoneError("Uygulamada kayıtlı ilerlemen var. Sınama onu değiştirirdi; hiçbir şeye dokunmadan durdum. Chrome'da sına: `pnpm phone` (--app olmadan).");
      }
      ours = true;
    } else {
      await until(tab, 60_000, inPage.offlineReady);
    }
    // Tarayıcı ilk dokunuşta çift dokunma ihtimalini bekler; o gecikme sayfanın değildir, boş kenara yapılan bu dokunuşa düşer.
    await touch(tab, 'touchStart', { x: 3, y: 300 });
    await touch(tab, 'touchEnd');
    await sleep(500);

    const version = await fetch(`${target.endpoint}/json/version`, { signal: AbortSignal.timeout(5000) }).then((response) => response.json());
    const device = { ...target.about, browser: version.Browser, ...(await tab.run(inPage.screenFacts)) };
    console.log(device.phone ? `${device.name}, Android ${device.android}, ${device.browser}` : `TELEFON DEĞİL: ${device.browser}`);

    const report = { device, pages: [] };
    // Her sayfadan sonra yazılır: koşu nerede kesilirse kesilsin o ana kadarki ölçümler dosyadadır.
    const save = Object.assign(
      async () => {
        await writeFile(path.join(folder, 'rapor.json'), `${JSON.stringify(report, null, 2)}\n`);
        await writeFile(path.join(folder, 'rapor.html'), reportHtml(report));
      },
      { folder },
    );
    await save();
    await walk(tab, target.origin, plan, report, save);
    if (!options.app && !report.stopped) {
      try {
        report.offline = await offlineCheck(tab, site, report.pages.find((page) => page.concept && !page.failure));
      } catch (error) {
        if (!(error instanceof Stopped)) throw error;
        report.stopped = `Çevrim dışı denemesinde. ${error.message}`;
      }
    }
    await save();
    console.log(`\n${summaryOf(report)}\n\nRapor: ${path.join(folder, 'rapor.html')}`);
    if (report.stopped || report.offline?.ok === false || report.pages.some(hasError)) process.exitCode = 1;
  } finally {
    await cleanUp();
  }
}

try {
  await main();
} catch (error) {
  if (!(error instanceof PhoneError || error instanceof DistError)) throw error;
  console.error(error.message);
  process.exitCode = 1;
}
// Her şey kapandı; geride kalan bir bağlantı süreci açık tutarsa bekletmeden çıkılır.
setTimeout(() => process.exit(), 2000).unref();
