#!/usr/bin/env bash
# ---------------------------------------------------------------------------
# Algolia 索引上传（atomic-algolia：diff 同步，不会重复插入）
#
# 前置（凭证只从环境变量读，不写进仓库任何文件）：
#   export ALGOLIA_APP_ID=<Application ID>
#   export ALGOLIA_ADMIN_KEY=<Admin API Key>       # 仅上传用，绝不填进 params.yml
#   export ALGOLIA_INDEX_NAME=<索引名>
#
# 站点配置（config/_default/params.yml）：
#   algolia_search:
#     enable: true
#     appID: <Application ID>
#     apiKey: <Search-Only API Key>               # 绝不能填 Admin Key
#     indexName: <索引名>
#
# 用法：
#   bash scripts/upload-algolia.sh              # 先 hugo 构建，再上传
#   bash scripts/upload-algolia.sh --no-build   # 跳过构建，用已有 public/algolia.json
#
# 手动方式：hugo 构建后把 public/algolia.json 拖进
#   Dashboard - Search - Index - <indexName> - Add records - Uploading file
# ---------------------------------------------------------------------------
set -euo pipefail
cd "$(dirname "$0")/.."

export PATH="/c/Users/Exia/tools/hugo:/c/Users/Exia/tools/dart-sass:$PATH"

for var in ALGOLIA_APP_ID ALGOLIA_ADMIN_KEY ALGOLIA_INDEX_NAME; do
  if [ -z "${!var:-}" ]; then
    echo "缺少环境变量 $var —— 先 export 后再运行（见脚本头部注释）" >&2
    exit 1
  fi
done

if [ "${1:-}" != "--no-build" ]; then
  hugo --gc --minify --cleanDestinationDir
fi

if [ ! -f public/algolia.json ]; then
  echo "public/algolia.json 不存在，先跑 hugo（或去掉 --no-build）" >&2
  exit 1
fi

export ALGOLIA_INDEX_FILE=public/algolia.json
echo "Updating Algolia index: $ALGOLIA_INDEX_NAME ($(wc -c < public/algolia.json) bytes)"
npx --yes atomic-algolia
echo "Done."
