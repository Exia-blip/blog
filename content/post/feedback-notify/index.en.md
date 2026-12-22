---
title: "反馈进后台没人看：给站内表单接一条即时通知链路"
description: "站内反馈能提交、能落库，但如果站长必须主动去后台翻才算读到，这条链路就是半截的。这次给反馈加一条第三方即时通知：前端 fire-and-forget，服务端拿密钥推微信/飞书/钉钉。密钥全程不进浏览器，通知失败也不影响反馈落库。一次讲清楚旁路调用、密钥隔离、多渠道适配和优雅降级这四个点。"
date: 2026-12-17T00:30:00+08:00
cover: "/images/00057.63eaa41f.webp"
categories:
    - 拆解
tags:
    - 通知
    - Cloudflare Pages
    - 安全
    - 架构
image: ""
keywords:
    - 反馈通知
    - Server酱
    - fire-and-forget
    - 环境变量密钥
    - 旁路调用
pitfalls:
    - "反馈能落库不等于有人看到。『写进后台』和『通知到人』是两条独立的链路，前者成功不代表闭环——站长不会 24 小时盯着后台，得让消息主动找人。"
    - "第三方密钥绝不能出现在前端。浏览器里 fetch 的 URL、body、甚至注释里的 key，都会被打包进产物、被任何访问者看到。正确做法是前端只发内容，服务端从环境变量取密钥，浏览器全程不接触。"
    - "通知必须是旁路：主链路（反馈落库）成功后才发通知，且不 await 通知结果、不根据通知成败改用户提示。否则第三方一抖动，用户就会看到『提交失败』，而反馈其实早就写进去了。"
    - "fire-and-forget 的 fetch 要自己 .catch(()=>{}) 兜住。网络层 reject 是未处理的 Promise，控制台会报红字；用户提示已经给了，不能让一条失败的通知在控制台留下噪音。"
    - "开放的通知转发接口要防滥用：只接受同源 POST（校验 Origin）、body 设长度上限、上游错误只回状态码不回详情。否则任何人都能拿你的域名当免费推送代理刷屏。"
    - "凭证用 env 注入后，改了环境变量必须重新部署才生效——构建时读取的配置不会热更新。未配置时要静默降级返回 notified:false，而不是报错，这样『只开反馈不开通知』也能正常用。"
---

> This site offers a bilingual interface; article text is in Chinese (original).

> 拆解线新篇。前三篇写请求链路的坑（跨源、接口形状、协议分发），这篇换个角度：**功能都通了，但闭环没合上**——反馈能落库，可没人会一直盯着后台。补一条即时通知链路，把「等人来看」变成「消息找人」。

![直连第三方与服务端中转的通知链路对比](/img/feedback-notify-v2.svg)

## 现象：反馈进去了，但没人看见

站内反馈表单做好之后，链路是通的：读者填表 → `POST /wl-v2/comment` → 正文落进 Waline 后台的 `/feedback` 聚合页。技术上没毛病。

但有个现实问题：**站长不会一直开着后台**。一条反馈躺在后台，可能几天后才被发现——而读者可能正在等回复。

写入成功 ≠ 闭环完成。差的那一环是：让消息**主动找到人**，而不是等人去找消息。

## 设计：补一条旁路通知链路

目标很明确，约束也不少：

1. 反馈主体（落库）已经稳定，不能被通知拖累——第三方挂了不能影响用户提交。
2. 密钥不能出现在前端——浏览器里的一切都是公开的。
3. 国内网络要能到达——排除被墙的服务。
4. 配置要灵活——站长用微信就用微信，用飞书就用飞书，别写死。

拆出来的结构是这样：

```
读者提交反馈
    │
    ├─► 主链路：POST /wl-v2/comment → Waline 后台 /feedback（落库）
    │
    └─► 旁路：POST /feedback-notify → Pages Function → 第三方推送
                                          ↑
                                     从 env 取密钥
```

关键是**分叉**：主链路负责"反馈存下来"，旁路负责"让人知道"。两条各自独立，任何一条失败都不拖垮另一条。

## 实现一：前端 fire-and-forget

提交成功的分支里,加一段通知调用。注意三个细节——**不 await、自己 catch、不改提示**:

```js
setStatus('已收到，谢谢反馈！', 'ok');
// 通知失败不能影响反馈已落库这个事实
try {
  fetch('/feedback-notify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ nick, mail, content, source: page })
  }).catch(function () {});   // 吞掉网络错误
} catch (ignored) {}
form.reset();
```

