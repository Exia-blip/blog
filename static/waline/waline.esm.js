// Waline 客户端（static/waline/waline.js，UMD 格式）的 ESM 包装。
//
// 为什么需要：reimu 主题用 `await import(url)` 动态加载评论客户端，取 `module.init`。
// 本站的 waline.js 是 UMD/IIFE，直接 import 拿不到具名导出（它挂在 globalThis.Waline 上）。
// 这里先以副作用方式引入 UMD 包，再把全局对象上的 init 转成 ESM 导出。
//
// 版本：与 static/waline/waline.js 同一个包，升级时只换那个文件，本文件不用动。
import "./waline.js";

const Waline = globalThis.Waline;

if (!Waline || typeof Waline.init !== "function") {
  throw new Error("[waline-esm] globalThis.Waline.init 不存在，检查 waline.js 是否加载成功");
}

export const init = Waline.init.bind(Waline);
export const pageviewCount = Waline.pageviewCount;
export const version = Waline.version;

export default Waline;
