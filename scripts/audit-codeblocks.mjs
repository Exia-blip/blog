#!/usr/bin/env node
/**
 * 代码块静态审计 —— 本站自有代码（content/ + layouts/ + static/）
 *
 * 用法：node scripts/audit-codeblocks.mjs [repoRoot]
 *   repoRoot 默认为脚本所在仓库根目录，也可传入路径。
 *
 * 校验范围：
 *   1. JS  ：文章 ```js / ```javascript 块 + layouts//static/demo 内联 <script>
 *            -> node --check（ESM 模式，模板占位 {{ ... }} 替换为字符串字面量）
 *   2. GLSL：文章 ```glsl 块 + demo 的 type="x-shader/*" 块 + JS 里的 GLSL 模板字符串
 *            -> 括号配平、uniform 声明与 JS 侧 getUniformLocation 双向比对
 *   3. 加载时机：内联 module 里的**顶层静态 import** 判 FAIL
 *            -> 静态 import 在 module 求值前就下载，不看后面写没写 if
 *               （这正是 gallery.js 每页白下 0.9 KB、mermaid 走 CDN 的成因）
 *               要「有条件才加载」只能 await import()
 *
 * 排除项：themes/、node_modules/、static/katex/、static/waline/、assets/mermaid/（第三方 vendor）
 * 注意  ：静态校验不等于 glslangValidator 真编译；本机无 GLSL 工具链时以此兜底。
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(process.argv[2] || path.join(SCRIPT_DIR, '..'));
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'audit-codeblocks-'));
const VENDOR = ['node_modules', 'themes', 'katex', 'waline', 'mermaid'];

function walk(dir, exts) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (VENDOR.includes(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(p, exts));
    else if (exts.some((x) => e.name.endsWith(x))) out.push(p);
  }
  return out;
}

const rel = (f) => path.relative(ROOT, f).replace(/\\/g, '/');
const rows = [];
function row(kind, status, label, detail = '') {
  rows.push({ kind, status, label, detail });
}

/* ---------- JS 校验 ---------- */
function checkJs(label, code) {
  const f = path.join(TMP, `chunk${rows.length}.mjs`);
  fs.writeFileSync(f, code, 'utf8');
  try {
    execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' });
    row('JS', 'OK', label);
  } catch (err) {
    row('JS', 'FAIL', label, String(err.stderr || '').trim().split('\n').slice(0, 2).join(' / '));
  }
}

const mds = walk(path.join(ROOT, 'content'), ['.md']);
let jsBlocks = 0;
for (const file of mds) {
  const txt = fs.readFileSync(file, 'utf8');
  const re = /```(?:js|javascript)\s*\r?\n([\s\S]*?)```/g;
  let m;
  let i = 0;
  while ((m = re.exec(txt))) checkJs(`${rel(file)}#js${++i}`, m[1]), jsBlocks++;
}

const htmls = [...walk(path.join(ROOT, 'layouts'), ['.html']), ...walk(path.join(ROOT, 'static', 'demo'), ['.html'])];
let jsInline = 0;
let staticImports = 0;
for (const file of htmls) {
  const txt = fs.readFileSync(file, 'utf8');
  const re = /<script(?![^>]*\bsrc\s*=)([^>]*)>([\s\S]*?)<\/script>/gi;
  let m;
  let i = 0;
  while ((m = re.exec(txt))) {
    if (/\btype\s*=\s*["'](?!text\/javascript|module|application\/javascript)[^"']*["']/i.test(m[1])) continue;
    // 行内 module 的顶层静态 import 一律 FAIL。
    // 静态 import 在 module 求值之前就要下载解析，不看你后面写没写 if ——
    // 想让资源「有条件才加载」只有 await import()。
    // 判据：行首 import 且紧跟空白再跟非 ( 字符（排除 import(...) 与 import (...)。
    // Hugo 注释是 {{/* ... */}}，行首不是 import，不会误伤。
    const hits = m[2]
      .split(/\r?\n/)
      .filter((line) => /^\s*import\s+[^(\s]/.test(line) && !/^\s*import\s*\(/.test(line));
    if (hits.length) {
      staticImports += hits.length;
      row('IMPORT', 'FAIL', `${rel(file)}#inline${i + 1}`, `顶层静态 import：${hits[0].trim().slice(0, 80)}`);
    }
    // 模板变量替换成裸标识符，不能带引号 —— 原位往往已经在字符串里
    // （import("{{ .x }}")），替换成 '"__TPL__"' 会变成 ""__TPL__"" 触发语法错误。
    // 裸标识符在两种上下文都合法：字符串内变成 "…__TPL__…"，表达式位置当成变量。
    checkJs(`${rel(file)}#inline${++i}`, m[2].replace(/\{\{[\s\S]*?\}\}/g, '__TPL__'));
    jsInline++;
  }
}

/* ---------- GLSL 静态校验 ---------- */
function stripComments(src) {
  let out = '';
  let i = 0;
  while (i < src.length) {
    if (src[i] === '/' && src[i + 1] === '/') {
      while (i < src.length && src[i] !== '\n') i++;
      continue;
    }
    if (src[i] === '/' && src[i + 1] === '*') {
      i += 2;
      while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) i++;
      i += 2;
      continue;
    }
    out += src[i++];
  }
  return out;
}

function balance(src) {
  const s = stripComments(src);
  const pairs = { ')': '(', ']': '[', '}': '{' };
  const stack = [];
  for (const c of s) {
    if ('([{'.includes(c)) stack.push(c);
    else if (')]}'.includes(c) && stack.pop() !== pairs[c]) return `括号不匹配: 多余 ${c}`;
  }
  return stack.length ? `括号未闭合: ${stack.join('')}` : null;
}

function declaredUniforms(src) {
  const s = stripComments(src);
  const re = /^\s*uniform\s+(?:lowp\s+|mediump\s+|highp\s+)?\w+\s+(\w+)\s*(?:\[[^\]]*\])?\s*;/gm;
  const out = new Set();
  let m;
  while ((m = re.exec(s))) out.add(m[1]);
  return out;
}

