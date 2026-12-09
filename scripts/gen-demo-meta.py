#!/usr/bin/env python3
"""给 static/demo/*.html 补 head 元信息：description / canonical / Open Graph。

demo 是独立静态页，不是 Hugo 渲染的，主题的 head 不会注入。
搜索引擎爬到它们是可能的（文章和 /labs/ 都有链接），而它们原本只有 title 和 viewport，
索引结果会缺描述、分享到社交平台会没有卡片。

不加 noindex：demo 是站点的核心展示资产，被索引是收益。
不加 robots: noarchive 之类，保持默认。

用法：python scripts/gen-demo-meta.py  （幂等，已有 description 的文件跳过）
"""

import re
import sys
from pathlib import Path

BASE = "https://blog-err.pages.dev"

# 每个 demo 的专属描述。写的是"能看到什么、能调什么"，不是关键词堆砌。
META = {
    "bloom-filter": (
        "布隆过滤器假阳性率实测台",
        "调 m/n 位宽与哈希函数个数 k，实时看实测假阳性率与理论值的偏差曲线。数据在浏览器里真算，不是静态图。",
    ),
    "css-particles": (
        "CSS 粒子动画",
        "纯 CSS 驱动的粒子场，不依赖 JS 循环。看 transform 与 animation 的组合怎么在合成层跑满帧率。",
    ),
    "event-loop": (
        "事件循环观测台",
        "在真实浏览器里跑三组实验，逐 tick 打印宏任务、微任务、rAF 的执行顺序与时间戳。看 4ms 钳制怎么生效。",
    ),
    "lru-cache": (
        "LRU 缓存命中率模拟器",
        "按 Zipf 分布生成访问序列，调容量看命中率变化，找出收益拐点。附带与理论最优的对比。",
    ),
    "rate-limiter": (
        "限流器对比",
        "同一段突发流量分别喂给令牌桶、漏桶、固定窗口，看三种算法的放行曲线。固定窗口的边界突刺一眼可见。",
    ),
    "shader-raymarching": (
        "Raymarching SDF 演示",
        "一个 fragment shader 画出多个 SDF 球体与地面，可调步进次数与球数。附 GPU 计时查询的正确用法。",
    ),
    "sort-visualizer": (
        "排序算法可视化",
        "快排、归并、堆排在同一组数据上逐帧对比，看交换次数与递归深度怎么随规模增长。",
    ),
    "webgl-pipeline": (
        "WebGL 渲染管线探针",
        "从 drawArrays 到屏幕像素的七个阶段逐层探针，可切换看每阶段的耗时与状态。附 uniform DCE 的静默失败演示。",
    ),
}


def esc(s: str) -> str:
    return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace('"', "&quot;")


def main() -> int:
    root = Path(__file__).resolve().parent.parent
    demo_dir = root / "static" / "demo"
    if not demo_dir.is_dir():
        print(f"找不到目录: {demo_dir}", file=sys.stderr)
        return 1

    changed = skipped = 0
    for name, (short, desc) in META.items():
        f = demo_dir / f"{name}.html"
        if not f.is_file():
            print(f"SKIP  缺失文件 {f.name}")
            skipped += 1
            continue

        s = f.read_text(encoding="utf-8")
        if 'name="description"' in s:
            print(f"SKIP  已有 description: {f.name}")
            skipped += 1
            continue

        url = f"{BASE}/demo/{name}"
        block = (
            f'<meta name="description" content="{esc(desc)}">\n'
            f'<link rel="canonical" href="{url}">\n'
            f'<meta property="og:type" content="website">\n'
            f'<meta property="og:title" content="{esc(short)} · Exia 的博客">\n'
            f'<meta property="og:description" content="{esc(desc)}">\n'
            f'<meta property="og:url" content="{url}">\n'
            f'<meta property="og:site_name" content="Exia 的博客">\n'
            f'<meta name="twitter:card" content="summary">\n'
        )

        # 插在 viewport 行之后
        m = re.search(r'^<meta name="viewport"[^>]*>\r?\n', s, re.M)
        if not m:
            print(f"FAIL  找不到 viewport: {f.name}", file=sys.stderr)
            continue
        s = s[: m.end()] + block + s[m.end():]
        f.write_text(s, encoding="utf-8")
        print(f"OK    {f.name}")
        changed += 1

    print(f"\n结果: 写入 {changed} 个，跳过 {skipped} 个")
    return 0


if __name__ == "__main__":
    sys.exit(main())
