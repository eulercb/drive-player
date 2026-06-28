// Generates the PWA PNG icons + favicon.svg with zero dependencies.
// Draws a rounded background with a simple "play" triangle.
import { deflateSync } from 'node:zlib'
import { writeFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const PUBLIC = join(dirname(fileURLToPath(import.meta.url)), '..', 'public')
mkdirSync(PUBLIC, { recursive: true })

const BG = [31, 41, 51] // #1f2933
const ACCENT = [59, 161, 255] // #3ba1ff

function crc32(buf) {
  let c = ~0
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i]
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1
  }
  return ~c >>> 0
}

function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length, 0)
  const typeBuf = Buffer.from(type, 'ascii')
  const body = Buffer.concat([typeBuf, data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body), 0)
  return Buffer.concat([len, body, crc])
}

function pngFromPixels(size, pixels) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // RGBA
  // raw scanlines with filter byte 0
  const stride = size * 4
  const raw = Buffer.alloc((stride + 1) * size)
  for (let y = 0; y < size; y++) {
    raw[y * (stride + 1)] = 0
    pixels.copy(raw, y * (stride + 1) + 1, y * stride, y * stride + stride)
  }
  const idat = deflateSync(raw, { level: 9 })
  return Buffer.concat([
    sig,
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

function draw(size) {
  const px = Buffer.alloc(size * size * 4)
  const r = size * 0.22 // corner radius
  const cx = size / 2
  const cy = size / 2
  // triangle vertices (play glyph)
  const tw = size * 0.28
  const th = size * 0.34
  const ax = cx - tw * 0.4
  const set = (x, y, rgb) => {
    const i = (y * size + x) * 4
    px[i] = rgb[0]
    px[i + 1] = rgb[1]
    px[i + 2] = rgb[2]
    px[i + 3] = 255
  }
  const inRounded = (x, y) => {
    const dx = Math.max(r - x, x - (size - r), 0)
    const dy = Math.max(r - y, y - (size - r), 0)
    return dx * dx + dy * dy <= r * r
  }
  const inTriangle = (x, y) => {
    if (x < ax || x > ax + tw) return false
    const t = (x - ax) / tw
    const halfH = (th / 2) * (1 - t)
    return Math.abs(y - cy) <= halfH
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (!inRounded(x, y)) {
        const i = (y * size + x) * 4
        px[i + 3] = 0 // transparent outside rounded square
        continue
      }
      set(x, y, inTriangle(x, y) ? ACCENT : BG)
    }
  }
  return px
}

for (const size of [192, 512]) {
  writeFileSync(join(PUBLIC, `pwa-${size}x${size}.png`), pngFromPixels(size, draw(size)))
}
writeFileSync(join(PUBLIC, 'apple-touch-icon.png'), pngFromPixels(180, draw(180)))

const favicon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <rect width="64" height="64" rx="14" fill="#1f2933"/>
  <path d="M26 20 L46 32 L26 44 Z" fill="#3ba1ff"/>
</svg>
`
writeFileSync(join(PUBLIC, 'favicon.svg'), favicon)

console.log('icons written to', PUBLIC)
