// Antigravity Pre-Launch Network & Gemini Smoothness Diagnostic Engine
// Zero-Risk Protocol: Never reads/touches Antigravity tokens, cookies, or login forms.
// Uses pure Node.js built-in modules (net, tls, http2, https, dns, os, child_process).

import net from 'node:net';
import tls from 'node:tls';
import http2 from 'node:http2';
import https from 'node:https';
import http from 'node:http';
import dns from 'node:dns/promises';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

// Hard-restricted / sanctioned fallback regions (HK & MO are officially supported as of Dec 2026;
// all other regions are dynamically verified via live antigravity.google gateway eligibility checks)
const UNSUPPORTED_COUNTRIES = new Set([
  'CN', 'RU', 'BY', 'IR', 'KP', 'SY', 'CU'
]);

const COUNTRY_NAMES_ZH = {
  US: '美国', SG: '新加坡', JP: '日本', TW: '中国台湾', KR: '韩国',
  HK: '中国香港', MO: '中国澳门', CN: '中国大陆', GB: '英国', DE: '德国',
  FR: '法国', NL: '荷兰', CA: '加拿大', AU: '澳大利亚', IN: '印度',
  MY: '马来西亚', TH: '泰国', PH: '菲律宾', VN: '越南', ID: '印度尼西亚',
  CH: '瑞士', SE: '瑞典', IE: '爱尔兰', IT: '意大利', ES: '西班牙',
  BR: '巴西', MX: '墨西哥', AR: '阿根廷', CL: '智利', AE: '阿联酋',
  IL: '以色列', NZ: '新西兰', PL: '波兰', AT: '奥地利', BE: '比利时',
  FI: '芬兰', NO: '挪威', DK: '丹麦', PT: '葡萄牙', CZ: '捷克',
  RU: '俄罗斯', BY: '白俄罗斯', UA: '乌克兰', TR: '土耳其', ZA: '南非'
};

const DATACENTER_KEYWORDS = [
  'digitalocean', 'vultr', 'choopa', 'linode', 'akamai connected', 'hetzner',
  'contabo', 'ovh', 'alibaba', 'aliyun', 'tencent', 'huawei', 'ucloud',
  'oracle', 'amazon', 'aws', 'google cloud', 'microsoft corporation',
  'm247', 'datacamp', 'tzulo', 'psychz', 'multacom', 'zenlayer', 'leaseweb',
  'cogent', 'colocrossing', 'sharktech', 'racknerd', 'dmit', 'bandwagon', 'it7'
];

const TUN_ADAPTER_KEYWORDS = [
  'meta', 'mihomo', 'clash', 'sing-box', 'singbox', 'wintun', 'utun',
  'nekoray', 'nekobox', 'v2ray', 'xray', 'wireguard', 'warp', 'proxifier',
  'astrill', 'letsvpn', 'tap-windows', 'vpn'
];

function emitEvent(type, payload) {
  process.stdout.write(JSON.stringify({ type, ...payload }) + '\n');
}

function nowTimeStr() {
  const d = new Date();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  const ms = String(d.getMilliseconds()).padStart(3, '0');
  return `${hh}:${mm}:${ss}.${ms}`;
}

function emitLog(level, tag, message) {
  emitEvent('log', { ts: nowTimeStr(), level, tag, message });
}

function formatEndpointLogLine(r, includePings = false) {
  if (!r.ok) {
    return `${r.host} -> 连接异常: ${r.error || `HTTP ${r.statusCode}`}`;
  }
  const certTag = r.certTrusted ? 'GTS官方证书' : `证书异常(${r.certIssuer})`;
  const base = `${r.host} -> ${r.protocol || 'TLS'} / ${(r.alpn || '-').toUpperCase()} | ${certTag} | TCP ${r.tcpMs}ms + TLS ${r.tlsMs}ms | HTTP ${r.statusCode} (首包 ${r.ttfbMs}ms)`;
  if (includePings && Array.isArray(r.pingSamplesMs) && r.pingSamplesMs.length > 0) {
    return `${base} | H2流PING [${r.pingSamplesMs.join(', ')}]ms (均延 ${r.avgPingMs}ms, 抖动 ${r.jitterMs}ms, 丢帧 ${r.pingLossPct}%)`;
  }
  return base;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Parse CLI arguments / JSON config from stdin or argv
function parseOptions() {
  const opts = {
    customProxy: '',
    apiKey: '',
    modelHint: ''
  };
  for (let i = 2; i < process.argv.length; i++) {
    const arg = process.argv[i];
    if (arg === '--proxy' && process.argv[i + 1]) {
      opts.customProxy = process.argv[++i].trim();
    } else if (arg === '--api-key' && process.argv[i + 1]) {
      opts.apiKey = process.argv[++i].trim();
    } else if (arg === '--config-b64' && process.argv[i + 1]) {
      try {
        const decoded = JSON.parse(Buffer.from(process.argv[++i], 'base64').toString('utf8'));
        if (decoded.customProxy) opts.customProxy = String(decoded.customProxy).trim();
        if (decoded.apiKey) opts.apiKey = String(decoded.apiKey).trim();
      } catch {
        // ignore invalid base64 config
      }
    }
  }
  return opts;
}

// Parse Windows proxy strings like:
// - "127.0.0.1:7890"
// - "http://127.0.0.1:7890"
// - "socks5://127.0.0.1:10808"
// - "http=127.0.0.1:7890;https=127.0.0.1:7890;socks=127.0.0.1:7891"
function parseProxyString(raw) {
  if (!raw || typeof raw !== 'string') return null;
  let str = raw.trim();
  if (!str) return null;

  let explicitScheme = str.includes('://') || str.includes('=');
  if (str.includes('=')) {
    const parts = str.split(';').map((s) => s.trim()).filter(Boolean);
    const map = {};
    for (const p of parts) {
      const idx = p.indexOf('=');
      if (idx > 0) {
        const k = p.slice(0, idx).trim().toLowerCase();
        const v = p.slice(idx + 1).trim();
        map[k] = v;
      }
    }
    if (map.https) str = map.https.includes('://') ? map.https : `http://${map.https}`;
    else if (map.http) str = map.http.includes('://') ? map.http : `http://${map.http}`;
    else if (map.socks || map.socks5) {
      const sv = map.socks5 || map.socks;
      str = sv.includes('://') ? sv : `socks5://${sv}`;
    }
  } else if (!str.includes('://')) {
    str = `http://${str}`;
  }

  try {
    const u = new URL(str);
    const protocol = u.protocol.replace(':', '').toLowerCase();
    const host = u.hostname || '127.0.0.1';
    const port = Number(u.port);
    if (!port || port <= 0 || port > 65535) return null;
    return {
      protocol: protocol.startsWith('socks') ? 'socks5' : 'http',
      explicitScheme,
      host,
      port,
      url: `${protocol.startsWith('socks') ? 'socks5' : 'http'}://${host}:${port}`
    };
  } catch {
    return null;
  }
}

async function readWindowsSystemProxy() {
  const result = {
    enabled: false,
    rawServer: '',
    override: '',
    parsed: null,
    envProxy: null
  };

  const envRaw = process.env.HTTPS_PROXY || process.env.https_proxy ||
                 process.env.HTTP_PROXY || process.env.http_proxy ||
                 process.env.ALL_PROXY || process.env.all_proxy || '';
  if (envRaw) {
    result.envProxy = parseProxyString(envRaw);
  }

  if (process.platform !== 'win32') return result;

  try {
    const { stdout } = await execFileAsync('reg.exe', [
      'query',
      'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings'
    ], { timeout: 3000, windowsHide: true });

    const lines = stdout.split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed.startsWith('ProxyEnable')) {
        const m = trimmed.match(/0x([0-9a-fA-F]+)/);
        if (m) result.enabled = parseInt(m[1], 16) === 1;
      } else if (trimmed.startsWith('ProxyServer')) {
        const parts = trimmed.split(/\s+REG_SZ\s+/);
        if (parts[1]) result.rawServer = parts[1].trim();
      } else if (trimmed.startsWith('ProxyOverride')) {
        const parts = trimmed.split(/\s+REG_SZ\s+/);
        if (parts[1]) result.override = parts[1].trim();
      }
    }
    if (result.enabled && result.rawServer) {
      result.parsed = parseProxyString(result.rawServer);
    }
  } catch {
    // ignore registry read errors
  }
  return result;
}

function detectTunInterfaces() {
  const ifaces = os.networkInterfaces();
  const detected = [];
  for (const [name, list] of Object.entries(ifaces)) {
    if (!Array.isArray(list)) continue;
    const lower = name.toLowerCase();
    const ipv4s = list.filter((i) => (i.family === 'IPv4' || i.family === 4) && !i.internal);
    if (ipv4s.length === 0) continue;

    const keywordHit = TUN_ADAPTER_KEYWORDS.some((kw) => lower.includes(kw));
    const fakeIpRangeHit = ipv4s.some((i) =>
      i.address.startsWith('198.18.') ||
      i.address.startsWith('198.19.') ||
      i.address.startsWith('172.19.0.') ||
      i.address.startsWith('26.26.26.')
    );

    if (keywordHit || fakeIpRangeHit) {
      detected.push({
        name,
        addresses: ipv4s.map((i) => i.address),
        fakeIpRangeHit
      });
    }
  }
  return detected;
}

