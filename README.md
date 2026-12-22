# 千问代金券余额（dsh-qwen-voucher）

一个 DeepSeek Harness（DSH）插件：在对话输入框下方实时显示千问（qianwenai）代金券的可用余额。

## 功能

- 后台每 60 秒调用官方 `qianwen` CLI（`benefit coupon --status active --type voucher --all --format json`）读取当前账户的代金券余额。
- 输入框下方的余额条：折叠时显示合计余额、券张数和最近更新时间；点击「详情」展开每张券的面额、余额、券号与有效期；点刷新图标立即查询。
- 页面每 10 秒同步一次宿主快照。
- 多张代金券自动精确合计（十进制字符串加法，无浮点误差）。
- 数据只经由本机 CLI 获取并显示在本机页面；插件不保存凭据，也不向其它服务上传数据。

## 安装

- 从 DSH 插件市场安装；或在 DSH 中执行：

  ```
  dsh plugin add github:Bright-1n/dsh-qwen-voucher
  ```

- 依赖官方千问 CLI（需要已安装并登录）：`npm i -g @qianwenai/qianwen-cli`（或按官方文档安装）。

## 首次使用

在本机终端完成千问 CLI 登录：

```
qianwen auth login
```

（CLI 自己的提示写作 `qianwen login`。）按提示在浏览器中完成授权。插件只调用本机已登录的 CLI，不直接读取也不保存你的任何凭据。

## 配置

- `refreshIntervalSeconds`：后台刷新间隔，默认 60，范围 20–3600。
- `couponStatus`：查询的券状态，默认 `active`。
- `couponType`：查询的券类型，默认 `voucher`。
- `nodePath`：自定义 Node 可执行文件路径（默认使用 DSH 自带的 Node）。
- `cliPath`：自定义 CLI 脚本路径（默认按插件依赖、全局安装目录、`PATH`、工作区目录自动查找）。

## 隐私

- 插件不发起任何外部请求，数据只经由本机 CLI 取得并显示在本机 DSH 页面。
- 展开详情中的券号来自 CLI 的返回结果；不想显示时保持折叠即可。
- 停用插件即停止后台查询。

## 开发

- 宿主：`index.js`（注册 `/qwen-voucher/state` 与 `/qwen-voucher/refresh`）
- 客户端：`client.js`（输入框下方 `conversation.composer.dock` 槽位）
- 清单：`package.json` 中的 `dsh.bundle` + `cordis.patch.yml`

依赖：DSH `^0.3.0-rc.2`、Node.js ≥ 20、本机已登录的官方千问 CLI（`@qianwenai/qianwen-cli`）。

## English

A DeepSeek Harness (DSH) plugin that shows the available balance of your Qwen vouchers below the composer. Every 60 seconds it runs the official `qianwen` CLI, sums active vouchers, and lets you expand each voucher's face value, remaining balance, coupon number and expiry. No credentials are stored by the plugin and nothing is sent to other services.

Install from the DSH plugin market, or run `dsh plugin add github:Bright-1n/dsh-qwen-voucher`. On first use, log in once in a terminal with `qianwen auth login`.
