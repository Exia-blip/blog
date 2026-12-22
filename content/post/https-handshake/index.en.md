---
title: "一次 HTTPS 握手拆开看：TLS 1.3 到底发了几个包"
description: "用真实连接数据拆开 TLS 1.3 握手：1-RTT 的四个时刻、证书在哪一包，以及和 TLS 1.2 的差别。"
date: 2026-12-03T21:00:00+08:00
cover: "/images/00243.b3a10692.webp"
lastmod: 2026-12-11T00:45:00+08:00
categories:
    - 拆解
tags:
    - TLS
    - HTTPS
image: ""
keywords:
    - TLS
    - HTTPS
    - 网络
pitfalls:
    - "TLS 1.3 里除 ServerHello 之外的握手消息都已加密，Wireshark 里看不到 Certificate 内容，只能看到加密后的 Handshake Record。别拿 TLS 1.2 的过滤思路去找明文证书。"
    - "《TLS 1.3 是 1-RTT》说的是应用数据可以开始发送的时刻，不是连接生命周期只有两个包。客户端 Finished 常常和应用数据合并进同一个 TCP 段，按包数数会数出 3 个甚至更多。"
    - "本机挂了 HTTP 代理时，curl 的 %{time_appconnect} 测的是到代理的 TLS 握手，不是到目标站点的。测真实链路要加 --noproxy '*'。"
    - "0-RTT 不是免费加速：early data 没有前向保密且可重放，只有幂等请求才该走这条路。"
---

> This site offers a bilingual interface; article text is in Chinese (original).

地址栏那把锁之前到底发生了什么？这篇把一次真实连接拆到包这一层。

![TLS 1.3 握手时序](/img/tls13-handshake.svg)

## 先看真实数据

```bash
curl -sS -o /dev/null \
  -w 'http=%{http_code} ssl_verify=%{ssl_verify_result} ' \
  -w 'appconnect=%{time_appconnect}s total=%{time_total}s\n' \
  https://blog-err.pages.dev/
# http=200 ssl_verify=0 appconnect=0.143448s total=0.236972s

openssl s_client \
  -connect blog-err.pages.dev:443 \
  -servername blog-err.pages.dev -tls1_3 \
  </dev/null 2>/dev/null | grep -m1 -E 'Protocol|Cipher'
# New, TLSv1.3, Cipher is TLS_AES_256_GCM_SHA384
```

`ssl_verify=0` 是证书链验证通过；`appconnect` 143ms 是从发起连接到 TLS 握手完成的时间。后面 94ms 才是真正取页面。

## 1-RTT 的四个时刻

| 步骤 | 方向 | 内容 | 是否加密 |
|---|---|---|---|
| ① ClientHello | C → S | SNI、ALPN、supported_versions、key_share | 明文 |
| ② ServerHello | S → C | 选定版本、密钥共享 | 明文 |
| ② EncryptedExtensions … Finished | S → C | 扩展、证书、签名、完整性校验 | 已加密 |
| ③ Finished + HTTP GET | C → S | 客户端校验完成，可带应用数据 | 已加密 |
| ④ HTTP 200 | S → C | 应用数据 | 已加密 |

关键变化在 ①：`key_share` 随第一个包就发出去了。TLS 1.2 要等 ServerHello 之后才做密钥交换，所以多一个往返。TLS 1.3 把密钥协商和版本协商合并，服务端一次性把剩余握手消息发完（图中 ② 是一个 flight），客户端收到后立刻就能发应用数据。

所以「发了几个包」和「几个 RTT」是两个问题：

- 按 TLS 消息算：ClientHello + 服务端 flight + 客户端 Finished，三个逻辑步骤。
- 按往返算：**1-RTT** —— 客户端发完第一个包之后，经历一次往返就能发应用数据。
- 按 TCP 段算：客户端 Finished 通常和第一个 HTTP 请求合并，服务端的应用数据又可能和握手 flight 分开，实际抓包常见 3～4 个段。

## 和 TLS 1.2 对照

TLS 1.2 的完整握手是 ClientHello → ServerHello → Certificate → ServerKeyExchange → ServerHelloDone → ClientKeyExchange → ChangeCipherSpec → Finished → ChangeCipherSpec → Finished，两轮往返之后才能发应用数据。TLS 1.3 砍掉了 ChangeCipherSpec，把证书验证和密钥确认合并，少一个 RTT。在 143ms 的链路这意味着省下约 70ms。

## 会话恢复和 0-RTT

第二次访问同一个站点，客户端在 ClientHello 里带上上次会话的 PSK，服务端不再发证书：

- **PSK 恢复**：仍然是 1-RTT，但省掉证书链传输和验证，服务端 flight 小得多。
- **0-RTT（early data）**：客户端在第一个包里就带上应用数据。代价是这些数据没有前向保密、而且能被重放——返回 `Retry` 或 4xx 时请求可能已经被处理过一次。只适合幂等请求（GET、HEAD），别用来提交订单。

## 抓包怎么过滤

Wireshark 里用 `tls.handshake.type == 1` 看 ClientHello，`tls.record.version == 0x0304` 看 TLS 1.3 记录。但注意 ② 里的 Certificate 在 TLS 1.3 已经是密文，你只能看到加密后的 Handshake Record——这是好事，意味着中间人看不到服务端证书以外的协商细节。

想看明文内容，用 `openssl s_client -state -debug` 或给浏览器开 `SSLKEYLOGFILE` 再导入 Wireshark。后者能解密自己的会话，但别把 key log 文件到处传。

## 结论

一次 TLS 1.3 完整握手：逻辑上三个步骤，网络上一个 RTT，证书链和密钥协商在第一个往返里全部完成。TLS 1.2 需要两个 RTT，这就是 143ms 链路里那 70ms 的来源。

---

> 这一跳在整条链路里的位置，见[《从 URL 到像素：一次请求在我这条链路上发生了什么》](/p/url-to-pixel/)。
>
> 握手付一次就够，前提是后面所有请求复用这条连接。同一个页面 13 个请求在 HTTP/2 下只用 1 条连接、HTTP/1.1 下要 4 条，差的正是握手次数——见[《HTTP/2 在这条链路上省了什么》](/p/http2-single-connection/)。

- 上一篇：[2026 年度折腾总结](/p/2026-wrap-up/)
- 下一篇：[拆 Hugo 渲染 pipeline：一个 Markdown 怎么变成 index.html](/p/hugo-render-pipeline/)
- 起点：[开站 4 天复盘：34 篇文章是怎么堆出来的](/p/four-days-review/) · [月度折腾小结](/p/month-review-2026-12/)
- 友链：[友情链接](/links/)
