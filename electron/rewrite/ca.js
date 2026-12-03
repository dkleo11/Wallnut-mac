'use strict';

const fs = require('fs');
const path = require('path');
const net = require('net');
const crypto = require('crypto');
const { execFile } = require('child_process');

function run(file, args, { timeout = 30000 } = {}) {
  return new Promise((resolve, reject) => {
    execFile(file, args, { timeout, maxBuffer: 1024 * 1024 }, (error, stdout, stderr) => {
      if (error) {
        const detail = String(stderr || stdout || error.message).trim();
        const err = new Error(`${path.basename(file)} failed${error.code != null ? ` (${error.code})` : ''}: ${detail}`);
        err.cause = error;
        err.stdout = stdout;
        err.stderr = stderr;
        reject(err);
      } else {
        resolve({ stdout, stderr });
      }
    });
  });
}

const CA_NAME = 'Wallnut Root CA';
const LOGIN_KEYCHAIN = path.join(process.env.HOME || '', 'Library', 'Keychains', 'login.keychain-db');

class CertificateAuthority {
  constructor({ dir, opensslPath } = {}) {
    this.dir = dir || require('../paths').subDir('rewrite-ca');
    this.opensslPath = opensslPath || process.env.OPENSSL_PATH || null;
    this.resolvedOpensslPath = this.opensslPath;
    this.rootKeyPath = path.join(this.dir, 'root.key');
    this.rootCertPath = path.join(this.dir, 'root.crt');
    this.rootPromise = null;
    this.hostPromises = new Map();
    this.hostCache = new Map();
  }

  async _openssl(args) {
    if (this.resolvedOpensslPath) return run(this.resolvedOpensslPath, args);
    // macOS 候选顺序：Homebrew ARM → Homebrew Intel → 系统自带 /usr/bin/openssl。
    // 注意 /usr/bin/openssl 在部分系统上是 LibreSSL（不支持 req -addext），逐个探测通过才用。
    const candidates = [
      '/opt/homebrew/bin/openssl',
      '/usr/local/bin/openssl',
      '/usr/local/opt/openssl/bin/openssl',
      '/usr/bin/openssl',
      'openssl'
    ];
    const errors = [];
    for (const candidate of [...new Set(candidates)]) {
      if (candidate !== 'openssl' && !fs.existsSync(candidate)) continue;
      try {
        await run(candidate, ['version']);
        this.resolvedOpensslPath = candidate;
        return run(candidate, args);
      } catch (err) {
        errors.push(err.message);
      }
    }
    throw new Error('找不到可用的 openssl（建议 brew install openssl）：' + errors.join('; '));
  }

  async _validCert(file, hostname) {
    try {
      if (!fs.existsSync(file)) return false;
      await this._openssl(['x509', '-checkend', '86400', '-noout', '-in', file]);
      if (hostname) {
        const cert = new crypto.X509Certificate(fs.readFileSync(file));
        if (!cert.checkHost(hostname)) return false;
      }
      return true;
    } catch (_) {
      return false;
    }
  }

  async ensureRoot() {
    if (this.rootPromise) return this.rootPromise;
    this.rootPromise = this._ensureRoot().catch((err) => {
      this.rootPromise = null;
      throw err;
    });
    return this.rootPromise;
  }

