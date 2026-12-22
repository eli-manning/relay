// Draws the two land maps the jobs globe is lit with: web/land.png (sharp, 1-bit) and web/land-soft.png (blurred, for coasts).
// node tools/globe/land.mjs   (land outlines: Natural Earth 1:50m via world-atlas, public domain)
import { feature } from 'topojson-client'
import { geoEquirectangular, geoPath } from 'd3-geo'
import sharp from 'sharp'
import fs from 'node:fs'
const W = 8192, H = W / 2
const land = feature(JSON.parse(fs.readFileSync('node_modules/world-atlas/land-50m.json', 'utf8')), 'land')
const d = geoPath(geoEquirectangular().scale(W / 2 / Math.PI).translate([W / 2, H / 2]).precision(.1))(land)
const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="100%" height="100%"/><path d="${d}" fill="#fff" stroke="#fff" stroke-width="1.5"/></svg>`)
const flat = await sharp(svg, { limitInputPixels: false, unlimited: true }).greyscale().toBuffer()
await sharp(flat).png({ palette: true, colours: 2, dither: 0, compressionLevel: 9 }).toFile('web/land.png')
await sharp(flat).resize(1024, 512).blur(4.2).greyscale().png({ compressionLevel: 9 }).toFile('web/land-soft.png')
for (const f of ['land', 'land-soft']) console.log(f, Math.round(fs.statSync(`web/${f}.png`).size / 1024), 'KB')
