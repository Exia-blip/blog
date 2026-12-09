#!/usr/bin/env node
// 站点额度体检：对照 Cloudflare Pages 免费额度，算真实余量。
// 用法：node scripts/check-quota.mjs [仓库根]
// 输出：文件数 / 最大单文件 / 产物体积 / RSS 增长趋势 / 构建次数基线，每项给配额与余量。

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(process.argv[2] || process.cwd());
const PUBLIC = path.join(ROOT, 'public');

// Cloudflare Pages 免费额度（2026-12 核实，developers.cloudflare.com/pages/platform/limits）
const QUOTA = {
  filesPerSite: 20000,
  maxFileSize: 25 * 1024 * 1024, // 25 MiB
  buildsPerMonth: 500,
  buildTimeoutSec: 20 * 60,
  functionsPerDay: 100000,
};

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else out.push({ p, size: fs.statSync(p).size });
  }
  return out;
}

const bar = (used, total, width = 20) => {
  const ratio = Math.min(1, used / total);
  const filled = Math.round(ratio * width);
  return '[' + '█'.repeat(filled) + '·'.repeat(width - filled) + ']';
};
const pct = (used, total) => ((used / total) * 100).toFixed(2) + '%';
const kb = (n) => (n / 1024).toFixed(1) + ' KB';

if (!fs.existsSync(PUBLIC)) {
  console.error(`没有产物目录：${PUBLIC}\n先跑一次构建：hugo --gc --minify`);
  process.exit(2);
}

const files = walk(PUBLIC);
const totalBytes = files.reduce((s, f) => s + f.size, 0);
const biggest = files.slice().sort((a, b) => b.size - a.size)[0];
const overLimit = files.filter((f) => f.size > QUOTA.maxFileSize);

console.log(`ROOT: ${ROOT}`);
console.log(`产物文件: ${files.length} / ${QUOTA.filesPerSite}`);
console.log(`余量: ${bar(files.length, QUOTA.filesPerSite)} 用掉 ${pct(files.length, QUOTA.filesPerSite)}，还能再加 ${QUOTA.filesPerSite - files.length} 个\n`);

console.log(`最大单文件: ${kb(biggest.size)}  ${path.relative(PUBLIC, biggest.p)}`);
console.log(`限额 25 MiB，用掉 ${pct(biggest.size, QUOTA.maxFileSize)}，余量 ${bar(biggest.size, QUOTA.maxFileSize)}`);
if (overLimit.length) {
  console.log(`!! 有 ${overLimit.length} 个文件超 25 MiB，Pages 会直接拒收：`);
  for (const f of overLimit) console.log(`   ${path.relative(PUBLIC, f.p)}  ${(f.size / 1024 / 1024).toFixed(2)} MB`);
} else {
  console.log('单文件全部在限内');
}

// RSS 增长：index.xml 每篇的字节增量，决定写到多少篇时会撞 25 MiB
const rssPath = path.join(PUBLIC, 'index.xml');
let perPost = null;
if (fs.existsSync(rssPath)) {
  let mdCount = 0;
  const postDir = path.join(ROOT, 'content', 'post');
  if (fs.existsSync(postDir)) {
    mdCount = fs.readdirSync(postDir).filter((d) => fs.existsSync(path.join(postDir, d, 'index.md'))).length;
  }
  const rssSize = fs.statSync(rssPath).size;
  if (mdCount > 0) {
    perPost = rssSize / mdCount;
    console.log(`\nRSS: ${kb(rssSize)} / ${mdCount} 篇 = ${kb(perPost)}/篇`);
    console.log(`按当前篇均体积，写到 ${Math.floor(QUOTA.maxFileSize / perPost)} 篇会撞 25 MiB 单文件上限`);
  }
}

// 构建次数：GitHub push 才是真实消耗（每次 push 到主分支 = 1 次生产构建）
let commitsByDay = [];
try {
  const out = execFileSync('git', ['-C', ROOT, 'log', '--pretty=format:%ad', '--date=format:%Y-%m-%d'], { encoding: 'utf8' });
  const map = new Map();
  for (const d of out.split('\n').filter(Boolean)) map.set(d, (map.get(d) || 0) + 1);
  commitsByDay = [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
} catch { /* 非 git 环境跳过 */ }

if (commitsByDay.length) {
  console.log('\n每日 push 数（≈ 生产构建次数）:');
  for (const [d, n] of commitsByDay) {
    console.log(`  ${d}  ${n} 次  ${bar(n, QUOTA.buildsPerMonth / 30, 12)} 占月配额 ${pct(n, QUOTA.buildsPerMonth)}`);
  }
  const peak = Math.max(...commitsByDay.map((x) => x[1]));
  const dailyBudget = QUOTA.buildsPerMonth / 30;
  console.log(`\n单日峰值 ${peak} 次，日均预算 ${dailyBudget.toFixed(1)} 次/天，峰值是预算的 ${(peak / dailyBudget).toFixed(2)} 倍`);
  console.log(`按峰值节奏，月用量 ${(peak * 30).toFixed(0)} 次 / ${QUOTA.buildsPerMonth} = ${pct(peak * 30, QUOTA.buildsPerMonth)}`);
  if (peak * 30 > QUOTA.buildsPerMonth) {
    console.log('!! 维持这个节奏会撞月配额上限，需要降频或走本地构建直传');
  }
}

console.log(`\n总体积: ${(totalBytes / 1024 / 1024).toFixed(2)} MB（未压缩，Pages 不计带宽只计文件数）`);
console.log(`Functions 配额: ${QUOTA.functionsPerDay.toLocaleString()} 请求/天（本站只有 Waline Worker，不走 Pages Functions）`);
