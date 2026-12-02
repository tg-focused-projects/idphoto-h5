/**
 * 守护进程：保证「本机 8000 服务 + frpc 隧道」一直活着
 * ------------------------------------------------------------
 *   node tools/watchdog.mjs            # 前台跑（调试用）
 *   start /min node tools\watchdog.mjs # 后台
 *
 * 为什么用 Node 而不是 PowerShell：这台机器上 PS 5.1 的 .ps1 需要 BOM，
 * 重定向和嵌套调用还有别的坑，Node 行为稳定、好测。
 *
 * 循环（默认 30s 一轮）：
 *   1. 8000 没监听            → 起 server.mjs（公网模式，注入 C2A_KEY_FILE）
 *   2. 本地 health 不是 401/200 → 杀掉重启
 *   3. frpc 没有              → 起 frpc（token 从 .env 注入）
 *   4. 本地正常但公网不通      → 重启 frpc
 *
 * 只在有动作时写 watchdog.log，避免刷屏。
 */
import fs from 'node:fs';
import net from 'node:net';
import http from 'node:http';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LOG = path.join(ROOT, 'watchdog.log');
const LOCK = path.join(ROOT, '.watchdog.lock');
const HEARTBEAT = path.join(ROOT, '.watchdog.heartbeat');
const INTERVAL_MS = Number(process.env.WATCH_INTERVAL_MS || 30_000);
const LOCAL_PORT = 8000;
const PUBLIC_URL = process.env.PUBLIC_BASE || 'http://110.40.183.197:8000';
const C2A_KEY_FILE = path.join(process.env.USERPROFILE || 'C:\\Users\\Administrator', '.dsh', 'chatgpt2api-native', 'admin-key');
// 生图后端（chatgpt2api）也跟着会话一起死过，一起看住
const C2A_PORT = Number(process.env.C2A_PORT || 38650);
const C2A_HOME = path.join(process.env.USERPROFILE || 'C:\\Users\\Administrator', '.dsh', 'chatgpt2api-native');
const FRPC_CANDIDATES = [
  'D:\\Qwen-Image-Edit-2511\\tools\\frp\\frp_0.70.1_windows_amd64\\frpc.exe',
  'C:\\DSH\\tools\\frp\\frpc.exe',
];

const log = (msg) => {
  const line = `${new Date().toISOString()}  ${msg}`;
  console.log(line);
  try { fs.appendFileSync(LOG, line + '\n', 'utf8'); } catch {}
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function tcpOpen(port, host = '127.0.0.1', timeout = 2000) {
  return new Promise((resolve) => {
    const s = net.connect({ port, host });
    const done = (v) => { s.destroy(); resolve(v); };
    s.setTimeout(timeout, () => done(false));
    s.on('connect', () => done(true));
    s.on('error', () => done(false));
  });
}

/** 经本机 mihomo(7891) 发 HTTP 请求 —— mihomo 绑定了物理网卡，不受 FlClash TUN 影响 */
function proxiedHttpCode(url, timeout = 12000) {
  return new Promise((resolve) => {
    const u = new URL(url);
    const req = http.request({ host: '127.0.0.1', port: 7891, path: url, method: 'GET', headers: { Host: u.host }, timeout }, (res) => {
      res.resume();
      resolve(res.statusCode || 0);
    });
    req.on('timeout', () => { req.destroy(); resolve(0); });
    req.on('error', () => resolve(0));
    req.end();
  });
}

function httpCode(url, timeout = 8000) {

  return new Promise((resolve) => {
    const req = http.get(url, { timeout }, (res) => { res.resume(); resolve(res.statusCode || 0); });
    req.on('timeout', () => { req.destroy(); resolve(0); });
    req.on('error', () => resolve(0));
  });
}

function frpcRunning() {
  try {
    const out = execFileSync('tasklist', ['/FI', 'IMAGENAME eq frpc.exe', '/NH'], { encoding: 'utf8', timeout: 8000 });
    return /frpc\.exe/i.test(out);
  } catch { return false; }
}

function frpToken() {
  const files = [path.join(ROOT, '.env'), 'D:\\Qwen-Image-Edit-2511\\.env'];
  for (const f of files) {
    try {
      const m = /^FRP_AUTH_TOKEN=(.+)$/m.exec(fs.readFileSync(f, 'utf8'));
      if (m) return m[1].trim();
    } catch {}
  }
  return '';
}

function spawnDetached(cmd, args, opts = {}) {
  const child = spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: true, ...opts });
  child.unref();
  return child;
}

function startServer() {
  spawnDetached(process.execPath, [path.join(ROOT, 'server.mjs')], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(LOCAL_PORT), IDPHOTO_PUBLIC: '1', C2A_KEY_FILE },
  });
}

function startFrpc() {
  const bin = FRPC_CANDIDATES.find((p) => fs.existsSync(p));
  if (!bin) return false;
  const token = frpToken();
  if (!token) return false;
  spawnDetached(bin, ['-c', path.join(ROOT, 'frpc.toml')], { env: { ...process.env, FRP_AUTH_TOKEN: token } });
  return true;
}

function killByPort(port) {
  try {
    const out = execFileSync('netstat', ['-ano', '-p', 'TCP'], { encoding: 'utf8', timeout: 8000 });
    const line = out.split(/\r?\n/).find((l) => new RegExp(`:${port}\\s+.*LISTENING`).test(l));
    if (!line) return false;
    const pid = line.trim().split(/\s+/).pop();
    if (!pid || pid === '0') return false;
    execFileSync('taskkill', ['/PID', pid, '/F'], { timeout: 8000 });
    return true;
  } catch { return false; }
}

function killFrpc() {
  try { execFileSync('taskkill', ['/IM', 'frpc.exe', '/F'], { timeout: 8000 }); } catch {}
}

