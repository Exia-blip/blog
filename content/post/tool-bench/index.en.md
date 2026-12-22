---
title: "三个工具实测：glslang、Dart Sass、Hugo，谁在偷你的构建时间"
description: "把这段时间真装过的三个二进制量一遍：glslang 16.7.0 单次编译 93ms、Dart Sass 1.108.2 单次 162ms、Hugo 0.171.2 全站构建 824ms。附版本探测的坑、Windows 下 sass.bat 的正确调用姿势，以及为什么'工具不支持'不等于'对方不支持'。"
date: 2026-12-12T00:10:00+08:00
cover: "/images/00057.63eaa41f.webp"
categories:
    - 折腾
tags:
    - 工具
    - 构建
    - GLSL
    - Hugo
image: ""
keywords:
    - glslangValidator
    - Dart Sass
    - Hugo 构建耗时
pitfalls:
    - "`which hugo` 返回空不代表没装——二进制在 `~/tools/hugo/hugo.exe`，没进 PATH。判断工具在不在，要看固定路径，不能只看 PATH。"
    - "Windows 上 `dart-sass` 是个目录不是可执行文件，直接调会报 `Is a directory`；得走同级的 `sass.bat`，而且要用 `cmd.exe /c` 包一层。"
---

> This site offers a bilingual interface; article text is in Chinese (original).

> 第五线「轻量款」第二篇。工具测评是最容易写成软文的一类，所以这篇只写实测：版本、体积、单次耗时、踩过的坑，全部当场跑。

## 三个工具，三个角色

| 工具 | 版本 | 二进制体积 | 装它的理由 |
|---|---|---:|---|
| glslangValidator | 16.7.0 | 5,184,512 B | 代码块审计里真编译 GLSL |
| Dart Sass | 1.108.2 | 目录 21 MB | Hugo Pipes 编译 SCSS |
| Hugo | 0.171.2 | 62,487,040 B | 生成整站 |

![三工具单次耗时对比：Hugo 全站 824ms，Sass 单次 162ms，glslang 单次 93ms](/img/tool-bench.svg)

## 一、glslang：93ms 一次，但别在循环里调用

版本从第 2 行读：

```
Glslang Version: 11:16.7.0
ESSL Version: OpenGL ES GLSL 3.20 glslang Khonkos. 16.7.0
GLSL Version: 4.60 glslang Khronos. 16.7.0
```

编译一段最小 fragment shader 30 次，总耗时 2.790 秒：

```
30 次 = 2.790 s  ->  单次 93.0 ms（含进程启动）
```

93ms 里绝大部分是进程冷启动，真正的 GLSL 编译是微秒级。审计脚本扫 11 个 GLSL 块，串行跑约 1 秒——可以接受。但如果把校验放进每个文章的构建钩子，每次构建多 1 秒，这个代价要提前算清楚。

**探测顺序**。审计脚本不假设 glslang 在 PATH 里，按三级找：

```js
const ENV_KEY = 'GLSLANG';
const PATH_NAMES = ['glslangValidator', 'glslang'];

function findGlslang() {
  if (process.env[ENV_KEY]) return process.env[ENV_KEY];
  for (const name of PATH_NAMES) {
    const found = which(name);
    if (found) return found;
  }
  return process.platform === 'win32'
    ? 'C:/Users/Exia/tools/glslang/bin/glslang.exe'
    : '/usr/bin/glslangValidator';
}
```

这样别人复跑时不用改脚本：设环境变量、装进 PATH、或用本机固定路径，三种都能过。

## 二、Dart Sass：162ms 一次，路径坑比性能坑大

```
sass 1.108.2 compiled 1 file in 0.162s
5 次 = 0.810 s  ->  单次 162 ms
```

真正卡住的不是这 162ms，是调用方式。这台机器上：

```
/c/Users/Exia/tools/dart-sass        -> Is a directory
/c/Users/Exia/tools/dart-sass/src/dart.exe  -> 引擎本体
/c/Users/Exia/tools/dart-sass/sass.bat      -> 正确的入口
```

从 Git Bash 调 `.bat` 必须包一层，否则 shell 不认：

```
cmd.exe /c "C:\Users\Exia\tools\dart-sass\sass.bat --version"
# -> 1.108.2
```

Hugo 这边还有一层坑：本地改了 SCSS 但页面没变，八成是 Dart Sass 不在 PATH，Hugo 静默退回 `resources/_gen` 里的旧缓存。**构建成功不等于 scss 生效**，要检查产物里 CSS 的 hash 有没有变。

## 三、Hugo：全站 824ms，但热缓存没用

```
hugo --gc --minify  ->  real 0m0.824s
产物 439 文件 / 170 HTML / 11M
```

之前测过热构建和冷构建没差（801/785/802ms vs 801/803/877ms），原因查清了：`resources/_gen` 只有 61 KB 且在 `.gitignore` 里，CF Pages 每次都是冷启动。本地的"热缓存"对自己有意义，对线上没有——**本地构建时间只能当量级参考，不能当线上 SLA**。

## 四、Node http2：一个事件读完 SETTINGS

这是四个工具里唯一不用装的（Node 内置）。但它也踩过坑：用 curl 想验证 h2，命令行直接报错。

```
curl: option --http2: the installed libcurl version
does not support this
```

报错说的是**客户端**不支持，很容易读成"服务器不支持 h2"。换 Node 内置模块，一个事件拿到全部参数：

```js
import http2 from 'node:http2';

const client = http2.connect('https://blog-err.pages.dev');
client.on('remoteSettings', (settings) => {
  console.log(settings.maxConcurrentStreams);
  console.log(settings.initialWindowSize);
  client.close();
});
```

实测输出：`maxConcurrentStreams=256`、`initialWindowSize=65536`。这两个值的规范默认值和 CF 的覆盖值差在哪，是[读 RFC 9113 那篇](/p/reading-rfc9113-settings/)的主题。

## 结论

1. **工具的启动成本比它干活的成本高。** glslang 93ms 一次，其中编译是微秒级；别把它放进高频循环。
2. **路径比版本更容易出错。** `which` 找不到、目录当成可执行文件、Hugo 静默用旧缓存——三个坑都不是工具本身的问题。
3. **客户端不支持 ≠ 对方不支持。** curl 的 `--http2` 报错只说明本机 libcurl 的编译选项，验证服务器要用支持 h2 的客户端。
4. **本地数字要标环境。** 824ms 是这台机器、139 页、冷缓存下的数字，换个仓库没有可比性。

## 这条线的其他文章

- 上一篇：[月度折腾小结](/p/month-review-2026-12/)
- 下一篇：[读 RFC 9113：CF 回的 SETTINGS 有一条违反规范](/p/reading-rfc9113-settings/)
- 出处：[友链与出处：这站抄了谁的东西](/p/credits-and-links/)
- 复盘：[开站 4 天复盘](/p/four-days-review/)
- 相关：[拆 fragment shader 的编译链](/p/glsl-compile-chain/) · [HTTP/2 单连接](/p/http2-single-connection/)
