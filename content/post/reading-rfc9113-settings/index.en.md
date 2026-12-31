---
title: "读 RFC 9113：抓帧拆掉 enablePush 疑点"
description: "补抓 Chrome NetLog 原始 SETTINGS 帧后，CF 回的帧里根本没有 0x02——Node 的 enablePush:true 是按规范初始值 1 填充的解析值，不是服务端显式发的 1，违规结论不成立。更大的收获：6 项解析值里只有 3 项真是服务端发的，另外 3 项都是 Node 填的默认值。附抓帧命令、NetLog 事件映射与逐字引文。"
date: 2026-12-12T00:15:00+08:00
cover: "/images/00247.82ea3f60.webp"
lastmod: 2026-12-13T00:10:00+08:00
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
    - NetLog
pitfalls:
    - "RFC 网页版（rfc-editor.org/rfc/rfc9113.html）抓取时第 6 章正文被截断，只能拿到目录和交叉引用；要逐字引用必须下 `.txt` 纯文本版。"
    - "RFC 里的 `2^16-1 (65,535)` 与 Node 报的 `65536` 差 1——前者是规范默认值，后者是 CF 实际覆盖值，不是同一个数，别混着写。"
    - "Chrome 新版 NetLog 的 `events[]` 只存数字 `type`，事件名要从 `constants.logEventTypes` 反查（是 name→id 映射，不是 id→name）；`HTTP2_SESSION_RECV_SETTING`=270、`SEND_SETTINGS`=266。"
    - "沙箱里 DNS 直连不通，Chrome 要显式 `--proxy-server`；Node 走代理 CONNECT 后必须设 `ALPNProtocols:['h2']`，否则握手成功但 h2 解析报 ERR_HTTP2_ERROR(-505)。"
---

> This site offers a bilingual interface; article text is in Chinese (original).

> 第五线「轻量款」第三篇：读一份规范的笔记。不抄摘要，逐条拿线上实测值对规范原文——对不上的地方才是笔记的价值。

[《HTTP/2 单连接》](/p/http2-single-connection/)里用 Node 读过 Cloudflare 返回的 SETTINGS，列了 6 个值，但没解释它们各自"应该是多少"。这篇补上：RFC 9113（2022 年 6 月发布，废止 RFC 7540 和 8740）第 6.5.2 节定义了这 6 项，逐字引文 + 实测对照。

**更新（2026-12-13）**：初稿在 `enablePush:true` 上停在了"两种解释，缺抓帧证据不定性"。这次补了抓帧——结论跟初稿标题的暗示相反：**CF 没有违规**，而且整张对照表要重做，6 项里有 3 项根本不是服务端发的。

![六项 SETTINGS 抓帧对照：只有 3 项真发自服务端](/img/reading-rfc9113-settings.svg)

## 逐项对照（抓帧后重做）

| 参数（ID） | RFC 初始值 | Node 解析值 | NetLog 原始帧 | 值是谁给的 |
|---|---|---|---|---|
| HEADER_TABLE_SIZE (0x01) | 4,096 | 4,096 | 未出现 | **Node 填的** |
| ENABLE_PUSH (0x02) | 1 | true | 未出现 | **Node 填的** |
| MAX_CONCURRENT_STREAMS (0x03) | 无限制 | 256 | 256 | CF 真发 |
| INITIAL_WINDOW_SIZE (0x04) | 65,535 | 65,536 | 65,536 | CF 真发 |
| MAX_FRAME_SIZE (0x05) | 16,384 | 16,777,215 | 16,777,215 | CF 真发 |
| MAX_HEADER_LIST_SIZE (0x06) | unlimited | 4,294,967,295 | 未出现 | **Node 填的** |

方法：RFC 值取自 `rfc9113.txt` 第 1657 行起的 6.5.2 节；Node 值来自 `remoteSettings` 事件；原始帧来自 Chrome NetLog 的 `HTTP2_SESSION_RECV_SETTING` 事件。三者分开记，不混成一栏。

## 一、enablePush：原始帧里没有 0x02

RFC 9113 §6.5.2 原文，三句连起来看：

> The initial value of SETTINGS_ENABLE_PUSH is 1. For a client, this value indicates that it is willing to receive PUSH_PROMISE frames. For a server, this initial value has no effect, and is equivalent to the value 0.
>
> A server MUST NOT explicitly set this value to 1. A server MAY choose to omit this setting when it sends a SETTINGS frame, but if a server does include a value, it MUST be 0. A client MUST treat receipt of a SETTINGS frame with SETTINGS_ENABLE_PUSH set to 1 as a connection error (Section 5.4.1) of type PROTOCOL_ERROR.

