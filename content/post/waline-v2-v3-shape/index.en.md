---
title: "HTTP 200 也可能全错：Waline v2 客户端撞上 v3 接口的形状错位"
description: "评论列表空白，阅读量显示 [object Object]，控制台报 Spread syntax requires ...iterable。接口明明返回 200。原因在同一套后端挂了两套路由：/api 包一层 errno，根挂载吐裸 payload；客户端只认后者。四个请求实测，把形状差异钉死。"
date: 2026-12-15T00:00:00+08:00
cover: "/images/00243.b3a10692.webp"
categories:
    - 拆解
tags:
    - Waline
    - API
    - 兼容性
    - 排查
image: ""
keywords:
    - errno
    - v2 v3 响应形状
    - Waline client
    - Spread syntax
    - 裸 payload
pitfalls:
    - "HTTP 200 不代表数据形状对。v3 接口回 200 加 errno:0，v2 客户端照样把列表渲染成空白——状态码只说明请求被处理，不说明对方能读懂。"
    - "同一后端挂两套路由时，路径前缀本身就是版本协议。少一个 /api 前缀，响应形状就变了；别把两个前缀当成同一个接口的两个别名。"
    - "客户端解包函数只判 errno 不取 data，说明它约定的是裸 payload。对接前先看客户端怎么读字段，不要只看服务端文档。"
    - "计数最会掩盖问题：v3 返回 [0]，外面包一层 errno 后 toString() 变成 [object Object]，看起来像样式 bug，其实是接口形状错了。"
    - "接口升级时，客户端版本是被主题钉死的。后端升到 v3 不代表前端也会跟着升，两者之间需要一个明确的形状转换点。"
---

> This site offers a bilingual interface; article text is in Chinese (original).

> 拆解线新篇。上一篇记了域名跨源，这篇换个层面：**请求打通了、状态码是 200、数据却全是错的**。这类问题比网络故障更难发现，因为所有"看起来正常"的指标都正常。

![v3 包装响应与 v2 裸响应的形状差异](/img/waline-v2-v3-shape.svg)

## 现象

评论区能加载，输入框也在，但列表永远是空的——不是「来发评论吧~」那种空，是压根没渲染出任何东西。文章头部的阅读数显示成一个刺眼的字符串：

```
[object Object]
```

打开控制台，报错是：

```
Spread syntax requires ...iterable[Symbol.iterator]
```

这句报错出现在评论列表的渲染代码里。网络面板里，请求全都是 `200 OK`。

三个症状放在一起，第一反应通常是模板坏了或者 CSS 有问题。但 `[object Object]` 这个值很具体：有人把一个普通对象当字符串拼进了 DOM。

## 先看接口实际返回了什么

系统里有两条评论接口路径，都能通。直接 curl 对照：

```bash
# 路径一：/wl-api，映射到后端的 /api/*
curl -s 'https://exia.pvf.cc/wl-api/comment?path=/p/audit-log/&pageSize=10'
# {"errno":0,"data":{"page":1,"totalPages":0,"pageSize":10,"count":0,"data":[]}}

curl -s 'https://exia.pvf.cc/wl-api/comment?type=count&url=/p/audit-log/'
# {"errno":0,"data":[0]}

# 路径二：/wl-v2，映射到后端的根挂载 /*
curl -s 'https://exia.pvf.cc/wl-v2/comment?path=/p/audit-log/&pageSize=10'
# {"page":1,"totalPages":0,"pageSize":10,"count":0,"data":[]}

curl -s 'https://exia.pvf.cc/wl-v2/comment?type=count&url=/p/audit-log/'
# 0
```

同一份数据，四种形状：

| 请求 | 响应 | 顶层结构 |
|---|---|---|
| `/wl-api/comment?path=…` | `{"errno":0,"data":{…}}` | v3 包装 |
| `/wl-api/comment?type=count` | `{"errno":0,"data":[0]}` | v3 包装 |
| `/wl-v2/comment?path=…` | `{"page":1,…, "data":[]}` | 裸对象 |
| `/wl-v2/comment?type=count` | `0` | 裸数字 |

差别只在路径里有没有 `/api`。这就是整套问题的起点。

## 后端为什么有两套形状

自建后端是 `@waline/worker@0.1.0`，内核是 v3。它在启动时把同一套 handler 挂了两次：

```js
addRoutes("/api", false);   // v3：success() 用 context.json({ errno: 0, data })
addRoutes("",     true);    // v2 兼容：run(handler, deprecated=true)
                             // 内部 raw=true，success() 直接 context.json(data)
```

