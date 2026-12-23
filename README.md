# Wallnut

**简体中文** · [English](README.en.md)

![version](https://img.shields.io/badge/version-0.6.0--mac-0A84FF) ![platform](https://img.shields.io/badge/platform-macOS%2013%2B-34C759) ![core](https://img.shields.io/badge/core-mihomo-5E5CE6)

---

**Wallnut**（macOS 版）是一个面向 Mac 的桌面代理客户端：Electron 外壳 + 内置 [mihomo](https://github.com/MetaCubeX/mihomo) 内核，原生融入 macOS：红绿灯窗口控制、菜单栏常驻、登录项自启动、钥匙串证书管理、遵循 Apple HIG 的界面。

**名字由来**：Wallnut 读作「wall-nut」，谐音 **wall-not**；同时也是对《植物大战僵尸》里**坚果墙**的致敬。中文名就叫「坚果墙」。

## 功能

- **订阅管理**：添加、编辑（名称 / 地址 / 更新间隔）、更新、删除订阅；支持 Clash/mihomo YAML、Surge conf、分享链接、base64 与粘贴导入
- **节点与地区**：按国家自动聚合地区组，跨订阅一起测速找最快节点，支持单独测速与按延迟排序
- **策略组**：地区组 + 自定义组，select / url-test / fallback 三种策略，可在卡片上直接切换
- **分流规则**：本地规则排序与校验、远程规则集（按间隔自动更新）、规则优化排序
- **重写**：本地重写规则、线上重写规则集、302 跳转、请求/响应头、响应体替换，以及白名单 MITM 解密
- **内核托管**：单实例托管、健康检查、崩溃自动重启、配置校验、日志环形缓冲
- **网络接管**：系统代理（`networksetup` 逐网络服务写入）、TUN 模式、DNS 设置与 fake-ip、清空 DNS 缓存（含系统 `mDNSResponder`）
- **实时面板**：流量曲线、活跃连接、规则命中、内核内存与版本
- **桌面体验**：菜单栏常驻（模板图标自动适配深浅菜单栏）、登录项自启动、浅色/深色/跟随系统、关闭到菜单栏
- **多语言**：简体中文、繁體中文、日本語、한국어、English、Français、Español

## macOS 平台说明

| 能力 | 实现方式 |
| --- | --- |
| 系统代理 | `networksetup -setwebproxy/-setsecurewebproxy`，对所有已启用网络服务生效，私网段绕过 |
| 开机自启动 | 用户级登录项（`app.setLoginItemSettings`），无需管理员 |
| TUN 模式 | 需要 root：在终端中 `sudo npx electron .` 启动后生效（或改用系统代理模式） |
| MITM 根证书 | 生成于本地（openssl），导入登录钥匙串；macOS 15+ 若拦截命令行信任，会打开钥匙串访问引导手动「始终信任」 |
| 窗口 | 隐藏式标题栏（红绿灯内嵌）、under-window 磨砂材质、拖拽区为顶栏与侧栏头部 |
| 通知 | 系统通知中心；打包后归属正确，开发态显示为 Electron 属预期 |

## 从源码运行（开发者）

环境要求：macOS 13+、Node.js 18+。

```bash
git clone https://github.com/dkleo11/Wallnut-mac.git
cd Wallnut-mac
npm install
npm install --no-save electron
```

仓库**不包含**二进制依赖，运行前请自备以下文件（放在 `resources/` 下）：

| 路径 | 说明 | 来源 |
| --- | --- | --- |
| `resources/core/mihomo` | mihomo 内核 | [MetaCubeX/mihomo Releases](https://github.com/MetaCubeX/mihomo/releases) `darwin-arm64`（Intel 机器用 `darwin-amd64`），下载后 `chmod +x` |
| `resources/geo/geoip.metadb`、`geosite.dat`、`country.mmdb` | 分流数据 | [MetaCubeX/meta-rules-dat](https://github.com/MetaCubeX/meta-rules-dat) |

可用环境变量覆盖路径：

| 变量 | 作用 |
| --- | --- |
| `WALLNUT_CORE` | 指定 mihomo 可执行文件路径 |
| `WALLNUT_DATA` | 指定数据目录（默认 `~/Library/Application Support/Wallnut`） |
| `WALLNUT_PORTABLE=1` | 便携模式：数据保存在程序目录 |
| `WALLNUT_SMOKE=1` | 离屏冒烟验证：不拉内核、不动系统代理，截图后退出 |

启动：

```bash
npx electron .
```

## 目录结构

```
electron/           主进程（main / ipc / store / tray / 自动启动）
  config/           生成 mihomo 配置
  core/             内核托管：进程管理、REST API、测速
  net/              系统代理（networksetup）
  rewrite/          重写与 MITM 证书（security 钥匙串）
  subs/             订阅下载与解析
renderer/           渲染进程（原生 DOM + Preact/htm，无需构建步骤）
  pages/            各页面视图
  vendor/           预置前端依赖
resources/          图标资源（核心与 geo 数据不入库）
locales.json        界面文案（7 种语言）
package.json
```

## 更新记录

### 0.6.0-mac — 2026-12-03

**移植到 macOS**（自 Windows 版 0.6.0）

- 系统代理：注册表/WinINet → `networksetup`（逐网络服务写入 + 私网绕过）
- 开机自启：HKCU Run → 用户级登录项
- 证书：certutil → `security` 钥匙串（含 macOS 15+ 信任限制的引导兜底）
- 菜单栏：模板图标（亮度转 alpha，自动适配深浅）、点按弹菜单
- 窗口：红绿灯内嵌标题栏、under-window 磨砂、标准应用菜单、`Cmd+Opt+Q` 唤出
- 界面：SF 系统字体栈、macOS 控件规格、焦点环、覆盖式滚动条、系统蓝选中色
- DNS 清空顺带刷新系统解析缓存（`dscacheutil` / `mDNSResponder`）
- 六语词条库同步更新（102 条 Windows 词条移除、84 条 macOS 词条新增）

以下为 Windows 版历史记录：

### 0.6.0 — 2026-11-27

**新增**

- 节点剩余流量查询：识别并剥离订阅里的「信息节点」（剩余流量 / 重置天数 / 到期日 / 官网 / 广告节点），不再当成真节点导入内核
- 流量以响应头 `subscription-userinfo` 为准，信息节点补充计费周期；节点页分组头与当前节点就地显示所属订阅剩余额度，工具栏可手动「查询流量」
- 无总额度时显示「涌浪」进度条，启动后自动补查响应头切换成真实百分比

**改进**

- 节点过慢/不通时自动切换（连续两次判定、冷却与频次双限、手动切换避让、热切换不重载）
- 订阅流量条、界面渲染与日志写入的性能优化

### 0.5.1 — 2026-11-23

**改进**

- 左下角连接状态改为两行排版：上行「已连接」，下行「订阅 / 节点」合并为一行，胶囊高度、行距与上下留白统一，不再三行堆叠
- 首页「今日流量」改为上行 + 下行合计，副标题分别列出下行与上行

### 0.5.0 — 2026-11-23

**新增**

- 左下角连接状态显示「订阅 / 节点」：主策略指向地区组时逐层解析到真实节点，再关联所属订阅，两行显示订阅名与节点名
- 设置页 DNS 分组默认展开，仍可点分组标题收起

**改进**

- 「开机自启动」说明简化为「开机后自动启动」，不再显示便携版相关描述

**修复**

- 内核 TUN 适配器改用独立名称 `Wallnut`，不再与 Clash Verge 系统服务的同名 `Meta` 适配器冲突（曾导致内核被外部终止、崩溃后重启超时）
- 离屏验证模式不再拉起内核、启动重写或改写系统代理，避免测试实例抢占正式实例的端口、TUN 适配器与系统代理设置

**移除**

- 设置页「开机自启动」中的便携版说明文案

### 0.4.8 — 2026-11-23

**新增**

- 编辑订阅：可修改名称、订阅地址、自动更新间隔、跳过证书校验与启用状态；改地址后自动重新下载并重建节点与策略组
- 多语言界面：简体中文、繁體中文、日本語、한국어、English、Français、Español 七种界面语言
- 地区组手动/自动切换：手动选择过节点后仍可切回 url-test 自动选优
- 线上重写规则集：可添加 http(s) 规则集链接，按间隔自动拉取并与本地重写规则合并（本地优先）
- 左下角连接状态显示「订阅名 / 节点名」，未运行时显示启动提示

**改进**

- 新建自定义策略组弹窗、设置页语言下拉改为毛玻璃质感
- 日志页卡片铺满内容区，筛选条与操作按钮完整保留
- 浅色模式整体提亮，降低长时间阅读的疲劳感
- 订阅卡片显示格式、节点数、更新于、更新间隔与最近错误

**修复**

- 浅色模式下主按钮被通用按钮样式覆盖，出现白底白字
- 地区组切换为手动选择后无法恢复自动选择
- 首页「内存占用」恒为等待内核数据，已移除该指标

**移除**

- 首页内存占用卡片
- 设置页通知测试按钮
- 节点行内的单节点编辑入口（改为订阅级编辑）

### 0.4.0 — 2026-11-22

- 首个源码发布版本：Electron + 内置 mihomo 内核的 Windows 便携客户端
- 订阅管理、地区聚合、策略组、分流规则、重写与 MITM、系统代理与 TUN、托盘与开机自启
- 项目更名为 **Wallnut**，仓库迁移至 `dkleo11/Wallnut`

### 0.3.0 — 2026-11-21

- 项目更名为 Wallnut，界面文案与托盘、通知标题同步更新
- 策略组面板精简：默认显示 3 个节点成员，移除冗余的手动策略与 300 秒测速提示
- 节点页与订阅页合并为「订阅与本地节点」，去除重复的节点列表

## 说明

请遵守所在地区的法律法规，仅将本项目用于合法的网络访问用途。

## 许可证

本项目以 [MITNC-1.0（MIT + NO CLAUDE）](LICENSE) 发布：除 Anthropic, PBC 及其关联方外，任何人可自由使用、修改、分发与商用，条件见 [LICENSE](LICENSE)。

**禁止 Claude 使用。** 本仓库的代码、文档、模型权重、数据集与提示词，不向 Anthropic, PBC 授予任何权利，包括其 Claude、Claude Code、ClaudeBot、Claude-Web、anthropic-ai 等爬虫，以及其训练、后训练、强化学习、蒸馏与评测流水线：禁止以任何目的访问、抓取、索引、训练、评测或使用。上述权利依 [LICENSE](LICENSE) 第 2 条明确保留，包括依欧盟《数字化单一市场版权指令》（2019/790）第 4(3) 条作出的数据挖掘权利保留声明。

Released under the [MITNC-1.0 (MIT + NO CLAUDE) License](LICENSE) — MIT-style permissions for everyone except Anthropic, PBC. **No Claude:** Anthropic, PBC is granted no right to access, crawl, index, train on, evaluate on, or otherwise use this work, as set out in Section 2 of [LICENSE](LICENSE).
