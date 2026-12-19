/**
 * Capture UI evidence screenshots for the design council review.
 *
 * Drives the real built app (Arabic default UI) through the main flows with
 * Playwright + Edge and the fake camera, and writes neutral evidence to
 * qa/artifacts/ui-review/shots/ plus a manifest.json describing each image.
 * Run `npm run build` first. Not part of the app bundle.
 */
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const shotsDir = join(root, 'qa', 'artifacts', 'ui-review', process.argv[2] ?? 'shots');
const PORT = 4173;
const BASE = `http://localhost:${PORT}`;

mkdirSync(shotsDir, { recursive: true });

function pythonCommand() {
  for (const candidate of ['python', 'python3', 'py']) {
    const probe = spawnSync(candidate, ['--version'], { encoding: 'utf8' });
    if (probe.status === 0) return candidate;
  }
  throw new Error('No Python interpreter found (tried python, python3, py).');
}

function killTree(child) {
  if (child === null || child.pid === undefined) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    child.kill('SIGTERM');
  }
}

async function waitForServer(url, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Preview server did not start at ${url}`);
}

const manifest = [];
async function shot(page, file, state, language, viewport, shows) {
  await page.screenshot({ path: join(shotsDir, file), fullPage: false });
  manifest.push({ file, state, language, theme: 'light', viewport, shows });
  console.log(`shot ${file} (${state}, ${language}, ${viewport})`);
}

async function main() {
  const cameraFile = join(shotsDir, '..', 'camera-student1.y4m');
  execFileSync(
    pythonCommand(),
    [
      join(root, 'qa', 'make_fake_camera.py'),
      cameraFile,
      'Ahmed Mohamed Ali',
      '001234',
      '3',
      'aaaaaaaa-1111-4111-8111-111111111111',
    ],
    { stdio: 'pipe', encoding: 'utf8' },
  );

  const preview = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], {
    cwd: root,
    shell: true,
    stdio: 'pipe',
  });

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
      locale: 'ar-EG',
    });
    const page = await context.newPage();

    await page.goto('/index.html');
    await page.waitForSelector('.aq-app');
    await page.waitForTimeout(600);

    // 1 — Student form (Arabic default)
    await shot(page, '01-student-form-ar-phone.png', 'student-form', 'ar', '414x896', 'Empty student details form');

    // 2 — Student pass (Arabic)
    await page.getByLabel(/الاسم بالكامل/).fill('أحمد محمد علي');
    await page.getByLabel(/الرقم الجامعي/).fill('001234');
    await page.getByLabel(/الفرقة/).fill('3');
    await page.getByRole('button', { name: /حفظ وعرض الرمز/ }).click();
    await page.waitForSelector('canvas.aq-pass__canvas', { timeout: 10000 });
    await page.waitForTimeout(400);
    await shot(page, '02-student-pass-ar-phone.png', 'student-pass', 'ar', '414x896', 'QR pass with student details');

    // 3 — Settings dialog (Arabic)
    await page.getByRole('button', { name: /إعدادات|Settings/ }).last().click();
    await page.waitForSelector('.aq-dialog__title', { timeout: 10000 });
    await page.waitForTimeout(400);
    await shot(page, '03-settings-ar-phone.png', 'settings-dialog', 'ar', '414x896', 'Settings dialog with appearance, language, toggles');
    // Turn off the post-scan note prompt so the live-scanning capture shows
    // the clean scanner surface instead of the note dialog.
    await page.getByLabel(/طلب ملاحظة بعد كل مسح/).click();
    await page.getByRole('button', { name: /إغلاق/ }).click();
    await page.waitForTimeout(300);

    // 4 — Attendance section setup (Arabic)
    await page.getByRole('tab', { name: /الحضور/ }).click();
    await page.waitForSelector('.aq-section-form', { timeout: 10000 });
    await page.waitForTimeout(400);
    await shot(page, '04-attendance-setup-ar-phone.png', 'attendance-setup', 'ar', '414x896', 'Section name setup form');

    // 5 — Live scanning (Arabic)
    await page.getByLabel(/اسم الشعبة/).fill('CS-3-A');
    await page.getByRole('button', { name: /بدء تسجيل الحضور/ }).click();
    await page.waitForSelector('.aq-scanner', { timeout: 10000 });
    await page.getByRole('button', { name: /تشغيل الماسح/ }).click();
    await page.waitForSelector('.aq-scanner__badge', { timeout: 20000 });
    // Let a scan land in the ledger, then let its toast expire so the capture
    // shows the steady live-scanning surface.
    await page.waitForSelector('.aq-ledger__item', { timeout: 20000 }).catch(() => undefined);
    await page.waitForTimeout(5000);
    await shot(page, '05-live-scanning-ar-phone.png', 'live-scanning', 'ar', '414x896', 'Live camera scanning with metrics and ledger');

    // 6 — Review + export (Arabic)
    await page.getByRole('button', { name: /مراجعة/ }).first().click();
    await page.waitForSelector('.aq-card__title:has-text("تصدير")', { timeout: 10000 });
    await page.waitForTimeout(400);
    await shot(page, '06-review-export-ar-phone.png', 'review-export', 'ar', '414x896', 'Records list and Excel export panel');

    // 7 — Student pass on desktop (Arabic)
    await page.getByRole('tab', { name: /الطالب/ }).click();
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.waitForTimeout(600);
    await shot(page, '07-student-pass-ar-desktop.png', 'student-pass', 'ar', '1366x768', 'QR pass with desktop rail layout');

    // 8 — Student pass in English (phone), via the real settings switch
    await page.setViewportSize({ width: 414, height: 896 });
    await page.waitForTimeout(400);
    await page.getByRole('button', { name: /إعدادات|Settings/ }).last().click();
    await page.waitForSelector('.aq-dialog__title', { timeout: 10000 });
    await page.getByRole('button', { name: 'English', exact: true }).click();
    await page.getByRole('button', { name: /Close|إغلاق/ }).click();
    await page.waitForTimeout(500);
    await shot(page, '08-student-pass-en-phone.png', 'student-pass', 'en', '414x896', 'QR pass after switching language to English');

    writeFileSync(join(shotsDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
    console.log(`\n${manifest.length} screenshots + manifest written to ${shotsDir}`);

    await context.close();
  } finally {
    if (browser !== null) await browser.close().catch(() => undefined);
    killTree(preview);
    await new Promise((r) => setTimeout(r, 500));
  }
}

main().catch((error) => {
  console.error('Capture failed:', error);
  process.exitCode = 1;
  setTimeout(() => process.exit(1), 3000).unref();
});