- **不 await**：调用发出去就不管了，用户立刻看到"已收到"，不等第三方响应。
- **`.catch(()=>{})`**：`fetch` 的网络层 reject 是未处理的 Promise，会在控制台报错。主动兜住，用户无感。
- **不改提示**：通知成功失败都不碰 `setStatus`——用户只关心反馈有没有提交成功。

## 实现二：后端 Function 拿密钥

密钥不能出现在浏览器——前端的 URL、body、注释、编译产物，访问者全能看见。所以放服务端环境变量，浏览器只发内容：

```js
const channel = (conf(env, "NOTIFY_CHANNEL") || "serverchan").toLowerCase();
const key = conf(env, "NOTIFY_KEY");
const target = conf(env, "NOTIFY_TARGET");
```

一个 Function 做通用适配器，`NOTIFY_CHANNEL` 选渠道，内置六种：

| 渠道 | 端点 | 凭据 |
|---|---|---|
| Server酱³ | `sctapi.ftqq.com/<key>.send` | SendKey |
| PushPlus | `www.pushplus.plus/send` | token |
| 飞书群 | `open.feishu.cn/.../hook/<key>` | webhook |
| 钉钉群 | `oapi.dingtalk.com/robot/send` | access_token |
| Telegram | `api.telegram.org/bot<key>/sendMessage` | token + chat_id |
| 自定义 | 任意 URL | POST JSON |

每种渠道的 payload 形状都不一样——Server酱是 form（`title`+`desp`），PushPlus 是 JSON（`token`+`title`+`content`），飞书套 `msg_type`，钉钉套 `msgtype`。`buildOutbound()` 负责把统一消息翻译成各家格式，业务代码不感知差异。

## 实现三：别让通知接口变成开放代理

这个接口公网可达，如果不设防，任何人都能拿你的域名当免费推送器刷屏。三道闸：

```js
if (!sameOrigin(request)) return json({ notified: false, error: "cross-origin" }, 403);
// body 上限 4 KB，超限直接拒
if (!raw || raw.length > MAX_BODY) return json({ notified: false, error: "bad-body" }, 400);
// 上游失败吞掉详情，只回状态码
return json({ notified: false, channel, upstream: res.status });
```

- **同源校验**：带 `Origin` 且跨源的，一律 403。缺 `Origin` 的 curl 请求放行（方便调试）。
- **长度上限**：body 4 KB 封顶，防止超大 payload  abuse。
- **错误脱敏**：第三方失败只回 HTTP 状态码，不回响应体——响应体里可能带密钥片段或签名。

再加 8 秒超时（`AbortSignal.timeout(8000)`），第三方卡死也不会长期占着连接。

## 降级：不配凭证也能用

一个容易漏掉的状态：**站长只想开反馈，暂时不想配通知**。这时候 Function 不该报错，也不该让用户提交失败：

```js
const outbound = buildOutbound(channel, key, target, title, body);
if (!outbound) {
  return json({ notified: false, reason: "not-configured", channel });
}
```

返回 200 + `notified:false`，静默降级。反馈照常落库，只是没有推送。等站长在 CF Pages 后台填了 `NOTIFY_KEY` 重新部署，通知自动开启。

## 验证

逻辑层用 fetch stub 测了 23 项：六渠道 payload 形状、无凭证降级、缺 chat_id、非法渠道、跨源拦截、坏 JSON、上游 502 吞掉——全绿。

线上层用真实浏览器跑端到端：

```
NOTIFY_CALLS: POST /feedback-notify  { nick, mail, content, source }  ✓
COMMENT_CALLS: GET×2 + POST /wl-v2/comment                          ✓
STATUS: 已收到，谢谢反馈！                                            ✓
CONSOLE_ERRORS: none                                                ✓
```

通知请求确实发出、payload 正确，评论主链路三个请求无回归，控制台干净。路由层：无凭证 200 降级、跨源 403、GET 405，全部符合预期。

## 一句话

反馈的终点不是"写进数据库"，是"被人看到"。加通知时守住四条：**密钥在服务端、通知走旁路、接口设防、缺配置能降级**——功能上线不会拖垮主链路。

- 上一篇：[反馈按钮点不开：从一个 mailto 链接到站内表单的落地](/p/feedback-form-mailto/)
- 下一篇：[修完一个 404 不算完：按三条指纹全站复扫，又揪出 4 处同源遗漏](/p/same-fingerprint-sweep/)
- 起点：[开站 4 天复盘：34 篇文章是怎么堆出来的](/p/four-days-review/) · [月度折腾小结](/p/month-review-2026-12/)
- 友链：[友情链接](/links/)