async function checkAntigravityProcessAndPath() {
  let running = false;
  let pidCount = 0;

  if (process.platform === 'win32') {
    try {
      const { stdout } = await execFileAsync('tasklist.exe', [
        '/FI', 'IMAGENAME eq Antigravity.exe', '/FO', 'CSV', '/NH'
      ], { timeout: 3500, windowsHide: true });
      const lines = stdout.split(/\r?\n/).filter((l) => l.toLowerCase().includes('antigravity.exe'));
      pidCount = lines.length;
      running = pidCount > 0;
    } catch {
      // ignore
    }
  }

  // Discover Antigravity executable path
  const candidates = [];
  const localAppData = process.env.LOCALAPPDATA || '';
  const programFiles = process.env.ProgramFiles || 'C:\\Program Files';
  const programFilesX86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
  const userProfile = process.env.USERPROFILE || '';

  if (localAppData) {
    candidates.push(
      path.join(localAppData, 'Programs', 'Antigravity', 'Antigravity.exe'),
      path.join(localAppData, 'Programs', 'antigravity', 'Antigravity.exe'),
      path.join(localAppData, 'Antigravity', 'Antigravity.exe'),
      path.join(localAppData, 'Google', 'Antigravity', 'Antigravity.exe')
    );
  }
  candidates.push(
    path.join(programFiles, 'Antigravity', 'Antigravity.exe'),
    path.join(programFiles, 'Google', 'Antigravity', 'Antigravity.exe'),
    path.join(programFilesX86, 'Antigravity', 'Antigravity.exe')
  );
  if (userProfile) {
    candidates.push(
      path.join(userProfile, 'AppData', 'Local', 'Programs', 'Antigravity', 'Antigravity.exe')
    );
  }

  let exePath = '';
  for (const c of candidates) {
    try {
      if (c && fs.existsSync(c)) {
        exePath = c;
        break;
      }
    } catch {
      // ignore
    }
  }

  if (!exePath && process.platform === 'win32') {
    const regKeys = [
      'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall',
      'HKLM\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall',
      'HKLM\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall'
    ];
    for (const rk of regKeys) {
      if (exePath) break;
      try {
        const { stdout } = await execFileAsync('reg.exe', [
          'query', rk, '/s', '/f', 'Antigravity'
        ], { timeout: 3000, windowsHide: true });
        for (const line of stdout.split(/\r?\n/)) {
          const m = line.match(/([A-Za-z]:\\[^"*?<>|\r\n]*?Antigravity\.exe)/i);
          if (m && m[1] && fs.existsSync(m[1])) {
            exePath = m[1];
            break;
          }
        }
      } catch {
        // ignore
      }
    }
  }

  if (!exePath && process.platform === 'win32') {
    try {
      const { stdout } = await execFileAsync('where.exe', ['Antigravity.exe'], {
        timeout: 2500,
        windowsHide: true
      });
      const first = stdout.split(/\r?\n/).map((s) => s.trim()).find((s) => s && fs.existsSync(s));
      if (first) exePath = first;
    } catch {
      // try where agy
      try {
        const { stdout } = await execFileAsync('where.exe', ['agy.cmd'], {
          timeout: 2500,
          windowsHide: true
        });
        const first = stdout.split(/\r?\n/).map((s) => s.trim()).find((s) => s && fs.existsSync(s));
        if (first) {
          // Often located at <InstallDir>\bin\agy.cmd -> parent is <InstallDir>\Antigravity.exe
          const parentExe = path.resolve(path.dirname(first), '..', 'Antigravity.exe');
          if (fs.existsSync(parentExe)) exePath = parentExe;
          else exePath = first;
        }
      } catch {
        // ignore
      }
    }
  }

  return { running, pidCount, exePath };
}

async function checkLocalhostLoopback() {
  const t0 = performance.now();
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end('oauth_loopback_ok');
    });
    const timer = setTimeout(() => {
      try { server.close(); } catch {}
      resolve({ ok: false, rttMs: null, error: '本地 127.0.0.1 回环监听超时（可能被防火墙拦截）' });
    }, 2500);

    server.on('error', (err) => {
      clearTimeout(timer);
      resolve({ ok: false, rttMs: null, error: err.message });
    });

    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      const req = http.get({ host: '127.0.0.1', port, path: '/callback', agent: false }, (res) => {
        res.resume();
        res.on('end', () => {
          clearTimeout(timer);
          server.close(() => {
            resolve({
              ok: res.statusCode === 200,
              portTested: port,
              rttMs: Math.round(performance.now() - t0)
            });
          });
        });
      });
      req.on('error', (err) => {
        clearTimeout(timer);
        try { server.close(); } catch {}
        resolve({ ok: false, rttMs: null, error: err.message });
      });
    });
  });
}

// Establish raw TCP socket either directly or via HTTP CONNECT / SOCKS5 proxy
function connectRawSocketOnce(targetHost, targetPort, proxy, timeoutMs = 6000) {
  return new Promise((resolve, reject) => {
    const t0 = performance.now();
    let settled = false;
    const finishErr = (err, sock) => {
      if (settled) return;
      settled = true;
      if (sock) {
        try { sock.destroy(); } catch {}
      }
      reject(err);
    };

    if (!proxy) {
      const sock = net.connect({ host: targetHost, port: targetPort });
      sock.setNoDelay(true);
      const timer = setTimeout(() => finishErr(new Error(`TCP连接超时 (${timeoutMs}ms)`), sock), timeoutMs);
      sock.once('connect', () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve({ socket: sock, tcpMs: Math.round(performance.now() - t0) });
      });
      sock.once('error', (err) => {
        clearTimeout(timer);
        finishErr(err, sock);
      });
      return;
    }

    const sock = net.connect({ host: proxy.host, port: proxy.port });
    sock.setNoDelay(true);
    const timer = setTimeout(() => finishErr(new Error(`代理隧道握手超时 (${proxy.url})`), sock), timeoutMs);

    sock.once('error', (err) => {
      clearTimeout(timer);
      finishErr(new Error(`无法连接本地代理 ${proxy.url}: ${err.message}`), sock);
    });

    if (proxy.protocol === 'socks5') {
      sock.once('connect', () => {
        // SOCKS5 greeting: VER=5, NMETHODS=1, NO_AUTH=0
        sock.write(Buffer.from([0x05, 0x01, 0x00]));
        sock.once('data', (greetingResp) => {
          if (greetingResp.length < 2 || greetingResp[0] !== 0x05 || greetingResp[1] !== 0x00) {
            clearTimeout(timer);
            return finishErr(new Error(`SOCKS5 代理不支持免密握手 (${proxy.url})`), sock);
          }
          const hostBuf = Buffer.from(targetHost, 'utf8');
          const portBuf = Buffer.alloc(2);
          portBuf.writeUInt16BE(targetPort, 0);
          const reqBuf = Buffer.concat([
            Buffer.from([0x05, 0x01, 0x00, 0x03, hostBuf.length]),
            hostBuf,
            portBuf
          ]);
          sock.write(reqBuf);
          sock.once('data', (connResp) => {
            clearTimeout(timer);
            if (connResp.length < 2 || connResp[1] !== 0x00) {
              return finishErr(new Error(`SOCKS5 目标连接失败 (code=${connResp[1]})`), sock);
            }
            if (settled) return;
            settled = true;
            resolve({ socket: sock, tcpMs: Math.round(performance.now() - t0) });
          });
        });
      });
    } else {
      // HTTP CONNECT tunnel
      sock.once('connect', () => {
        const reqStr =
          `CONNECT ${targetHost}:${targetPort} HTTP/1.1\r\n` +
          `Host: ${targetHost}:${targetPort}\r\n` +
          `Proxy-Connection: Keep-Alive\r\n\r\n`;
        sock.write(reqStr);

        let headerBuf = Buffer.alloc(0);
        const onData = (chunk) => {
          headerBuf = Buffer.concat([headerBuf, chunk]);
          const idx = headerBuf.indexOf('\r\n\r\n');
          if (idx !== -1) {
            sock.removeListener('data', onData);
            clearTimeout(timer);
            const headerText = headerBuf.slice(0, idx).toString('utf8');
            const firstLine = headerText.split('\r\n')[0] || '';
            if (!/^HTTP\/1\.[01]\s+200\b/i.test(firstLine)) {
              return finishErr(new Error(`代理 CONNECT 返回异常: ${firstLine}`), sock);
            }
            const leftover = headerBuf.slice(idx + 4);
            if (leftover.length > 0) sock.unshift(leftover);
            if (settled) return;
            settled = true;
            resolve({ socket: sock, tcpMs: Math.round(performance.now() - t0) });
          } else if (headerBuf.length > 8192) {
            sock.removeListener('data', onData);
            clearTimeout(timer);
            finishErr(new Error('代理响应头过大'), sock);
          }
        };
        sock.on('data', onData);
      });
    }
  });
}

async function connectRawSocket(targetHost, targetPort, proxy, timeoutMs = 6000) {
  if (!proxy || proxy.protocol === 'socks5') {
    return connectRawSocketOnce(targetHost, targetPort, proxy, timeoutMs);
  }
  try {
    return await connectRawSocketOnce(targetHost, targetPort, proxy, timeoutMs);
  } catch (httpErr) {
    // Automatically try SOCKS5 fallback (e.g. v2rayN 10808 SOCKS port configured in Windows ProxyServer)
    try {
      const res = await connectRawSocketOnce(
        targetHost,
        targetPort,
        { ...proxy, protocol: 'socks5' },
        Math.min(timeoutMs, 3500)
      );
      proxy.protocol = 'socks5';
      proxy.url = `socks5://${proxy.host}:${proxy.port}`;
      return res;
    } catch {
      throw httpErr;
    }
  }
}

