/**
 * Host half of dsh-qwen-voucher.
 *
 * Polls the locally installed Qianwen CLI (`qianwen benefit coupon`) and
 * exposes the latest voucher snapshot plus a manual refresh route on the DSH
 * web server. Nothing is written to disk and no credentials are read directly.
 */
import { spawn } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const name = 'qwen-voucher';
export const inject = ['webServer'];

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROUTE_STATE = '/qwen-voucher/state';
const ROUTE_REFRESH = '/qwen-voucher/refresh';
const MIN_INTERVAL_SECONDS = 20;
const MAX_INTERVAL_SECONDS = 3600;
const QUERY_TIMEOUT_MS = 30_000;
const OUTPUT_LIMIT = 4 * 1024 * 1024;
const LOG = '[qwen-voucher]';

function clampIntervalSeconds(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return 60;
  return Math.min(MAX_INTERVAL_SECONDS, Math.max(MIN_INTERVAL_SECONDS, Math.round(n)));
}

function resolveNodePath(configured) {
  if (configured) return configured;
  if (process.env.QWEN_VOUCHER_NODE) return process.env.QWEN_VOUCHER_NODE;
  const exe = process.platform === 'win32' ? 'node.exe' : 'node';
  const runtimeDir = path.join(os.homedir(), '.dsh', 'dsh-runtimes', 'dsh-primary-runtime', 'dependencies', 'node');
  for (const file of [path.join(runtimeDir, 'bin', exe), path.join(runtimeDir, exe)]) {
    if (existsSync(file)) return file;
  }
  return '';
}

function pnpmCliCandidates(prefix) {
  const direct = (root) => path.join(root, 'node_modules', '@qianwenai', 'qianwen-cli', 'dist', 'bin', 'qianwen.js');
  const out = [];
  const globalDir = path.join(prefix, 'global');
  let versions = [];
  try {
    versions = readdirSync(globalDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);
  } catch { /* not a pnpm home */ }
  if (!versions.includes('5')) versions.push('5');
  for (const version of versions) {
    const versionDir = path.join(globalDir, version);
    out.push(direct(versionDir));
    if (/^v\d+$/i.test(version)) {
      // pnpm 11+: <prefix>/global/<vN>/<store-hash>/node_modules/...
      try {
        for (const entry of readdirSync(versionDir, { withFileTypes: true })) {
          if (entry.isDirectory()) out.push(direct(path.join(versionDir, entry.name)));
        }
      } catch { /* ignore unreadable version dirs */ }
    }
  }
  return out;
}

function resolveCliPath(configured) {
  if (configured) return configured;
  if (process.env.QWEN_VOUCHER_CLI) return process.env.QWEN_VOUCHER_CLI;
  const inner = path.join('node_modules', '@qianwenai', 'qianwen-cli', 'dist', 'bin', 'qianwen.js');
  const candidates = [
    // Bundled CLI installed as a dependency of this plugin.
    path.resolve(HERE, inner),
    // Workspace layout: <workspace>/cli + <workspace>/plugin.
    path.resolve(HERE, '..', 'cli', inner),
  ];
  const home = os.homedir();
  const globalRoots = [
    process.env.APPDATA && path.join(process.env.APPDATA, 'npm'), // npm global prefix on Windows
    path.join(home, '.npm-global'),
    path.join(home, '.config', 'yarn', 'global'),
    '/usr/local/lib',
    '/opt/homebrew/lib',
    '/usr/lib',
  ].filter(Boolean);
  for (const root of globalRoots) candidates.push(path.join(root, inner));
  const pnpmPrefixes = [
    process.env.PNPM_HOME,
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'pnpm'),
    path.join(home, '.local', 'share', 'pnpm'),
    path.join(home, 'Library', 'pnpm'),
  ].filter(Boolean);
  for (const prefix of pnpmPrefixes) {
    for (const file of pnpmCliCandidates(prefix)) candidates.push(file);
  }
  for (const dir of String(process.env.PATH || process.env.Path || '').split(path.delimiter).filter(Boolean)) {
    candidates.push(path.join(dir, inner));
    candidates.push(path.resolve(dir, '..', 'lib', inner));
  }
  return candidates.find((file) => existsSync(file)) || candidates[0];
}

function asText(value) {
  if (typeof value === 'string') return value.trim();
  if (value == null) return '';
  return String(value).trim();
}

/** Exact decimal addition on strings, avoiding floating point noise. */
function sumDecimals(values) {
  const list = values.map(asText).filter((s) => /^-?\d+(?:\.\d+)?$/.test(s));
  if (list.length === 0) return null;
  const scale = Math.min(12, Math.max(0, ...list.map((s) => (s.split('.')[1] || '').length)));
  let total = 0n;
  for (const s of list) {
    const negative = s.startsWith('-');
    const body = negative ? s.slice(1) : s;
    const [intPart, fracPart = ''] = body.split('.');
    const scaled = BigInt(intPart + (fracPart + '0'.repeat(scale)).slice(0, scale));
    total += negative ? -scaled : scaled;
  }
  const negativeTotal = total < 0n;
  const digits = (negativeTotal ? -total : total).toString().padStart(scale + 1, '0');
  const intDigits = scale > 0 ? digits.slice(0, digits.length - scale) : digits;
  const fracDigits = scale > 0 ? digits.slice(digits.length - scale).replace(/0+$/, '') : '';
  return `${negativeTotal ? '-' : ''}${intDigits}${fracDigits ? `.${fracDigits}` : ''}`;
}

