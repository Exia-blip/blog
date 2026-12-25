/**
 * /feedback-notify —— 站点反馈的第三方通知中转。
 *
 * 背景：站内反馈表单（layouts/partials/post/comment.html）提交走同源
 *   POST /wl-v2/comment，正文落进 Waline 后台的 /feedback 聚合页。但后台要主动
 *   去看才知道有人反馈。这个 Function 在反馈落库后由前端 fire-and-forget 调用，
 *   把同一条反馈推到第三方即时通知渠道（微信 / 飞书 / 钉钉 / Telegram / 自定义
 *   webhook），让站长第一时间收到。
 *
 * 设计要点：
 *   1. 密钥只在 CF Pages 环境变量 / secret 里（context.env），前端零接触，
 *      所以源码里没有任何 token —— 全是占位符读取。
 *   2. 旁路调用：本 Function 失败不影响反馈本身落库（前端不 await 其结果决定
 *      成败），所以这里尽量快速返回、吞掉第三方错误、不抛给前端。
 *   3. 未配置任何渠道时优雅降级：返回 200 + notified:false，不报错、不泄漏。
 *   4. 只接受同源 POST（校验 Origin），body 有长度上限，防被当开放通知代理滥用。
 *
 * 支持的渠道（env.NOTIFY_CHANNEL，不填默认 serverchan）：
 *   - serverchan  微信（Server酱³）：需 NOTIFY_KEY = SendKey(SCT...)
 *   - pushplus    微信（PushPlus）  ：需 NOTIFY_KEY = token
 *   - feishu      飞书群机器人      ：需 NOTIFY_KEY = 完整 webhook URL 或 webhook 尾段 token
 *   - dingtalk    钉钉群机器人      ：需 NOTIFY_KEY = 完整 webhook URL（含 access_token）
 *   - telegram    Telegram Bot      ：需 NOTIFY_KEY = bot token，NOTIFY_TARGET = chat_id
 *   - webhook     任意自定义端点    ：需 NOTIFY_KEY = 完整 URL（POST JSON）
 */

const MAX_BODY = 4096;
const ALLOWED_CHANNELS = new Set([
  "serverchan", "pushplus", "feishu", "dingtalk", "telegram", "webhook",
]);

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });

/** 取环境变量：CF Pages 在 context.env 注入，本地 wrangler dev 读 .dev.vars。 */
function conf(env, key) {
  const v = env && env[key];
  return v == null ? "" : String(v).trim();
}

/** 校验请求来源：同源 POST 才有 Origin；缺 Origin 的非浏览器请求（curl）也放行，
 *  但带 Origin 的跨源一律拒，避免被别的站点当免费通知代理刷。 */
function sameOrigin(request) {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).host === new URL(request.url).host;
  } catch {
    return false;
  }
}

/** 把渠道配置翻译成第三方请求。返回 { url, init } 或 null（表示没配好）。 */
function buildOutbound(channel, key, target, title, body) {
  switch (channel) {
    case "serverchan": {
      if (!key) return null;
      const url = /^https?:\/\//i.test(key) ? key : `https://sctapi.ftqq.com/${encodeURIComponent(key)}.send`;
      return {
        url,
        init: {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded; charset=utf-8" },
          // Server酱³：title 必填且不能有换行；desp 正文支持 Markdown。
          body: new URLSearchParams({ title: title.slice(0, 32), desp: body }).toString(),
        },
      };
    }
    case "pushplus": {
      if (!key) return null;
      return {
        url: "https://www.pushplus.plus/send",
        init: {
          method: "POST",
          headers: { "content-type": "application/json; charset=utf-8" },
          body: JSON.stringify({ token: key, title, content: body, template: "markdown" }),
        },
      };
    }
    case "feishu": {
      if (!key) return null;
      const url = /^https?:\/\//i.test(key)
        ? key
        : `https://open.feishu.cn/open-apis/bot/v2/hook/${encodeURIComponent(key)}`;
      return {
        url,
        init: {
          method: "POST",
          headers: { "content-type": "application/json; charset=utf-8" },
          body: JSON.stringify({ msg_type: "text", content: { text: `${title}\n\n${body}` } }),
        },
      };
    }
    case "dingtalk": {
      if (!key) return null;
      const url = /^https?:\/\//i.test(key)
        ? key
        : `https://oapi.dingtalk.com/robot/send?access_token=${encodeURIComponent(key)}`;
      return {
        url,
        init: {
          method: "POST",
          headers: { "content-type": "application/json; charset=utf-8" },
          body: JSON.stringify({ msgtype: "text", text: { content: `${title}\n\n${body}` } }),
        },
      };
    }
    case "telegram": {
      if (!key || !target) return null;
      return {
        url: `https://api.telegram.org/bot${encodeURIComponent(key)}/sendMessage`,
        init: {
          method: "POST",
          headers: { "content-type": "application/json; charset=utf-8" },
          // Telegram 纯文本，parse_mode 不设以避开 Markdown 转义问题。
          body: JSON.stringify({ chat_id: target, text: `${title}\n\n${body}` }),
        },
      };
    }
    case "webhook": {
      if (!key) return null;
      return {
        url: key,
        init: {
          method: "POST",
          headers: { "content-type": "application/json; charset=utf-8" },
          body: JSON.stringify({ title, content: body, source: "site-feedback" }),
        },
      };
    }
    default:
      return null;
  }
}

export async function onRequest(context) {
  const { request, env } = context;

  if (request.method !== "POST") {
    return json({ notified: false, error: "method-not-allowed" }, 405);
  }
  if (!sameOrigin(request)) {
    return json({ notified: false, error: "cross-origin" }, 403);
  }

  let payload;
  try {
    const raw = await request.text();
    if (!raw || raw.length > MAX_BODY) {
      return json({ notified: false, error: "bad-body" }, 400);
    }
    payload = JSON.parse(raw);
  } catch {
    return json({ notified: false, error: "bad-body" }, 400);
  }

  const channel = (conf(env, "NOTIFY_CHANNEL") || "serverchan").toLowerCase();
  if (!ALLOWED_CHANNELS.has(channel)) {
    return json({ notified: false, error: "bad-channel-config" }, 200);
  }
  const key = conf(env, "NOTIFY_KEY");
  const target = conf(env, "NOTIFY_TARGET");

  // 一行正文把来源、昵称、邮箱、内容都带上；邮箱是回复口径，服务端要能看到。
  const nick = String(payload.nick || "").slice(0, 60) || "匿名";
  const mail = String(payload.mail || "").slice(0, 120) || "未留邮箱";
  const source = String(payload.source || "").slice(0, 300);
  const content = String(payload.content || "").slice(0, 2000);
  const title = `[站点反馈] ${nick}`;
  const body = [
    `来源页面：${source || "(未知)"}`,
    `昵称：${nick}`,
    `邮箱：${mail}`,
    "",
    content || "(空内容)",
    "",
    `— 来自 ${new URL(context.request.url).hostname} 站点反馈`,
  ].join("\n");

  const outbound = buildOutbound(channel, key, target, title, body);
  if (!outbound) {
    // 没配凭证：静默降级。前端不该因为这个影响「已收到」提示。
    return json({ notified: false, reason: "not-configured", channel });
  }

  try {
    const res = await fetch(outbound.url, {
      ...outbound.init,
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      // 第三方失败也吞掉详情（可能含敏感串），只汇报状态码。
      return json({ notified: false, channel, upstream: res.status });
    }
    return json({ notified: true, channel });
  } catch (e) {
    return json({ notified: false, channel, transport: "error" });
  }
}