规范给了服务端两条合法路径：**省略**，或者**显式发 0**。发 1 才违规。

初稿里 Node 报回来的是：

```
enablePush: true
```

当时指出两种解释：服务端省略了 0x02、Node 用初始值 1 填充；或者服务端真发了 1。现在抓帧能定性了。Chrome 发给 CF 的 SETTINGS：

```
[id:1 (SETTINGS_HEADER_TABLE_SIZE) value:65536]
[id:2 (SETTINGS_ENABLE_PUSH) value:0]
[id:4 (SETTINGS_INITIAL_WINDOW_SIZE) value:6291456]
[id:6 (SETTINGS_MAX_HEADER_LIST_SIZE) value:262144]
```

CF 回回来的 SETTINGS（session `blog-err.pages.dev:443`）：

```
3 (SETTINGS_MAX_CONCURRENT_STREAMS)=256
4 (SETTINGS_INITIAL_WINDOW_SIZE)=65536
5 (SETTINGS_MAX_FRAME_SIZE)=16777215
```

**0x02 不在帧里。** CF 走了规范允许的"省略"分支，Node 按初始值 1 填进解析对象，于是看起来像 `true`。违规结论不成立。

客户端那侧也值得记：Chrome 明确发了 `0x02 = 0`，表明不愿接收 PUSH_PROMISE。两边合起来是教科书式的合规握手——客户端关 push，服务端省略 push 参数。

### 抓帧命令

Chrome NetLog 是从浏览器网络栈直接记录帧，不用装抓包工具：

```bash
chrome.exe --headless --no-sandbox --disable-quic \
  --proxy-server=http://127.0.0.1:59670 \
  --log-net-log=netlog.json \
  --net-log-capture-mode=IncludeSensitive \
  https://blog-err.pages.dev/ \
  --virtual-time-budget=10000
```

新版 NetLog 的 `events[]` 里没有事件名，只有数字 `type`。名字表在 `constants.logEventTypes`，是 `name → id` 方向：

```js
const j = JSON.parse(fs.readFileSync('netlog.json', 'utf8'));
const T = j.constants.logEventTypes;
console.log(T.HTTP2_SESSION_RECV_SETTING);  // 270
console.log(T.HTTP2_SESSION_SEND_SETTINGS); // 266
for (const e of j.events) {
  if (e.type === 270) console.log(e.params);
}
```

按 `source.id` 关联会话，再找 `HTTP2_SESSION` 事件里的 `host`，才能确认这帧属于 `blog-err.pages.dev`——同一次 NetLog 里还有 4 个别的 h2 会话（并发 100、初始窗口 1,048,576），不是本站。

Node 侧独立复核：走代理 CONNECT + `ALPNProtocols:['h2']`，`remoteSettings` 仍报 `enablePush:true`。两条路径对上，填充行为确认。

## 二、6 项里只有 3 项真是服务端发的

这是抓帧带出来的、比 enablePush 更大的问题。Node 的 `remoteSettings` 会把服务端**没发**的项用规范初始值补齐：

- `headerTableSize: 4096` —— RFC 初始值就是 4,096，服务端帧里没有 0x01。
- `enablePush: true` —— 初始值 1，服务端帧里没有 0x02。
- `maxHeaderListSize: 4294967295` —— RFC 说初始值是 unlimited，Node 用 2^32-1 表示，服务端帧里没有 0x06。

所以初稿结论"6 项里只有 1 项和默认值相同，其余都是覆盖"是错的。真相是 **CF 只发了 3 项**（0x03、0x04、0x05），另外 3 项是解析器填的默认值。

这不改变性能结论——256 并发、65,536 窗口、16,777,215 帧上限这三项都是真发的，性能账本要看的正是这三项。但它改变"我引的数从哪来"这件事：拿解析值当服务端配置写，会把客户端的默认值算到服务端头上。

## 三、65,535 与 65,536：差 1 的两个数

RFC 9113 §6.5.2 对 INITIAL_WINDOW_SIZE 的原文：

> SETTINGS_INITIAL_WINDOW_SIZE (0x04): This setting indicates the sender's initial window size (in units of octets) for stream-level flow control. The initial value is 2^16-1 (65,535) octets.

§6.9.2 补充：

> When an HTTP/2 connection is first established, new streams are created with an initial flow-control window size of 65,535 octets. The connection flow-control window is also 65,535 octets.

