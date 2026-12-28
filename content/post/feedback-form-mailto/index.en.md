---
title: "反馈按钮点不开：从一个 mailto 链接到站内表单的落地"
description: "给评论区加个反馈按钮，第一版用 mailto 链接，在预览面板里点了没反应。这不是按钮坏了——邮件协议需要一个本机注册的处理器，而内嵌浏览器通常没有。改成站内模态框表单，提交走同源接口，反馈落到 Waline 后台同一个页面下。全程没有新增一个后端服务。"
date: 2026-12-16T00:00:00+08:00
cover: "/images/00247.82ea3f60.webp"
categories:
    - 拆解
tags:
    - Waline
    - 前端
    - 表单
    - 排查
image: ""
keywords:
    - mailto
    - 站内反馈表单
    - 同源请求
    - Waline comment
    - 内嵌浏览器
pitfalls:
    - "mailto: 不是网页内的导航，它把请求交给操作系统注册的邮件客户端。没有注册处理器、或在预览面板/内嵌浏览器/WebView 里，点击不会有任何反应——这类『点不开』不是 JS 错误，控制台常常一片干净。"
    - "判断按钮是否真坏，要看它是 `<a>` 还是 `<button>`、href 是什么协议。href=mailto: 的『无反应』和 button 的『未绑定事件』是两种完全不同的故障，排查路径不一样。"
    - "站内表单不需要新后端：站点已经有 Waline 评论接口，POST /comment 带上 nick/mail/comment/url 就能写入。把反馈的 url 固定成一个不存在的路径（如 /feedback），反馈就在后台聚合成一个独立『页面』，不污染任何文章。"
    - "提交接口必须同源。本站的 /wl-v2 是 Pages Functions 反代，浏览器只跟本站说话，CF 边缘出网回源，既绕开 workers.dev 的国内 DNS 污染，也避开 CORS。"
    - "后端返回的评论内容是 Markdown。用户填的反馈要先把 & < > 转义再拼进正文，否则读者输入的内容会被当成 HTML/Markdown 执行。"
    - "PJAX 站点切页会重跑注入脚本：按钮和弹层都要先删旧节点再插；document 上的 Esc 监听要用全局标记防重复绑定，否则切几页后一次 Esc 触发一串处理器。"
---

> This site offers a bilingual interface; article text is in Chinese (original).

> 拆解线新篇。前两篇写了域名跨源、接口形状错位，那两次都是「请求发出去了但结果不对」。这次反过来：**按钮点了根本没请求发出去**，问题出在浏览器之外。

![mailto 与站内表单的提交链路对比](/img/feedback-form-mailto-v2.svg)

## 现象

评论区加了个「反馈」按钮，DESKTOP 三档截图都在，DOM 里也查得到，样式正常。但在预览面板里点它——没反应。不报错，不跳转，不弹窗，控制台一行红字都没有。

第一反应是事件没绑上。但按钮明明是个链接：

```html
<a href="mailto:me@example.com?subject=...&body=...">反馈</a>
```

问题就在这里。

## 根因：mailto 不归网页管

`mailto:` 不是网页内的导航目标，它是一个**外部协议**。点击之后浏览器做的第一件事，是把这个 URL 交给操作系统：查谁注册了 `mailto:` 处理器，然后把邮件草稿丢给那个程序。

网页本身不管发信，也拿不到"发送成功"的回执。所以链路是断在浏览器之外的：

- **桌面浏览器 + 装了 Outlook / Mail / Foxmail**：能唤起，看起来正常。
- **预览面板 / 内嵌浏览器 / WebView / 没注册邮件客户端的机器**：没有处理器，点击后什么都不会发生。
- **基于 Chromium 的无头环境**：同样无处理器，静默失败。

这就是"点不开"的全部真相。按钮没坏，JS 没报错——它根本不需要 JS，它只是把一个浏览器接不住的协议甩给了系统。

判断方法很直接：看元素的标签和 `href`。`<a href="mailto:...">` 的"无反应"是协议分发问题；`<button>` 点了没反应才是事件绑定问题。两者的排查路径完全不同，别混着查。

