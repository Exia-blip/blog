/**
 * Pages 根中间件：旧域名 blog-err.pages.dev 永久 301 到主域 exia.pvf.cc。
 *
 * 背景：blog-err.pages.dev 不是独立项目，而是同一个 `blog` Pages 项目的
 * 默认域名（和 exia.pvf.cc / exia.loc.cc / logr.loc.cc 挂在同一项目下），
 * 所以它直接返回 200 同源内容。CF Pages 面板不能单独关掉默认 pages.dev 域名，
 * 也做不到按 Host 重定向（_redirects 只按路径匹配），只能在中间件里按 Host 判断。
 *
 * 只拦 blog-err.pages.dev：预览部署（*.blog.pages.dev）和其他绑定域一律放行。
 */
export async function onRequest(context) {
  const url = new URL(context.request.url);
  if (url.hostname === "blog-err.pages.dev") {
    return Response.redirect(
      `https://exia.pvf.cc${url.pathname}${url.search}`,
      301,
    );
  }
  return context.next();
}
