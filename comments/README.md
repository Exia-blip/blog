# Waline 评论服务（Cloudflare Workers + D1）

服务端基于官方模板 [walinejs/cloudflare-starter](https://github.com/walinejs/cloudflare-starter)，运行时是 `@waline/worker`（Hono + D1）。

| 项 | 值 |
| --- | --- |
| Worker | `exia-waline` |
| 服务地址 | <https://exia-waline.meitu.workers.dev> |
| 管理后台 | <https://exia-waline.meitu.workers.dev/ui/> |
| D1 数据库 | `exia-waline`，ID `8ed245f5-a4d2-4dd6-9aa9-005652178646`（APAC） |
| 绑定名 | `DB`（_worker 代码硬编码读 `env.DB`，不能改） |
| 密钥 | `JWT_TOKEN`，只存在于 Cloudflare Worker Secrets，**不在仓库里** |

## 首次部署 / 重建

```sh
cd comments
npm ci

# D1 已存在则跳过；重建时执行，并把返回的 database_id 填回 wrangler.toml
npx wrangler d1 create exia-waline --location apac

# 生成签名密钥（至少 32 字符），通过 stdin 写入 Secret
openssl rand -hex 32 | npx wrangler secret put JWT_TOKEN

# 建表，再部署
npx wrangler d1 migrations apply DB --remote
npx wrangler deploy
```

部署后打开 `/ui/` 注册第一个账号，它会自动成为管理员。之后再分享服务地址。

## 升级

```sh
cd comments
npm install @waline/worker@latest
# 若上游新增了 migration，把新 SQL 复制到 migrations/ 后执行：
npx wrangler d1 migrations apply DB --remote
npx wrangler deploy
```

**升级时必须保留原来的 `JWT_TOKEN`**，换了会导致所有已登录用户失效。

## 客户端

前端配置在 `../config/_default/params.toml` 的 `[params.comments.waline]`；客户端资源在 `../static/waline/`，由站点 `layouts/_partials/comments/provider/waline.html` 引用，全本地、零外部请求。改 `serverURL` 时两处都不用动，只改 TOML 里的值。

## 安全

- `JWT_TOKEN` 不要提交、不要写进 `wrangler.toml`、不要放进 `.dev.vars` 的生产值
- Worker 在启动时检查该 Secret，缺失或短于 32 字符会直接返回 503
- 评论管理后台走同一套 JWT，别把 `/ui/` 地址公开传播