function upgradeToTls(rawSocket, servername, alpnProtocols = ['h2', 'http/1.1'], timeoutMs = 6000) {
  return new Promise((resolve, reject) => {
    const t0 = performance.now();
    let settled = false;
    const tlsSock = tls.connect({
      socket: rawSocket,
      servername,
      ALPNProtocols: alpnProtocols,
      minVersion: 'TLSv1.2',
      rejectUnauthorized: false // inspect certificate manually to explicitly detect SSL MITM!
    });

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try { tlsSock.destroy(); } catch {}
      reject(new Error(`TLS 握手超时 (${timeoutMs}ms)`));
    }, timeoutMs);

    tlsSock.once('secureConnect', () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const tlsMs = Math.round(performance.now() - t0);
      const cert = tlsSock.getPeerCertificate(false) || {};
      const issuerOrg = cert.issuer ? (cert.issuer.O || cert.issuer.CN || '') : '';
      const issuerCN = cert.issuer ? (cert.issuer.CN || '') : '';
      const subjectCN = cert.subject ? (cert.subject.CN || '') : '';
      const authorized = tlsSock.authorized;
      const authError = tlsSock.authorizationError || null;
      const alpn = tlsSock.alpnProtocol || 'http/1.1';
      const protocol = tlsSock.getProtocol() || 'TLS';

      resolve({
        tlsSocket: tlsSock,
        tlsMs,
        alpn,
        protocol,
        authorized,
        authError,
        issuerOrg,
        issuerCN,
        subjectCN
      });
    });

    tlsSock.once('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { tlsSock.destroy(); } catch {}
      reject(new Error(`TLS 握手失败: ${err.message}`));
    });
  });
}

function isTrustedGoogleCert(issuerOrg, issuerCN, authorized) {
  if (!authorized) return false;
  const combined = `${issuerOrg} ${issuerCN}`.toLowerCase();
  return (
    combined.includes('google trust services') ||
    combined.includes('gts ') ||
    combined.includes('wr1') ||
    combined.includes('wr2') ||
    combined.includes('wr3') ||
    combined.includes('we1') ||
    combined.includes('we2') ||
    combined.includes('globalsign') ||
    combined.includes('digicert')
  );
}

// Simple HTTPS GET text helper supporting our proxy tunnel
async function httpsGetText(urlStr, proxy, timeoutMs = 5500, headers = {}) {
  const u = new URL(urlStr);
  const port = Number(u.port) || 443;
  const { socket, tcpMs } = await connectRawSocket(u.hostname, port, proxy, timeoutMs);
  const { tlsSocket, tlsMs, authorized, issuerOrg, issuerCN } = await upgradeToTls(
    socket,
    u.hostname,
    ['http/1.1'],
    timeoutMs
  );

  return new Promise((resolve, reject) => {
    const t0 = performance.now();
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try { tlsSocket.destroy(); } catch {}
      reject(new Error(`HTTPS 请求超时 (${u.hostname})`));
    }, timeoutMs);

    const req = https.request({
      host: u.hostname,
      port,
      path: u.pathname + u.search,
      method: 'GET',
      createConnection: () => tlsSocket,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
        'Accept': '*/*',
        'Connection': 'close',
        ...headers
      }
    }, (res) => {
      const ttfbMs = Math.round(performance.now() - t0);
      const chunks = [];
      let totalLen = 0;
      res.on('data', (c) => {
        if (totalLen < 65536) {
          chunks.push(c);
          totalLen += c.length;
        }
      });
      res.on('end', () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try { tlsSocket.destroy(); } catch {}
        resolve({
          statusCode: res.statusCode || 0,
          headers: res.headers,
          body: Buffer.concat(chunks).toString('utf8'),
          tcpMs,
          tlsMs,
          ttfbMs,
          authorized,
          issuerOrg,
          issuerCN
        });
      });
    });

    req.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { tlsSocket.destroy(); } catch {}
      reject(err);
    });
    req.end();
  });
}

// Probe Cloudflare trace (non-Google endpoint!) for fast exit IP + Country
async function probeCloudflareTrace(proxy, timeoutMs = 4200) {
  const endpoints = [
    'https://www.cloudflare.com/cdn-cgi/trace',
    'https://1.1.1.1/cdn-cgi/trace'
  ];
  for (const ep of endpoints) {
    try {
      const res = await httpsGetText(ep, proxy, timeoutMs);
      if (res.statusCode === 200 && res.body.includes('ip=')) {
        const kv = {};
        for (const line of res.body.split(/\r?\n/)) {
          const idx = line.indexOf('=');
          if (idx > 0) kv[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
        }
        if (kv.ip && kv.loc) {
          return {
            ok: true,
            ip: kv.ip,
            country: kv.loc.toUpperCase(),
            colo: kv.colo || '',
            rttMs: res.tcpMs + res.tlsMs + res.ttfbMs
          };
        }
      }
    } catch {
      // try next fallback
    }
  }
  return { ok: false, ip: '', country: '', colo: '', rttMs: null };
}

// Detailed GeoIP + ASN lookup (non-Google public GeoIP services with fallback)
async function lookupDetailedGeoIp(proxy) {
  // Source 1: ipinfo.io/json
  try {
    const res = await httpsGetText('https://ipinfo.io/json', proxy, 4500, { Accept: 'application/json' });
    if (res.statusCode === 200) {
      const data = JSON.parse(res.body);
      if (data && data.ip && data.country) {
        return {
          ok: true,
          ip: data.ip,
          country: String(data.country).toUpperCase(),
          region: data.region || '',
          city: data.city || '',
          org: data.org || '',
          source: 'ipinfo.io'
        };
      }
    }
  } catch {
    // fallback
  }

  // Source 2: ipwho.is
  try {
    const res = await httpsGetText('https://ipwho.is/', proxy, 4500, { Accept: 'application/json' });
    if (res.statusCode === 200) {
      const data = JSON.parse(res.body);
      if (data && data.success !== false && data.ip && data.country_code) {
        const asnStr = data.connection
          ? `AS${data.connection.asn || ''} ${data.connection.org || data.connection.isp || ''}`.trim()
          : '';
        return {
          ok: true,
          ip: data.ip,
          country: String(data.country_code).toUpperCase(),
          region: data.region || '',
          city: data.city || '',
          org: asnStr,
          source: 'ipwho.is'
        };
      }
    }
  } catch {
    // fallback
  }

  // Source 3: Cloudflare trace fallback
  const cf = await probeCloudflareTrace(proxy, 4500);
  if (cf.ok) {
    return {
      ok: true,
      ip: cf.ip,
      country: cf.country,
      region: '',
      city: cf.colo ? `CF-${cf.colo}` : '',
      org: '',
      source: 'cloudflare-trace'
    };
  }

  return { ok: false, ip: '', country: '', region: '', city: '', org: '', source: '' };
}

// Zero-risk polite endpoint probe with TLS cert check + HTTP/2 session + optional HTTP/2 PING smoothness
async function probeGoogleEndpoint({
  host,
  label,
  pathStr = '/',
  method = 'HEAD',
  proxy = null,
  pingCount = 0,
  pingIntervalMs = 170,
  timeoutMs = 6500
}) {
  const report = {
    host,
    label,
    ok: false,
    dnsIp: '',
    dnsFakeIp: false,
    dnsMs: null,
    tcpMs: null,
    tlsMs: null,
    protocol: '',
    alpn: '',
    certTrusted: false,
    certIssuer: '',
    statusCode: 0,
    ttfbMs: null,
    pingSamplesMs: [],
    avgPingMs: null,
    jitterMs: null,
    pingLossPct: 0,
    error: ''
  };

  // 1. Local DNS lookup insight (non-blocking if using remote proxy, but reveals Fake-IP or DNS poisoning!)
  try {
    const dnsT0 = performance.now();
    const resolved = await dns.lookup(host, { family: 4 });
    report.dnsMs = Math.round(performance.now() - dnsT0);
    report.dnsIp = resolved.address || '';
    report.dnsFakeIp =
      report.dnsIp.startsWith('198.18.') || report.dnsIp.startsWith('198.19.');
  } catch (err) {
    report.dnsMs = null;
    if (!proxy) {
      report.error = `DNS 解析失败: ${err.code || err.message}`;
      return report;
    }
  }

  let tlsSocket = null;
  let h2Client = null;
  try {
    const { socket, tcpMs } = await connectRawSocket(host, 443, proxy, timeoutMs);
    report.tcpMs = tcpMs;

    const tlsInfo = await upgradeToTls(socket, host, ['h2', 'http/1.1'], timeoutMs);
    tlsSocket = tlsInfo.tlsSocket;
    report.tlsMs = tlsInfo.tlsMs;
    report.protocol = tlsInfo.protocol;
    report.alpn = tlsInfo.alpn;
    report.certIssuer = tlsInfo.issuerOrg || tlsInfo.issuerCN || 'Unknown';
    report.certTrusted = isTrustedGoogleCert(tlsInfo.issuerOrg, tlsInfo.issuerCN, tlsInfo.authorized);

    if (!tlsInfo.authorized) {
      report.error = `TLS 证书校验未通过 (${tlsInfo.authError || '可能存在企业网关/杀毒软件证书重签名'})`;
      try { tlsSocket.destroy(); } catch {}
      return report;
    }

    if (tlsInfo.alpn === 'h2') {
      // Perform single polite HTTP/2 HEAD/GET + optional transport-level HTTP/2 PING frames
      await new Promise((resolve, reject) => {
        let done = false;
        const finish = (err) => {
          if (done) return;
          done = true;
          if (err) reject(err);
          else resolve();
        };

        const sessionTimer = setTimeout(() => {
          finish(new Error(`HTTP/2 会话响应超时 (${host})`));
        }, timeoutMs + pingCount * (pingIntervalMs + 600));

        h2Client = http2.connect(`https://${host}`, {
          createConnection: () => tlsSocket
        });

        h2Client.once('error', (err) => {
          clearTimeout(sessionTimer);
          finish(new Error(`HTTP/2 连接异常: ${err.message}`));
        });

        const reqT0 = performance.now();
        const req = h2Client.request({
          ':method': method,
          ':path': pathStr,
          ':scheme': 'https',
          ':authority': host,
          'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
          'accept': '*/*'
        });

        req.setTimeout(timeoutMs, () => {
          req.close();
          clearTimeout(sessionTimer);
          finish(new Error(`HTTP/2 请求首包超时 (${host})`));
        });

        req.on('response', (headers) => {
          report.statusCode = Number(headers[':status'] || 0);
          report.redirectLocation = String(headers['location'] || '');
          report.ttfbMs = Math.round(performance.now() - reqT0);
        });

        req.on('data', () => {
          // drain any small body
        });

        req.on('error', (err) => {
          clearTimeout(sessionTimer);
          finish(new Error(`HTTP/2 流错误: ${err.message}`));
        });

        req.on('end', async () => {
          try {
            if (pingCount > 0 && h2Client && !h2Client.closed && !h2Client.destroyed) {
              let lost = 0;
              for (let i = 0; i < pingCount; i++) {
                if (i > 0) await sleep(pingIntervalMs);
                const pingRes = await new Promise((pResolve) => {
                  const pTimer = setTimeout(() => pResolve(null), 2200);
                  try {
                    h2Client.ping((pingErr, durationMs) => {
                      clearTimeout(pTimer);
                      if (pingErr) pResolve(null);
                      else pResolve(Math.max(1, Math.round(durationMs)));
                    });
                  } catch {
                    clearTimeout(pTimer);
                    pResolve(null);
                  }
                });
                if (pingRes === null) lost++;
                else report.pingSamplesMs.push(pingRes);
              }
              report.pingLossPct = Math.round((lost / pingCount) * 100);
              if (report.pingSamplesMs.length > 0) {
                const sum = report.pingSamplesMs.reduce((a, b) => a + b, 0);
                const avg = sum / report.pingSamplesMs.length;
                report.avgPingMs = Math.round(avg);
                if (report.pingSamplesMs.length >= 2) {
                  let diffSum = 0;
                  for (let i = 1; i < report.pingSamplesMs.length; i++) {
                    diffSum += Math.abs(report.pingSamplesMs[i] - report.pingSamplesMs[i - 1]);
                  }
                  report.jitterMs = Math.round(diffSum / (report.pingSamplesMs.length - 1));
                } else {
                  report.jitterMs = 0;
                }
              }
            }
            clearTimeout(sessionTimer);
            finish(null);
          } catch (e) {
            clearTimeout(sessionTimer);
            finish(e);
          }
        });

        req.end();
      });
    } else {
      // Fallback if proxy downgraded ALPN to http/1.1
      await new Promise((resolve, reject) => {
        const reqT0 = performance.now();
        const req = https.request({
          host,
          port: 443,
          path: pathStr,
          method,
          createConnection: () => tlsSocket,
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
            'Connection': 'close'
          }
        }, (res) => {
          report.statusCode = res.statusCode || 0;
          report.ttfbMs = Math.round(performance.now() - reqT0);
          res.resume();
          res.on('end', resolve);
        });
        req.setTimeout(timeoutMs, () => {
          req.destroy(new Error(`HTTP/1.1 请求超时 (${host})`));
        });
        req.on('error', reject);
        req.end();
      });
    }

    report.ok = report.statusCode > 0 && report.statusCode !== 502 && report.statusCode !== 503 && report.statusCode !== 504;
  } catch (err) {
    report.error = err.message || String(err);
  } finally {
    if (h2Client) {
      try { h2Client.close(); } catch {}
    }
    if (tlsSocket) {
      try { tlsSocket.destroy(); } catch {}
    }
  }

  return report;
}

