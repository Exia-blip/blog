// 生成占位头像 / favicon（纯 Node，无第三方依赖）
// 用法: node scripts/gen-assets.mjs
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const crcTable = (() => {
    const t = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        t[n] = c;
    }
    return t;
})();

const crc32 = (buf) => {
    let c = -1;
    for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ -1) >>> 0;
};

const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([len, body, crc]);
};

function png(width, height, painter) {
    const raw = Buffer.alloc((width * 4 + 1) * height);
    let o = 0;
    for (let y = 0; y < height; y++) {
        raw[o++] = 0; // filter: none
        for (let x = 0; x < width; x++) {
            const [r, g, b, a] = painter(x, y, width, height);
            raw[o++] = r; raw[o++] = g; raw[o++] = b; raw[o++] = a;
        }
    }
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(width, 0);
    ihdr.writeUInt32BE(height, 4);
    ihdr[8] = 8;   // bit depth
    ihdr[9] = 6;   // color type RGBA
    return Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        chunk('IHDR', ihdr),
        chunk('IDAT', deflateSync(raw, { level: 9 })),
        chunk('IEND', Buffer.alloc(0)),
    ]);
}

// 渐变背景 + 圆角 + 中心菱形标记
function painter(x, y, w, h) {
    const cx = w / 2, cy = h / 2, r = w * 0.2;
    // 圆角矩形遮罩
    const dx = Math.max(Math.abs(x + 0.5 - cx) - (w / 2 - r), 0);
    const dy = Math.max(Math.abs(y + 0.5 - cy) - (h / 2 - r), 0);
    const outside = Math.hypot(dx, dy) > r;
    if (outside) return [0, 0, 0, 0];

    // 45° 渐变: #1f2937 -> #4f46e5
    const t = Math.min(1, Math.max(0, (x + y) / (w + h - 2)));
    const top = [31, 41, 55], bot = [79, 70, 229];
    let rgb = top.map((v, i) => Math.round(v + (bot[i] - v) * t));

    // 中心菱形
    const d = Math.abs(x + 0.5 - cx) + Math.abs(y + 0.5 - cy);
    const inner = w * 0.19;
    if (d < inner) rgb = [255, 255, 255];
    else if (d < inner + w * 0.012) rgb = [255, 255, 255].map((v, i) => Math.round(rgb[i] * 0.6 + v * 0.4));

    // 边缘抗锯齿
    const edge = Math.min(1, r - Math.hypot(dx, dy) + 0.5);
    return [...rgb, Math.round(255 * Math.max(0, Math.min(1, edge)))];
}

const root = resolve(process.cwd());
mkdirSync(resolve(root, 'assets/img'), { recursive: true });
mkdirSync(resolve(root, 'static/img'), { recursive: true });
writeFileSync(resolve(root, 'assets/img/avatar.png'), png(512, 512, painter));
writeFileSync(resolve(root, 'static/img/favicon.png'), png(192, 192, painter));
// iOS「添加到主屏幕」用 180×180；不提供的话系统会拿页面截图缩放，图标会糊
writeFileSync(resolve(root, 'static/img/apple-touch-icon.png'), png(180, 180, painter));
console.log('generated assets/img/avatar.png + static/img/favicon.png + static/img/apple-touch-icon.png');
