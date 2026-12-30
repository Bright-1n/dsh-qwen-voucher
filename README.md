# 千问代金券余额（dsh-qwen-voucher）

一个 DeepSeek Harness（DSH）插件：在对话输入框下方实时显示千问（qianwenai）代金券的可用余额。

## 功能

- 后台每 60 秒调用官方 `qianwen` CLI（`benefit coupon --status active --type voucher --all --format json`）读取当前账户的代金券余额。
- 自动续期：检测到千问登录过期或令牌失效时，自动调用 CLI 的设备授权流程并打开浏览器授权页；到期前无法提前续期的令牌会在过期后自动处理，无需手动运行登录命令。
- 输入框下方的余额条：折叠时显示合计余额、券张数和最近更新时间；点击「详情」展开每张券的面额、余额、券号与有效期；点刷新图标立即查询。
- 页面每 10 秒同步一次宿主快照。
- 多张代金券自动精确合计（十进制字符串加法，无浮点误差）。
- 数据只经由本机 CLI 获取并显示在本机页面；插件不保存凭据，也不向其它服务上传数据。

## 注意事项

- **先准备官方 CLI**：插件不会自动安装千问 CLI。请先安装 `@qianwenai/qianwen-cli`（≥ 1.14.0），并完成一次 `qianwen auth login`；否则余额条会显示未找到 CLI 或未登录。
- **自动续期需要人工确认**：登录过期时，插件会调用 CLI 的设备授权流程并打开默认浏览器，请在授权页完成确认。浏览器没有弹出、使用远程或无头环境、或授权失败时，请在终端执行 `qianwen auth login`，完成后点余额条的刷新按钮。
- **默认只统计有效代金券**：后台默认每 60 秒查询 `status=active`、`type=voucher` 的券，不包含非 active 状态或其它优惠券类型；修改配置后才会使用其它筛选条件。页面每 10 秒同步一次宿主快照。
- **余额仅供参考**：数值来自本机 CLI 的返回结果，受登录状态、网络、CLI 版本和缓存影响，可能有延迟；最终额度与抵扣结果以阿里云费用中心账单为准。
- **凭据与隐私**：授权令牌由官方 CLI 管理，插件自身不保存账号密码或令牌。展开详情会显示券号，共用屏幕时请留意。

## 安装

- 从 DSH 插件市场安装；或在 DSH 中执行：

  ```
  dsh plugin add github:Bright-1n/dsh-qwen-voucher
  ```

- 需要本机可以运行 DSH 自带的 Node.js（≥ 20）。
- 还需要安装并登录官方千问 CLI（≥ 1.14.0，`benefit coupon` 命令的最低版本）：

  ```
  npm i -g @qianwenai/qianwen-cli
  ```

  请使用你自己的千问账号完成下一步登录；插件本身不含任何账号或额度数据。

## 首次使用

1. 安装官方千问 CLI（见上）。
2. 在本机终端完成登录：

```
qianwen auth login
```

（CLI 自己的提示写作 `qianwen login`。）按提示在浏览器中完成授权。也可以跳过这一步：插件首次查询发现未登录时会自动打开浏览器请求授权。插件只调用本机 CLI，不直接读取也不保存你的任何凭据。

## 常见问题

- 显示“未找到本机的千问 CLI”：先执行 `npm i -g @qianwenai/qianwen-cli`，确认 `qianwen --version` 可用后点刷新。
- 显示“千问登录已过期或尚未授权”：插件会自动尝试续期并打开浏览器，完成授权后自动重试；也可以点刷新立即重试。若浏览器没有弹出，请在终端执行 `qianwen auth login`。
- 提示命令不存在或选项无效：CLI 版本过旧，执行 `npm i -g @qianwenai/qianwen-cli@latest` 升级。
- CLI 不在默认位置：在插件配置里填 `cliPath`（指向 `.../@qianwenai/qianwen-cli/dist/bin/qianwen.js`），或设置环境变量 `QWEN_VOUCHER_CLI`。
- 装好后默认每 60 秒自动刷新；在插件配置里可改 `refreshIntervalSeconds`（20–3600）。

## 配置

- `refreshIntervalSeconds`：后台刷新间隔，默认 60，范围 20–3600。
- `couponStatus`：查询的券状态，默认 `active`。
- `couponType`：查询的券类型，默认 `voucher`。
- `nodePath`：自定义 Node 可执行文件路径（默认使用 DSH 自带的 Node）。
- `cliPath`：自定义 CLI 脚本路径（默认按插件依赖、全局安装目录、`PATH`、工作区目录自动查找；自动识别 npm 全局及 pnpm 全局安装，包括 pnpm 11 的版本目录布局）。
- `autoRenew`：自动续期开关，默认 `true`。登录过期时自动启动浏览器授权；自动续期失败后等待 5 分钟再重试，手动刷新会立即重试。

## 隐私

- 插件自身不直接发起外部 HTTP 请求；查询余额与续期授权都由本机 `qianwen` CLI 完成，续期时会打开千问官方授权页。数据只显示在本机 DSH 页面。
- 展开详情中的券号来自 CLI 的返回结果；不想显示时保持折叠即可。
- 停用插件即停止后台查询。

## 开发

- 宿主：`index.js`（注册 `/qwen-voucher/state` 与 `/qwen-voucher/refresh`）
- 客户端：`client.js`（输入框下方 `conversation.composer.dock` 槽位）
- 清单：`package.json` 中的 `dsh.bundle` + `cordis.patch.yml`

依赖：DSH `^0.4.0-rc.2`、Node.js ≥ 20、本机已登录的官方千问 CLI（`@qianwenai/qianwen-cli`）。

## English

A DeepSeek Harness (DSH) plugin that shows the available balance of your Qwen vouchers below the composer. Every 60 seconds it runs the official `qianwen` CLI, sums active vouchers, and lets you expand each voucher's face value, remaining balance, coupon number and expiry. When the CLI authorization expires or is missing, the plugin automatically starts the CLI device-authorization flow and opens the browser page; it retries after authorization without a manual login command. No credentials are stored by the plugin and nothing is sent to other services.

Important notes:

- Install and sign in to the official CLI first: `npm i -g @qianwenai/qianwen-cli`, then `qianwen auth login`. The plugin does not install the CLI and contains no account data.
- Automatic renewal opens the CLI device-authorization page in your default browser and needs you to approve it there. If no browser opens, you use a remote or headless environment, or authorization fails, run `qianwen auth login` in a terminal and press the refresh button afterwards.
- By default only vouchers matching `status=active` and `type=voucher` are queried; inactive vouchers and other coupon types are excluded unless you change the configuration. The page syncs the host snapshot every 10 seconds.
- Amounts come from the local CLI and can lag because of sign-in state, network, CLI version, or caching. Treat Alibaba Cloud Billing Center as the authoritative source for balances and deductions.
- Authorization tokens are managed by the official CLI; the plugin stores no passwords or tokens. Expanded details show coupon numbers, so be mindful on shared screens.

Requirements: DSH `^0.4.0-rc.2` with its bundled Node.js (≥ 20), plus the official Qianwen CLI (≥ 1.14.0). The plugin detects CLI installs from npm and pnpm global prefixes (including pnpm 11 layouts) automatically:

```
npm i -g @qianwenai/qianwen-cli
qianwen auth login
```

Install from the DSH plugin market, or run `dsh plugin add github:Bright-1n/dsh-qwen-voucher`. Use your own Qianwen account for the login; the plugin itself contains no account data. If the CLI is not on a default path, set `cliPath` in the plugin config or the `QWEN_VOUCHER_CLI` environment variable.