  async _ensureRoot() {
    fs.mkdirSync(this.dir, { recursive: true });
    if (fs.existsSync(this.rootKeyPath) && await this._validCert(this.rootCertPath)) {
      return {
        key: fs.readFileSync(this.rootKeyPath, 'utf8'),
        cert: fs.readFileSync(this.rootCertPath, 'utf8'),
        keyPath: this.rootKeyPath,
        certPath: this.rootCertPath
      };
    }

    const token = `${process.pid}.${crypto.randomBytes(6).toString('hex')}`;
    const keyTmp = path.join(this.dir, `root.${token}.key`);
    const certTmp = path.join(this.dir, `root.${token}.crt`);
    try {
      await this._openssl([
        'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-sha256', '-days', '3650',
        '-subj', '/CN=Wallnut Root CA/O=Wallnut',
        '-addext', 'basicConstraints=critical,CA:TRUE',
        '-addext', 'keyUsage=critical,keyCertSign,cRLSign',
        '-keyout', keyTmp, '-out', certTmp
      ]);
      if (!fs.existsSync(keyTmp) || !fs.existsSync(certTmp)) throw new Error('OpenSSL did not create the root CA files');
      fs.renameSync(keyTmp, this.rootKeyPath);
      fs.renameSync(certTmp, this.rootCertPath);
      return {
        key: fs.readFileSync(this.rootKeyPath, 'utf8'),
        cert: fs.readFileSync(this.rootCertPath, 'utf8'),
        keyPath: this.rootKeyPath,
        certPath: this.rootCertPath
      };
    } catch (err) {
      try { fs.rmSync(keyTmp, { force: true }); } catch (_) {}
      try { fs.rmSync(certTmp, { force: true }); } catch (_) {}
      throw new Error('Wallnut Root CA generation failed: ' + err.message, { cause: err });
    }
  }

  _normalizeHost(hostname) {
    let host = String(hostname || '').trim().toLowerCase().replace(/\.$/, '');
    if (host.startsWith('[') && host.endsWith(']')) host = host.slice(1, -1);
    if (!host || host.length > 253 || /[\\\s/@]/.test(host)) throw new Error('Invalid certificate hostname: ' + hostname);
    if (!net.isIP(host) && !/^(?:[a-z0-9_*-]+\.)*[a-z0-9_*-]+$/.test(host)) {
      throw new Error('Invalid certificate hostname: ' + hostname);
    }
    return host;
  }

  async getCertificate(hostname) {
    const host = this._normalizeHost(hostname);
    if (this.hostCache.has(host)) return this.hostCache.get(host);
    if (this.hostPromises.has(host)) return this.hostPromises.get(host);
    const promise = this._getCertificate(host).catch((err) => {
      this.hostPromises.delete(host);
      throw err;
    });
    this.hostPromises.set(host, promise);
    return promise;
  }

  async _getCertificate(host) {
    const root = await this.ensureRoot();
    const id = crypto.createHash('sha256').update(host).digest('hex').slice(0, 24);
    const keyPath = path.join(this.dir, `host-${id}.key`);
    const certPath = path.join(this.dir, `host-${id}.crt`);
    if (fs.existsSync(keyPath) && await this._validCert(certPath, host)) {
      const cached = {
        key: fs.readFileSync(keyPath, 'utf8'),
        cert: fs.readFileSync(certPath, 'utf8'),
        keyPath,
        certPath,
        host
      };
      this.hostCache.set(host, cached);
      return cached;
    }

    const token = `${process.pid}.${crypto.randomBytes(6).toString('hex')}`;
    const keyTmp = path.join(this.dir, `host-${id}.${token}.key`);
    const csrTmp = path.join(this.dir, `host-${id}.${token}.csr`);
    const certTmp = path.join(this.dir, `host-${id}.${token}.crt`);
    const extTmp = path.join(this.dir, `host-${id}.${token}.ext`);
    const san = net.isIP(host) ? `IP:${host}` : `DNS:${host}`;
    try {
      fs.writeFileSync(extTmp, [
        'basicConstraints=critical,CA:FALSE',
        'keyUsage=critical,digitalSignature,keyEncipherment',
        'extendedKeyUsage=serverAuth',
        `subjectAltName=${san}`,
        ''
      ].join('\n'));
      await this._openssl([
        'req', '-new', '-newkey', 'rsa:2048', '-nodes', '-sha256',
        '-subj', `/CN=${host}`, '-keyout', keyTmp, '-out', csrTmp
      ]);
      await this._openssl([
        'x509', '-req', '-in', csrTmp, '-CA', this.rootCertPath, '-CAkey', this.rootKeyPath,
        '-set_serial', '0x' + crypto.randomBytes(16).toString('hex'), '-days', '825', '-sha256',
        '-extfile', extTmp, '-out', certTmp
      ]);
      if (!fs.existsSync(keyTmp) || !fs.existsSync(certTmp)) throw new Error('OpenSSL did not create the host certificate files');
      fs.renameSync(keyTmp, keyPath);
      fs.renameSync(certTmp, certPath);
      const result = {
        key: fs.readFileSync(keyPath, 'utf8'),
        cert: fs.readFileSync(certPath, 'utf8'),
        keyPath,
        certPath,
        host
      };
      this.hostCache.set(host, result);
      return result;
    } catch (err) {
      throw new Error(`Certificate generation failed for ${host}: ${err.message}`, { cause: err });
    } finally {
      for (const file of [keyTmp, csrTmp, certTmp, extTmp]) {
        try { if (fs.existsSync(file)) fs.rmSync(file, { force: true }); } catch (_) {}
      }
    }
  }

