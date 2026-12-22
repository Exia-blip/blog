---
title: "curl 的三个假阴性：403、gzip、CDN 传播延迟"
description: "同一个 URL，三种问法，三个错误答案：UA 大小写决定 403、不带 Accept-Encoding 把字节数放大 3–5 倍、旧 URL 的 Age 比部署还老 85 分钟。三个都在这周真踩过，附可复现的判据。"
date: 2026-12-10T22:10:00+08:00
cover: "/images/00241.0a3fa808.webp"
categories:
    - 拆解
tags:
    - curl
    - 排查
    - Cloudflare
    - HTTP
    - 缓存
image: ""
keywords:
    - curl 假阴性
    - Cloudflare 1010
    - Accept-Encoding
    - CF-Cache-Status
    - 边缘缓存
    - immutable
---

> This site offers a bilingual interface; article text is in Chinese (original).

![curl 的三个假阴性：UA 决定 403、编码决定字节数、Age 决定这块字节是不是这次的](/img/curl-false-negatives.svg)

这三个坑有一个共同点：**curl 给出的每个数字都是真的，我用它们下的每个结论都是错的。**

这不是 curl 的错。它只回答一个问题——「这一次、用这个 UA、这个 Accept-Encoding、这个 URL 的缓存键，服务器给了我什么」。而我当时想问的是另外两个问题：「部署生效了吗」「浏览器会拿到什么」。

三个坑都发生在这一周，都在本站，都能一条命令复现。按踩到的顺序记。

## ① 403：拦你的是规则，不是源站

写脚本抓自己站的页面，`urllib.request.urlopen` 直接抛 403，body 只有一行：

```
error code: 1010
```

header 里 `server: cloudflare`，`cf-ray` 在。第一反应是「Cloudflare 把非浏览器 UA 拦了」。于是用 curl 试同一个 URL：

```bash
H=https://blog-err.pages.dev/p/url-to-pixel/
curl -s -o /dev/null -w '%{http_code}\n' "$H"
# 200
```

200。差一点就写下「站没拦爬虫，是 python 那个库的问题」。

把 UA 抄过来才看清：

```bash
curl -s -o /dev/null -w '%{http_code}\n' \
  -A 'Python-urllib/3.13' "$H"
# 403

curl -s -o /dev/null -w '%{http_code}\n' \
  -A 'python-urllib/3.13' "$H"
# 200
```

一个字母的大小写。规则按 UA 精确匹配（至少大小写敏感），`Python-urllib/x.y` 命中，`python-urllib/x.y` 不命中。curl 的默认 UA 是 `curl/8.x`，当然不命中——所以**「curl 能通」证明不了任何事**。

`Python-urllib/3.13` 不是猜的，是 python 真的这么发：

```bash
python -c "
import urllib.request, json
r = urllib.request.urlopen('https://httpbin.org/headers')
print(json.loads(r.read())['headers']['User-Agent'])"
# Python-urllib/3.13
```

判据：复现请求，要把 UA 一起抄过来。

```bash
UA=$(python -c "
import urllib.request, json
r = urllib.request.urlopen('https://httpbin.org/headers')
print(json.loads(r.read())['headers']['User-Agent'])")

curl -s -o /dev/null -w '%{http_code}\n' -A "$UA" "$H"
```

更省事的办法：**不要用 curl 复现另一个客户端的行为，直接用那个客户端。** curl 适合回答「服务端允许什么」，不适合回答「我的脚本为什么被拒」。

顺带一个判据：`error code: 1010` 这种 body、`server: cloudflare`、有 `cf-ray` —— 请求根本没到源站。源站的 403 长得完全不一样。

## ② gzip：不主动要，字节数就不是浏览器的字节数

第二个坑更安静：数字对，但含义不对。

```bash
$ curl -s -o /dev/null -w '%{size_download}' "$H"
49850
```

49,850 字节。浏览器打开同一个页面，实际下载的是 15,059 字节。差 3.3 倍。

原因是 curl 默认不发 `Accept-Encoding`，服务器按 HTTP 规范回 identity（不压缩）。同一个文件，三种编码下的真实传输字节：

| 资源 | identity | gzip | br |
|---|---|---|---|
| `/p/url-to-pixel/` HTML | 49,850 | **15,059** | 15,761 |
| `style.min.<hash>.css` | 60,856 | **10,991** | 11,712 |
| `photoswipe.esm.min.js` | 54,270 | **16,391** | — |

三列都是 `%{size_download}` 实测，不是本地 gzip 估算（最后一行 16,391 与本地 `gzip -9` 算出的数逐字节相同，算是交叉验证）。

这个数不能用错地方。Lighthouse 和 DevTools 报的是 transfer size（压缩后），如果我拿 identity 的 49,850 去和它们比，会得出「页面比 DevTools 显示的大三倍」这种结论，然后去找一个不存在的 bug。

第二个反直觉的点：**br 在这里比 gzip 大**。HTML 大 4.7%，CSS 大 6.6%。Cloudflare 对静态资源给的 brotli 级别比 gzip 低，小文件上 gzip -9 能赢。所以「现代浏览器拿 br，一定更小」是个假设，不是事实——量了再说。真实浏览器发 `Accept-Encoding: gzip, br`，服务器优先选 br，也就意味着访客拿到的是稍大的那个。

还有两个细节：

