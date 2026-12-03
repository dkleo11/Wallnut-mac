'use strict';

const { app } = require('electron');
const path = require('path');

/**
 * 开机自启动（登录项，用户级，无需管理员）。
 * macOS：直接走 Electron 的 LoginItem API（写入用户登录项）。
 * 与 Windows 版保持同一导出签名（apply / status / sync / wasLaunchedByLogin），
 * 调用方（main / ipc / tray）零改动。
 */

function target() {
  const root = path.join(__dirname, '..');
  return {
    exe: process.execPath,
    app: root,
    cwd: root,
    // 未打包时 Electron 需要拿项目路径作为 argv[1]
    args: app.isPackaged ? ['--hidden'] : [root, '--hidden']
  };
}

function status() {
  try {
    const s = app.getLoginItemSettings();
    const t = target();
    const command = s.openAtLogin ? `${t.exe} ${t.args.join(' ')}` : '';
    return {
      openAtLogin: !!s.openAtLogin,
      method: s.openAtLogin ? 'login-item' : 'none',
      command,
      target: `${t.exe} ${t.args.join(' ')}`,
      stale: false,
      wasOpenedAtLogin: !!s.wasOpenedAtLogin
    };
  } catch (err) {
    return { openAtLogin: false, method: 'none', command: '', target: '', stale: false, wasOpenedAtLogin: false, error: err.message };
  }
}

function apply(enabled) {
  try {
    const t = target();
    if (enabled) {
      app.setLoginItemSettings({ openAtLogin: true, path: t.exe, args: t.args });
    } else {
      app.setLoginItemSettings({ openAtLogin: false });
    }
    const st = status();
    return { ok: enabled ? st.openAtLogin : !st.openAtLogin, ...st };
  } catch (err) {
    return { ok: false, error: err.message, ...status() };
  }
}

/** 启动时校准：设置与系统状态不一致时修正 */
function sync(enabled) {
  const st = status();
  if (st.openAtLogin === !!enabled) return st;
  return apply(!!enabled);
}

function wasLaunchedByLogin() {
  try { return !!app.getLoginItemSettings().wasOpenedAtLogin; } catch (_) { return false; }
}

module.exports = { apply, status, sync, wasLaunchedByLogin, target };
