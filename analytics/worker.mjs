/**
 * 极简自建访问统计 —— Cloudflare Worker + KV
 *
 * POST /hit   采集一次 PV（body: { p: 路径, r: 来源 host })
 * GET  /stats 返回 JSON 汇总（可按 ?days=N 限定天数）
 * GET  /      返回自带面板（纯 HTML + fetch，不依赖外部库）
 *
 * 存储键（日 PV 与总 PV 都由明细推导，不存单独的日计数器，避免清 KV 后读到陈旧值）：
 *   d|YYYY-MM-DD|path         当天该路径 PV
 *   p|path                    该路径累计 PV
 *   r|host                    来源域名累计
 */

const ALLOWED_HOSTS = [
    'https://exia.pvf.cc',
    'https://blog-err.pages.dev',
    'localhost',
    '127.0.0.1',
];

function corsHeaders(origin) {
    const allow = ALLOWED_HOSTS.includes(origin) || /^https:\/\/[\w-]+\.pages\.dev$/.test(origin)
        ? origin
        : 'https://exia.pvf.cc';
    return {
        'Access-Control-Allow-Origin': allow,
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Access-Control-Max-Age': '86400',
        Vary: 'Origin',
    };
}

function today() {
    // 统一按北京时间切日
    const t = new Date(Date.now() + 8 * 3600 * 1000);
    return t.toISOString().slice(0, 10);
}

function cleanPath(raw) {
    let p = String(raw || '/');
    p = p.split('?')[0].split('#')[0];
    // 中文 slug 会被浏览器编码成 %E8%AE%B0...，先解码再存，面板里才可读
    try {
        p = decodeURIComponent(p);
    } catch (e) {
        /* 非法编码就按原样存 */
    }
    if (!p.startsWith('/')) p = '/' + p;
    // 只保留安全字符，且长度封顶，避免被灌垃圾键
    p = p.replace(/[^A-Za-z0-9\-_/.~\u4e00-\u9fa5]/g, '').slice(0, 120);
    return p || '/';
}

function cleanRef(raw) {
    const r = String(raw || '').toLowerCase();
    if (!r) return '';
    return r.replace(/[^a-z0-9.\-]/g, '').slice(0, 60);
}

async function bump(env, key, by = 1) {
    const cur = parseInt((await env.COUNTER.get(key)) || '0', 10);
    // 1 年过期：只保留需要的窗口，KV 不会无限膨胀
    await env.COUNTER.put(key, String(cur + by), { expirationTtl: 60 * 60 * 24 * 400 });
}

async function handleHit(request, env, origin) {
    let body = {};
    try {
        body = await request.json();
    } catch {
        return new Response('bad json', { status: 400, headers: corsHeaders(origin) });
    }
    const path = cleanPath(body.p);
    const ref = cleanRef(body.r);
    const day = today();

    await Promise.all([
        bump(env, `d|${day}|${path}`),
        bump(env, `p|${path}`),
        ref ? bump(env, `r|${ref}`) : Promise.resolve(),
    ]);

    return new Response(null, { status: 204, headers: corsHeaders(origin) });
}

async function statsAll(url, env, origin) {
    const days = Math.min(Math.max(parseInt(url.searchParams.get('days') || '30', 10), 1), 90);

    const dayKeys = [];
    const now = Date.now();
    for (let i = days - 1; i >= 0; i--) {
        const d = new Date(now - i * 86400000 + 8 * 3600 * 1000).toISOString().slice(0, 10);
        dayKeys.push(d);
    }

    // 日 PV 从 d|date|path 逐条求和，不再单独存 d|date 计数器
    // —— 计数器一旦被手工清 KV 就会读到陈旧值，对不上明细
    const series = await Promise.all(
        dayKeys.map(async (d) => {
            const list = await env.COUNTER.list({ prefix: `d|${d}|`, limit: 1000 });
            const vals = await Promise.all(list.keys.map((k) => env.COUNTER.get(k.name)));
            return { date: d, views: vals.reduce((a, v) => a + parseInt(v || '0', 10), 0) };
        })
    );

    const [pathList, refList] = await Promise.all([
        env.COUNTER.list({ prefix: 'p|', limit: 1000 }),
        env.COUNTER.list({ prefix: 'r|', limit: 1000 }),
    ]);

    const pathRows = await Promise.all(
        pathList.keys.map(async (k) => ({
            path: k.name.slice(2),
            views: parseInt((await env.COUNTER.get(k.name)) || '0', 10),
        }))
    );
    const refRows = await Promise.all(
        refList.keys.map(async (k) => ({
            ref: k.name.slice(2),
            views: parseInt((await env.COUNTER.get(k.name)) || '0', 10),
        }))
    );

    const payload = {
        generatedAt: new Date().toISOString(),
        windowDays: days,
        totalInWindow: series.reduce((a, b) => a + b.views, 0),
        totalAll: pathRows.reduce((a, b) => a + b.views, 0),
        today: series[series.length - 1]?.views ?? 0,
        series,
        top: pathRows.filter((x) => x.views > 0).sort((a, b) => b.views - a.views).slice(0, 15),
        referrers: refRows.filter((x) => x.views > 0).sort((a, b) => b.views - a.views).slice(0, 10),
    };

    return new Response(JSON.stringify(payload, null, 2), {
        headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store',
            ...corsHeaders(origin),
        },
    });
}