- `Content-Length` 在 `Transfer-Encoding: chunked` 下根本不存在。用 `curl -I` 量文件大小，量到的可能是一行空。只有 `%{size_download}` 能信。
- `curl -I`（HEAD）和 GET 拿到的头也可能不同，别拿 HEAD 的结论推 GET 的传输。

判据：报字节必须带编码，比较两份资源必须在同一个 `Accept-Encoding` 下。

```bash
# 一个文件，三种编码，一次看全
for e in identity gzip br; do
  n=$(curl -s -o /dev/null -w '%{size_download}' \
      -H "Accept-Encoding: $e" "$H")
  printf '%-9s %s B\n' "$e" "$n"
done
```

## ③ CDN 传播延迟：Age 比部署年龄大

这次是反过来的坑：我删了一个文件，curl 还是 200。

上一版 CSS 的文件名带内容哈希，部署后已经不存在了。裸 URL 请求：

```bash
H2=https://blog-err.pages.dev
C=$H2/scss/style.min.f38ec581....css
curl -s -D - -o /dev/null "$C" \
  | grep -iE 'HTTP/|cf-cache-status|^age|content-length'

HTTP/1.1 200 OK
Content-Length: 60424
CF-Cache-Status: HIT
Age: 5134
```

`Age: 5134` 秒，85 分钟。那次部署是几分钟前的事。**这个 200 与「部署有没有生效」完全无关**——它是 85 分钟前缓存下来的字节，还在边缘活着。

同一个 URL 加一个随机查询串：

```bash
$ curl -s -o /dev/null -w '%{http_code}\n' "$C?v=1"
404
```

部署里早就没有这个文件了。`?v=1` 是一个新的缓存键，边缘没有它，只能回源，源站说没有——404 才是真实状态。

两个方向都会被骗，方向还不一样：

- **探「旧资源清掉没」**：裸 URL 会一直 200（缓存里那 85 分钟），必须带 `?v=<随机>`。
- **探「新版本上线没」**：新 hash 文件名天然没人请求过，一定 MISS 回源，看到的确实是这次部署的字节。这条反而可靠——会被骗的是你顺手拿旧 URL 去探的时候。
- 还有一条一眼判据：**`Age` 大于部署年龄，说明你拿到的不是这次部署的字节。**

还有一层要分开想：`Cache-Control: public, max-age=31536000, immutable` 是写给浏览器的，不是写给边缘的。边缘自己有独立的缓存策略和 TTL，`immutable` 只会让「浏览器」更不肯重新验证，反而让本地看起来更像「没更新」。三层缓存的分工在 [缓存踩坑那篇](/p/cf-pages-cache-pitfall/)拆过，这里只补一条可执行的判据：

```bash
# 一次请求拿全：状态码、命中哪层缓存、这块字节的年龄
curl -s -D - -o /dev/null "$URL" \
  | grep -iE 'HTTP/|cf-cache-status|^age|cache-control'
```

## 三个问题合成一张表

| 我想问的 | curl 默认给的回答 | 会骗成什么结论 | 正确问法 |
|---|---|---|---|
| 服务端允许我访问吗 | 200（用 curl 自己的 UA） | 「没拦爬虫」 | 抄客户端 UA；或直接用那个客户端 |
| 这个页面多大 | 49,850 B（identity） | 「比 DevTools 大三倍」 | `--compressed` 或显式 `Accept-Encoding`，报数带编码 |
| 部署生效了吗 | 旧 URL 200，Age 85 分钟 | 「部署没生效」／「文件没删掉」 | `?v=<随机>`；读 `Age` 与 `CF-Cache-Status` |

## 共性：把一次请求当成系统状态

三个假阴性是同一个错误的三个面：**curl 不是在测服务器，是在测「这一次、这个客户端、这个缓存键」。**

要看系统状态，得换问题：

- 谁在问 → UA（和 `Accept` 系列头）
- 怎么问 → 方法、`Accept-Encoding`、是否复用连接
- 问的是哪一层 → 缓存键（查询串）、`Age`、`CF-Cache-Status`、`cf-ray`

这三个问题答对了，字节和状态码才有意义。答不对，数字越精确，结论错得越远。

现在我的规矩就两条，很土但管用：**任何「线上没生效」的判断，先加一个随机查询串；任何「大小」的数字，先确认编码。**

## 这条线的其他文章

- 整条链路的时间账：[从 URL 到像素](/p/url-to-pixel/)
- 解析那一层：[一次 DNS 解析失败的完整排查](/p/dns-debug/)
- 缓存分层：[Cloudflare Pages 缓存策略踩坑](/p/cf-pages-cache-pitfall/) · [CDN 回源](/p/cdn-origin/)
- 字节账本：[这个博客的性能账本](/p/perf-ledger/)
- 判据这件事本身：[一次代码块审计跑了四轮](/p/audit-log/)

- 上一篇：[这个博客的性能账本：一篇文章页 244 KB，一半花在用不到的东西上](/p/perf-ledger/)
- 下一篇：[拆 fragment shader 的编译链：941 字符的 GLSL 到 GPU 手里成了什么](/p/glsl-compile-chain/)
- 起点：[开站 4 天复盘：34 篇文章是怎么堆出来的](/p/four-days-review/) · [月度折腾小结](/p/month-review-2026-12/)
- 友链：[友情链接](/links/)
