# Workers-TGBot-LinkCleaner

跑在 Cloudflare Workers 上的 Telegram 链接清理机器人，规则数据放在 D1。

## 清理流程

三层依次执行，前一层的结果交给后一层：

1. **站点规则**（`src/core/rules/list/`）：按域名手写，处理结构特殊的站点，可以换域名、改写路径、只保留指定参数。
2. **AdGuard 规则**：定期同步 AdGuard 的 URL Tracking Protection 过滤库，解析出约 2900 条 `removeparam` 规则，按域名和路径匹配后删除追踪参数。
3. **重定向跟随**：对剩下的链接发 HEAD，遇到 3xx 取 `Location` 继续处理，最多 4 层。

单条消息最多处理 10 条链接，超过就整条拒绝，不做部分处理。

## 部署

### 1. 准备

```bash
npm install
npx wrangler login
```

### 2. 建库

```bash
npx wrangler d1 create link-cleaner-db
```

记下返回的 `database_id`，写入项目根目录的 `.env`：

```env
D1_DATABASE_ID=你的_database_id
# 可选，默认 tgbot-link-cleaner
WORKERS_NAME=your-worker-name
```

生成 `wrangler.toml`：

```bash
npm run gen-config
```

### 3. 建表

```bash
npx wrangler d1 execute link-cleaner-db --file=./schema.sql
```

### 4. 设置密钥

```bash
# 必填
npx wrangler secret put TG_BOT_TOKEN

# 建议设置，与 TG_BOT_TOKEN 不同；不设则回退用 TG_BOT_TOKEN
npx wrangler secret put ADMIN_KEY
```

### 5. 部署

```bash
npm run deploy
```

### 6. 注册 webhook

这一步不能跳过，不注册机器人收不到任何消息：

```bash
curl https://your-worker.workers.dev/TGBotCmd/setWebhook \
  -H "X-Admin-Key: <你的 ADMIN_KEY>"
```

它会把你部署地址下的 `/webhook` 注册给 Telegram，同时带上由 `TG_BOT_TOKEN` 派生出的 `secret_token`。之后每个 update 都必须带匹配的 `X-Telegram-Bot-Api-Secret-Token`，否则一律 401。

### 7. 灌初始规则

新库是空的，不灌规则就只有站点规则生效：

```bash
curl -X POST https://your-worker.workers.dev/update-rules \
  -H "X-Admin-Key: <你的 ADMIN_KEY>"
```

之后靠 Cron 自动更新，每 3 天在 UTC 03:00 跑一次。跨月时日期回到 1 号重新计数，所以月初那次可能只隔 1 天。

### 从旧版本升级

webhook 路径已从 `/<TG_BOT_TOKEN>` 改成 `/webhook`，并启用了 secret 头校验。升级后必须重新执行第 6 步，否则旧 webhook 会因为 401 全部失败。

## 群聊里用不了？

Telegram 默认给所有群内机器人开 Privacy Mode，开启时机器人只收得到点名命令、回复它的消息和它自己发出的内容，普通聊天里的链接根本不会推给它。

两种解法：把机器人设为群管理员，或者到 @BotFather 用 `/setprivacy` 关掉 Privacy Mode 后把它移出群再重新拉进来。

## 运行要求

规则更新需要 50–88ms CPU，超过免费版 10ms 的上限。Cron 每次都会触发，持续超限可能被执行终止，建议跑在付费版上：Cron 触发可用 15 分钟 CPU，手动触发的 HTTP 请求默认 30 秒。

单次调用约 19 次子请求，在免费版 50 次以内。此外单次调用最多 6 条并发出站连接，处理 10 条链接时超出的探测会排队。

## 自定义站点规则

在 `src/core/rules/list/` 新建 `.js` 文件，然后在 `src/core/rules/index.js` 里导入并加进 `rules` 数组，否则不会生效。

`src/core/rules/list/` 下的 `_example.*.js` 是各类规则的样例模板，可以直接照抄。五种类型：

| 类型           | 用途                                                  |
| -------------- | ----------------------------------------------------- |
| `host_replace` | 换域名，可配合 `pathReplace` 改写路径                 |
| `param_clean`  | 只留 `keepParams` 里的参数                            |
| `dom_extract`  | 抓中间页 HTML，按 `selector` 的第一个捕获组取真实地址 |
| `get_redirect` | 用 GET 跟随跳转（HEAD 拿不到跳转时用）                |
| `no_op`        | 完全跳过，不发请求也不改参数                          |

`paramMap`、`keepParams` 均不区分大小写。`host_replace` 不写 `keepParams` 时保留全部参数，写成 `[]` 则清空全部参数。

## GitHub Actions

`publish.yml` 监听 `master`，`publish_dev.yml` 监听 `dev`。在仓库 `Settings → Secrets and variables → Actions` 里配：

| 名称                 | 类型     | 说明                  |
| -------------------- | -------- | --------------------- |
| `CF_API_TOKEN`       | Secret   | 需要 Workers 部署权限 |
| `CF_ACCOUNT_ID`      | Secret   | Cloudflare 账户 ID    |
| `TG_BOT_TOKEN`       | Secret   | 生产环境 Bot Token    |
| `TG_BOT_TOKEN_DEV`   | Secret   | dev 环境 Bot Token    |
| `ADMIN_KEY`          | Secret   | 触发规则更新的密钥    |
| `D1_DATABASE_ID`     | Secret   | 生产库 ID             |
| `D1_DATABASE_ID_DEV` | Secret   | dev 库 ID             |
| `WORKERS_NAME`       | Variable | 生产 Worker 名称      |

流水线在部署后会调一次 `/update-rules` 并校验 HTTP 200，失败会中断。

## 开发

```bash
npm test        # 单元测试，不联网
npm run smoke   # 联网冒烟，打真实站点，人工看输出
npm run format  # prettier
```

## 技术栈

Cloudflare Workers + D1，纯 ESM，无框架依赖。

## 致谢

规则数据来自 [AdGuard FiltersRegistry](https://github.com/AdguardTeam/FiltersRegistry) 的 `filter_17_TrackParam/filter.txt`（General tracking parameters list）。

## 协议

项目代码 [MIT License](LICENSE)。集成的 AdGuard 规则库遵循其原始 [GNU GPL v3.0](https://github.com/AdguardTeam/AdguardFilters/blob/master/LICENSE)。