function dashboard() {
    return `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>访问统计</title>
<style>
  :root{color-scheme:light dark;--bg:#fff;--fg:#1f2430;--mut:#6b7280;--line:#e5e7eb;--accent:#4f46e5}
  @media (prefers-color-scheme:dark){:root{--bg:#14161a;--fg:#e6e8ec;--mut:#9aa2ad;--line:#2a2f36;--accent:#8b8cf7}}
  *{box-sizing:border-box}
  body{margin:0;padding:32px 20px 64px;background:var(--bg);color:var(--fg);
       font:15px/1.6 -apple-system,"Segoe UI","Microsoft YaHei",sans-serif}
  .wrap{max-width:820px;margin:0 auto}
  h1{font-size:20px;margin:0 0 4px}
  .sub{color:var(--mut);font-size:13px;margin-bottom:24px}
  .cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:12px;margin-bottom:28px}
  .card{border:1px solid var(--line);border-radius:12px;padding:14px 16px}
  .card b{display:block;font-size:24px;font-variant-numeric:tabular-nums;margin-top:4px}
  .card span{color:var(--mut);font-size:12px}
  h2{font-size:14px;color:var(--mut);font-weight:600;margin:28px 0 10px;letter-spacing:.04em}
  table{width:100%;border-collapse:collapse;font-size:13.5px}
  th,td{text-align:left;padding:8px 6px;border-bottom:1px solid var(--line)}
  th{color:var(--mut);font-weight:600;font-size:12px}
  td.n{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
  .bars{display:flex;align-items:flex-end;gap:3px;height:110px;margin-top:8px}
  .bars i{flex:1;background:var(--accent);border-radius:3px 3px 0 0;min-height:2px;opacity:.75}
  .err{color:#dc2626}
</style></head><body><div class="wrap">
<h1>Exia 的博客 · 访问统计</h1>
<div class="sub" id="sub">加载中…</div>
<div class="cards" id="cards"></div>
<h2>近 30 天走势</h2><div class="bars" id="bars"></div>
<h2>热门页面</h2><table id="top"><tbody></tbody></table>
<h2>来源域名</h2><table id="ref"><tbody></tbody></table>
</div>
<script>
const fmt = n => (n||0).toLocaleString('zh-CN');
fetch('/stats?days=30').then(r=>r.json()).then(d=>{
  document.getElementById('sub').textContent =
    '统计口径：PV（浏览器端上报）· 更新于 ' + new Date(d.generatedAt).toLocaleString('zh-CN');
  document.getElementById('cards').innerHTML = [
    ['今日 PV', d.today], ['近 30 天 PV', d.totalInWindow], ['累计 PV', d.totalAll]
  ].map(([k,v])=>'<div class="card"><span>'+k+'</span><b>'+fmt(v)+'</b></div>').join('');
  const max = Math.max(1, ...d.series.map(x=>x.views));
  document.getElementById('bars').innerHTML = d.series
    .map(x=>'<i style="height:'+Math.round(x.views/max*100)+'%" title="'+x.date+' · '+x.views+'"></i>').join('');
  document.getElementById('top').querySelector('tbody').innerHTML = d.top.length
    ? d.top.map(x=>'<tr><td>'+x.path+'</td><td class="n">'+fmt(x.views)+'</td></tr>').join('')
    : '<tr><td colspan="2" style="color:var(--mut)">还没有数据</td></tr>';
  document.getElementById('ref').querySelector('tbody').innerHTML = d.referrers.length
    ? d.referrers.map(x=>'<tr><td>'+(x.ref||'直接访问')+'</td><td class="n">'+fmt(x.views)+'</td></tr>').join('')
    : '<tr><td colspan="2" style="color:var(--mut)">还没有数据</td></tr>';
}).catch(e=>{document.getElementById('sub').innerHTML='<span class="err">加载失败：'+e+'</span>'});
</script></body></html>`;
}

export default {
    async fetch(request, env) {
        const origin = request.headers.get('Origin') || '';
        const url = new URL(request.url);

        if (request.method === 'OPTIONS') {
            return new Response(null, { status: 204, headers: corsHeaders(origin) });
        }
        if (url.pathname === '/hit' && request.method === 'POST') {
            return handleHit(request, env, origin);
        }
        if (url.pathname === '/stats') {
            return statsAll(url, env, origin);
        }
        if (url.pathname === '/' || url.pathname === '/dashboard') {
            return new Response(dashboard(), {
                headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
            });
        }
        return new Response('not found', { status: 404 });
    },
};