  _fingerprint() {
    if (!fs.existsSync(this.rootCertPath)) return null;
    const cert = new crypto.X509Certificate(fs.readFileSync(this.rootCertPath));
    return cert.fingerprint.replace(/:/g, '').toLowerCase();
  }

  /** 证书是否已导入钥匙串（默认搜索登录钥匙串） */
  async inKeychain() {
    const fingerprint = this._fingerprint();
    if (!fingerprint) return false;
    try {
      const { stdout } = await run('security', ['find-certificate', '-a', '-Z', '-c', CA_NAME], { timeout: 15000 });
      const hashes = [...String(stdout).matchAll(/SHA-256 hash:\s*([0-9A-Fa-f:]+)/g)].map((m) => m[1].replace(/:/g, '').toLowerCase());
      return hashes.includes(fingerprint);
    } catch (_) {
      return false;
    }
  }

  /** 证书是否被系统信任（用户域或管理员域的信任设置） */
  async isTrusted() {
    for (const extra of [[], ['-d']]) {
      try {
        const { stdout } = await run('security', ['dump-trust-settings', ...extra], { timeout: 15000 });
        if (String(stdout).includes(CA_NAME)) return true;
      } catch (_) { /* 没有信任设置时 exit != 0，属正常 */ }
    }
    return false;
  }

  async isInstalled() {
    if (!this._fingerprint()) return false;
    if (!(await this.inKeychain())) return false;
    return this.isTrusted();
  }

  async status() {
    return { installed: await this.isInstalled(), fingerprint: this._fingerprint() };
  }

  async install() {
    await this.ensureRoot();
    // macOS 15 (Sequoia) 起系统限制了命令行静默添加信任：先试 CLI，失败则打开证书
    // 引导用户在钥匙串访问里手动设为「始终信任」。
    try {
      await run('security', ['add-trusted-cert', '-r', 'trustRoot', '-k', LOGIN_KEYCHAIN, this.rootCertPath]);
    } catch (_) { /* 落到下面的核验与兜底 */ }
    if (await this.isInstalled()) {
      return { ok: true, installed: true, fingerprint: this._fingerprint() };
    }
    // CLI 被拦：至少先把证书放进登录钥匙串，再打开它引导手动信任
    try { await run('security', ['add-certificates', LOGIN_KEYCHAIN, this.rootCertPath], { timeout: 15000 }); } catch (_) {}
    try { await run('open', [this.rootCertPath], { timeout: 10000 }); } catch (_) {}
    throw new Error('系统限制了命令行添加信任（macOS 15+）。已打开钥匙串访问：请在其中找到 Wallnut Root CA，双击后在「信任」一栏设为「始终信任」。');
  }

  async uninstall() {
    const fingerprint = this._fingerprint();
    const hadCert = !!fingerprint || (await this.inKeychain());
    // 1) 移除信任设置（用户域优先，管理员域兜底）
    for (const extra of [[], ['-d']]) {
      try { await run('security', ['remove-trusted-cert', ...extra, this.rootCertPath], { timeout: 15000 }); } catch (_) {}
    }
    // 2) 从登录钥匙串删除证书本体
    try { await run('security', ['delete-certificate', '-c', CA_NAME, LOGIN_KEYCHAIN], { timeout: 15000 }); } catch (_) {}
    if (await this.isInstalled()) {
      throw new Error('Wallnut Root CA 仍存在于钥匙串或信任设置中，可打开「钥匙串访问」手动删除。');
    }
    return { ok: true, installed: false, removed: hadCert, fingerprint: fingerprint || null };
  }
}

module.exports = { CertificateAuthority, run };
