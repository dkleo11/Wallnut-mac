'use strict';

const { Notification, nativeImage } = require('electron');
const fs = require('fs');
const i18n = require('./i18n');

let prefEnabled = () => true;
let iconPath = null;
let getTray = () => null;

function configure({ enabled, icon, tray } = {}) {
  if (typeof enabled === 'function') prefEnabled = enabled;
  else if (typeof enabled === 'boolean') prefEnabled = () => enabled;
  if (icon) iconPath = icon;
  if (typeof tray === 'function') getTray = tray;
}

/**
 * 系统通知：macOS 用户通知（Notification Center）。
 * 打包成 .app 后归属自动正确；开发态会显示为 Electron，属预期。
 * @returns {{ok:boolean, via:'toast'|'disabled'|'none'}}
 */
function notify(opts = {}) {
  try {
    if (!prefEnabled()) return { ok: false, via: 'disabled' };
    const icon = iconPath && fs.existsSync(iconPath) ? nativeImage.createFromPath(iconPath) : undefined;
    const title = i18n.tr(opts.title || 'Wallnut');
    const body = i18n.tr(opts.body || '');

    if (Notification.isSupported()) {
      const n = new Notification({ title, body, silent: opts.silent !== false, icon });
      n.on('click', () => { try { opts.onClick && opts.onClick(); } catch (_) {} });
      n.show();
      return { ok: true, via: 'toast' };
    }
    return { ok: false, via: 'none' };
  } catch (_) {
    return { ok: false, via: 'none' };
  }
}

module.exports = { notify, configure };