function startC2a() {
  const py = path.join(C2A_HOME, 'source', '.venv', 'Scripts', 'python.exe');
  if (!fs.existsSync(py)) return false;
  let key = '';
  try { key = fs.readFileSync(path.join(C2A_HOME, 'admin-key'), 'utf8').trim(); } catch {}
  spawnDetached(py, ['-m', 'uvicorn', 'main:app', '--host', '127.0.0.1', '--port', String(C2A_PORT), '--no-access-log'], {
    cwd: path.join(C2A_HOME, 'source'),
    env: { ...process.env, CHATGPT2API_AUTH_KEY: key, STORAGE_BACKEND: 'sqlite' },
  });
  return true;
}

let lastRestart = 0;
let c2aMisses = 0;
const cooldownOk = () => Date.now() - lastRestart > 45_000;

async function tick() {
  const acts = [];

  // 1) 本地服务
  if (!(await tcpOpen(LOCAL_PORT))) {
    if (!cooldownOk()) return;
    startServer();
    for (let i = 0; i < 20 && !(await tcpOpen(LOCAL_PORT)); i++) await sleep(500);
    acts.push((await tcpOpen(LOCAL_PORT)) ? 'started server:8000' : 'FAILED start server:8000');
    lastRestart = Date.now();
  }

  // 2) 本地 health
  const localCode = await httpCode(`http://127.0.0.1:${LOCAL_PORT}/api/health`);
  if (localCode !== 200 && localCode !== 401) {
    if (!cooldownOk()) return;
    killByPort(LOCAL_PORT);
    await sleep(800);
    startServer();
    for (let i = 0; i < 20 && !(await tcpOpen(LOCAL_PORT)); i++) await sleep(500);
    acts.push(`local health=${localCode} -> restarted`);
    lastRestart = Date.now();
  }

  // 3.7) 自建代理内核（mihomo 7891）+ 节点守护（proxy-watch）
  // 优先级最高：frpc 现在依赖它（transport.proxyURL = 7891），所以不受 cooldown 限制
  if (!(await tcpOpen(7891))) {
    const exe = 'C:\\DSH\\tools\\mihomo\\mihomo.exe';
    if (fs.existsSync(exe)) {
      spawnDetached(exe, ['-d', 'C:\\DSH\\tools\\mihomo', '-f', 'C:\\DSH\\tools\\mihomo\\config.yaml']);
      for (let i = 0; i < 24 && !(await tcpOpen(7891)); i++) await sleep(500);
      acts.push((await tcpOpen(7891)) ? 'started mihomo:7891' : 'FAILED start mihomo');
    } else {
      acts.push('mihomo.exe 不存在（C:\\DSH\\tools\\mihomo）');
    }
    lastRestart = Date.now();
  }
  {
    const hb = path.join(ROOT, '.proxy-watch.heartbeat');
    let stale = true;
    try { stale = Date.now() - fs.statSync(hb).mtimeMs > 240_000; } catch { stale = true; }
    if (stale && (await tcpOpen(7891))) {
      spawnDetached(process.execPath, [path.join(ROOT, 'tools', 'proxy-watch.mjs')], { cwd: ROOT });
      acts.push('started proxy-watch');
    }
  }

  // 3) 隧道进程
  if (!frpcRunning()) {
    acts.push(startFrpc() ? 'started frpc' : 'FAILED start frpc (bin/token missing)');
    await sleep(4000);
  }

  // 3.5) 生图后端（c2a）——连续两轮没监听才拉起，避免和宿主自己的重启打架
  if (!(await tcpOpen(C2A_PORT))) {
    c2aMisses += 1;
    if (c2aMisses >= 2 && cooldownOk()) {
      const started = startC2a();
      await sleep(8000);
      const up = await tcpOpen(C2A_PORT);
      acts.push(`${started ? 'started' : 'FAILED to start'} c2a:${C2A_PORT} -> ${up ? 'up' : 'still down'}`);
      lastRestart = Date.now();
      c2aMisses = 0;
    }
  } else {
    c2aMisses = 0;
  }

  // 4) 公网体检（只记录，不重启 frpc）
  // 注意：本机开着 FlClash TUN 时，从这里直连公网 IP 会被 TUN 抓走 → 必然失败，
  // 那不是隧道的问题。所以只做「经 mihomo 绑物理网卡」的探测，失败也仅记日志。
  const c2 = await httpCode(`http://127.0.0.1:${LOCAL_PORT}/api/health`);
  if (c2 === 200 || c2 === 401) {
    const pub = await proxiedHttpCode(`${PUBLIC_URL}/api/health`, 12000);
    if (pub !== 200 && pub !== 401) {
      acts.push(`public(经7891)=${pub}（仅记录，不重启 frpc）`);
    }
  }

  if (acts.length) log(acts.join('; '));
}

// 单实例：抢不到锁就直接退出，避免多个 watchdog 互相打架
let lockFd = null;
try {
  lockFd = fs.openSync(LOCK, 'w');
} catch {
  try { fs.unlinkSync(LOCK); lockFd = fs.openSync(LOCK, 'w'); } catch { process.exit(0); }
}
process.on('exit', () => { try { fs.closeSync(lockFd); fs.unlinkSync(LOCK); } catch {} });

log(`watchdog start  pid=${process.pid}  root=${ROOT}  interval=${INTERVAL_MS}ms  public=${PUBLIC_URL}`);
for (;;) {
  try {
    await tick();
    fs.writeFileSync(HEARTBEAT, `${new Date().toISOString()} pid=${process.pid}\n`);
  } catch (e) { log('tick error: ' + String(e?.message || e)); }
  await sleep(INTERVAL_MS);
}
