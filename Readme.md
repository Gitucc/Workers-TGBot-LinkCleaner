# Workers-TGBot-LinkCleaner

跑在 Cloudflare Workers 上的 Telegram 链接清理机器人，规则数据存在 D1。

## 清理流程

链接按三层依次处理：

1. **站点规则**（`src/core/rules/list/`）：按域名手写，处理结构特殊的站点，可以换域名、改写路径、只保留指定参数。
2. **AdGuard 规则**：每 3 天同步一次 AdGuard 的 URL Tracking Protection 过滤库，解析出约 2500 条 `removeparam` 规则，按域名和路径匹配后删掉追踪参数。
3. **重定向跟随**：剩下的链接发一次 HEAD，遇到 3xx 取 `Location` 继续处理，最多处理 4 层链接；`dom_extract` 规则会直接抓页面，单层内最多跟 5 跳 GET。

一条消息最多 10 条链接，超过就整条拒绝。

## 部署

需要 Node.js 22.13 或更高版本（测试使用内置的 `node:sqlite`），CI 使用 Node.js 24。

### 1. 准备

```bash
npm install
npx wrangler login
```

### 2. 建库

```bash
npx wrangler d1 create link-cleaner-db
```

把返回的 `database_id` 写进项目根目录的 `.env`：

```env
D1_DATABASE_ID=你的_database_id
# 可选，默认 tgbot-link-cleaner
WORKERS_NAME=your-worker-name
# 可选，机器人的 @username，不带 @
BOT_NAME=your_bot_username
```

生成 `wrangler.toml`：

```bash
npm run gen-config
```

`wrangler.toml` 是生成物，改配置请改 `wrangler.toml.template` 或 `.env`；直接编辑会在下次 `npm run deploy` 时被覆盖。

### 3. 建表

```bash
npx wrangler d1 execute link-cleaner-db --remote --file=./schema.sql
```

`--remote` 必须加，`d1 execute` 默认连本地 SQLite，不加只写本地库。

### 4. 部署

```bash
npm run deploy
```

### 5. 设置密钥

`TG_BOT_TOKEN` 从 Telegram 的 @BotFather 获取。`ADMIN_KEY` 和 `RULE_UPDATE_KEY` 分别运行一次 `openssl rand -hex 32` 生成，保存好这两把密钥，注册 webhook 和初始化规则时要用。

```bash
# 调 Telegram 用
npx wrangler secret put TG_BOT_TOKEN
# 管理 /TGBotCmd/*
npx wrangler secret put ADMIN_KEY
# 触发 /update-rules
npx wrangler secret put RULE_UPDATE_KEY
```

### 6. 注册 webhook

不注册的话机器人收不到任何消息：

```bash
curl https://your-worker.workers.dev/TGBotCmd/setWebhook \
  -H "X-Admin-Key: <你的 ADMIN_KEY>"
```

注册的地址是 `/webhook`，`secret_token` 由 `TG_BOT_TOKEN` 派生。之后每个 update 都要带匹配的 `X-Telegram-Bot-Api-Secret-Token`，否则返回 401。旧版本用 `/<TG_BOT_TOKEN>` 作入口，升级后重新执行这一步即可。

`BOT_NAME` 填机器人在 BotFather 里的 `@username`（不带 `@`）。不填时 `/help` 和内联提示里显示 `@YourBot`。

### 7. 灌初始规则

新库是空的，不灌规则只有站点规则生效：

```bash
curl -X POST https://your-worker.workers.dev/update-rules \
  -H "X-Admin-Key: <你的 RULE_UPDATE_KEY>"
```

之后每 3 天由 Cron 在 UTC 03:00 更新一次。跨月时日期从 1 号重新计数，月初那次可能只隔 1 天。

## 运行要求

规则更新要 50–88ms CPU，免费版上限是 10ms。Cron 每次都会触发，持续超限会被执行终止，建议用付费版：Cron 触发可用 15 分钟 CPU，手动触发的 HTTP 请求默认 30 秒。

约 2500 条规则的一次更新需要 20 次子请求，包括 1 次抓取、3 次建锁表和加解锁、2 次建表和清空 staging、13 次分批写入、1 次换表。

处理消息的子请求更多：10 条链接 × 最多 4 层，`dom_extract` 和短链的 GET 失败还会重试一次，免费版的 50 次不够用。

同一时刻只允许一次规则更新，撞车时返回 `{"status":"busy"}`（HTTP 200），等下一次即可。