function normalizeCoupons(data) {
  const items = Array.isArray(data?.items) ? data.items : [];
  return items.map((item) => ({
    couponNo: asText(item?.couponNo ?? item?.couponId),
    type: asText(item?.type) || null,
    amount: item?.amount == null ? null : asText(item.amount),
    remainAmount: item?.remainAmount == null ? null : asText(item.remainAmount),
    currency: asText(item?.currency) || 'CNY',
    startTime: asText(item?.startTime) || null,
    endTime: asText(item?.endTime) || null,
    rawEndTime: asText(item?.rawEndTime) || null,
    status: asText(item?.status) || null,
    rawStatus: asText(item?.rawStatus) || null,
  }));
}

function normalizeCliError(raw) {
  if (raw && typeof raw === 'object') {
    const error = raw.error && typeof raw.error === 'object' ? raw.error : raw;
    return {
      code: asText(error.code) || 'CLI_FAILED',
      message: (asText(error.message) || 'qianwen CLI returned an error').slice(0, 500),
    };
  }
  return { code: 'CLI_FAILED', message: asText(raw).slice(0, 500) || 'qianwen CLI returned an error' };
}

function parseCliError(text) {
  const raw = asText(text);
  if (!raw) return null;
  try {
    return normalizeCliError(JSON.parse(raw));
  } catch {
    const lines = raw.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    return { code: 'CLI_FAILED', message: lines.slice(-3).join(' ').slice(0, 500) };
  }
}

function isAuthError(error) {
  if (!error) return false;
  if (String(error.code || '').toUpperCase() === 'AUTH_REQUIRED') return true;
  return /not authenticated|login required|please login|unauthori[sz]ed|token (?:has )?expired/i.test(String(error.message || ''));
}

function runCli(nodePath, cliPath, args) {
  return new Promise((resolve) => {
    const useElectronNode = !nodePath;
    const exe = nodePath || process.execPath;
    const env = { ...process.env };
    if (useElectronNode) env.ELECTRON_RUN_AS_NODE = '1';
    let child;
    try {
      child = spawn(exe, [cliPath, ...args], {
        cwd: os.homedir(),
        env,
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      });
    } catch (error) {
      resolve({ ok: false, error: { code: 'SPAWN_FAILED', message: String(error?.message || error).slice(0, 500) }, exitCode: null });
      return;
    }
    let stdout = '';
    let stderr = '';
    let settled = false;
    let timedOut = false;
    const append = (current, chunk) => (current.length >= OUTPUT_LIMIT ? current : current + chunk.toString('utf8'));
    child.stdout?.on('data', (chunk) => { stdout = append(stdout, chunk); });
    child.stderr?.on('data', (chunk) => { stderr = append(stderr, chunk); });
    const timer = setTimeout(() => {
      timedOut = true;
      try { child.kill(); } catch { /* ignore */ }
    }, QUERY_TIMEOUT_MS);
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };
    child.on('error', (error) => finish({
      ok: false,
      error: { code: 'SPAWN_FAILED', message: String(error?.message || error).slice(0, 500) },
      exitCode: null,
    }));
    child.on('close', (code, signal) => {
      if (timedOut) {
        finish({ ok: false, error: { code: 'TIMEOUT', message: `qianwen CLI did not return within ${QUERY_TIMEOUT_MS / 1000}s` }, exitCode: code });
        return;
      }
      if (code === 0) {
        const raw = stdout.replace(/^\uFEFF/, '');
        try {
          const data = JSON.parse(raw || 'null');
          if (data && typeof data === 'object' && data.error) {
            finish({ ok: false, error: normalizeCliError(data.error), exitCode: 0 });
            return;
          }
          finish({ ok: true, data });
        } catch {
          finish({
            ok: false,
            error: {
              code: 'CLI_OUTPUT',
              message: `Could not parse qianwen CLI output: ${(raw || stderr).trim().slice(0, 300)}`,
            },
            exitCode: 0,
          });
        }
        return;
      }
      const error = parseCliError(stderr) || parseCliError(stdout)
        || { code: 'CLI_FAILED', message: `qianwen CLI exited with ${code ?? signal ?? 'unknown status'}` };
      finish({ ok: false, error, exitCode: code });
    });
  });
}

function isAllowedRequest(req) {
  const site = String(req.headers['sec-fetch-site'] ?? '').toLowerCase();
  if (site === 'cross-site') return false;
  const origin = String(req.headers.origin ?? '').trim();
  if (!origin) return true;
  if (origin === 'null') return false;
  try {
    const originHost = new URL(origin).host.toLowerCase();
    const host = String(req.headers.host ?? '').trim().toLowerCase();
    return Boolean(host) && originHost === host;
  } catch {
    return false;
  }
}

