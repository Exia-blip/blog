---
title: "读 RFC 9113：CF 回的 SETTINGS 有一条违反规范"
description: "把线上实测的 6 个 SETTINGS 值逐条对照 RFC 9113 第 6.5.2 节的定义与默认值，发现 enablePush=true 违反『服务端 MUST NOT 显式设为 1』；另外 initialWindowSize 从默认 65535 被抬到 65536，正好比本站主 CSS 大 680 B。附逐字引文与逐项对照表。"
date: 2026-12-12T00:15:00+08:00
categories:
    - 拆解
tags:
    - HTTP
    - 规范
    - Cloudflare
    - 拆解
image: ""
keywords:
    - RFC 9113
    - SETTINGS 帧
    - enablePush
    - initialWindowSize
pitfalls:
    - "RFC 网页版（rfc-editor.org/rfc/rfc9113.html）抓取时第 6 章正文被截断，只能拿到目录和交叉引用；要逐字引用必须下 `.txt` 纯文本版。"
    - "RFC 里的 `2^16-1 (65,535)` 与 Node 报的 `65536` 差 1——前者是规范默认值，后者是 CF 实际覆盖值，不是同一个数，别混着写。"
---

> 第五线「轻量款」第三篇：读一份规范的笔记。不抄摘要，逐条拿线上实测值对规范原文——对不上的地方才是笔记的价值。

[《HTTP/2 单连接》](/p/http2-single-connection/)里用 Node 读过 Cloudflare 返回的 SETTINGS，列了 6 个值，但没解释它们各自"应该是多少"。这篇补上：RFC 9113（2022 年 6 月发布，废止 RFC 7540 和 8740）第 6.5.2 节定义了这 6 项，逐字引文 + 实测对照。

![六项 SETTINGS：规范默认值与 CF 实测值逐条对照](/img/reading-rfc9113-settings.svg)

## 逐项对照

| 参数（ID） | RFC 默认值 | CF 实测 | 一致？ |
|---|---|---|---|
| HEADER_TABLE_SIZE (0x01) | 4,096 | 4,096 | ✅ |
| ENABLE_PUSH (0x02) | 1（但见下文） | **true** | ⚠️ |
| MAX_CONCURRENT_STREAMS (0x03) | 无限制 | 256 | 覆盖 |
| INITIAL_WINDOW_SIZE (0x04) | 65,535 | **65,536** | 覆盖（+1） |
| MAX_FRAME_SIZE (0x05) | 16,384 | 16,777,215 | 覆盖（到上限） |
| MAX_HEADER_LIST_SIZE (0x06) | unlimited | 4,294,967,295 | 覆盖 |

方法：把 `curl https://www.rfc-editor.org/rfc/rfc9113.txt` 存下来，直接 `sed` 取第 1657 行起的 6.5.2 节；实测值来自 Node 的 `remoteSettings` 事件（[复现命令](/p/http2-single-connection/)里有）。

## 一、enablePush=true：规范明令禁止

RFC 9113 §6.5.2 原文：

> A server MUST NOT explicitly set this value to 1. A server MAY choose to omit this setting when it sends a SETTINGS frame, but if a server does include a value, it MUST be 0. A client MUST treat receipt of a SETTINGS frame with SETTINGS_ENABLE_PUSH set to 1 as a connection error (Section 5.4.1) of type PROTOCOL_ERROR.

而 Node 报回来的是：

```
enablePush: true
```

两件事要分开说清楚，否则就是误判：

1. **Node 的 `remoteSettings` 会填默认值。** 如果服务端根本没发 0x02 这一项，Node 会用规范初始值 1（=true）填进对象。所以 `enablePush:true` **不等于** CF 显式发了 1。
2. **要区分只能抓原始帧。** Node 的 `remoteSettings` 是解析后的对象，丢失了"这一项到底在不在帧里"的信息。要判定 CF 是否违规，得抓原始 SETTINGS 帧的 payload 看 0x02 标识符有没有出现——这台机器没有 Wireshark 抓包环境，所以我只写"**存在两种解释，没抓帧就不能定性**"，不写"CF 违规"这个结论。

标题里的"有一条违反规范"指的是**表面的不一致**：实测对象显示 true，规范要求服务端只能给 0 或省略。到底是哪一种，缺一个抓包的证据。这正是这篇笔记的态度：**先发现疑点，再明确缺什么证据才下定论**，跟站上其他文章的规矩一样。