单次调用最多 6 条并发出站连接，处理 10 条链接时超出的探测会排队。整批链接共用 24 秒处理时间，到时汇总已完成的结果并提示失败数量，给 Telegram 回复预留时间。

Worker 默认开 `workers.dev`，`/update-rules`、`/TGBotCmd/*`、`/state` 都公网可达，前两类靠 `X-Admin-Key` 保护。

## 群聊里用不了？

Telegram 默认给群里的机器人开着 Privacy Mode，只推送点名命令、回复它的消息和它自己发的消息，普通聊天里的链接不会推给机器人。

两种解法：把机器人设成群管理员，或者到 @BotFather 用 `/setprivacy` 关掉 Privacy Mode，再把机器人移出群重新拉进来。

## 自定义站点规则

在 `src/core/rules/list/` 新建 `.js` 文件，然后在 `src/core/rules/index.js` 里导入并加进 `rules` 数组，否则不会生效。

部分类型带 `_example.*.js` 模板，可以直接照抄。六种类型：

| 类型            | 用途                                                  |
| --------------- | ----------------------------------------------------- |
| `host_replace`  | 换域名，可配合 `pathReplace` 改写路径                 |
| `param_clean`   | 只留 `keepParams` 里的参数                            |
| `param_extract` | 从 `paramName` 指定的参数里取真实地址                 |
| `dom_extract`   | 抓中间页 HTML，按 `selector` 的第一个捕获组取真实地址 |
| `get_redirect`  | 用 GET 跟随跳转（HEAD 拿不到跳转时用）                |
| `no_op`         | 完全跳过，不发请求也不改参数                          |

`paramMap`、`keepParams` 不区分大小写。`host_replace` 不写 `keepParams` 时保留全部参数，写成 `[]` 则清空全部参数。

## GitHub Actions

`publish.yml` 监听 `master`，`publish_dev.yml` 监听 `dev`。CI 不读 `.env`，线上配置以仓库 `Settings → Secrets and variables → Actions` 里的为准：

| 名称                  | 类型     | 说明                        |
| --------------------- | -------- | --------------------------- |
| `CF_API_TOKEN`        | Secret   | Workers 部署权限            |
| `CF_ACCOUNT_ID`       | Secret   | Cloudflare 账户 ID          |
| `TG_BOT_TOKEN`        | Secret   | 生产环境 Bot Token          |
| `TG_BOT_TOKEN_DEV`    | Secret   | dev 环境 Bot Token          |
| `ADMIN_KEY`           | Secret   | 生产环境 /TGBotCmd/\* 密钥  |
| `ADMIN_KEY_DEV`       | Secret   | dev 环境 /TGBotCmd/\* 密钥  |
| `RULE_UPDATE_KEY`     | Secret   | 生产环境 /update-rules 密钥 |
| `RULE_UPDATE_KEY_DEV` | Secret   | dev 环境 /update-rules 密钥 |
| `D1_DATABASE_ID`      | Secret   | 生产库 ID                   |
| `D1_DATABASE_ID_DEV`  | Secret   | dev 库 ID                   |
| `WORKERS_NAME`        | Variable | 生产 Worker 名称            |
| `BOT_NAME`            | Variable | 生产机器人 @username        |
| `BOT_NAME_DEV`        | Variable | dev 机器人 @username        |

流水线在部署前跑 `npm ci` 和 `npm test`，部署后调用 `/update-rules`。只有返回 HTTP 200 且正文中 `status` 为 `ok` 才算初始化成功。`busy` 和 `skipped` 都会使这一步失败。

## 开发

```bash
npm test        # 单元测试，不联网
npm run smoke   # 联网冒烟，打真实站点，人工看输出
npm run format  # prettier
```

本地跑 Worker 用 `npx wrangler dev`，密钥放 `.dev.vars`（已在 `.gitignore` 里）。

## 技术栈

Cloudflare Workers + D1，纯 ESM，无框架依赖。

## 致谢

规则数据来自 [AdGuard FiltersRegistry](https://github.com/AdguardTeam/FiltersRegistry) 的 `filter_17_TrackParam/filter.txt`（General tracking parameters list）。

## 协议

项目代码 [MIT License](LICENSE)。`src/core/adguard` 依赖的上游过滤库数据按 GPLv3 分发，遵循其原始 [GNU GPL v3.0](https://github.com/AdguardTeam/AdguardFilters/blob/master/LICENSE)。