CF 实际给的是 **65,536**（2^16），比规范默认多 1 字节。抓帧确认这一项**真在帧里**，所以不是填充造成的假象。这是合法的覆盖——规范允许端点调整初值。有意思的是巧合：

| 项 | 字节 |
|---|---:|
| CF 的 initialWindowSize | 65,536 |
| 本站主 CSS（gzip） | 60,856 |
| 余量 | **4,680** |

CSS 能在单条 stream 的初始窗口里一次发完。写这个结论时用的窗口数是 65,536，回头对规范才发现默认是 65,535——**如果 CF 没有覆盖这一项，余量就是 4,679 B**。差 1 字节不影响结论，但抓帧之前没法确认这一项到底有没有被覆盖。

## 四、并发上限：从"无限制"到 256

RFC 9113 §6.5.2：

> SETTINGS_MAX_CONCURRENT_STREAMS (0x03): This setting indicates the maximum number of concurrent streams that the sender will allow. This limit is directional... Initially, there is no limit to this value. It is recommended that this value be no smaller than 100, so as to not unnecessarily limit parallelism.

关键是最后一句：**规范一开始是"无限制"，只"建议"不小于 100**。CF 给 256，是覆盖了默认值，不是规范强制。原始帧里有 id=3，这项是真的。超过这个上限的后果写在 §5.1.2：

> Endpoints MUST NOT exceed the limit set by their peer. An endpoint that receives a HEADERS frame that causes its advertised concurrent stream limit to be exceeded MUST treat this as a stream error (Section 5.4.2) of type PROTOCOL_ERROR or REFUSED_STREAM.

是 **stream error**，不是 connection error——超了只是那一条流被拒，连接还活着。这个区分在排查"为什么某个资源加载失败但页面还在"时有用。

## 五、帧大小：直接顶到上限

RFC §6.5.2：

> SETTINGS_MAX_FRAME_SIZE (0x05): ... The initial value is 2^14 (16,384) octets. The value advertised by an endpoint MUST be between this initial value and the maximum allowed frame size (2^24-1 or 16,777,215 octets), inclusive.

CF 给的 **16,777,215** 正好是上限 2^24-1，原始帧里有 id=5。默认 16,384 到实测 16,777,215，差 1024 倍。实际影响：本站最大的资源是 mermaid 3.57 MB——默认帧大小下要拆 200 多个 DATA 帧，顶到上限后只要 1 个（虽然它按需加载，平时不传）。

## 六、流控窗口只能靠 WINDOW_UPDATE 改连接级

容易被忽略的一句，RFC §6.9.2：

> The connection flow-control window can only be changed using WINDOW_UPDATE frames.
>
> A SETTINGS frame cannot alter the connection flow-control window.

SETTINGS 改的是**每条 stream** 的初值，连接级窗口动不了。所以 `initialWindowSize=65536` 只影响单条 stream，整条连接的窗口仍是 65,535，要靠 WINDOW_UPDATE 推进。写性能优化时这两层不分开，就会把"单流窗口"和"连接窗口"混为一谈。

## 结论

1. **读规范要读原文，不读二手摘要。** 网页版正文被截断，换 `.txt` 才拿到逐字定义。
2. **解析值 ≠ 原始帧。** Node 的 `remoteSettings` 会补齐服务端省略的项；6 项里只有 3 项真由 CF 发出，其余是规范初始值填充。
3. **疑点靠抓帧闭环，不靠猜。** `enablePush:true` 是填充值，CF 的帧里没有 0x02，走的是规范允许的"省略"分支——**不违规**。初稿的谨慎是对的，但结论要写成"不违规"，不能停在"存疑"。
4. **差 1 字节也要记。** 65,535 vs 65,536，且抓帧确认 id=4 真在帧里，性能结论站得住。

## 这条线的其他文章

- 上一篇：[三个工具实测](/p/tool-bench/)
- 下一篇：[友链与出处：这站抄了谁的东西](/p/credits-and-links/)
- 数据来源：[HTTP/2 单连接](/p/http2-single-connection/) · [从 URL 到像素](/p/url-to-pixel/)
- 相关：[缓存键不是 URL](/p/cache-key/) · [性能账本](/p/perf-ledger/)

---

> **补记（2027-01-01）**：本文提到的 Mermaid 已在后续清理中整体下线——本站自托管的 `mermaid.min.js`（3.5 MB）、`/mermaid/LICENSE`、两层 `data/vendor.yml` 条目、模板加载分支与配置全部移除，起因是全站 0 篇文章使用 `mermaid: true`。上文的体积、许可证、帧数与门控数字均为当时的实测记录，保留原样便于复盘；当前状态以仓库 README 为准。