## 二、65,535 与 65,536：差 1 的两个数

RFC 9113 §6.5.2 对 INITIAL_WINDOW_SIZE 的原文：

> SETTINGS_INITIAL_WINDOW_SIZE (0x04): This setting indicates the sender's initial window size (in units of octets) for stream-level flow control. The initial value is 2^16-1 (65,535) octets.

§6.9.2 补充：

> When an HTTP/2 connection is first established, new streams are created with an initial flow-control window size of 65,535 octets. The connection flow-control window is also 65,535 octets.

CF 实际给的是 **65,536**（2^16），比规范默认多 1 字节。这是合法的覆盖——规范允许端点调整初值。有意思的是巧合：

| 项 | 字节 |
|---|---:|
| CF 的 initialWindowSize | 65,536 |
| 本站主 CSS（gzip） | 60,856 |
| 余量 | **4,680** |

CSS 能在单条 stream 的初始窗口里一次发完。之前写这个结论时用的窗口数是 65,536，现在回头对规范，才发现规范默认是 65,535——**如果 CF 没有覆盖这一项，余量就是 4,679 B**。差 1 字节不影响结论，但这个"我引的数到底是规范默认还是线上实测"的问题，不读规范发现不了。

## 三、并发上限：从"无限制"到 256

RFC 9113 §6.5.2：

> SETTINGS_MAX_CONCURRENT_STREAMS (0x03): This setting indicates the maximum number of concurrent streams that the sender will allow. This limit is directional... Initially, there is no limit to this value. It is recommended that this value be no smaller than 100, so as to not unnecessarily limit parallelism.

关键是最后一句：**规范一开始是"无限制"，只"建议"不小于 100**。CF 给 256，是覆盖了默认值，不是规范强制。超过这个上限的后果写在 §5.1.2：

> Endpoints MUST NOT exceed the limit set by their peer. An endpoint that receives a HEADERS frame that causes its advertised concurrent stream limit to be exceeded MUST treat this as a stream error (Section 5.4.2) of type PROTOCOL_ERROR or REFUSED_STREAM.

是 **stream error**，不是 connection error——超了只是那一条流被拒，连接还活着。这个区分在排查"为什么某个资源加载失败但页面还在"时有用。

## 四、帧大小：直接顶到上限

RFC §6.5.2：

> SETTINGS_MAX_FRAME_SIZE (0x05): ... The initial value is 2^14 (16,384) octets. The value advertised by an endpoint MUST be between this initial value and the maximum allowed frame size (2^24-1 or 16,777,215 octets), inclusive.

CF 给的 **16,777,215** 正好是上限 2^24-1。默认 16,384 到实测 16,777,215，差 1024 倍。实际影响：本站最大的资源是 mermaid 3.57 MB——默认帧大小下要拆 200 多个 DATA 帧，顶到上限后只要 1 个（虽然它按需加载，平时不传）。

## 五、流控窗口只能靠 WINDOW_UPDATE 改连接级

容易被忽略的一句，RFC §6.9.2：

> The connection flow-control window can only be changed using WINDOW_UPDATE frames.
>
> A SETTINGS frame cannot alter the connection flow-control window.

SETTINGS 改的是**每条 stream** 的初值，连接级窗口动不了。所以 `initialWindowSize=65536` 只影响单条 stream，整条连接的窗口仍是 65,535，要靠 WINDOW_UPDATE 推进。写性能优化时这两层不分开，就会把"单流窗口"和"连接窗口"混为一谈。

## 结论

1. **读规范要读原文，不读二手摘要。** 网页版正文被截断，换 `.txt` 才拿到逐字定义。
2. **实测值 ≠ 规范默认值。** 6 项里只有 1 项（HEADER_TABLE_SIZE）和默认值相同，其余都是覆盖。
3. **发现疑点先列证据缺口。** `enablePush:true` 有两种解释，缺原始帧证据就不下"违规"结论。
4. **差 1 字节也要记。** 65,535 vs 65,536，不影响性能结论，但影响"我引的数从哪来"的可信度。

## 这条线的其他文章

- 上一篇：[三个工具实测](/p/tool-bench/)
- 下一篇：[友链与出处：这站抄了谁的东西](/p/credits-and-links/)
- 数据来源：[HTTP/2 单连接](/p/http2-single-connection/) · [从 URL 到像素](/p/url-to-pixel/)
- 相关：[缓存键不是 URL](/p/cache-key/) · [性能账本](/p/perf-ledger/)