function extractApiErrorMessage(rawBody, statusCode) {
  if (!rawBody) return `HTTP ${statusCode}`;
  try {
    const parsed = JSON.parse(rawBody);
    if (parsed && parsed.error && parsed.error.message) {
      return String(parsed.error.message).replace(/\s+/g, ' ').trim();
    }
  } catch {}
  return String(rawBody).replace(/\s+/g, ' ').trim().slice(0, 160);
}

function scoreGeminiModelForStream(name) {
  const lower = String(name || '').toLowerCase();
  if (!lower.startsWith('models/gemini-')) return -9999;

  // Exclude non-text / specialized modalities
  const excluded = [
    'tts', 'image', 'imagen', 'embedding', 'robotics', 'computer-use',
    'veo', 'lyria', 'audio', 'aqa', 'learnlm', 'live', 'vision', 'bison'
  ];
  if (excluded.some((kw) => lower.includes(kw))) return -9999;

  let score = 0;

  // Rolling official aliases maintained by Google for active default tier
  if (lower === 'models/gemini-flash-latest') score += 445;
  else if (lower === 'models/gemini-flash-lite-latest') score += 440;
  else if (lower === 'models/gemini-pro-latest') score += 320;

  // Parse major.minor version (e.g., gemini-3.8-flash -> 38, gemini-3.5-flash-lite -> 35, gemini-3-flash -> 30)
  const verMatch = lower.match(/^models\/gemini-(\d+)(?:\.(\d+))?/);
  if (verMatch) {
    const major = parseInt(verMatch[1], 10);
    const minor = verMatch[2] ? parseInt(verMatch[2], 10) : 0;
    const verScore = major * 10 + minor;
    if (major <= 2) {
      // Gemini 1.x / 2.0 / 2.5 are deprecated / restricted for new API users -> strong penalty
      score += verScore - 600;
    } else {
      score += verScore * 10; // e.g. 3.0 -> 300, 3.5 -> 350, 3.8 -> 380, 4.0 -> 400
    }
  }

  // Prefer fast, free-tier-friendly Flash / Flash-Lite models for latency benchmarking
  if (lower.includes('flash')) score += 100;
  if (!lower.includes('preview') && !lower.includes('exp')) score += 15;
  if (lower.includes('customtools')) score -= 30;

  return score;
}

async function streamOnceWithGeminiModel(chosenModel, apiKey, proxy) {
  const stats = {
    ttftMs: null,
    totalStreamMs: null,
    chunkCount: 0,
    charCount: 0,
    charsPerSec: null
  };

  const payload = JSON.stringify({
    contents: [{ parts: [{ text: 'Reply with numbers 1 to 18 separated by spaces only, nothing else.' }] }],
    generationConfig: {
      maxOutputTokens: 512,
      temperature: 0.1
    }
  });

  const { socket } = await connectRawSocket('generativelanguage.googleapis.com', 443, proxy, 7000);
  const { tlsSocket } = await upgradeToTls(socket, 'generativelanguage.googleapis.com', ['http/1.1'], 7000);

  await new Promise((resolve, reject) => {
    const streamT0 = performance.now();
    let firstTokenAt = null;
    let sseBuf = '';

    const timer = setTimeout(() => {
      try { tlsSocket.destroy(); } catch {}
      reject(Object.assign(new Error('Gemini 流式生成测试超时 (12s)'), { statusCode: 0 }));
    }, 12000);

    const req = https.request({
      host: 'generativelanguage.googleapis.com',
      port: 443,
      path: `/v1beta/${chosenModel}:streamGenerateContent?alt=sse`,
      method: 'POST',
      createConnection: () => tlsSocket,
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload),
        'x-goog-api-key': apiKey,
        'Accept': 'text/event-stream',
        'Connection': 'close'
      }
    }, (res) => {
      if (res.statusCode !== 200) {
        let errBody = '';
        res.on('data', (d) => { errBody += d.toString('utf8'); });
        res.on('end', () => {
          clearTimeout(timer);
          const cleanMsg = extractApiErrorMessage(errBody, res.statusCode);
          const err = new Error(`HTTP ${res.statusCode}: ${cleanMsg}`);
          err.statusCode = res.statusCode;
          reject(err);
        });
        return;
      }

      const parseSseLine = (line) => {
        if (!line.startsWith('data:')) return;
        const jsonStr = line.slice(5).trim();
        if (!jsonStr || jsonStr === '[DONE]') return;
        try {
          const evt = JSON.parse(jsonStr);
          const parts = evt?.candidates?.[0]?.content?.parts || [];
          const visibleText = parts.filter((p) => !p.thought).map((p) => p.text || '').join('');
          const anyText = parts.map((p) => p.text || '').join('');
          if (anyText.length > 0 && firstTokenAt === null) {
            firstTokenAt = performance.now();
            stats.ttftMs = Math.round(firstTokenAt - streamT0);
          }
          const counted = visibleText.length > 0 ? visibleText : anyText;
          if (counted.length > 0) {
            stats.chunkCount++;
            stats.charCount += counted.length;
          }
        } catch {
          // ignore partial json
        }
      };

      res.on('data', (chunk) => {
        sseBuf += chunk.toString('utf8');
        const lines = sseBuf.split(/\r?\n/);
        sseBuf = lines.pop() || '';
        for (const line of lines) parseSseLine(line);
      });

      res.on('end', () => {
        if (sseBuf.trim()) parseSseLine(sseBuf.trim());
        clearTimeout(timer);
        const endAt = performance.now();
        stats.totalStreamMs = Math.round(endAt - streamT0);
        if (stats.charCount > 0 && firstTokenAt !== null) {
          const genDurationSec = Math.max(0.08, (endAt - firstTokenAt) / 1000);
          stats.charsPerSec = Math.round(stats.charCount / genDurationSec);
        }
        if (stats.chunkCount === 0) {
          return reject(Object.assign(new Error('流式请求未返回有效文本分片'), { statusCode: 200 }));
        }
        resolve();
      });
    });

    req.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });

    req.write(payload);
    req.end();
  });

  return stats;
}