## 改法：站内表单，提交走已有接口

结论是要做站内表单。但"站内表单"不等于"要写一个新后端"——站点已经有 Waline 评论接口，它能写数据，就够了。

关键设计有三点。

**一、固定一个聚合路径。** Waline 的评论是按 `url` 字段分组的。表单提交时把 `url` 固定成 `/feedback`（一个站点上并不存在的路径），反馈就会在后台聚合成一个独立的"页面"，不会混进任何文章的评论区。正文里再带上真实的来源页和标题：

```js
var text = '【站点反馈】\n来源页面：' + escapeHtml(page)
  + '\n标题：' + escapeHtml(document.title) + '\n\n' + escapeHtml(content);
```

后台看到一条反馈，点开就知道是从哪篇文章来的。

**二、复用同源反代。** 提交打的是 `POST /wl-v2/comment`，和评论区用的是同一套 Pages Functions 反代。浏览器只跟本站说话，CF 边缘出网回源到 Waline Worker。这一层不是为了省事——它同时解决了两件事：`workers.dev` 域名在境内的 DNS 污染碰不到浏览器，跨源请求的 CORS 也不存在。

**三、转义用户输入。** 后端返回的评论内容是 Markdown 渲染后的 HTML。如果用户反馈里写了 `<script>` 或 Markdown 语法，直接拼进正文就会被当代码执行。所以拼装前先转义：

```js
var escapeHtml = function (s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
};
```

## 弹层那些容易被忽略的细节

表单本身不复杂，真正费事的是 PJAX。

站点切页不刷新整个文档，注入脚本每次都会重跑。如果只管插入不管清理，切三页就有三个按钮、三个弹层，按一次 Esc 触发三个关闭处理器。所以注入前先删旧节点：

```js
var oldBtn = document.getElementById('comment-feedback-btn');
if (oldBtn) oldBtn.parentNode.removeChild(oldBtn);
var oldModal = document.getElementById('site-feedback-modal');
if (oldModal) oldModal.parentNode.removeChild(oldModal);
```

Esc 监听挂在 `document` 上，没法跟着弹层一起删，用一次性标记防重复：

```js
if (!window.__cfEscBound) {
  window.__cfEscBound = true;
  document.addEventListener('keydown', function (e) { /* ... */ });
}
```

还有几处体验细节：提交时禁用按钮并显示"提交中…"，避免连点；成功后延迟 1.2 秒自动关闭弹层；Waline 的限流提示 `Comment too fast!` 换成人话"提交太频繁，稍等几秒再试"。

## 验证

端到端实测一次完整链路：

| 步骤 | 结果 |
|---|---|
| 点反馈按钮 | 弹层打开，三个字段齐全 |
| 空字段提交 | 拦截，提示"请填完所有必填项" |
| 填表提交 | 提示"已收到，谢谢反馈！" |
| 查后台 `/feedback` | 记录可见，来源页与标题都在 |

桌面、暗色、移动端三档截图零溢出、零控制台错误；全站 197 页在 1440 / 390 两档零溢出；评论区三个请求全 200，无回归。

## 收尾

这个按钮前后改了两版：第一版是 mailto，看起来最省事，实际把"反馈"这件事的成败交给了读者机器上装没装邮件客户端；第二版是站内表单，代码多了一百多行，但提交链路完全在自己手里。

判断标准其实很简单：**一个功能如果离开用户的本机环境就无法工作，那它就还没真正做完。**

- 上一篇：[HTTP 200 也可能全错：Waline v2 客户端撞上 v3 接口的形状错位](/p/waline-v2-v3-shape/)
- 下一篇：[反馈进后台没人看：给站内表单接一条即时通知链路](/p/feedback-notify/)
- 起点：[开站 4 天复盘：34 篇文章是怎么堆出来的](/p/four-days-review/) · [月度折腾小结](/p/month-review-2026-12/)
- 友链：[友情链接](/links/)
