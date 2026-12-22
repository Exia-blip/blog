---
title: "一次 DNS 解析失败的完整排查"
description: "从 dig 到 curl --resolve，逐层定位解析失败到底发生在哪一环。"
date: 2026-11-30T21:00:00+08:00
cover: "/images/00243.b3a10692.webp"
lastmod: 2026-12-10T01:12:00+08:00
categories:
    - 拆解
tags:
    - DNS
image: ""
keywords:
    - DNS
    - 网络
pitfalls:
    - "本机 `nslookup` 正常不代表递归解析正常——它可能命中了系统缓存。排查时用 `dig +norecurse` 直接问权威服务器。"
    - "CNAME 和 A 记录不能在同一名字下共存。MX 例外也不适用于根域的 ALIAS/ANAME，各家实现不一样。"
    - "Cloudflare 的代理模式（橙云）下，客户端看到的 IP 是 CF 的边缘节点，不是源站。别拿它判断源站解析是否生效。"
    - "改完记录先看 TTL，没过期前全世界都还可能拿到旧值。验证要带随机子域或用权威服务器直查。"
---

> This site offers a bilingual interface; article text is in Chinese (original).

域名配不上 Pages 的时候，最没用的建议是「等等看」。DNS 是一条链，每一层都能单独验证，没必要猜。

## 四个可能出问题的位置

```text
浏览器 → 本地 resolver / hosts → 递归 DNS → 权威 DNS → 目标 IP
```

排查就是把这四层一层层剥开。

## 第一步：本地解析

```bash
dig +short example.com
dig +short example.com A
dig +short example.com AAAA
nslookup example.com
```

如果 `dig` 有结果但浏览器打不开，问题不在 DNS——去看代理、HTTPS 证书或 Service Worker。

hosts 文件也要看一眼：

```bash
# Linux / macOS
cat /etc/hosts
# Windows
type C:\Windows\System32\drivers\etc\hosts
```

## 第二步：区分递归和权威

```bash
# 查 NS 记录，找到权威服务器
dig +short NS example.com

# 直接问权威，绕开任何递归缓存
dig @ns1.example.com example.com A +norecurse
```

递归结果和权威结果不一致，说明某个递归节点缓存了旧值——不是你的配置错了，等 TTL 过期即可。两者一致但结果不是你设的，才是配置问题。

权威 DNS 在 Cloudflare 的话，用 `dig @ns3.cloudflare.com` 直查最可靠。

## 第三步：跳过 DNS 验证目标服务

解析对了但网站还是打不开，就把 DNS 从变量里排除：

```bash
curl -v --resolve example.com:443:203.0.113.10 https://example.com/
```

`--resolve` 强制把域名指向指定 IP，绕过 DNS。这样能打开，说明问题在解析；打不开，问题在目标服务的 TLS 或路由。

## 第四步：CNAME 的特殊情况

根域（`example.com`）不能有 CNAME，这是 RFC 1034 的硬约束。各平台给出的解法不同：

- Cloudflare：CNAME flattening（橙云代理下自动展平）
- 部分注册商：ALIAS / ANAME 记录
- 最稳的方案：根域用 A 记录指向平台 IP，`www` 用 CNAME

Pages 自定义域名的常见坑：在同一个名字下同时存在 CNAME 和 A 记录。DNS 规范不允许，解析器行为不可预测，删掉多余的那条。

## 第五步：证书

解析生效后浏览器仍报红，可能是证书还没签发。Cloudflare Pages 的证书状态在 Dashboard → Custom domains 里看，Active 之前不要切流量。

```bash
echo | openssl s_client \
  -connect example.com:443 -servername example.com 2>/dev/null \
  | openssl x509 -noout -dates
```

看 `notBefore` 是不是还没到。

## 一个完整命令序列

```bash
# 谁负责解析 / 权威怎么说 / 本地递归怎么说
dig +short NS example.com
dig @ns3.cloudflare.com example.com A +norecurse
dig +short example.com A

# 跳过 DNS
curl -v --resolve example.com:443:203.0.113.10 \
  https://example.com/
echo | openssl s_client \
  -connect example.com:443 -servername example.com 2>/dev/null \
  | openssl x509 -noout -dates
```

五条命令跑完，问题一定落在某一层上。DNS 排查的难点从来不是技术，是缺少顺序。

---

> 这一跳在整条链路里的位置，见[《从 URL 到像素：一次请求在我这条链路上发生了什么》](/p/url-to-pixel/)。

- 上一篇：[Cloudflare Pages 缓存策略踩坑：更新了文章却看不到](/p/cf-pages-cache-pitfall/)
- 下一篇：[复现一致性哈希：从原理到可运行 demo](/p/repro-consistent-hashing/)
- 起点：[开站 4 天复盘：34 篇文章是怎么堆出来的](/p/four-days-review/) · [月度折腾小结](/p/month-review-2026-12/)
- 友链：[友情链接](/links/)
