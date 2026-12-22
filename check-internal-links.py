#!/usr/bin/env python3
"""检查 Hugo 产物中的站内链接与资源引用是否可达。

用法：先 hugo --gc --minify --cleanDestinationDir，再 python check-internal-links.py
退出码 0 = 无断链，1 = 存在断链。
"""
import os
import re
import sys
import urllib.parse
from collections import defaultdict

PUB = "public"
TAG = re.compile(
    r'<(?:img|a|script|link|source|iframe)\b[^>]*?\b(?:href|src)=["\']?([^"\'\s>;,()+=]+)',
    re.I,
)
SKIP = ("http://", "https://", "//", "#", "mailto:", "tel:", "data:", "javascript:")


def exists(path):
    """按 Cloudflare Pages 的静态资源查找规则判断目标是否存在。"""
    path = urllib.parse.unquote(path.split("#")[0].split("?")[0])
    if not path.startswith("/"):
        return False
    base = PUB + path
    candidates = [
        base,
        base.rstrip("/") + "/index.html",
        base + "/index.html",
        base + ".html",
    ]
    return any(os.path.isfile(c) for c in candidates)


def main():
    if not os.path.isdir(PUB):
        print("public/ 不存在，请先运行 hugo 构建")
        return 1
    broken = defaultdict(list)
    total = 0
    files = 0
    for dirpath, _, names in os.walk(PUB):
        for name in names:
            if not name.endswith(".html"):
                continue
            fp = os.path.join(dirpath, name)
            files += 1
            page = "/" + fp[len(PUB):].replace("\\", "/")
            text = open(fp, encoding="utf-8", errors="ignore").read()
            for m in TAG.finditer(text):
                raw = m.group(1)
                if raw.startswith(SKIP):
                    continue
                url = raw if raw.startswith("/") else urllib.parse.urljoin(page, raw)
                total += 1
                if not exists(url):
                    broken[url].append(fp.replace("\\", "/"))
    print(f"扫描 {files} 个页面，{total} 条站内引用，断链 {len(broken)} 个")
    for url in sorted(broken):
        print(f"  {len(broken[url])}x  {url}")
        for src in broken[url][:5]:
            print(f"        {src}")
    return 1 if broken else 0


if __name__ == "__main__":
    sys.exit(main())
