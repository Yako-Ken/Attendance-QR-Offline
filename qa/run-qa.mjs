/**
 * End-to-end QA in a real browser.
 *
 * Covers the two workflows, the offline requirement, and the visual pass across
 * five viewport sizes. The camera path is exercised through Chromium's fake
 * video capture device, so getUserMedia, the MediaStream, the video element, the
 * frame sampler, and the decoder all run exactly as they would in the field —
 * only the sensor is synthetic.
 *
 * Uses the Edge already installed on the machine, so no browser download is
 * required.
 */

import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '..')
const artifacts = join(root, 'qa', 'artifacts')
const PORT = 4173;
const BASE = `http://localhost:${PORT}`;

const DEVICES = {
  student1: {
    name: 'Ahmed Mohamed Ali',
    id: '001234',
    year: '3',
    deviceId: 'aaaaaaaa-1111-4111-8111-111111111111',
  },
  student2: {
    name: 'Sara Ibrahim Hassan',
    id: '000042',
    year: '1',
    deviceId: 'bbbbbbbb-2222-4222-8222-222222222222',
  },
  student3SameDevice: {
    name: 'Omar Nabil Fouad',
    id: '000777',
    year: '3',
    deviceId: 'aaaaaaaa-1111-4111-8111-111111111111',
  },
};

const VIEWPORTS = [
  { name: 'phone-small', width: 320, height: 568 },
  { name: 'phone-large', width: 414, height: 896 },
  { name: 'tablet', width: 834, height: 1112 },
  { name: 'laptop', width: 1366, height: 768 },
  { name: 'desktop', width: 1920, height: 1080 },
];

const results = [];
let failures = 0;
/** Timestamp baked into the fake camera's QR, for freshness diagnostics. */
let cameraIssuedAt = 0;

function check(label, condition, detail = '') {
  const ok = condition === true;
  if (!ok) failures += 1;
  results.push(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail === '' ? '' : ` — ${detail}`}`);
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail === '' ? '' : ` — ${detail}`}`);
  return ok;
}

/** First working Python on PATH: `python`, then `python3`, then the Windows `py` launcher. */
function pythonCommand() {
  for (const candidate of ['python', 'python3', 'py']) {
    const probe = spawnSync(candidate, ['--version'], { encoding: 'utf8' });
    if (probe.status === 0) return candidate;
  }
  throw new Error('No Python interpreter found (tried python, python3, py).');
}

function makeCamera(student, file) {
  const printed = execFileSync(
    pythonCommand(),
    [
      join(root, 'qa', 'make_fake_camera.py'),
      file,
      student.name,
      student.id,
      student.year,
      student.deviceId,
    ],
    { stdio: 'pipe', encoding: 'utf8' },
  );
  const stamped = /"issuedAt":(\d+)/.exec(printed);
  if (stamped !== null) cameraIssuedAt = Number(stamped[1]);
  return file;
}

/** Kill a spawned child and its whole tree; on Windows a shell wrapper's plain kill orphans vite. */
function killTree(child) {
  if (child === null || child.pid === undefined) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    child.kill('SIGTERM');
  }
}

function startPreview() {
  const child = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], {
    cwd: root,
    shell: true,
    stdio: 'pipe',
  });
  return child;
}

