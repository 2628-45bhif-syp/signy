import { spawn } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import net from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const distDir = join(root, 'dist');

const REQUIRED_DIST_ASSETS = [
  'index.html',
  'mediapipe/wasm/vision_wasm_internal.wasm',
  'mediapipe/wasm/vision_wasm_module_internal.wasm',
  'models/holistic_landmarker.task',
  'models/hand_landmarker.task',
  'models/face_landmarker.task',
  'models/pose_landmarker_lite.task',
  'signs/signs.json',
];

function verifyDistAssets() {
  const missing = [];
  for (const relPath of REQUIRED_DIST_ASSETS) {
    const absPath = join(distDir, relPath);
    if (!existsSync(absPath)) {
      missing.push(`${relPath} (missing)`);
      continue;
    }
    const stat = statSync(absPath);
    if (!stat.isFile() || stat.size === 0) {
      missing.push(`${relPath} (empty or not a file)`);
    }
  }

  if (missing.length > 0) {
    throw new Error(
      `Build output verification failed in ${distDir}:\n${missing.map((m) => `  - ${m}`).join('\n')}`,
    );
  }
  console.log(`[smoke] Verified ${REQUIRED_DIST_ASSETS.length} required assets in dist/`);
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 4173;
      server.close((err) => {
        if (err) reject(err);
        else resolve(port);
      });
    });
  });
}

async function waitForServer(url, child, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`vite preview exited prematurely with code ${child.exitCode}`);
    }
    try {
      const res = await fetch(url);
      if (res.status === 200) {
        return;
      }
    } catch {
      // Server still starting up
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Timed out waiting for preview server at ${url}`);
}

async function stopServer(child) {
  if (!child || child.exitCode !== null) return;
  child.kill('SIGTERM');
  await new Promise((resolve) => {
    const timer = setTimeout(() => {
      if (child.exitCode === null) {
        child.kill('SIGKILL');
      }
      resolve();
    }, 3000);
    child.once('exit', () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

function normalizeBasePath(rawBase) {
  if (!rawBase) return '/';
  const trimmed = rawBase.trim().replace(/^\/+|\/+$/g, '');
  return trimmed ? `/${trimmed}/` : '/';
}

function parseBaseArg(argv) {
  let rawBase = '/';
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--base') {
      const next = argv[i + 1];
      if (!next || next.startsWith('-')) {
        throw new Error('Missing value for --base option (e.g. --base /signy/)');
      }
      rawBase = next;
      i += 1;
    } else if (arg.startsWith('--base=')) {
      rawBase = arg.slice('--base='.length);
    }
  }
  return normalizeBasePath(rawBase);
}

async function main() {
  const basePath = parseBaseArg(process.argv.slice(2));
  verifyDistAssets();

  const port = await getFreePort();
  const origin = `http://127.0.0.1:${port}`;
  const targetUrl = `${origin}${basePath}`;
  const previewLogs = [];

  const previewArgs = [
    join(root, 'node_modules', 'vite', 'bin', 'vite.js'),
    'preview',
    '--host',
    '127.0.0.1',
    '--port',
    String(port),
    '--strictPort',
  ];
  if (basePath !== '/') {
    previewArgs.push('--base', basePath);
  }

  const server = spawn(process.execPath, previewArgs, {
    cwd: root,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  server.stdout.on('data', (chunk) => previewLogs.push(chunk.toString()));
  server.stderr.on('data', (chunk) => previewLogs.push(chunk.toString()));

  let browser;
  try {
    await waitForServer(targetUrl, server);
    console.log(`[smoke] vite preview ready at ${targetUrl}`);

    browser = await chromium.launch({
      headless: true,
      args: [
        '--use-fake-ui-for-media-stream',
        '--use-fake-device-for-media-stream',
      ],
    });

    const context = await browser.newContext();
    const page = await context.newPage();

    const pageErrors = [];
    const consoleErrors = [];
    const failedResponses = [];

    page.on('pageerror', (err) => {
      pageErrors.push(err.stack || err.message || String(err));
    });

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });

    page.on('response', (res) => {
      const url = res.url();
      if (url.startsWith(origin) && res.status() >= 400) {
        failedResponses.push(`${res.status()} ${url}`);
      }
    });

    const mainResponse = await page.goto(targetUrl, {
      waitUntil: 'domcontentloaded',
      timeout: 30000,
    });

    if (!mainResponse || mainResponse.status() !== 200) {
      throw new Error(
        `Expected HTTP 200 on ${basePath}, got ${mainResponse ? mainResponse.status() : 'no response'}`,
      );
    }

    await page.waitForFunction(
      () => {
        const rootEl = document.getElementById('root');
        return Boolean(rootEl && rootEl.textContent && rootEl.textContent.trim().length > 0);
      },
      { timeout: 15000 },
    );

    await page.getByText('Signy').waitFor({ state: 'visible', timeout: 10000 });
    await page.getByLabel('Live camera feed').waitFor({ state: 'visible', timeout: 10000 });
    await page.getByRole('button', { name: /Library/i }).click();
    await page.getByRole('heading', { name: 'Sign Library' }).waitFor({
      state: 'visible',
      timeout: 10000,
    });

    // Wait for signs.json to load so any broken local sign assets surface
    await page.locator('.library-badge').waitFor({ state: 'visible', timeout: 10000 });

    if (pageErrors.length > 0 || consoleErrors.length > 0 || failedResponses.length > 0) {
      const details = [];
      if (pageErrors.length > 0) {
        details.push(`Uncaught page errors (${pageErrors.length}):\n  - ${pageErrors.join('\n  - ')}`);
      }
      if (consoleErrors.length > 0) {
        details.push(`Console errors (${consoleErrors.length}):\n  - ${consoleErrors.join('\n  - ')}`);
      }
      if (failedResponses.length > 0) {
        details.push(`Failed local responses (${failedResponses.length}):\n  - ${failedResponses.join('\n  - ')}`);
      }
      throw new Error(`Browser smoke check failed:\n${details.join('\n')}`);
    }

    console.log(
      `[smoke] Built app booted cleanly at ${basePath}, Library view rendered, zero errors.`,
    );
  } catch (err) {
    if (previewLogs.length > 0) {
      console.error('[smoke] vite preview output:\n' + previewLogs.join(''));
    }
    throw err;
  } finally {
    if (browser) {
      await browser.close();
    }
    await stopServer(server);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