第二个挂载点是为旧客户端留的兼容路径。参数 `deprecated=true` 会让处理链路把响应里的 `errno` 包装层去掉，直接吐业务数据；代价是每次响应会带一个 `deprecation: true` 头，无害。

所以后端不是"有两个接口"，而是"一个实现，两种对外协议"。`/api` 前缀就是协议选择器。

## 客户端怎么读的

主题钉死的客户端版本是 `@waline/client@2.15.8`，本地 `static/waline/waline.js` 里能直接看到解包函数（压缩后）：

```js
if ("object" == typeof e && e.errno) {
  throw new TypeError(`${t} failed with ${e.errno}: ${e.errmsg}`);
}
return e;
```

注意它只做了一件事：**检查有没有 errno，有就当错误抛，没有就原样返回 body**。它不会去拆 `body.data`。

这说明客户端约定的是裸 payload。接下来列表渲染代码直接读字段：

```js
b.value.push(...t.data);
```

如果打的是 v3 形状，这里的 `t` 是 `{errno:0, data:{page:1,…,data:[]}}`，`t.data` 是个普通对象，不是数组——`push(...对象)` 立刻抛 `Spread syntax requires ...iterable`，渲染中断，列表空白。

计数那边的逻辑是：

```js
Array.isArray(e) ? e : [e]   // 再逐项 .toString() 写进 DOM
```

v3 形状 `{"errno":0,"data":[0]}` 不是数组，被包成 `[对象]`，`.toString()` 得到 `[object Object]`。整个阅读数显示异常就是这么来的——不是数字格式化坏了，是拿到的是个对象。

三处症状，一个根因：**v2 客户端的约定是裸数据，喂给了它一个包了 errno 的 v3 响应**。

## 修法：让每个消费者走对应的形状

思路不是改客户端（它是 vendored 依赖，改了升级就丢），也不是改后端（v3 管理后台要用），而是在反代层把两个前缀分开：

- `/wl-api/*` → 回源 `/api/*`，保留 v3 包装，给管理后台 `/ui` 用；
- `/wl-v2/*` → 回源根挂载 `/*`，拿到裸 payload，给站内客户端用。

`functions/wl-v2/[[path]].js` 的关键只有一行——回源路径不带 `/api`：

```js
return proxyWaline(context, {
  // 不带 /api 前缀 = 走 deprecated 的 raw 挂载，响应不包 errno
  path: `/${sub}`,
  prefix: "/wl-v2",
  stripPrefixes: [],
  cacheControl: isCount ? "public, max-age=30" : "no-store",
});
```

`stripPrefixes: []` 也很重要：根挂载没有 `/api` 前缀需要削，Location 回写时只保留 `/wl-v2` 这一层，避免把上游路径重复带进来。

客户端侧 `serverURL` 指向 `/wl-v2`（由模板补成当前域名的绝对地址），管理后台继续指向 `/wl-api`。两套协议各走各的路，互不干扰。

## 验证

四个请求重打一遍，形状全部符合预期，列表正常渲染，阅读数恢复成数字。整个过程里没有任何一个请求返回非 200——**这也是这个坑最阴的地方：所有常规健康指标都不会报警**。

判断这类问题有个更快的办法：不看状态码，看**顶层键**。客户端解包函数怎么读，就要求响应是什么形状。对接之前先在压缩后的客户端代码里搜一下 `errno`、`totalPages` 这些关键词，看它是直接读 body 还是读 `body.data`，比翻接口文档更准。

## 和上一篇的关系

上一篇的故障发生在**传输层**：请求根本没发出去，浏览器在 CORS 阶段拦了。这一篇发生在**数据层**：请求畅通、状态 200，但对方读不懂返回体。

两次的共同点是：表面症状（列表空白、按钮异常）离真实原因都很远。网络面板的绿灯只能证明"请求出去了、回应回来了"，证明不了"两端说的是同一种协议"。

排查时按这个顺序走，能少走很多弯路：

1. 请求有没有到 JS 层？（看状态是不是 `undefined`）
2. 状态码是什么？（200 不等于数据对）
3. 响应的**形状**和客户端的读取方式对得上吗？
4. 渲染代码拿到这个形状会怎么表现？

第四步往往能直接解释那些看起来像样式问题的症状——比如一个孤零零的 `[object Object]`。

- 上一篇：[评论区只剩「刷新」：一次跨源 CORS 故障的完整复盘](/p/comment-cors-cross-origin/)
- 下一篇：[反馈按钮点不开：从一个 mailto 链接到站内表单的落地](/p/feedback-form-mailto/)
- 起点：[开站 4 天复盘：34 篇文章是怎么堆出来的](/p/four-days-review/) · [月度折腾小结](/p/month-review-2026-12/)
- 友链：[友情链接](/links/)
