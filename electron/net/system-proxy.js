'use strict';

/**
 * macOS 系统代理接管：networksetup 逐网络服务写 Web/Secure Web Proxy。
 * 与 Windows 版保持同一导出签名（setSystemProxy / readProxyState / isElevated / openProxySettings），
 * 调用方（main / ipc / tray / crash-guard）零改动。
 */

const { execFile } = require('child_process');

function run(cmd, args, timeout = 15000) {
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout }, (err, stdout, stderr) => {
      resolve({ ok: !err, code: err ? (err.code || 1) : 0, stdout: String(stdout || ''), stderr: String(stderr || '') });
    });
  });
}

/* 网络服务列表缓存：-listallnetworkservices 首行是说明横幅，带 * 前缀的是已禁用服务 */
let servicesCache = null;
let servicesAt = 0;
async function listServices(force = false) {
  if (!force && servicesCache && Date.now() - servicesAt < 60000) return servicesCache;
  const r = await run('networksetup', ['-listallnetworkservices']);
  const names = r.stdout.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('An asterisk') && !l.startsWith('*'));
  servicesCache = names;
  servicesAt = Date.now();
  return names;
}

function parseProxyBlock(text) {
  const enabled = /^Enabled:\s*Yes$/im.test(text);
  const server = (text.match(/^Server:\s*(.*)$/im) || [])[1] || '';
  const port = (text.match(/^Port:\s*(\d+)$/im) || [])[1] || '0';
  return { enabled, server: server.trim(), port: Number(port) || 0 };
}

/**
 * 读取系统代理实况：任一网络服务的 Web Proxy 已启用即视为「已接管」，
 * server 取第一个启用服务的地址（与 Windows 版返回 { enabled, server } 结构一致）。
 */
async function readProxyState() {
  const services = await listServices();
  for (const svc of services) {
    const r = await run('networksetup', ['-getwebproxy', svc], 8000);
    const p = parseProxyBlock(r.stdout);
    if (p.enabled) return { enabled: true, server: `${p.server}:${p.port}` };
  }
  return { enabled: false, server: '' };
}

/** 与 LAN 相关的绕过列表：保留系统默认项（*.local / 169.254/16），补齐私网段 */
const BYPASS = ['localhost', '127.0.0.1', '192.168.0.0/16', '10.0.0.0/8', '172.16.0.0/12', '17.0.0.0/8', '*.local', '169.254/16'];

/**
 * 接管/释放系统代理。对所有已启用网络服务生效（与 macOS 代理工具惯例一致），
 * networksetup 写入即时生效，无需 Windows 那样的 WinINet 广播。
 */
async function setSystemProxy(enable, { port = 7890, host = '127.0.0.1' } = {}) {
  const services = await listServices(true);
  let allOk = true;
  for (const svc of services) {
    if (enable) {
      const a = await run('networksetup', ['-setwebproxy', svc, host, String(port)]);
      const b = await run('networksetup', ['-setsecurewebproxy', svc, host, String(port)]);
      const c = await run('networksetup', ['-setproxybypassdomains', svc, ...BYPASS]);
      if (!a.ok || !b.ok || !c.ok) allOk = false;
    } else {
      const a = await run('networksetup', ['-setwebproxystate', svc, 'off']);
      const b = await run('networksetup', ['-setsecurewebproxystate', svc, 'off']);
      if (!a.ok || !b.ok) allOk = false;
    }
  }
  const state = await readProxyState();
  return { ok: allOk, enabled: state.enabled, server: state.server };
}

/** 兼容保留：Windows 上需要通知 WinINet 重读设置，macOS 无此概念 */
async function notifyWinInet() {
  return { ok: true };
}

/** 是否以管理员身份运行（TUN 需要）：macOS 判 root */
async function isElevated() {
  return typeof process.getuid === 'function' && process.getuid() === 0;
}

/** 打开系统网络设置，引导用户手动排查 */
async function openProxySettings() {
  await run('open', ['x-apple.systempreferences:com.apple.Network'], 5000);
}

module.exports = { readProxyState, setSystemProxy, isElevated, openProxySettings, notifyWinInet };