function jsUniformNames(js) {
  const out = new Set();
  let m;
  const re1 = /getUniformLocation\s*\([^,]+,\s*['"]([\w.]+)['"]/g;
  while ((m = re1.exec(js))) out.add(m[1].replace(/\[0\]$/, ''));
  const re2 = /\bU\s*\(\s*['"]([\w.]+)['"]\s*\)/g;
  while ((m = re2.exec(js))) out.add(m[1].replace(/\[0\]$/, ''));
  return out;
}

function usedUniforms(src, decls) {
  const s = stripComments(src).replace(/^\s*uniform\b.*;$/gm, '');
  const used = new Set();
  for (const u of decls) if (new RegExp(`\\b${u}\\b`).test(s)) used.add(u);
  return used;
}

/* ---------- glslang 编译级校验（可选，自动探测） ---------- */
function findGlslang() {
  const candidates = [
    process.env.GLSLANG,
    'glslangValidator',
    'glslang',
    'C:/Users/Exia/tools/glslang/bin/glslang.exe',
  ].filter(Boolean);
  for (const c of candidates) {
    if (c.includes('/') || c.includes('\\')) {
      if (fs.existsSync(c)) return c;
      continue;
    }
    try {
      execFileSync(c, ['--version'], { stdio: 'pipe' });
      return c;
    } catch { /* PATH lookup failed */ }
  }
  return null;
}
const GLSLANG = findGlslang();

let glslBlocks = 0;
let glslCompiled = 0;
let glslWrapped = 0;

// 文章里的 GLSL 片段是完整 shader 的切片，缺 #version / precision / 依赖声明。
// 补最小桩让它成为可编译单元；桩只补外部依赖，不动片段本身——伪代码会因此暴露。
function wrapFragment(src) {
  const head = '#version 300 es\nprecision highp float;\n';
  const code = stripComments(src);
  const has = (re) => re.test(code);
  const stubs = [];
  const add = (cond, line) => { if (cond) stubs.push(line); };
  add(!has(/\bfloat\s+map\s*\(/), 'float map(vec3 p){ return 0.0; }');
  add(has(/\buBalls\b/), 'uniform int uBalls;');
  add(has(/\buSteps\b/), 'uniform int uSteps;');
  add(has(/\buTime\b/), 'uniform float uTime;');
  add(has(/\buRes\b/), 'uniform vec2 uRes;');

  const isDef = /^\s*(?:float|vec2|vec3|vec4|void|bool|int)\s+\w+\s*\(/m.test(code);
  if (isDef) {
    // 函数定义片段：只补它调用的外部函数（自身已定义的不补，避免重定义）
    add(!has(/\bfloat\s+sdSphere\s*\(/), 'float sdSphere(vec3 p, float r){ return length(p) - r; }');
    add(!has(/\bfloat\s+sdPlane\s*\(/), 'float sdPlane(vec3 p){ return p.y + 1.0; }');
    return head + stubs.join('\n') + '\n#line 1\n' + src.trim() + '\n';
  }
  // 裸语句片段（如 for 循环）：包进 main 并补循环里引用的外部变量
  stubs.push('float t = 0.0;', 'vec3 ro = vec3(0.0);', 'vec3 rd = vec3(0.0, 0.0, -1.0);', 'bool hit = false;');
  return head + stubs.join('\n') + '\nvoid main(){\n#line 1\n' + src.trim() + '\n}\n';
}

function checkGlsl(label, src, stage) {
  glslBlocks++;
  // 文章里显式标注的反面教材 / 错误示例不参与编译：它们本来就该编译失败
  if (/@audit-skip/.test(src)) {
    row('GLSL', 'SKIP', label, '标注 @audit-skip，反面教材不参与校验');
    return;
  }
  const err = balance(src);
  if (err) {
    row('GLSL', 'FAIL', label, err);
    return;
  }
  if (!GLSLANG) {
    row('GLSL', 'OK', label, '静态配平（未找到 glslang）');
    return;
  }
  const full = /#version\s+\d+\s+es/i.test(src);
  const compileSrc = full ? src.trim() : wrapFragment(src);
  const ext = stage === 'vert' ? 'vert' : 'frag';
  const f = path.join(TMP, `shader${glslBlocks}.${ext}`);
  fs.writeFileSync(f, compileSrc + '\n', 'utf8');
  try {
    execFileSync(GLSLANG, [f], { stdio: 'pipe' });
    row('GLSL', 'OK', label, full ? 'glslang 编译通过' : 'glslang 编译通过（补桩片段）');
    glslCompiled++;
    if (!full) glslWrapped++;
  } catch (e) {
    // glslang.exe 可能把编译错误写 stdout 或 stderr，两个都收
    const raw = [e.stdout, e.stderr].filter(Boolean).map(String).join('\n');
    const msg = raw.trim().split('\n').filter(Boolean).slice(0, 3).join(' / ');
    row('GLSL', 'FAIL', label, `glslang 编译失败${full ? '' : '（补桩片段）'}: ${msg}`);
  }
}

// uniform 比对以「文件+程序」为单位：JS 侧 getUniformLocation 面向的是链接后的 program，
// 声明分散在 VS/FS 两个 shader 里，不能拿单 shader 的声明集合去套。
function compareUniforms(fileLabel, shaders, jsContext) {
  const decls = new Set();
  const used = new Set();
  for (const src of shaders) {
    const d = declaredUniforms(src);
    for (const name of d) decls.add(name);
    for (const name of usedUniforms(src, d)) used.add(name);
  }
  const jsNames = jsUniformNames(jsContext);
  for (const name of jsNames) {
    if (!decls.has(name)) {
      row('UNIFORM', 'FAIL', `${fileLabel} -> JS 取了 "${name}" 但 program 内无 shader 声明`, '静默失效：getUniformLocation 返回 null');
    }
  }
  for (const name of decls) {
    if (!jsNames.has(name)) {
      const why = used.has(name) ? 'shader 活跃但 JS 未取' : 'shader 声明未使用（DCE 消除，预期静默）';
      row('UNIFORM', used.has(name) ? 'WARN' : 'INFO', `${fileLabel} -> 声明 "${name}" JS 未取`, why);
    }
  }
}

for (const file of mds) {
  const txt = fs.readFileSync(file, 'utf8');
  const re = /```glsl\s*\r?\n([\s\S]*?)```/g;
  let m;
  let i = 0;
  while ((m = re.exec(txt))) {
    const src = m[1];
    const stage = /\bgl_Position\b/.test(src) ? 'vert' : 'frag';
    checkGlsl(`${rel(file)}#glsl${++i}`, src, stage);
  }
}

for (const file of htmls) {
  const txt = fs.readFileSync(file, 'utf8');
  const shaders = [];
  // <script type="x-shader/*"> 块
  const re = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let m;
  let i = 0;
  while ((m = re.exec(txt))) {
    if (!/\btype\s*=\s*["']x-shader\//i.test(m[1])) continue;
    const id = (m[1].match(/id\s*=\s*["']([^"']+)/) || [])[1] || `shader${++i}`;
    // GLSL ES 里 VS 用 gl_Position、FS 用 gl_FragCoord；按 id/关键字推断 stage
    const stage = /vert|vs/i.test(id) ? 'vert' : 'frag';
    shaders.push(m[2]);
    checkGlsl(`${rel(file)}#shader:${id}`, m[2], stage);
  }
  // JS 里的 GLSL 模板字符串（const VS/FS = `#version ...`）
  const tre = /const\s+(\w+)\s*=\s*`([\s\S]*?#version[\s\S]*?)`/g;
  let t;
  while ((t = tre.exec(txt))) {
    const stage = /vert|^vs$/i.test(t[1]) ? 'vert' : 'frag';
    shaders.push(t[2]);
    checkGlsl(`${rel(file)}#template:${t[1]}`, t[2], stage);
  }
  if (shaders.length) compareUniforms(rel(file), shaders, txt);
}

/* ---------- 汇总 ---------- */
console.log(`ROOT: ${ROOT}`);
console.log(`GLSLANG: ${GLSLANG || 'not found (静态配平兜底)'}`);
console.log(`SCAN: md=${mds.length} html=${htmls.length} | JS blocks=${jsBlocks}+${jsInline}=${jsBlocks + jsInline} | 行内顶层静态 import=${staticImports} | GLSL blocks=${glslBlocks} (编译级 ${glslCompiled}，其中补桩片段 ${glslWrapped})`);
for (const r of rows) {
  console.log(`${r.status.padEnd(4)} ${r.kind.padEnd(7)} ${r.label}${r.detail ? '  |  ' + r.detail : ''}`);
}
const fail = rows.filter((r) => r.status === 'FAIL').length;
const warn = rows.filter((r) => r.status === 'WARN').length;
const info = rows.filter((r) => r.status === 'INFO').length;
console.log(`RESULT: OK=${rows.filter((r) => r.status === 'OK').length} WARN=${warn} INFO=${info} FAIL=${fail}`);
process.exitCode = fail ? 1 : 0;