// Optional independent Gemini API Key live streaming benchmark
async function runOptionalGeminiLiveStream(apiKey, proxy) {
  const result = {
    enabled: true,
    ok: false,
    modelUsed: '',
    availableModelCount: 0,
    ttftMs: null,
    totalStreamMs: null,
    chunkCount: 0,
    charCount: 0,
    charsPerSec: null,
    error: ''
  };

  try {
    // Step 1: Lightweight zero-token model list check (fetch up to 100 models to capture newest generations)
    const listRes = await httpsGetText(
      'https://generativelanguage.googleapis.com/v1beta/models?pageSize=100',
      proxy,
      7000,
      {
        'x-goog-api-key': apiKey,
        'Accept': 'application/json'
      }
    );

    if (listRes.statusCode === 400 || listRes.statusCode === 401 || listRes.statusCode === 403) {
      result.error = `API Key 验证未通过 (${extractApiErrorMessage(listRes.body, listRes.statusCode)})`;
      return result;
    }

    const candidates = [];
    try {
      const parsed = JSON.parse(listRes.body);
      const models = Array.isArray(parsed.models) ? parsed.models : [];
      result.availableModelCount = models.length;

      const scored = models
        .filter((m) =>
          Array.isArray(m.supportedGenerationMethods) &&
          m.supportedGenerationMethods.includes('generateContent') &&
          typeof m.name === 'string'
        )
        .map((m) => ({ name: m.name, score: scoreGeminiModelForStream(m.name) }))
        .filter((item) => item.score > -9000)
        .sort((a, b) => b.score - a.score);

      for (const item of scored) {
        if (!candidates.includes(item.name)) candidates.push(item.name);
      }
    } catch {
      // fallback list below
    }

    // Ensure rolling official aliases & current Flash tiers are available as fallbacks
    const fallbackAliases = [
      'models/gemini-flash-latest',
      'models/gemini-flash-lite-latest',
      'models/gemini-3.5-flash-lite',
      'models/gemini-3-flash-preview'
    ];
    for (const alias of fallbackAliases) {
      if (!candidates.includes(alias)) candidates.push(alias);
    }

    const tryList = candidates.slice(0, 4);
    emitLog(
      'info',
      '模型发现',
      `API Key 可访问 ${result.availableModelCount} 个模型，自动优选新一代模型: ${tryList.map((m) => m.replace(/^models\//, '')).join(' -> ')}`
    );

    let lastErr = '';
    for (let i = 0; i < tryList.length; i++) {
      const candidate = tryList[i];
      const shortName = candidate.replace(/^models\//, '');
      try {
        const stats = await streamOnceWithGeminiModel(candidate, apiKey, proxy);
        result.ok = true;
        result.modelUsed = shortName;
        result.ttftMs = stats.ttftMs;
        result.totalStreamMs = stats.totalStreamMs;
        result.chunkCount = stats.chunkCount;
        result.charCount = stats.charCount;
        result.charsPerSec = stats.charsPerSec;
        result.error = '';
        return result;
      } catch (err) {
        const code = err.statusCode || 0;
        lastErr = `[${shortName}] ${err.message || String(err)}`;
        // Stop immediately on auth/permission error (401 / 403)
        if (code === 401 || code === 403) {
          result.error = lastErr;
          return result;
        }
        // On 404 (deprecated/not available to new users), 400, or model-specific 429, auto-switch to next candidate!
        if (i + 1 < tryList.length) {
          const nextShort = tryList[i + 1].replace(/^models\//, '');
          emitLog('warn', '模型切换', `模型 ${shortName} 不可用 (${err.message})，自动切换至 ${nextShort} 重试...`);
        }
      }
    }

    result.error = lastErr || '无可用模型完成流式实测';
  } catch (err) {
    result.error = err.message || String(err);
  }

  return result;
}

function formatCountry(code) {
  if (!code) return '未知地区';
  const zh = COUNTRY_NAMES_ZH[code];
  return zh ? `${zh} (${code})` : code;
}

function classifyDatacenterOrg(orgStr) {
  if (!orgStr) return false;
  const lower = orgStr.toLowerCase();
  return DATACENTER_KEYWORDS.some((kw) => lower.includes(kw));
}

async function main() {
  const startedAt = Date.now();
  const options = parseOptions();
  const checks = [];
  const recommendations = [];

  // =========================================================================
  // STEP 1: Pre-launch process & local loopback check
  // =========================================================================
  emitLog('info', '任务启动', '开始执行 Antigravity 启动前零风控无痕网络体检...');
  emitEvent('progress', { step: 1, total: 6, title: '正在检查 Antigravity 启动前状态与本地回环端口...' });
  const [procInfo, loopback] = await Promise.all([
    checkAntigravityProcessAndPath(),
    checkLocalhostLoopback()
  ]);

  if (procInfo.exePath) {
    emitLog('info', '环境预检', `已定位本机客户端路径: ${procInfo.exePath}`);
  } else {
    emitLog('warn', '环境预检', '未在默认路径自动扫描到 Antigravity.exe（可在上方「检测设置」中手动指定）');
  }

  let step1Status = 'pass';
  let step1Summary = '';
  if (!loopback.ok) {
    step1Status = 'fail';
    step1Summary = `本地 127.0.0.1 OAuth 回调端口自检失败: ${loopback.error}`;
    emitLog('fail', '回环自检', step1Summary);
    recommendations.push('请检查防火墙或安全软件是否拦截了本地 127.0.0.1 回环通信（OAuth 浏览器登录回调依赖本地回环端口）。');
  } else if (procInfo.running) {
    step1Status = 'warn';
    step1Summary = `检测到 Antigravity 已在运行 (${procInfo.pidCount} 个进程) · 本地回环正常 (${loopback.rttMs}ms)`;
    emitLog('warn', '进程状态', step1Summary);
    recommendations.push('当前 Antigravity 已在运行中：若你刚切换过代理国家/节点，建议先彻底退出 Antigravity 再重新打开，避免会话中途 IP 跨区跳变触发风控。');
  } else {
    step1Summary = `Antigravity 未启动（最佳预检状态） · 本地 OAuth 回环正常 (${loopback.rttMs}ms)`;
    emitLog('pass', '环境预检', step1Summary);
  }

  checks.push({
    id: 'env_precheck',
    name: '启动前环境与回环自检',
    status: step1Status,
    summary: step1Summary,
    detail: {
      antigravityRunning: procInfo.running,
      antigravityExePath: procInfo.exePath,
      loopbackOk: loopback.ok,
      loopbackRttMs: loopback.rttMs
    }
  });

  // =========================================================================
  // STEP 2: Proxy & TUN routing consistency check (Anti-Split-Tunneling)
  // =========================================================================
  emitEvent('progress', { step: 2, total: 6, title: '正在检测系统代理、TUN 虚拟网卡与分流一致性...' });
  const sysProxy = await readWindowsSystemProxy();
  const tunAdapters = detectTunInterfaces();
  const customParsed = options.customProxy ? parseProxyString(options.customProxy) : null;

  // Determine effective proxy used by browser/Electron vs raw processes
  const activeProxy = customParsed || sysProxy.envProxy || sysProxy.parsed || null;

  const sysProxyDesc = sysProxy.enabled ? (sysProxy.parsed?.url || sysProxy.rawServer || '已开启') : '未开启';
  const tunDesc = tunAdapters.length > 0 ? tunAdapters.map((t) => `${t.name}(${t.addresses.join(',')})`).join(', ') : '未检测到虚拟网卡';
  emitLog('info', '路由扫描', `系统代理: ${sysProxyDesc} | 环境变量代理: ${sysProxy.envProxy?.url || '无'} | 网卡: ${tunDesc}`);

  // Probe both Direct socket and Proxy socket (if activeProxy exists) via Cloudflare non-Google trace
  const directTracePromise = probeCloudflareTrace(null, 3800);
  const proxyTracePromise = activeProxy ? probeCloudflareTrace(activeProxy, 4200) : Promise.resolve(null);
  const [directTrace, proxyTrace] = await Promise.all([directTracePromise, proxyTracePromise]);

  if (directTrace.ok) {
    emitLog('info', '通道比对', `原生直连/TUN通道出口 -> ${formatCountry(directTrace.country)} (${directTrace.ip}) [${directTrace.rttMs}ms]`);
  } else {
    emitLog('info', '通道比对', '原生直连通道未连通外网（处于纯系统代理或离线环境）');
  }
  if (activeProxy && proxyTrace) {
    if (proxyTrace.ok) {
      emitLog('info', '通道比对', `本地代理通道 (${activeProxy.url}) 出口 -> ${formatCountry(proxyTrace.country)} (${proxyTrace.ip}) [${proxyTrace.rttMs}ms]`);
    } else {
      emitLog('warn', '通道比对', `本地代理通道 (${activeProxy.url}) 探测未响应`);
    }
  }

  // Also check if DNS for cloudcode-pa resolves to Fake-IP (strong proof of TUN DNS hijack)
  let fakeIpDetected = tunAdapters.some((t) => t.fakeIpRangeHit);
  try {
    const dnsLookup = await dns.lookup('cloudcode-pa.googleapis.com', { family: 4 });
    if (dnsLookup.address.startsWith('198.18.') || dnsLookup.address.startsWith('198.19.')) {
      fakeIpDetected = true;
    }
  } catch {}

  const hasTun = tunAdapters.length > 0 || fakeIpDetected;
  let splitTunnelRisk = false;
  let step2Status = 'pass';
  let step2Summary = '';
  let effectiveProxyForProbes = activeProxy;

  if (customParsed) {
    if (proxyTrace && proxyTrace.ok) {
      step2Summary = `使用自定义测试代理 ${customParsed.url} -> 出口 ${formatCountry(proxyTrace.country)}`;
    } else {
      step2Status = 'fail';
      step2Summary = `自定义代理 ${customParsed.url} 无法连通外网，请检查代理端口与协议`;
      recommendations.push(`请确认填入的自定义代理地址 (${customParsed.url}) 是否已启动且端口正确。`);
    }
  } else if (hasTun && directTrace.ok && !UNSUPPORTED_COUNTRIES.has(directTrace.country)) {
    if (sysProxy.enabled && sysProxy.parsed && (!proxyTrace || !proxyTrace.ok)) {
      step2Status = 'warn';
      effectiveProxyForProbes = null;
      step2Summary = `TUN 虚拟网卡正常 (${formatCountry(directTrace.country)})，但系统代理端口 (${sysProxy.parsed.url}) 无响应！`;
      recommendations.push(`检测到 Windows 系统代理指向了无响应端口 ${sysProxy.parsed.url}，会导致浏览器无法打开 Google 登录页，请关闭失效的系统代理开关或检查代理软件端口。`);
    } else if (activeProxy && proxyTrace && proxyTrace.ok && proxyTrace.country !== directTrace.country) {
      step2Status = 'warn';
      splitTunnelRisk = true;
      step2Summary = `TUN 出口 (${directTrace.country}) 与系统代理出口 (${proxyTrace.country}) 地区不一致！`;
      recommendations.push(`检测到系统代理出口 (${formatCountry(proxyTrace.country)}) 与虚拟网卡直连出口 (${formatCountry(directTrace.country)}) 不一致，请统一代理客户端规则，避免浏览器与客户端出口跨区触发 Google 风控！`);
    } else {
      const tunName = tunAdapters[0]?.name || 'Fake-IP TUN';
      step2Summary = `已开启 TUN 虚拟网卡模式 (${tunName}) · 浏览器与后台进程全局同源出口`;
      if (!activeProxy || !(proxyTrace && proxyTrace.ok)) {
        effectiveProxyForProbes = null;
      }
    }
  } else if (activeProxy) {
    if (!proxyTrace || !proxyTrace.ok) {
      step2Status = 'fail';
      step2Summary = `系统代理 (${activeProxy.url}) 已开启但无法连通网络`;
      recommendations.push(`系统已开启代理 ${activeProxy.url}，但代理端口无响应或节点断流，请检查代理软件是否正在运行。`);
    } else if (!hasTun && !sysProxy.envProxy) {
      // Classic Split-Tunnel trap on Windows!
      const directBrokenOrMismatch =
        !directTrace.ok ||
        directTrace.country !== proxyTrace.country ||
        UNSUPPORTED_COUNTRIES.has(directTrace.country);
      if (directBrokenOrMismatch) {
        step2Status = 'warn';
        splitTunnelRisk = true;
        const directDesc = directTrace.ok ? `${formatCountry(directTrace.country)} (${directTrace.ip})` : '直连不通/受阻';
        step2Summary = `仅开启系统代理 (${activeProxy.url}) 未开 TUN：原生进程为「${directDesc}」，存在分流不一致隐患`;
        recommendations.push(
          `强烈建议在代理软件（Clash / Mihomo / v2rayN / Sing-box）中开启「TUN 虚拟网卡模式」，或在本工具底部勾选「启动时同步系统代理环境变量」，防止浏览器走代理而 Antigravity 后台子进程直连导致卡登录或地区风控。`
        );
      } else {
        step2Summary = `系统代理 (${activeProxy.url}) 与直连出口一致 (${formatCountry(proxyTrace.country)})`;
      }
    } else {
      step2Summary = `代理通道正常 (${activeProxy.url}) · 已配置环境变量代理同步`;
    }
  } else {
    // Neither TUN nor System Proxy detected
    if (directTrace.ok && !UNSUPPORTED_COUNTRIES.has(directTrace.country)) {
      step2Summary = `原生直连网络模式（软路由/海外原生网络） · 出口 ${formatCountry(directTrace.country)}`;
      effectiveProxyForProbes = null;
    } else {
      step2Status = 'fail';
      const curLoc = directTrace.ok ? formatCountry(directTrace.country) : '外网连接受阻';
      step2Summary = `未检测到系统代理或 TUN 虚拟网卡（当前直连状态: ${curLoc}）`;
      recommendations.push('未检测到代理或 TUN 虚拟网卡，请先开启代理软件并建议启用 TUN 模式，选择香港/澳门/台湾/新加坡/日本/美国等支持地区节点。');
      effectiveProxyForProbes = null;
    }
  }

  emitLog(step2Status, '分流结论', step2Summary);

  checks.push({
    id: 'proxy_routing',
    name: '代理架构与路由一致性',
    status: step2Status,
    summary: step2Summary,
    detail: {
      systemProxyEnabled: sysProxy.enabled,
      systemProxyUrl: sysProxy.parsed?.url || '',
      envProxyUrl: sysProxy.envProxy?.url || '',
      effectiveProxyUrl: effectiveProxyForProbes?.url || '',
      hasTun,
      tunNames: tunAdapters.map((t) => t.name),
      fakeIpDetected,
      splitTunnelRisk,
      directCountry: directTrace.country,
      directIp: directTrace.ip,
      proxyCountry: proxyTrace?.country || '',
      proxyIp: proxyTrace?.ip || ''
    }
  });

  // =========================================================================
  // STEP 3: Egress IP Dynamic Geo Eligibility & Google IP Reputation Check
  // =========================================================================
  emitEvent('progress', { step: 3, total: 6, title: '正在实时验证出口地区官方准入状态与 Google 节点信誉度...' });
  const [geoInfo, gen204Res, portalEarlyRes] = await Promise.all([
    lookupDetailedGeoIp(effectiveProxyForProbes),
    probeGoogleEndpoint({
      host: 'www.google.com',
      label: 'Google 连通与风控信誉探针',
      pathStr: '/generate_204',
      method: 'GET',
      proxy: effectiveProxyForProbes,
      pingCount: 0,
      timeoutMs: 5500
    }),
    probeGoogleEndpoint({
      host: 'antigravity.google',
      label: 'Antigravity 官方门户与准入配置',
      pathStr: '/',
      method: 'HEAD',
      proxy: effectiveProxyForProbes,
      pingCount: 0,
      timeoutMs: 6000
    })
  ]);

  let step3Status = 'pass';
  let step3Summary = '';
  const countryCode = geoInfo.country || proxyTrace?.country || directTrace.country || '';
  const livePortalGeoBlocked =
    portalEarlyRes.statusCode === 403 ||
    portalEarlyRes.statusCode === 451 ||
    /unavailable|unsupported|ineligible/i.test(String(portalEarlyRes.redirectLocation || ''));
  const regionSupported =
    Boolean(countryCode) &&
    !UNSUPPORTED_COUNTRIES.has(countryCode) &&
    !livePortalGeoBlocked;
  const isDatacenter = classifyDatacenterOrg(geoInfo.org);
  const googleCaptchaFlagged =
    gen204Res.statusCode === 429 ||
    gen204Res.statusCode === 403 ||
    (gen204Res.statusCode === 302 && String(gen204Res.redirectLocation || '').includes('/sorry'));

  if (!geoInfo.ok && !gen204Res.ok) {
    step3Status = 'fail';
    step3Summary = `无法获取出口公网信息且无法连接 Google (${gen204Res.error || '连接超时'})`;
    recommendations.push('当前网络完全无法访问 Google 基础连通节点，请切换可用的支持地区代理节点。');
  } else if (countryCode && UNSUPPORTED_COUNTRIES.has(countryCode)) {
    step3Status = 'fail';
    step3Summary = `当前出口「${formatCountry(countryCode)}」处于 Antigravity 受限/不支持服务区`;
    recommendations.push(`当前出口位于 ${formatCountry(countryCode)}，不在支持范围内，请切换至中国香港/澳门/台湾、新加坡、日本或欧美等支持地区节点，并确保与 Google 账号关联地区匹配。`);
  } else if (livePortalGeoBlocked) {
    step3Status = 'fail';
    step3Summary = `出口 ${formatCountry(countryCode)} (${geoInfo.ip}) 被 antigravity.google 实时判定为地区受限 (HTTP ${portalEarlyRes.statusCode || 'Redirect'})`;
    recommendations.push('官方门户实时准入探测未通过（常见于部分广播 IP/机房 IP 被 Google 数据库定位至受限地区），请更换支持 Google AI 解锁的纯净节点。');
  } else if (googleCaptchaFlagged) {
    step3Status = 'fail';
    step3Summary = `出口 ${formatCountry(countryCode)} (${geoInfo.ip}) 已被 Google 风控限流/触发验证码 (HTTP ${gen204Res.statusCode})`;
    recommendations.push('当前代理节点万人骑/异常流量过高，已被 Google 触发 429/Sorry 风控拦截！请立即更换更冷门、纯净的节点后再启动 Antigravity。');
  } else if (!gen204Res.ok || gen204Res.statusCode !== 204) {
    step3Status = 'warn';
    step3Summary = `出口 ${formatCountry(countryCode)} (${geoInfo.ip}) · Google 204 探针状态异常 (${gen204Res.statusCode || gen204Res.error})`;
    recommendations.push('Google generate_204 连通性探针未返回标准 204 状态，可能存在透明网页面劫持或代理规则未覆盖 google.com。');
  } else if (countryCode === 'HK' || countryCode === 'MO') {
    step3Status = 'pass';
    step3Summary = `出口 ${formatCountry(countryCode)} (${geoInfo.ip}) 实时准入通过（官方已开放港澳支持） · 节点信誉纯净 (204 OK)`;
  } else if (isDatacenter) {
    step3Status = 'pass';
    step3Summary = `出口 ${formatCountry(countryCode)} (${geoInfo.ip}) 实时准入通过 · Google 204 信誉正常 (机房ISP: ${geoInfo.org.slice(0, 28)})`;
  } else {
    step3Summary = `出口 ${formatCountry(countryCode)} (${geoInfo.ip}) 实时准入通过 · Google 节点信誉纯净 (204 OK)`;
  }

  if (geoInfo.ok) {
    emitLog('info', '公网画像', `出口 IP: ${geoInfo.ip} | 地区: ${formatCountry(geoInfo.country)} ${geoInfo.city || ''} | 运营商/ASN: ${geoInfo.org || '未知'}`);
  }
  emitLog(
    gen204Res.ok && gen204Res.statusCode === 204 ? 'pass' : 'warn',
    '信誉探针',
    formatEndpointLogLine(gen204Res, false)
  );
  emitLog(step3Status, '准入评估', step3Summary);
  if (step3Status === 'pass' && (countryCode === 'HK' || countryCode === 'MO')) {
    emitLog(
      'info',
      '港澳提示',
      'Google 现已支持中国香港与中国澳门地区访问 Antigravity；请确认个人 Google 账号关联地区 (ToS) 同样在受支持区域，且第三方模型权限以账号内实际列表为准。'
    );
  }

  checks.push({
    id: 'geo_risk',
    name: '出口地区准入与风控信誉',
    status: step3Status,
    summary: step3Summary,
    detail: {
      ip: geoInfo.ip || proxyTrace?.ip || directTrace.ip || '',
      country: countryCode,
      countryDisplay: formatCountry(countryCode),
      city: geoInfo.city,
      org: geoInfo.org,
      regionSupported,
      isDatacenter,
      generate204Status: gen204Res.statusCode,
      portalStatus: portalEarlyRes.statusCode,
      googleCaptchaFlagged
    }
  });

  // =========================================================================
  // STEP 4: Antigravity Login & OAuth Chain Check (Zero Credentials, Polite)
  // =========================================================================
  emitEvent('progress', { step: 4, total: 6, title: '正在无痕检测 Antigravity 登录门户与 OAuth 认证链路...' });
  const portalEpOk = portalEarlyRes.ok && portalEarlyRes.certTrusted && !livePortalGeoBlocked;
  emitLog(portalEpOk ? 'pass' : 'fail', '登录链路', formatEndpointLogLine(portalEarlyRes, false));

  const remainingAuthTargets = [
    { host: 'accounts.google.com', label: 'Google 账号登录中心', pathStr: '/generate_204' },
    { host: 'oauth2.googleapis.com', label: 'OAuth2 令牌交换网关', pathStr: '/' }
  ];

  const remainingAuthResults = await Promise.all(
    remainingAuthTargets.map(async (target, i) => {
      if (i > 0) await sleep(i * 120);
      const r = await probeGoogleEndpoint({
        ...target,
        method: 'HEAD',
        proxy: effectiveProxyForProbes,
        pingCount: 0,
        timeoutMs: 6000
      });
      const epOk = r.ok && r.certTrusted && r.statusCode !== 403 && r.statusCode !== 451;
      emitLog(epOk ? 'pass' : 'fail', '登录链路', formatEndpointLogLine(r, false));
      return r;
    })
  );

  const authResults = [portalEarlyRes, ...remainingAuthResults];

  const portalRes = authResults[0];
  const accountsRes = authResults[1];
  const oauthRes = authResults[2];

  const certTampered = authResults.some((r) => r.statusCode > 0 && !r.certTrusted);
  const portalBlocked = portalRes.statusCode === 403 || portalRes.statusCode === 451;
  const allAuthReachable = authResults.every((r) => r.ok && r.certTrusted);

  let step4Status = 'pass';
  let step4Summary = '';
  if (certTampered) {
    step4Status = 'fail';
    step4Summary = '检测到 TLS 证书被非 Google 机构重签名（存在 SSL 劫持/中间人代理）！';
    recommendations.push('检测到 Google 登录链路证书并非由 Google Trust Services 签发（常见于企业防火墙 Zscaler 或杀毒软件 HTTPS 扫描），这会导致 Antigravity 内置 Node 运行时卡死在 Signing in，请关闭 HTTPS 扫描或配置自定义根证书。');
  } else if (portalBlocked) {
    step4Status = 'fail';
    step4Summary = `antigravity.google 返回 HTTP ${portalRes.statusCode}（当前节点 IP 被判定为禁止访问/锁区）`;
    recommendations.push('antigravity.google 官方门户对当前出口 IP 返回 403 拒绝访问（许多普通机房 IP 未做 Google 分流修正会被定位到受限区），请切换支持 Google AI/Gemini 解锁的节点。');
  } else if (!allAuthReachable) {
    step4Status = 'fail';
    const failedHosts = authResults.filter((r) => !r.ok).map((r) => `${r.host} (${r.error || r.statusCode})`).join('；');
    step4Summary = `登录认证链路部分节点不可达: ${failedHosts}`;
    recommendations.push('请确保代理规则已将 antigravity.google、accounts.google.com、oauth2.googleapis.com 全部纳入代理转发规则。');
  } else {
    const avgAuthTtfb = Math.round(
      authResults.reduce((acc, r) => acc + (r.tcpMs || 0) + (r.tlsMs || 0) + (r.ttfbMs || 0), 0) / authResults.length
    );
    step4Summary = `3 大登录核心域名 TLS 证书合法 · HTTP/2 握手正常 · 平均全链路响应 ${avgAuthTtfb}ms`;
  }

  checks.push({
    id: 'auth_chain',
    name: 'Antigravity 登录与认证链路',
    status: step4Status,
    summary: step4Summary,
    detail: {
      endpoints: authResults
    }
  });

  // =========================================================================
  // STEP 5: Gemini Model & CloudCode Backend Smoothness Check (HTTP/2 PING)
  // =========================================================================
  emitEvent('progress', { step: 5, total: 6, title: '正在通过 HTTP/2 多路复用帧测试 Gemini 模型网关延迟与抖动...' });
  const modelTargets = [
    { host: 'cloudcode-pa.googleapis.com', label: 'Antigravity 核心模型网关 (CloudCode PA)', pingCount: 4 },
    { host: 'daily-cloudcode-pa.googleapis.com', label: 'Antigravity 通道模型网关 (Daily PA)', pingCount: 3 },
    { host: 'generativelanguage.googleapis.com', label: 'Gemini 官方生成式模型网关', pingCount: 4 },
    { host: 'aiplatform.googleapis.com', label: 'Vertex AI / Agent 平台网关', pingCount: 2 }
  ];

  const modelResults = await Promise.all(
    modelTargets.map(async (target, i) => {
      if (i > 0) await sleep(i * 140); // polite staggered start across distinct gateways
      const r = await probeGoogleEndpoint({
        host: target.host,
        label: target.label,
        pathStr: '/',
        method: 'HEAD',
        proxy: effectiveProxyForProbes,
        pingCount: target.pingCount,
        pingIntervalMs: 150,
        timeoutMs: 6500
      });
      const epLevel = !r.ok ? 'fail' : (r.alpn !== 'h2' || (r.pingLossPct || 0) > 0 ? 'warn' : 'pass');
      emitLog(epLevel, '模型网关', formatEndpointLogLine(r, true));
      return r;
    })
  );

  const primaryGateway = modelResults[0]; // cloudcode-pa.googleapis.com
  const geminiGateway = modelResults[2];  // generativelanguage.googleapis.com
  const coreGatewaysOk = primaryGateway.ok && geminiGateway.ok;
  const anyRateLimited = modelResults.some((r) => r.statusCode === 429);
  const allH2 = primaryGateway.alpn === 'h2' && geminiGateway.alpn === 'h2';

  const rttCandidates = [primaryGateway.avgPingMs, geminiGateway.avgPingMs].filter((v) => typeof v === 'number');
  const jitterCandidates = [primaryGateway.jitterMs, geminiGateway.jitterMs].filter((v) => typeof v === 'number');
  const lossMax = Math.max(primaryGateway.pingLossPct || 0, geminiGateway.pingLossPct || 0);

  const combinedPingMs = rttCandidates.length
    ? Math.round(rttCandidates.reduce((a, b) => a + b, 0) / rttCandidates.length)
    : (primaryGateway.ttfbMs || null);
  const combinedJitterMs = jitterCandidates.length
    ? Math.round(jitterCandidates.reduce((a, b) => a + b, 0) / jitterCandidates.length)
    : 0;

  let step5Status = 'pass';
  let smoothnessGrade = '极佳（丝滑流畅）';
  let step5Summary = '';

  if (!coreGatewaysOk) {
    step5Status = 'fail';
    smoothnessGrade = '异常（连接中断）';
    const failDesc = !primaryGateway.ok
      ? `cloudcode-pa.googleapis.com 不可达 (${primaryGateway.error || primaryGateway.statusCode})`
      : `generativelanguage.googleapis.com 不可达 (${geminiGateway.error || geminiGateway.statusCode})`;
    step5Summary = `核心模型网关连接失败: ${failDesc}`;
    recommendations.push('请确认代理分流规则中已将 *.googleapis.com（特别是 cloudcode-pa.googleapis.com 与 daily-cloudcode-pa.googleapis.com）指向高速海外节点。');
  } else if (anyRateLimited) {
    step5Status = 'fail';
    smoothnessGrade = '受限（节点触发 429）';
    step5Summary = '模型网关返回 HTTP 429 限流，当前共享节点并发过高';
    recommendations.push('当前代理节点访问 Google API 请求过于密集触发网关限流，建议更换负载更低的节点。');
  } else if (!allH2) {
    step5Status = 'warn';
    smoothnessGrade = '一般（HTTP/2 被降级）';
    step5Summary = `网关可达但代理将协议降级为 ${primaryGateway.alpn}（流式对话易卡顿断流） · TTFB ${primaryGateway.ttfbMs}ms`;
    recommendations.push('当前代理将 TLS ALPN 降级为 HTTP/1.1（未协商 h2），Antigravity 模型长连接流式输出容易出现停顿或断连，建议更换支持标准 TLS + HTTP/2 透传的代理协议（如 VLESS/Trojan/Shadowsocks）。');
  } else if (lossMax > 0 || (combinedPingMs !== null && combinedPingMs > 420) || combinedJitterMs > 110) {
    step5Status = 'warn';
    smoothnessGrade = '一般（高延迟/抖动）';
    step5Summary = `HTTP/2 流延迟 ${combinedPingMs}ms · 抖动 ${combinedJitterMs}ms · 丢帧率 ${lossMax}%（长对话偶有卡顿）`;
    recommendations.push(`当前节点到 Gemini 网关流延迟 (${combinedPingMs}ms) 或抖动 (${combinedJitterMs}ms) 偏高，建议优先选择香港、台湾、新加坡或日本优质专线节点以提升代码补全与对话流畅度。`);
  } else if (combinedPingMs !== null && combinedPingMs <= 185 && combinedJitterMs <= 38) {
    smoothnessGrade = '极佳（丝滑流畅）';
    step5Summary = `HTTP/2 多路复用稳定 · 平均流延迟 ${combinedPingMs}ms · 抖动 ${combinedJitterMs}ms · 0% 丢包`;
  } else {
    smoothnessGrade = '良好（稳定流畅）';
    step5Summary = `HTTP/2 多路复用正常 · 平均流延迟 ${combinedPingMs}ms · 抖动 ${combinedJitterMs}ms · 0% 丢包`;
  }

  emitLog(step5Status, '流畅评级', `${smoothnessGrade} — ${step5Summary}`);

  checks.push({
    id: 'gemini_smoothness',
    name: 'Gemini 模型网关连接流畅度',
    status: step5Status,
    summary: step5Summary,
    detail: {
      smoothnessGrade,
      combinedPingMs,
      combinedJitterMs,
      lossMaxPct: lossMax,
      allH2,
      endpoints: modelResults
    }
  });

  // =========================================================================
  // STEP 6: Optional Independent Gemini API Key Real Streaming Test
  // =========================================================================
  let liveStreamReport = { enabled: false };
  if (options.apiKey) {
    emitEvent('progress', { step: 6, total: 6, title: '正在使用独立 Gemini API Key 实测流式首字响应与吐字速率...' });
    emitLog('info', '真实测速', '检测到已配置独立 Gemini API Key，正在发起轻量 SSE 流式生成实测...');
    liveStreamReport = await runOptionalGeminiLiveStream(options.apiKey, effectiveProxyForProbes);
    const s6Status = liveStreamReport.ok ? 'pass' : 'warn';
    const s6Summary = liveStreamReport.ok
      ? `模型 ${liveStreamReport.modelUsed} 实测成功 · 首字响应 (TTFT) ${liveStreamReport.ttftMs}ms · 总耗时 ${liveStreamReport.totalStreamMs}ms · 速率 ~${liveStreamReport.charsPerSec || '-'} 字符/秒`
      : `API Key 实测未通过: ${liveStreamReport.error}`;
    emitLog(s6Status, '真实测速', s6Summary);
    if (!liveStreamReport.ok) {
      const locUnsupported = /location is not supported/i.test(String(liveStreamReport.error || ''));
      if (locUnsupported && (countryCode === 'HK' || countryCode === 'MO')) {
        recommendations.push('可选 AI Studio 测速提示：Antigravity 客户端已支持港澳地区，但独立 Google AI Studio API Key 在部分港澳 IP 上可能仍有独立区域策略，不影响正常登录使用 Antigravity。');
      } else {
        recommendations.push(`可选 Gemini API Key 实测提示：${liveStreamReport.error}（此项不影响 Antigravity 账号本身，请检查 API Key 或当前节点是否支持 Google AI Studio）。`);
      }
    }
    checks.push({
      id: 'gemini_live_stream',
      name: 'Gemini 真实流式吐字实测 (可选)',
      status: s6Status,
      summary: s6Summary,
      detail: liveStreamReport
    });
  } else {
    emitEvent('progress', { step: 6, total: 6, title: '正在汇总健康评分与防风控诊断建议...' });
    checks.push({
      id: 'gemini_live_stream',
      name: 'Gemini 真实流式吐字实测 (可选)',
      status: 'skip',
      summary: '已跳过（当前为 100% 零凭证无痕模式；如需测真实吐字速度可在下方填入独立 Gemini API Key）',
      detail: { enabled: false }
    });
  }

  // =========================================================================
  // Compute Overall Score (0 - 100) & Clear Verdicts
  // =========================================================================
  let score = 100;
  if (step1Status === 'fail') score -= 25;
  else if (step1Status === 'warn') score -= 5;

  if (step2Status === 'fail') score -= 30;
  else if (step2Status === 'warn') score -= 14;

  if (step3Status === 'fail') score -= 35;
  else if (step3Status === 'warn') score -= 12;

  if (step4Status === 'fail') score -= 30;
  else if (step4Status === 'warn') score -= 10;

  if (step5Status === 'fail') score -= 30;
  else if (step5Status === 'warn') score -= 12;
  else if (typeof combinedPingMs === 'number') {
    if (combinedPingMs > 280) score -= 5;
    else if (combinedPingMs > 190) score -= 2;
  }

  if (options.apiKey && !liveStreamReport.ok) {
    score -= 6;
  }

  score = Math.max(0, Math.min(100, score));

  const loginBlocked =
    step1Status === 'fail' ||
    step2Status === 'fail' ||
    step3Status === 'fail' ||
    step4Status === 'fail';

  let loginVerdict = '可正常登录';
  let loginLevel = 'pass';
  if (loginBlocked) {
    loginVerdict = '当前无法安全登录';
    loginLevel = 'fail';
  } else if (splitTunnelRisk || step2Status === 'warn') {
    loginVerdict = '可登录（建议先消除分流隐患）';
    loginLevel = 'warn';
  }

  let geminiLevel = step5Status;
  if (!coreGatewaysOk) geminiLevel = 'fail';

  if (recommendations.length === 0) {
    recommendations.push('当前网络环境、出口地区、TLS 证书及 Gemini HTTP/2 多路复用流均处于最佳状态，可直接放心启动 Antigravity！');
    recommendations.push('温馨提示：Google 个人账号注册/服务条款归属地 (ToS Country) 需同样处于支持地区（如港/澳/台/新/日/美等），切勿在 Antigravity 运行中途频繁跨国切换节点。');
  }

  const finalReport = {
    timestamp: new Date().toISOString(),
    durationMs: Date.now() - startedAt,
    score,
    overallLevel: loginBlocked || step5Status === 'fail' ? 'fail' : (score >= 85 ? 'pass' : 'warn'),
    loginVerdict,
    loginLevel,
    geminiVerdict: smoothnessGrade,
    geminiLevel,
    riskSafetyNote: '全程零凭证读取 · 零登录模拟 · 纯标准 HTTP/2 帧无痕检测',
    networkProfile: {
      ip: geoInfo.ip || proxyTrace?.ip || directTrace.ip || '未知',
      country: countryCode,
      countryDisplay: formatCountry(countryCode),
      org: geoInfo.org || '',
      modeLabel: hasTun
        ? 'TUN 全局虚拟网卡模式'
        : (effectiveProxyForProbes ? `系统/环境变量代理 (${effectiveProxyForProbes.url})` : '原生直连模式'),
      effectiveProxyUrl: effectiveProxyForProbes?.url || '',
      splitTunnelRisk,
      avgModelPingMs: combinedPingMs,
      modelJitterMs: combinedJitterMs
    },
    antigravityApp: {
      running: procInfo.running,
      exePath: procInfo.exePath
    },
    checks,
    recommendations
  };

  const totalSec = ((Date.now() - startedAt) / 1000).toFixed(1);
  emitLog(
    finalReport.overallLevel,
    '诊断完成',
    `综合评分 ${score}/100 分 (耗时 ${totalSec}s) | 登录状态: ${loginVerdict} | Gemini 连接: ${smoothnessGrade}`
  );
  for (const rec of recommendations) {
    emitLog(finalReport.overallLevel === 'pass' ? 'info' : 'warn', '诊断建议', rec);
  }

  emitEvent('result', { report: finalReport });
}

main().catch((err) => {
  emitEvent('fatal', { error: err?.stack || err?.message || String(err) });
  process.exitCode = 1;
});