function sendJson(res, status, payload) {
  if (res.destroyed || res.writableEnded) return;
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(body);
}

export function apply(ctx, config = {}) {
  const intervalSeconds = clampIntervalSeconds(config?.refreshIntervalSeconds ?? 60);
  const couponStatus = asText(config?.couponStatus) || 'active';
  const couponType = asText(config?.couponType) || 'voucher';
  const nodeOverride = asText(config?.nodePath);
  const cliOverride = asText(config?.cliPath);

  const state = {
    ok: false,
    busy: true,
    checkedAt: null,
    fetchedAt: null,
    observedAt: null,
    refreshIntervalSeconds: intervalSeconds,
    filters: { status: couponStatus, type: couponType },
    coupons: [],
    totalAmount: null,
    totalRemain: null,
    error: null,
    auth: null,
  };

  let inFlight = null;
  let stopped = false;

  function payload() {
    return {
      ok: state.ok,
      busy: state.busy,
      checkedAt: state.checkedAt,
      fetchedAt: state.fetchedAt,
      observedAt: state.observedAt,
      refreshIntervalSeconds: state.refreshIntervalSeconds,
      filters: { ...state.filters },
      coupons: state.coupons.map((coupon) => ({ ...coupon })),
      totalAmount: state.totalAmount,
      totalRemain: state.totalRemain,
      error: state.error ? { ...state.error } : null,
      auth: state.auth ? { ...state.auth } : null,
    };
  }

  function refresh() {
    if (inFlight) return inFlight;
    if (stopped) return Promise.resolve(payload());
    state.busy = true;
    const run = (async () => {
      try {
        const nodePath = resolveNodePath(nodeOverride);
        const cliPath = resolveCliPath(cliOverride);
        if (!cliPath || !existsSync(cliPath)) {
          throw Object.assign(new Error(`qianwen CLI not found at ${cliPath || '(empty path)'}`), { code: 'CLI_NOT_FOUND' });
        }
        const args = ['benefit', 'coupon', '--status', couponStatus, '--type', couponType, '--all', '--format', 'json'];
        const result = await runCli(nodePath, cliPath, args);
        state.checkedAt = Date.now();
        if (!result.ok) {
          state.ok = false;
          state.error = result.error;
          state.auth = isAuthError(result.error) ? { authenticated: false } : null;
          return payload();
        }
        const data = result.data;
        const coupons = normalizeCoupons(data);
        state.coupons = coupons;
        state.totalAmount = sumDecimals(coupons.map((coupon) => coupon.amount));
        state.totalRemain = sumDecimals(coupons.map((coupon) => coupon.remainAmount));
        state.observedAt = asText(data?.observedAt) || null;
        state.fetchedAt = new Date().toISOString();
        state.ok = true;
        state.error = null;
        state.auth = { authenticated: true };
        return payload();
      } catch (error) {
        state.ok = false;
        state.checkedAt = Date.now();
        const code = typeof error?.code === 'string' && error.code.startsWith('E') ? 'SPAWN_FAILED' : (typeof error?.code === 'string' ? error.code : 'QUERY_FAILED');
        state.error = { code, message: asText(error?.message || error).slice(0, 500) || 'Unknown error' };
        state.auth = isAuthError(state.error) ? { authenticated: false } : null;
        ctx.logger?.warn?.(`${LOG} refresh failed: ${state.error.message}`);
        return payload();
      }
    })();
    inFlight = run.finally(() => {
      inFlight = null;
      state.busy = false;
    });
    return inFlight;
  }

  ctx.effect(() => {
    const offState = ctx.webServer.register({
      kind: 'exact',
      path: ROUTE_STATE,
      handler: async (req, res) => {
        if (!isAllowedRequest(req)) return sendJson(res, 403, { error: 'cross-origin request denied' });
        if (req.method !== 'GET' && req.method !== 'HEAD') return sendJson(res, 405, { error: 'method not allowed' });
        return sendJson(res, 200, payload());
      },
    });
    const offRefresh = ctx.webServer.register({
      kind: 'exact',
      path: ROUTE_REFRESH,
      handler: async (req, res) => {
        if (!isAllowedRequest(req)) return sendJson(res, 403, { error: 'cross-origin request denied' });
        if (req.method !== 'POST') return sendJson(res, 405, { error: 'method not allowed' });
        await refresh();
        return sendJson(res, 200, payload());
      },
    });
    return () => {
      try { offState?.(); } catch { /* ignore */ }
      try { offRefresh?.(); } catch { /* ignore */ }
    };
  }, 'qwen-voucher: http routes');

  ctx.effect(() => {
    const timer = setInterval(() => { void refresh(); }, intervalSeconds * 1000);
    timer.unref?.();
    void refresh();
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, 'qwen-voucher: polling');
}