async function waitForServer(url, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);
      if (response.ok) return true;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Preview server did not start at ${url}`);
}

/** Fraction of non-white pixels in a canvas, to prove the QR actually rendered. */
async function canvasCoverage(page) {
  return page.evaluate(() => {
    const canvas = document.querySelector('canvas.aq-pass__canvas');
    if (!(canvas instanceof HTMLCanvasElement)) return -1;
    const context = canvas.getContext('2d');
    if (context === null) return -1;
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    let dark = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] < 128) dark += 1;
    }
    return dark / (data.length / 4);
  });
}

/**
 * Switch mode using whichever navigation the current breakpoint renders.
 * Selectors are structural as well as textual because the segmented control and
 * the rail carry the same labels, and only one of them is visible at a time.
 */
async function switchMode(page, mode) {
  const label = mode === 'attendance' ? 'Attendance' : 'Student';
  const candidates = [
    `.aq-modeswitch__opt[aria-selected="false"]:has-text("${label}")`,
    `.aq-nav__item:nth-child(${mode === 'attendance' ? 2 : 1}):has-text("${label}")`,
    `.aq-modeswitch__opt:nth-child(${mode === 'attendance' ? 2 : 1})`,
    `.aq-nav__item:nth-child(${mode === 'attendance' ? 2 : 1})`,
  ];

  for (const selector of candidates) {
    const target = page.locator(selector).first();
    if (await target.isVisible().catch(() => false)) {
      await target.click();
      await page.waitForTimeout(250);
      return;
    }
  }
  throw new Error(`No visible navigation control for "${mode}"`);
}

async function shot(page, name) {
  await page.screenshot({ path: join(artifacts, `${name}.png`), fullPage: false });
}

async function fillStudent(page, student) {
  await page.getByLabel(/Full name/i).fill(student.name);
  await page.getByLabel(/Student ID/i).fill(student.id);
  await page.getByLabel(/Academic year/i).fill(student.year);
  await page.getByRole('button', { name: /Save and show my QR/i }).click();
  await page.waitForSelector('canvas.aq-pass__canvas', { timeout: 10000 });
}

async function main() {
  mkdirSync(artifacts, { recursive: true });
  if (!existsSync(join(root, 'dist', 'index.html'))) {
    throw new Error('dist/ is missing. Run `npm run build` first.');
  }

  const cameraFile = makeCamera(DEVICES.student1, join(artifacts, 'camera-student1.y4m'));

  const preview = startPreview();
  let server = null;
  let browser = null;

  try {
    await waitForServer(`${BASE}/index.html`);

    browser = await chromium.launch({
      channel: 'msedge',
      args: [
        '--use-fake-ui-for-media-stream',
        '--use-fake-device-for-media-stream',
        `--use-file-for-fake-video-capture=${cameraFile}`,
      ],
    });

    const context = await browser.newContext({
      viewport: { width: 414, height: 896 },
      permissions: ['camera'],
      baseURL: BASE,
      acceptDownloads: true,
      locale: 'en-GB',
    });
const page = await context.newPage();

    const consoleErrors = [];
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text());
    });
    page.on('pageerror', (error) => consoleErrors.push(String(error)));

    /* ---------------- Student workflow ---------------- */
    await page.goto('/index.html');
    await page.waitForSelector('.aq-app');
    check('app shell renders', (await page.locator('.aq-app').count()) === 1);

    /* ------------- Default locale is Arabic; switch to English ------------- */

    const defaultLocale = await page.evaluate(() => ({
      lang: document.documentElement.lang,
      dir: document.documentElement.dir,
    }));
    check(
      'Arabic is the default locale (RTL)',
      defaultLocale.lang === 'ar' && defaultLocale.dir === 'rtl',
      JSON.stringify(defaultLocale),
    );
    await shot(page, '00-arabic-default-phone');

    // Switch through the real settings UI, exactly as a user would. The rest
    // of this run exercises the English UI, whose labels the selectors below
    // were written against.
    await page.getByRole('button', { name: /إعدادات|Settings/ }).last().click();
    await page.waitForSelector('.aq-dialog__title', { timeout: 10000 });
    await page.getByRole('button', { name: 'English', exact: true }).click();
    await page.getByRole('button', { name: /Close|إغلاق/ }).click();
    const switchedLocale = await page.evaluate(() => ({
      lang: document.documentElement.lang,
      dir: document.documentElement.dir,
    }));
    check(
      'settings switch flips the UI to English (LTR)',
      switchedLocale.lang === 'en' && switchedLocale.dir === 'ltr',
      JSON.stringify(switchedLocale),
    );

    const manifest = await page.evaluate(async () => {
      const link = document.querySelector('link[rel="manifest"]');
      if (link === null) return null;
      const response = await fetch(link.getAttribute('href'));
      return response.json();
    });
    check('web app manifest is served', manifest !== null, manifest?.name ?? '');
    check('manifest declares an icon set', (manifest?.icons ?? []).length >= 4);
    check(
      'service worker registers',
      await page.evaluate(async () => {
        const registration = await navigator.serviceWorker.getRegistration();
        return registration !== undefined;
      }),
    );

    await shot(page, '01-student-form-phone');
    await fillStudent(page, DEVICES.student1);

    const coverage = await canvasCoverage(page);
    check('QR code renders on the canvas', coverage > 0.15 && coverage < 0.7, `${(coverage * 100).toFixed(1)}% dark`);

    const shownId = await page.locator('.aq-pass__ids .aq-mono').first().textContent();
    check('student ID keeps leading zeros on screen', shownId?.trim() === '001234', shownId ?? '');
    await shot(page, '02-student-pass-phone');

    // The Device ID is only displayed in Settings now; read it there so this
    // check measures the stored identifier, not whatever renders first.
    const readDeviceId = async () => {
      await page.getByRole('button', { name: /Settings/ }).last().click();
      await page.waitForSelector('.aq-dialog__title', { timeout: 10000 });
      const id = await page.locator('.aq-dialog .aq-kv .aq-mono').textContent();
      await page.getByRole('button', { name: /Close/ }).click();
      await page.waitForTimeout(300);
      return id?.trim() ?? '';
    };

    const deviceIdBefore = await readDeviceId();

    await page.reload();
    await page.waitForSelector('canvas.aq-pass__canvas', { timeout: 10000 });
    const afterReload = await page.locator('.aq-pass__ids .aq-mono').first().textContent();
    check('student profile survives a reload', afterReload?.trim() === '001234', afterReload ?? '');

    const deviceIdAfter = await readDeviceId();
    check(
      'Device ID is stable across a reload',
      deviceIdBefore !== '' && deviceIdBefore === deviceIdAfter,
      `${deviceIdBefore} / ${deviceIdAfter}`,
    );

    /* ---------------- Attendance workflow ---------------- */
    await page.getByRole('tab', { name: /Attendance/i }).click();
    await page.waitForSelector('.aq-section-form');
    await shot(page, '03-section-setup-phone');

    await page.getByLabel(/Section name/i).fill('CS-3-A');
    await page.getByRole('button', { name: /Start attendance/i }).click();
    await page.waitForSelector('.aq-scanner', { timeout: 10000 });
    check('session starts on the live screen', (await page.locator('.aq-scanner').count()) === 1);

    await page.getByRole('button', { name: /Start scanner/i }).click();
    await page.waitForSelector('.aq-scanner__badge', { timeout: 20000 });
    check('camera starts from the real getUserMedia path', true);

    /**
     * Regression guard: the scanner used to tear its own stream down the moment
     * it reached `running`, so the preview appeared for a moment and died. The
     * camera must still be streaming several seconds later, with real frames
     * reaching the video element.
     */
    await page.waitForTimeout(4000);
    const stillLive = await page.evaluate(() => {
      const video = document.querySelector('video.aq-scanner__video');
      if (!(video instanceof HTMLVideoElement)) return null;
      return {
        running: document.querySelector('.aq-scanner__badge') !== null,
        width: video.videoWidth,
        height: video.videoHeight,
        readyState: video.readyState,
      };
    });
    check('scanner keeps running instead of switching itself off', stillLive?.running === true, JSON.stringify(stillLive));
    check(
      'camera delivers real frames to the video element',
      (stillLive?.width ?? 0) > 0 && (stillLive?.height ?? 0) > 0 && (stillLive?.readyState ?? 0) >= 2,
      `${stillLive?.width}x${stillLive?.height} readyState=${stillLive?.readyState}`,
    );

    // The fake camera shows student 1's QR; it should be decoded and recorded.
    const recorded = await page
      .waitForFunction(
        () => document.querySelectorAll('.aq-ledger__item').length > 0,
        undefined,
        { timeout: 25000 },
      )
      .then(() => true)
      .catch(async () => {
        /**
         * A silent timeout hides the real cause, so the scanner's own verdict is
         * reported: a rejected code leaves an explanation on screen.
         */
        const why = await page.evaluate(() => ({
          ribbon: document.querySelector('.aq-ribbon')?.textContent?.trim() ?? null,
          toast: [...document.querySelectorAll('[class*="toast"]')]
            .map((node) => node.textContent?.trim())
            .filter(Boolean)
            .slice(0, 3)
            .join(' | '),
          video: `${document.querySelector('video')?.videoWidth ?? 0}x${
            document.querySelector('video')?.videoHeight ?? 0
          } readyState=${document.querySelector('video')?.readyState ?? -1}`,
        }));
        const browserNow = await page.evaluate(() => Date.now());
        console.log(
          '  scan did not record:',
          JSON.stringify({
            ...why,
            qrAgeMs: cameraIssuedAt === 0 ? null : browserNow - cameraIssuedAt,
          }),
        );
        return false;
      });
    check('a scanned QR is decoded and recorded', recorded);

    const firstName = await page.locator('.aq-ledger__name').first().textContent();
    check('decoded name matches the QR payload', firstName?.trim() === DEVICES.student1.name, firstName ?? '');
    const firstId = await page.locator('.aq-ledger__item .aq-mono').first().textContent();
    check('decoded student ID keeps leading zeros', firstId?.trim() === '001234', firstId ?? '');

    /* ---------------- Note prompt ---------------- */

    /**
     * A successful scan opens the note prompt by default, and decoding is held
     * while it is on screen so nobody is recorded behind a dialog. Both halves
     * of that behaviour are checked here, because a note that silently blocks the
     * scanner would look identical to a note that merely fails to save.
     */
    await page.waitForSelector('form#aq-note-form', { timeout: 10000 });
    check('a recorded student opens the note prompt', true);
    const promptSub = await page.locator('.aq-dialog__sub').first().textContent();
    check(
      'the prompt names the student it belongs to',
      /Ahmed/.test(promptSub ?? '') && /001234/.test(promptSub ?? ''),
      promptSub ?? '',
    );

    const ledgerDuringDialog = await page.locator('.aq-ledger__item').count();
    check('the recorded student is already in the ledger while the prompt is open', ledgerDuringDialog === 1);

    await page.fill('.aq-textarea', 'Scored 18/20 in the quiz');
    await page.getByRole('button', { name: /Save note/i }).click();
    await page.waitForSelector('form#aq-note-form', { state: 'detached', timeout: 10000 });
    check('the note dialog can be saved and dismissed', true);

    const savedNote = await page.locator('.aq-ledger__item').first().textContent();
    check('the saved note is shown on the record', /Scored 18\/20/.test(savedNote ?? ''), (savedNote ?? '').replace(/\s+/g, ' ').slice(0, 90));

    /**
     * Scanning the same code again must be rejected as a duplicate.
     *
     * This is awaited before the hold check below: the warning is transient, and
     * a student's screen rotates its code every few seconds, so waiting for it
     * after an unrelated delay can miss it entirely.
     */
    await page.waitForSelector('.aq-lastscan--warn', { timeout: 25000 });
    const duplicateText = await page.locator('.aq-lastscan__title').textContent();
    check('a repeated scan is reported as already recorded', /Attention/i.test(duplicateText ?? ''), duplicateText ?? '');

    /**
     * The same student stays in front of the lens for the rest of the run. A
     * correct implementation records them once and rejects every repeat, so the
     * count must not creep upwards no matter how long the scanner runs.
     */
    await page.waitForTimeout(8000);
    const totalWhileHeld = await page.locator('.aq-metric__v').first().textContent();
    check(
      'holding the same QR in frame never records a second entry',
      totalWhileHeld?.trim() === '1',
      `total=${totalWhileHeld} after 8s`,
    );

    await shot(page, '04-live-scanning-phone');

    const totalAfterDuplicate = await page.locator('.aq-metric__v').first().textContent();
    check('a duplicate does not add a record', totalAfterDuplicate?.trim() === '1', `total=${totalAfterDuplicate}`);

    /* ------------- Stage switch must not wedge the scanner ------------- */

    /**
     * Regression guard: going live → review unmounts the scanner view while
     * the scanner hook stays mounted in AttendanceMode. The camera must be
     * released on the way out, and coming back to live must offer a working
     * scanner (Start button, then real frames) instead of a wedged 'running'
     * state over a black preview with the camera light still on.
     */
    await page.getByRole('button', { name: /Review/i }).first().click();
    await page.waitForSelector('.aq-card__title:has-text("Export")', { timeout: 10000 });
    await page.getByRole('button', { name: /Live scanning/i }).click();
    await page.waitForSelector('.aq-scanner', { timeout: 10000 });

    const startAgain = page.getByRole('button', { name: /Start scanner/i });
    check(
      'returning to live offers Start scanner (not a wedged running state)',
      await startAgain.isVisible().catch(() => false),
    );

    await startAgain.click();
    await page.waitForSelector('.aq-scanner__badge', { timeout: 20000 });
    await page.waitForTimeout(2500);
    const resumed = await page.evaluate(() => {
      const video = document.querySelector('video.aq-scanner__video');
      if (!(video instanceof HTMLVideoElement)) return null;
      const tracks = video.srcObject instanceof MediaStream ? video.srcObject.getVideoTracks() : [];
      return {
        width: video.videoWidth,
        readyState: video.readyState,
        liveTracks: tracks.filter((track) => track.readyState === 'live').length,
      };
    });
    check(
      'camera resumes cleanly after live -> review -> live',
      (resumed?.width ?? 0) > 0 && (resumed?.readyState ?? 0) >= 2 && (resumed?.liveTracks ?? 0) >= 1,
      JSON.stringify(resumed),
    );
    await shot(page, '07-back-to-live-phone');

    /* ---------------- Review + export ---------------- */
    await page.getByRole('button', { name: /Review/i }).first().click();
    await page.waitForSelector('.aq-card__title:has-text("Export")', { timeout: 10000 });
    await shot(page, '05-review-phone');

    const downloadPromise = page.waitForEvent('download', { timeout: 20000 });
    await page.getByRole('button', { name: /Download Excel/i }).click();
    const download = await downloadPromise;
    const savedPath = join(artifacts, 'export.xlsx');
    await download.saveAs(savedPath);
    check('Excel export downloads a file', existsSync(savedPath));
    check(
      'export filename matches the documented pattern',
      /^attendance_CS-3-A_\d{4}-\d{2}-\d{2}_\d{4}\.xlsx$/.test(download.suggestedFilename()),
      download.suggestedFilename(),
    );

    /**
     * The filename is editable, and a name typed by a human is rarely a legal
     * one. The field is left exactly as typed — rewriting characters under the
     * cursor mid-word is worse than accepting them — and the cleaning happens at
     * save time, with the extension preserved so Excel can still open the file.
     */
    const nameField = page.locator('input.aq-input').first();
    await nameField.fill('  March attendance: week 3 / section A  ');
    check(
      'the filename field keeps exactly what was typed',
      (await nameField.inputValue()) === '  March attendance: week 3 / section A  ',
    );

    const namedDownloadPromise = page.waitForEvent('download', { timeout: 20000 });
    await page.getByRole('button', { name: /Download Excel/i }).click();
    const namedDownload = await namedDownloadPromise;
    check(
      'the typed filename is cleaned at save time, keeping the extension',
      namedDownload.suggestedFilename() === 'March-attendance-week-3-section-A.xlsx',
      namedDownload.suggestedFilename(),
    );

    /* ---------------- Offline ---------------- */
    await context.setOffline(true);
    await page.reload();
    await page.waitForSelector('.aq-app', { timeout: 20000 });
    check('app shell loads with the network disabled', true);

    const offlineBanner = await page.locator('.aq-ribbon').first().textContent();
    check('offline state is reported to the user', /offline/i.test(offlineBanner ?? ''), (offlineBanner ?? '').trim());

    const recovered = await page.locator('.aq-pass__ids .aq-mono').first().textContent();
    check('student profile is available offline', recovered?.trim() === '001234', recovered ?? '');

    await page.getByRole('tab', { name: /Attendance/i }).click();
    // Any of the three attendance stages is acceptable here; the app restores
    // whichever one the session was on when the network went away.
    await page.waitForSelector('.aq-section-form, .aq-scanner, .aq-export', { timeout: 10000 });
    const offlineTotal = await page.locator('.aq-metric__v').first().textContent();
    check('attendance session is available offline', offlineTotal?.trim() === '1', `total=${offlineTotal}`);
    await shot(page, '06-offline-phone');
    await context.setOffline(false);

    /* ---------------- Visual pass across viewports ---------------- */
    for (const viewport of VIEWPORTS) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.waitForTimeout(250);

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      check(
        `${viewport.name} (${viewport.width}x${viewport.height}) has no horizontal overflow`,
        overflow <= 1,
        `overflow=${overflow}px`,
      );

      const railVisible = await page.locator('.aq-rail').isVisible();
      const expectedRail = viewport.width >= 1024;
      check(
        `${viewport.name} shows ${expectedRail ? 'the desktop rail' : 'the mobile top bar'}`,
        railVisible === expectedRail,
      );

      await shot(page, `10-student-${viewport.name}`);
      await switchMode(page, 'attendance');
      await shot(page, `11-attendance-${viewport.name}`);
      await switchMode(page, 'student');
    }

    check('no console errors during the run', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '));

    await context.close();
  } finally {
    if (browser !== null) await browser.close().catch(() => undefined);
    killTree(server);
    killTree(preview);
    await new Promise((r) => setTimeout(r, 500));
  }

  const summary = [
    '',
    '================ QA SUMMARY ================',
    ...results,
    '',
    `${results.length - failures}/${results.length} checks passed`,
    failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECK(S) FAILED`,
    '===========================================',
  ].join('\n');

  console.log(summary);
  process.exitCode = failures === 0 ? 0 : 1;
  // Safety net: if a child pipe ever keeps the loop alive, exit anyway.
  setTimeout(() => process.exit(process.exitCode), 3000).unref();
}

main().catch((error) => {
  console.error('QA run failed:', error);
  process.exitCode = 1;
  setTimeout(() => process.exit(1), 3000).unref();
});