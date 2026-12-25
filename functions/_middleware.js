/**
 * Pages 根中间件：旧域名 blog-err.pages.dev 与已失效的 exia.pvf.cc
 * 永久 301 到当前可用域 exia.loc.cc。
 *
 * 背景：blog-err.pages.dev 不是独立项目，而是同一个 `blog` Pages 项目的
 * 默认域名（和 exia.loc.cc / logr.loc.cc 挂在同一项目下），
 * 所以它直接返回 200 同源内容。CF Pages 面板不能单独关掉默认 pages.dev 域名，
 * 也做不到按 Host 重定向（_redirects 只按路径匹配），只能在中间件里按 Host 判断。
 *
 * exia.pvf.cc 在 freedns 上已 NXDOMAIN（Status=3，无 A/AAAA/CNAME 记录）；
 * 若将来恢复解析，也统一 301 到 exia.loc.cc，避免站点绝对链接继续指向死域。
 * 预览部署（*.blog.pages.dev）和其他绑定域一律放行。
 */
const CANONICAL_HOST = "exia.loc.cc";
const REDIRECT_HOSTS = new Set(["blog-err.pages.dev", "exia.pvf.cc"]);

export async function onRequest(context) {
  const url = new URL(context.request.url);
  if (REDIRECT_HOSTS.has(url.hostname)) {
    return Response.redirect(
      `https://${CANONICAL_HOST}${url.pathname}${url.search}`,
      301,
    );
  }
  return context.next();
}
