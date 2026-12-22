// src/server.mjs
import http from "node:http";
import os2 from "node:os";
import { readFile as readFile3, writeFile as writeFile3, mkdir as mkdir3, stat, rename } from "node:fs/promises";
import { createWriteStream } from "node:fs";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { accessSync, constants, existsSync } from "node:fs";
import path4 from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

// node_modules/perfect-freehand/dist/esm/index.mjs
var { PI: e } = Math;
var t = e + 1e-4;
var { min: a } = Math;

// src/ui/board.js
var THEM = "#ffb86b";
var rid = () => Math.random().toString(36).slice(2, 10);
var TEMPLATES = {
  blank: () => [],
  system: () => [txt(60, 60, "Client \u2192 Load balancer \u2192 Services \u2192 Data", 22, "#7d8790")],
  tree: () => [box(650, 70, 300, 80, "Key question"), txt(60, 60, "Issue tree: branches should be mutually exclusive and cover everything", 20, "#7d8790")],
  matrix: () => [line(800, 120, 800, 900), line(250, 510, 1350, 510), txt(810, 105, "High impact", 20, "#7d8790"), txt(1230, 540, "Low effort", 20, "#7d8790"), txt(260, 540, "High effort", 20, "#7d8790"), txt(810, 925, "Low impact", 20, "#7d8790")],
  star: () => ["Situation", "Task", "Action", "Result"].flatMap((l, i) => [box(60 + i * 380, 80, 350, 820, ""), txt(80 + i * 380, 120, l, 28, "#9ff0c6")])
};
function box(x, y, w, h, text) {
  return { id: rid(), kind: "rect", x, y, w, h, text, color: "#4b545c", size: 3, author: "template" };
}
function txt(x, y, text, size, color) {
  return { id: rid(), kind: "text", x, y, text, size, color, author: "template" };
}
function line(x1, y1, x2, y2) {
  return { id: rid(), kind: "line", pts: [[x1, y1], [x2, y2]], color: "#4b545c", size: 3, author: "template" };
}
function blankState(template = "blank") {
  return { pages: [{ id: rid(), items: (TEMPLATES[template] || TEMPLATES.blank)() }], page: 0 };
}
function apply(state, op) {
  const page = state.pages[op.page ?? state.page] || state.pages[0];
  switch (op.type) {
    case "add":
      if (!page.items.some((i) => i.id === op.item.id)) page.items.push(op.item);
      break;
    case "del":
      page.items = page.items.filter((i) => !op.ids.includes(i.id));
      break;
    case "update": {
      const i = page.items.findIndex((x) => x.id === op.item.id);
      if (i >= 0) page.items[i] = op.item;
      break;
    }
    case "move":
      for (const it of page.items) if (op.ids.includes(it.id)) shift(it, op.dx, op.dy);
      break;
    case "clear":
      page.items = page.items.filter((i) => op.author && i.author !== op.author);
      break;
    case "newpage":
      state.pages.push({ id: op.id || rid(), items: (TEMPLATES[op.template] || TEMPLATES.blank)() });
      state.page = state.pages.length - 1;
      break;
    case "page":
      state.page = Math.max(0, Math.min(state.pages.length - 1, op.index));
      break;
    case "reset":
      return op.state;
  }
  return state;
}
function shift(it, dx, dy) {
  if (it.pts) it.pts = it.pts.map((p) => [p[0] + dx, p[1] + dy, p[2]]);
  else {
    it.x += dx;
    it.y += dy;
  }
}
function bounds(it) {
  if (it.pts) {
    const xs = it.pts.map((p) => p[0]), ys = it.pts.map((p) => p[1]);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  }
  if (it.kind === "text") return [it.x, it.y - it.size, it.x + it.text.length * it.size * 0.56, it.y + it.size * 0.3];
  return [Math.min(it.x, it.x + it.w), Math.min(it.y, it.y + it.h), Math.max(it.x, it.x + it.w), Math.max(it.y, it.y + it.h)];
}
function parseDrawing(src, known = {}) {
  const ops = [], keys = { ...known };
  for (let raw of src.split("\n")) {
    const lineText = raw.trim();
    if (!lineText || lineText.startsWith("#")) continue;
    const q = lineText.match(/"([^"]*)"/), label = q ? q[1] : "";
    const rest = lineText.replace(/"[^"]*"/, "").trim().split(/\s+/);
    const cmd = rest[0]?.toLowerCase(), num = (s) => s?.split(",").map(Number);
    const at = num(rest[rest.indexOf("at") + 1] || ""), size = num(rest[rest.indexOf("size") + 1] || "");
    const center = (k) => {
      const i = keys[k];
      return i && (i.pts ? i.pts[0] : [i.x + (i.w || 0) / 2, i.y + (i.h || 0) / 2]);
    };
    const edge = (k, toward) => {
      const i = keys[k];
      if (!i) return null;
      const [cx, cy] = center(k), w = Math.abs(i.w || 0) / 2 + 6, h = Math.abs(i.h || 0) / 2 + 6, dx = toward[0] - cx, dy = toward[1] - cy, s = Math.min(w / Math.abs(dx || 1e-6), h / Math.abs(dy || 1e-6));
      return [cx + dx * s, cy + dy * s];
    };
    let item;
    if (["box", "circle", "db", "rect", "ellipse"].includes(cmd) && at?.length === 2) {
      const [w, h] = size?.length === 2 ? size : cmd === "circle" ? [160, 160] : [220, 100];
      item = { id: rid(), kind: cmd === "circle" || cmd === "ellipse" ? "ellipse" : cmd === "db" ? "db" : "rect", x: at[0], y: at[1], w, h, text: label, color: THEM, size: 3, author: "them" };
      if (rest[1] && rest[1] !== "at") keys[rest[1]] = item;
    } else if ((cmd === "note" || cmd === "text") && at?.length === 2) {
      item = cmd === "note" ? { id: rid(), kind: "note", x: at[0], y: at[1], w: 220, h: 140, text: label, color: "#ffe66d", author: "them" } : { id: rid(), kind: "text", x: at[0], y: at[1], text: label, size: size?.[0] || 26, color: THEM, author: "them" };
    } else if (cmd === "arrow" && rest[2] === "->") {
      const a2 = center(rest[1]), b = center(rest[3]);
      if (!a2 || !b) continue;
      item = { id: rid(), kind: "arrow", pts: [edge(rest[1], b), edge(rest[3], a2)], text: label, color: THEM, size: 3, author: "them" };
    } else if (cmd === "line" && rest[2] === "->") {
      item = { id: rid(), kind: "line", pts: [num(rest[1]), num(rest[3])], color: THEM, size: 3, author: "them" };
    } else if (cmd === "underline" && keys[rest[1]]) {
      const [a2, , c, d] = bounds(keys[rest[1]]);
      item = { id: rid(), kind: "line", pts: [[a2, d + 8], [c, d + 8]], color: THEM, size: 4, author: "them" };
    } else if (cmd === "erase") {
      if (rest[1] === "mine" || rest[1] === "all") ops.push({ type: "clear", author: "them" });
      else if (keys[rest[1]]) ops.push({ type: "del", ids: [keys[rest[1]].id] });
      continue;
    } else if (cmd === "page" && rest[1] === "new") {
      ops.push({ type: "newpage", id: rid() });
      continue;
    }
    if (item) {
      item.born = Date.now();
      ops.push({ type: "add", item });
    }
  }
  return { ops, keys };
}
var svgIcon = (d) => `<svg viewBox="0 0 20 20" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
var ICONS = {
  select: svgIcon('<path d="M5 4.5h2.5M12.5 4.5H15M5 15.5h2.5M12.5 15.5H15M4.5 5v2.5M4.5 12.5V15M15.5 5v2.5M15.5 12.5V15"/>'),
  pen: svgIcon('<path d="M13.8 3.6a1.9 1.9 0 0 1 2.6 2.6L7.3 15.3l-3.8 1 1-3.8Z"/><path d="m12 5.4 2.6 2.6"/>'),
  highlight: svgIcon('<path d="m12.8 3.3 3.9 3.9-7.9 7.9-3.9-3.9Z"/><path d="M4.9 11.2 3.2 15l3.8-.5"/><path d="M10.5 16.7h6.3"/>'),
  eraser: svgIcon('<path d="m8.2 16-4.7-4.7a1.8 1.8 0 0 1 0-2.5l6.8-6.8a1.8 1.8 0 0 1 2.5 0l3.7 3.7a1.8 1.8 0 0 1 0 2.5L9.7 16"/><path d="M4 16h12.5"/><path d="m7.2 6.8 5.2 5.2"/>'),
  line: svgIcon('<path d="M4 16 16 4"/>'),
  arrow: svgIcon('<path d="M4.5 15.5 15.5 4.5"/><path d="M9.5 4.5h6v6"/>'),
  rect: svgIcon('<rect x="3.5" y="4.5" width="13" height="11" rx="2"/>'),
  ellipse: svgIcon('<ellipse cx="10" cy="10" rx="6.5" ry="5.5"/>'),
  db: svgIcon('<ellipse cx="10" cy="5.2" rx="5.8" ry="2.4"/><path d="M4.2 5.2v9.6c0 1.3 2.6 2.4 5.8 2.4s5.8-1.1 5.8-2.4V5.2"/><path d="M4.2 10c0 1.3 2.6 2.4 5.8 2.4s5.8-1.1 5.8-2.4"/>'),
  text: svgIcon('<path d="M4.5 5.2V4h11v1.2"/><path d="M10 4v12"/><path d="M7.8 16h4.4"/>'),
  note: svgIcon('<path d="M4 4.5h12v7.8L12.3 16H4Z"/><path d="M12.3 16v-3.7H16"/>'),
  laser: svgIcon('<circle cx="10" cy="10" r="2.2" fill="currentColor" stroke="none"/><path d="M10 3.2v2.1M10 14.7v2.1M3.2 10h2.1M14.7 10h2.1M5.2 5.2l1.5 1.5M13.3 13.3l1.5 1.5M14.8 5.2l-1.5 1.5M6.7 13.3l-1.5 1.5"/>'),
  hand: svgIcon('<path d="M7.5 10.5V5.2a1.1 1.1 0 1 1 2.2 0v4.1M9.7 9.3V4.1a1.1 1.1 0 1 1 2.2 0v5.2M11.9 9.3V5.4a1.1 1.1 0 1 1 2.2 0v5.3M14.1 10.4V7.6a1.1 1.1 0 1 1 2.2 0v4.2c0 2.9-2.1 5.2-5 5.2-2.2 0-3.8-1.2-5-3.3L4.4 10.7a1.1 1.1 0 0 1 1.8-1.2l1.3 1.7"/>'),
  undo: svgIcon('<path d="M7.2 5.2 3.8 8.6 7.2 12"/><path d="M4.2 8.6h7a4.2 4.2 0 1 1 0 8.4H8.4"/>'),
  redo: svgIcon('<path d="m12.8 5.2 3.4 3.4-3.4 3.4"/><path d="M15.8 8.6h-7a4.2 4.2 0 1 0 0 8.4h2.8"/>'),
  fit: svgIcon('<path d="M3.8 7.5V3.8h3.7M16.2 7.5V3.8h-3.7M3.8 12.5v3.7h3.7M16.2 12.5v3.7h-3.7"/>'),
  prev: svgIcon('<path d="M12.2 5.2 7.4 10l4.8 4.8"/>'),
  next: svgIcon('<path d="M7.8 5.2 12.6 10l-4.8 4.8"/>'),
  plus: svgIcon('<path d="M10 4.5v11M4.5 10h11"/>'),
  clear: svgIcon('<path d="M4.5 6h11"/><path d="M8 6V4.4h4V6"/><path d="M6.2 6l.7 9.6a1.2 1.2 0 0 0 1.2 1.1h3.8a1.2 1.2 0 0 0 1.2-1.1l.7-9.6"/><path d="M8.8 9v4.6M11.2 9v4.6"/>'),
  download: svgIcon('<path d="M10 3.8v8.4"/><path d="m6.5 8.8 3.5 3.4 3.5-3.4"/><path d="M4.2 15.8h11.6"/>'),
  sun: svgIcon('<circle cx="10" cy="10" r="3.2"/><path d="M10 2.8v1.8M10 15.4v1.8M2.8 10h1.8M15.4 10h1.8M4.9 4.9l1.3 1.3M13.8 13.8l1.3 1.3M15.1 4.9l-1.3 1.3M6.2 13.8l-1.3 1.3"/>'),
  moon: svgIcon('<path d="M15.6 11.9A6 6 0 0 1 8.1 4.4a6.2 6.2 0 1 0 7.5 7.5Z"/>')
};

// src/paths.mjs
import os from "node:os";
import path from "node:path";
var home = os.homedir();
var platform = process.platform;
var supportDir = process.env.RELAY_DATA || (platform === "darwin" ? path.join(home, "Library", "Application Support", "Relay") : platform === "win32" ? path.join(process.env.APPDATA || path.join(home, "AppData", "Roaming"), "Relay") : path.join(process.env.XDG_CONFIG_HOME || path.join(home, ".config"), "Relay"));
var claudeConfig = platform === "darwin" ? path.join(home, "Library", "Application Support", "Claude", "claude_desktop_config.json") : platform === "win32" ? path.join(process.env.APPDATA || path.join(home, "AppData", "Roaming"), "Claude", "claude_desktop_config.json") : path.join(process.env.XDG_CONFIG_HOME || path.join(home, ".config"), "Claude", "claude_desktop_config.json");
var codexConfig = path.join(process.env.CODEX_HOME || path.join(home, ".codex"), "config.toml");

// src/logos.mjs
import { mkdir, readFile, writeFile, readdir, unlink } from "node:fs/promises";
import path2 from "node:path";
var WIKI = { "User-Agent": "Relay/1.0 (mock interview Mac app; company logo lookup)" };
var UA = { "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15" };
var BOARDS = /(^|\.)(greenhouse\.io|lever\.co|ashbyhq\.com|myworkdayjobs\.com|workday\.com|smartrecruiters\.com|icims\.com|jobvite\.com|workable\.com|linkedin\.com|indeed\.com|glassdoor\.com|ziprecruiter\.com|joinhandshake\.com|google\.com|simplify\.jobs|wellfound\.com|oraclecloud\.com|taleo\.net|ultipro\.com|bamboohr\.com|rippling\.com)$/i;
var EXT = { "image/png": "png", "image/jpeg": "jpg", "image/svg+xml": "svg", "image/x-icon": "ico", "image/webp": "webp" };
var LOGO_TYPES = Object.fromEntries(Object.entries(EXT).map(([k, v]) => [v, k]));
var slug = (s) => String(s || "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
var publicHost = (h) => /^([a-z0-9-]+\.)+[a-z]{2,}$/i.test(h) && !/\.(local|localhost|internal|lan|home|test)$/i.test(h);
var base = (h) => h.toLowerCase().split(".").slice(-2).join(".");
async function get(url, max = 3e6, wait = 8e3) {
  const u = new URL(url);
  if (u.protocol !== "https:" || !publicHost(u.hostname)) throw Error("not a public site");
  const res = await fetch(u, { headers: /(^|\.)(wikidata|wikimedia)\.org$/.test(u.hostname) ? WIKI : UA, signal: AbortSignal.timeout(wait) });
  if (!res.ok || !publicHost(new URL(res.url).hostname)) throw Error("HTTP " + res.status);
  const bytes = Buffer.from(await res.arrayBuffer());
  if (bytes.length > max) throw Error("too big");
  return { bytes, url: res.url };
}
function sniff(b) {
  if (b.length > 24 && b.readUInt32BE(0) === 2303741511) return { type: "image/png", size: Math.min(b.readUInt32BE(16), b.readUInt32BE(20)) };
  if (b[0] === 255 && b[1] === 216) return { type: "image/jpeg", size: 180 };
  if (b.length > 22 && b.readUInt32LE(0) === 65536) {
    let size = 0;
    for (let i = 0; i < b.readUInt16LE(4) && 6 + i * 16 < b.length; i++) size = Math.max(size, b[6 + i * 16] || 256);
    return { type: "image/x-icon", size };
  }
  if (b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP") return { type: "image/webp", size: 180 };
  if (/^\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE svg[^>]*>\s*)?<svg[\s>]/i.test(b.toString("utf8", 0, 2e3))) return { type: "image/svg+xml", size: 512 };
  return null;
}
async function image(url) {
  const { bytes } = await get(url);
  const kind = sniff(bytes);
  return kind && { bytes, ...kind };
}
function iconLinks(html, from) {
  const out = [];
  for (const [tag] of html.matchAll(/<link\b[^>]*>/gi)) {
    const at = (k) => (tag.match(new RegExp(`\\b${k}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, "i")) || []).slice(2).find(Boolean) || "";
    const rel = at("rel").toLowerCase(), href = at("href").replace(/&amp;/g, "&");
    if (!href || !/icon/.test(rel) || /mask-icon/.test(rel)) continue;
    const px = +(at("sizes").match(/\d+/) || [0])[0];
    out.push({ url: new URL(href, from).href, rank: /apple-touch/.test(rel) ? 1e3 + px : /svg/.test(at("type") + href) ? 900 : px });
  }
  return out.sort((a2, b) => b.rank - a2.rank).slice(0, 4);
}
async function fromSite(host) {
  let page;
  for (const h of [host, "www." + host]) {
    try {
      page = await get("https://" + h + "/");
      break;
    } catch {
    }
  }
  const home2 = page?.url || `https://${host}/`, links = page ? iconLinks(page.bytes.toString("utf8"), home2) : [];
  const tries = [...links.map((l) => l.url), new URL("/apple-touch-icon.png", home2).href, new URL("/favicon.ico", home2).href];
  const found = (await Promise.all([...new Set(tries)].map((u) => image(u).catch(() => null)))).filter(Boolean);
  return found.sort((a2, b) => b.size - a2.size)[0] || null;
}
async function fromWikidata(name, host) {
  const api2 = (q) => get("https://www.wikidata.org/w/api.php?format=json&" + new URLSearchParams(q)).then((r) => JSON.parse(r.bytes));
  const hits = (await api2({ action: "query", list: "search", srsearch: `${name} haswbstatement:P154`, srlimit: 5 })).query?.search?.map((x) => x.title) || [];
  if (!hits.length) return null;
  const { entities } = await api2({ action: "wbgetentities", ids: hits.join("|"), props: "claims" });
  for (const id of hits) {
    const claims = entities[id]?.claims || {}, value = (p) => {
      const now = (claims[p] || []).filter((c) => c.rank !== "deprecated" && !c.qualifiers?.P582), best = now.filter((c) => c.rank === "preferred");
      return (best.length ? best : now).map((c) => c.mainsnak?.datavalue?.value).filter(Boolean);
    };
    if (!value("P856").some((u) => {
      try {
        return base(new URL(u).hostname) === base(host);
      } catch {
        return false;
      }
    })) continue;
    const file = value("P154").at(-1);
    if (!file) continue;
    const at = "https://commons.wikimedia.org/wiki/Special:FilePath/" + encodeURIComponent(file);
    return image(at).catch(() => null).then((x) => x || image(at + "?width=500"));
  }
  return null;
}
function siteOf(name, hint = "") {
  try {
    const h = new URL(/^https?:/.test(hint) ? hint : "https://" + hint).hostname.replace(/^www\./, "");
    if (publicHost(h) && !BOARDS.test(h)) return h.replace(/^(jobs|careers|career|boards|apply|join)\./, "");
  } catch {
  }
  const word = String(name || "").toLowerCase().normalize("NFKD").replace(/\b(inc|llc|corp|corporation|co|ltd|technologies|the)\b\.?/g, "").replace(/[^a-z0-9]/g, "");
  return word ? word + ".com" : "";
}
var SHARP = 128;
var busy = /* @__PURE__ */ new Map();
var missed = /* @__PURE__ */ new Map();
async function logo(dir, name, hint) {
  const host = siteOf(name, hint);
  if (!host) return null;
  const key = slug(host), saved = (await readdir(dir).catch(() => [])).find((f) => f.startsWith(key + "."));
  const old = saved && { bytes: await readFile(path2.join(dir, saved)), type: LOGO_TYPES[saved.split(".").pop()] };
  if (old && (sniff(old.bytes)?.size || 0) >= SHARP) return old;
  if (Date.now() - (missed.get(key) || 0) < 36e5) return old || null;
  if (!busy.has(key)) busy.set(key, (async () => {
    const [own, wiki] = await Promise.all([fromSite(host).catch(() => null), fromWikidata(name, host).catch(() => null)]);
    const best = [own?.size >= 180 && own, wiki?.size >= SHARP && wiki, own?.size >= SHARP && own].find(Boolean);
    if (!best) {
      missed.set(key, Date.now());
      return old || null;
    }
    await mkdir(dir, { recursive: true });
    for (const f of await readdir(dir)) if (f.startsWith(key + ".")) await unlink(path2.join(dir, f)).catch(() => {
    });
    await writeFile(path2.join(dir, `${key}.${EXT[best.type]}`), best.bytes);
    return best;
  })().finally(() => busy.delete(key)));
  return busy.get(key);
}

// src/places.mjs
import { readFile as readFile2, writeFile as writeFile2, mkdir as mkdir2 } from "node:fs/promises";
import path3 from "node:path";
var CITIES = [
  ["new york", "nyc", "manhattan", "brooklyn", 40.71, -74.01],
  ["san francisco", "sf", "bay area", 37.77, -122.42],
  ["seattle", 47.61, -122.33],
  ["los angeles", "la", "santa monica", 34.05, -118.24],
  ["boston", "cambridge, ma", 42.36, -71.06],
  ["chicago", 41.88, -87.63],
  ["austin", 30.27, -97.74],
  ["denver", "boulder", 39.74, -104.99],
  ["washington", "dc", "arlington", "reston", "mclean", 38.91, -77.04],
  ["atlanta", 33.75, -84.39],
  ["dallas", "fort worth", 32.78, -96.8],
  ["houston", 29.76, -95.37],
  ["miami", 25.76, -80.19],
  ["palo alto", "menlo park", "mountain view", "sunnyvale", "cupertino", 37.42, -122.12],
  ["san jose", 37.34, -121.89],
  ["oakland", "berkeley", 37.8, -122.27],
  ["san diego", 32.72, -117.16],
  ["irvine", "orange county", 33.68, -117.83],
  ["riverside", 33.95, -117.4],
  ["phoenix", "scottsdale", "tempe", 33.45, -112.07],
  ["salt lake city", "lehi", 40.76, -111.89],
  ["portland", 45.52, -122.68],
  ["minneapolis", 44.98, -93.27],
  ["detroit", "ann arbor", 42.33, -83.05],
  ["pittsburgh", 40.44, -80],
  ["philadelphia", 39.95, -75.17],
  ["raleigh", "durham", "research triangle", 35.78, -78.64],
  ["nashville", 36.16, -86.78],
  ["charlotte", 35.23, -80.84],
  ["columbus", 39.96, -83],
  ["st. louis", "st louis", 38.63, -90.2],
  ["kansas city", 39.1, -94.58],
  ["las vegas", 36.17, -115.14],
  ["sacramento", 38.58, -121.49],
  ["new jersey", "jersey city", "princeton", 40.73, -74.07],
  ["baltimore", 39.29, -76.61],
  ["toronto", 43.65, -79.38],
  ["vancouver", 49.28, -123.12],
  ["montreal", 45.5, -73.57],
  ["waterloo", 43.46, -80.52],
  ["mexico city", 19.43, -99.13],
  ["london", 51.51, -0.13],
  ["dublin", 53.35, -6.26],
  ["paris", 48.86, 2.35],
  ["berlin", 52.52, 13.4],
  ["munich", 48.14, 11.58],
  ["amsterdam", 52.37, 4.9],
  ["zurich", 47.38, 8.54],
  ["stockholm", 59.33, 18.07],
  ["copenhagen", 55.68, 12.57],
  ["madrid", 40.42, -3.7],
  ["barcelona", 41.39, 2.17],
  ["lisbon", 38.72, -9.14],
  ["milan", 45.46, 9.19],
  ["warsaw", 52.23, 21.01],
  ["tel aviv", 32.09, 34.78],
  ["dubai", 25.2, 55.27],
  ["bangalore", "bengaluru", 12.97, 77.59],
  ["hyderabad", 17.39, 78.49],
  ["mumbai", 19.08, 72.88],
  ["delhi", "gurgaon", "gurugram", "noida", 28.61, 77.21],
  ["singapore", 1.35, 103.82],
  ["hong kong", 22.32, 114.17],
  ["tokyo", 35.68, 139.69],
  ["seoul", 37.57, 126.98],
  ["shanghai", 31.23, 121.47],
  ["beijing", 39.9, 116.41],
  ["shenzhen", 22.54, 114.06],
  ["taipei", 25.03, 121.57],
  ["sydney", -33.87, 151.21],
  ["melbourne", -37.81, 144.96],
  ["auckland", -36.85, 174.76],
  ["sao paulo", "s\xE3o paulo", -23.55, -46.63],
  ["buenos aires", -34.6, -58.38],
  ["lagos", 6.52, 3.38],
  ["nairobi", -1.29, 36.82],
  ["cape town", -33.92, 18.42],
  ["johannesburg", -26.2, 28.05]
];
var byName = new Map(CITIES.flatMap((c) => {
  const [lat, lon] = c.slice(-2);
  return c.slice(0, -2).map((n) => [n, { lat, lon, label: c[0].replace(/\b\w/g, (x) => x.toUpperCase()) }]);
}));
function city(location) {
  const text = String(location || "").toLowerCase();
  for (const part of text.split(/[\/;|·]| or |,\s*(?=[a-z ]{4,})/)) {
    const t2 = part.trim().replace(/\s*\(.*\)$/, "").replace(/,\s*[a-z]{2}$/, "").trim();
    if (byName.has(t2)) return byName.get(t2);
  }
  for (const [n, v] of byName) if (n.length > 3 && new RegExp(`\\b${n.replace(/\./g, "\\.")}\\b`).test(text)) return v;
  return null;
}
var WIKI2 = { "User-Agent": "Relay/1.0 (mock interview Mac app; company headquarters lookup)" };
async function api(q) {
  const res = await fetch("https://www.wikidata.org/w/api.php?format=json&" + new URLSearchParams(q), { headers: WIKI2, signal: AbortSignal.timeout(8e3) });
  if (!res.ok) throw Error("wikidata " + res.status);
  return res.json();
}
var base2 = (h) => h.replace(/^www\./, "").split(".").slice(-2).join(".");
async function headquarters(name, host) {
  const hits = (await api({ action: "query", list: "search", srsearch: `${name} haswbstatement:P159`, srlimit: 5 })).query?.search?.map((x) => x.title) || [];
  if (!hits.length) return null;
  const { entities } = await api({ action: "wbgetentities", ids: hits.join("|"), props: "claims" });
  for (const id of hits) {
    const claims = entities[id]?.claims || {}, values = (p) => (claims[p] || []).filter((c) => c.rank !== "deprecated" && !c.qualifiers?.P582).map((c) => c.mainsnak?.datavalue?.value).filter(Boolean);
    if (!values("P856").some((u) => {
      try {
        return base2(new URL(u).hostname) === base2(host);
      } catch {
        return false;
      }
    })) continue;
    const hq = values("P159").at(-1)?.id;
    if (!hq) continue;
    const place2 = (await api({ action: "wbgetentities", ids: hq, props: "claims|labels", languages: "en" })).entities[hq];
    const at = place2?.claims?.P625?.[0]?.mainsnak?.datavalue?.value;
    if (at) return { lat: +at.latitude.toFixed(3), lon: +at.longitude.toFixed(3), label: place2.labels?.en?.value || "", hq: true };
  }
  return null;
}
var cache = null;
var busy2 = /* @__PURE__ */ new Map();
async function place(dir, { name = "", site = "", location = "" }) {
  const typed = city(location);
  if (typed) return typed;
  if (/^\s*(fully\s+)?remote\b/i.test(location)) return { remote: true };
  const host = siteOf(name, site);
  if (!host) return null;
  const file = path3.join(dir, "places.json");
  cache ||= JSON.parse(await readFile2(file, "utf8").catch(() => "{}"));
  if (host in cache && (cache[host] || Date.now() - (cache["~" + host] || 0) < 864e5)) return cache[host];
  if (!busy2.has(host)) busy2.set(host, headquarters(name, host).catch(() => null).then(async (found) => {
    cache[host] = found;
    if (!found) cache["~" + host] = Date.now();
    await mkdir2(dir, { recursive: true });
    await writeFile2(file, JSON.stringify(cache));
    return found;
  }).finally(() => busy2.delete(host)));
  return busy2.get(host);
}

// src/server.mjs
process.chdir(path4.dirname(fileURLToPath(import.meta.url)));
var native = process.argv[2] === "native";
var PAD_PORT = +(process.env.RELAY_PAD_PORT || 47800);
var token = "";
try {
  token = (await readFile3(supportDir + "/pad-token", "utf8")).trim();
} catch {
}
if (!/^[a-f0-9]{32}$/.test(token)) {
  token = randomBytes(16).toString("hex");
  await mkdir3(supportDir, { recursive: true });
  await writeFile3(supportDir + "/pad-token", token, { mode: 384 });
}
var board = blankState();
var room = {};
var folder = "";
var drawSeen = 0;
var drawKeys = {};
var clients = /* @__PURE__ */ new Set();
function send(c, msg) {
  c.res.write("data: " + JSON.stringify(msg) + "\n\n");
}
function broadcast(msg, except) {
  for (const c of clients) if (c.id !== except) send(c, msg);
}
var TYPES = { glb: "model/gltf-binary", html: "text/html; charset=utf-8", js: "text/javascript", mjs: "text/javascript", css: "text/css", wav: "audio/wav", wasm: "application/wasm", png: "image/png", jpg: "image/jpeg", webp: "image/webp", json: "application/json", webmanifest: "application/manifest+json", zip: "application/zip", bin: "application/octet-stream", svg: "image/svg+xml", txt: "text/plain", woff2: "font/woff2" };
var PAD_FILES = /^(cast\/[\w.\/-]+\.(glb|png|jpg|webp|json|wasm|js)|pad\.html|js\/[\w-]+\.js|app\.css|fonts\/[\w-]+\.woff2|view\.html|view\.js|manifest\.webmanifest|icon-\d+\.png)$/;
var MODELS = /^(onnx-community|Xenova)\/whisper-(tiny|base|small)(\.en)?\/(onnx\/)?[\w.-]+\.(json|onnx|txt)$/;
var fetching = /* @__PURE__ */ new Map();
var EXTRA_PATHS = [
  "/opt/homebrew/bin",
  "/usr/local/bin",
  path4.join(os2.homedir(), ".local", "bin"),
  path4.join(os2.homedir(), ".volta", "bin")
];
function fullPath() {
  const sep = path4.delimiter;
  return [...new Set([...(process.env.PATH || "").split(sep), ...EXTRA_PATHS].filter(Boolean))].join(sep);
}
function findBin(name) {
  const exts = process.platform === "win32" ? [".cmd", ".exe", ""] : [""];
  for (const dir of fullPath().split(path4.delimiter)) {
    for (const ext of exts) {
      const p = path4.join(dir, name + ext);
      try {
        accessSync(p, process.platform === "win32" ? constants.F_OK : constants.X_OK);
        return p;
      } catch {
      }
    }
  }
  return "";
}
var GRADERS = [
  { id: "claude", name: "Claude", provider: "claude", bin: "claude", args: () => ["-p", "--output-format", "text"], stdin: true },
  { id: "codex", name: "ChatGPT (Codex)", provider: "chat", bin: "codex", args: () => ["exec", "--skip-git-repo-check", "--ephemeral", "-"], stdin: true },
  { id: "agy", name: "Antigravity", provider: "gemini", bin: "agy", args: (p) => ["--output-format", "text", "--no-server", "--print-timeout", "110s", "--print=" + p], stdin: false },
  { id: "gemini", name: "Gemini CLI", provider: "gemini", bin: "gemini", args: () => ["-p", ""], stdin: true }
];
function availableGraders() {
  return GRADERS.map((g) => ({ id: g.id, name: g.name, provider: g.provider, ok: !!findBin(g.bin) })).filter((g) => g.ok);
}
function runGrader(id, prompt) {
  const g = GRADERS.find((x) => x.id === id);
  if (!g) return Promise.reject(Error("Unknown grader: " + id));
  const bin = findBin(g.bin);
  if (!bin) return Promise.reject(Error(g.name + " CLI not found on this computer."));
  const env = { ...process.env, PATH: fullPath() };
  for (const k of ["ANTHROPIC_API_KEY", "OPENAI_API_KEY", "GEMINI_API_KEY", "GOOGLE_API_KEY", "GOOGLE_GENAI_API_KEY"]) delete env[k];
  return new Promise((resolve, reject) => {
    const child = spawn(bin, g.args(prompt), { cwd: os2.tmpdir(), env, stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
    let out = "", err = "", done = false;
    const finish = (fn, v) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      fn(v);
    };
    const timer = setTimeout(() => {
      try {
        child.kill("SIGKILL");
      } catch {
      }
      finish(reject, Error(g.name + " timed out after 120s."));
    }, 12e4);
    child.stdout.on("data", (d) => {
      out += d;
      if (out.length > 5e5) out = out.slice(-5e5);
    });
    child.stderr.on("data", (d) => {
      err += d;
      if (err.length > 2e4) err = err.slice(-2e4);
    });
    child.on("error", (e2) => finish(reject, Error(`Failed to run ${g.name}: ${e2.message}`)));
    child.on("close", (code) => {
      if (code === 0 && out.trim()) finish(resolve, out);
      else finish(reject, Error(`${g.name} failed (${code}): ${(err || out || "no output").trim().slice(0, 300)}`));
    });
    if (g.stdin) child.stdin.end(prompt);
    else child.stdin.end();
  });
}
async function model(rel) {
  const file = path4.join(supportDir, "models", ...rel.split("/"));
  try {
    return await readFile3(file);
  } catch {
  }
  if (!fetching.has(rel)) fetching.set(rel, (async () => {
    const [org, repo, ...rest] = rel.split("/");
    const res = await fetch(`https://huggingface.co/${org}/${repo}/resolve/main/${rest.join("/")}`);
    if (!res.ok) throw Object.assign(Error("model " + res.status), { code: res.status === 404 ? "ENOENT" : "EFETCH" });
    await mkdir3(path4.dirname(file), { recursive: true });
    await pipeline(Readable.fromWeb(res.body), createWriteStream(file + ".part"));
    await rename(file + ".part", file);
  })().finally(() => fetching.delete(rel)));
  await fetching.get(rel);
  return readFile3(file);
}
async function body(q) {
  let s = "";
  for await (const chunk of q) {
    s += chunk;
    if (s.length > 4e6) throw Error("too big");
  }
  return s;
}
function handler(isPad) {
  return async (q, r) => {
    const fail = (s, m) => {
      r.writeHead(s);
      r.end(m);
    };
    const url = new URL(q.url, "http://x");
    if (process.env.RELAY_LOG) r.on("finish", () => console.error(q.method, url.pathname, r.statusCode));
    r.setHeader("Cache-Control", "no-store");
    r.setHeader("X-Content-Type-Options", "nosniff");
    if (isPad) {
      const cookie = /relay_k=([a-f0-9]{32})/.exec(q.headers.cookie || "")?.[1];
      const given = url.searchParams.get("k");
      if (given === token) r.setHeader("Set-Cookie", `relay_k=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=31536000`);
      else if (cookie !== token) return fail(401, "Open the link or scan the QR code shown in Relay on your computer.");
    } else {
      if (q.headers.host !== "127.0.0.1:" + local.address().port) return fail(403, "Invalid host");
      r.setHeader("X-Frame-Options", "DENY");
    }
    if (q.method !== "GET" && q.headers.origin && q.headers.origin !== "http://" + q.headers.host) return fail(403, "Wrong site");
    try {
      if (url.pathname === "/api/events") {
        r.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store", Connection: "keep-alive" });
        const c = { id: url.searchParams.get("id") || Math.random().toString(36), res: r, pad: isPad };
        clients.add(c);
        send(c, { type: "hello", board, room, pads: [...clients].filter((x) => x.pad).length });
        broadcast({ type: "pads", count: [...clients].filter((x) => x.pad).length });
        const ping = setInterval(() => r.write(": ping\n\n"), 15e3);
        q.on("close", () => {
          clearInterval(ping);
          clients.delete(c);
          broadcast({ type: "pads", count: [...clients].filter((x) => x.pad).length });
        });
        return;
      }
      if (q.method === "POST" && url.pathname === "/api/op") {
        const op = JSON.parse(await body(q)), from = q.headers["x-client"] || "";
        if (!op.ephemeral) board = apply(board, op) || board;
        if (op.type === "reset") board = op.state;
        broadcast({ type: "op", op }, from);
        return r.end("ok");
      }
      if (!isPad && q.method === "POST" && url.pathname === "/api/room") {
        const patch = JSON.parse(await body(q));
        Object.assign(room, patch);
        broadcast({ type: "room", room: patch });
        return r.end("ok");
      }
      if (!isPad && q.method === "POST" && url.pathname === "/api/face") {
        broadcast({ type: "face", f: JSON.parse(await body(q)) });
        return r.end("ok");
      }
      if (!isPad && q.method === "POST" && url.pathname === "/api/folder") {
        folder = (await body(q)).trim();
        drawSeen = 0;
        drawKeys = {};
        try {
          drawSeen = (await readFile3(folder + "/draw.txt", "utf8")).length;
        } catch {
        }
        return r.end("ok");
      }
      if (!isPad && url.pathname === "/api/graders" && q.method === "GET") {
        r.setHeader("Content-Type", "application/json");
        return r.end(JSON.stringify({ graders: availableGraders() }));
      }
      if (!isPad && q.method === "POST" && url.pathname === "/api/grade") {
        const { grader, prompt } = JSON.parse(await body(q));
        if (!prompt || typeof prompt !== "string") return fail(400, "Missing prompt");
        try {
          const text = await runGrader(grader, prompt);
          r.setHeader("Content-Type", "application/json");
          return r.end(JSON.stringify({ ok: true, text }));
        } catch (e2) {
          r.writeHead(500, { "Content-Type": "application/json" });
          return r.end(JSON.stringify({ ok: false, error: e2.message }));
        }
      }
      if (!isPad && url.pathname === "/api/place" && q.method === "GET") {
        const g = (k) => (url.searchParams.get(k) || "").slice(0, 200);
        const found = await place(supportDir, { name: g("name"), site: g("site"), location: g("location") }).catch(() => null);
        r.setHeader("Content-Type", "application/json");
        r.setHeader("Cache-Control", "max-age=3600");
        return r.end(JSON.stringify(found));
      }
      if (!isPad && url.pathname === "/api/logo" && q.method === "GET") {
        const found = await logo(path4.join(supportDir, "logos"), (url.searchParams.get("name") || "").slice(0, 80), (url.searchParams.get("site") || "").slice(0, 300));
        if (!found) return fail(404, "No logo");
        r.setHeader("Content-Type", found.type);
        r.setHeader("Cache-Control", "max-age=86400");
        r.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; sandbox");
        return r.end(found.bytes);
      }
      if (!isPad && url.pathname === "/api/pad-info") {
        const urls = [];
        for (const [name, list] of Object.entries(os2.networkInterfaces())) for (const a2 of list || []) {
          if (a2.family !== "IPv4" && a2.family !== 4 || a2.internal) continue;
          if (/^(docker|br-|veth|virbr|vmnet|vboxnet|utun|llw|awdl|bridge|vEthernet)/i.test(name) && !a2.address.startsWith("100.")) continue;
          const lan = /^(en|eth|wl|wlan|Wi-?Fi|Ethernet|WLAN)/i.test(name);
          urls.push({ name: /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(a2.address) ? "Tailscale" : lan ? "Wi-Fi / LAN" : name, url: `http://${a2.address}:${PAD_PORT}/pad.html?k=${token}` });
        }
        urls.sort((a2, b) => (a2.name === "Wi-Fi / LAN" ? 0 : 1) - (b.name === "Wi-Fi / LAN" ? 0 : 1));
        r.setHeader("Content-Type", "application/json");
        return r.end(JSON.stringify({ port: PAD_PORT, urls, listening: pad.listening, pads: [...clients].filter((x) => x.pad).length }));
      }
      if (!isPad && q.method === "GET" && url.pathname.startsWith("/models/")) {
        const rel = decodeURIComponent(url.pathname.slice(8));
        if (!MODELS.test(rel) || rel.includes("..")) return fail(404, "Missing");
        const file2 = await model(rel);
        r.setHeader("Content-Type", rel.endsWith(".json") ? "application/json" : "application/octet-stream");
        return r.end(file2);
      }
      if (q.method !== "GET") return fail(405, "Read only");
      let fp = url.pathname === "/" ? isPad ? "pad.html" : "index.html" : decodeURIComponent(url.pathname.slice(1));
      if (fp.includes("..") || fp.startsWith("/") || fp.includes("\\") || fp.includes(":") || fp === "server.mjs") return fail(404, "Missing");
      if (isPad && !PAD_FILES.test(fp)) return fail(404, "Missing");
      const file = await readFile3(fp);
      r.setHeader("Content-Type", TYPES[fp.split(".").pop()] || "application/octet-stream");
      if (fp.startsWith("cast/")) r.setHeader("Cache-Control", "max-age=86400");
      r.end(file);
    } catch (e2) {
      fail(e2.code === "ENOENT" ? 404 : 500, e2.code === "ENOENT" ? "Missing" : "Server error");
    }
  };
}
setInterval(async () => {
  if (!folder) return;
  try {
    const info = await stat(folder + "/draw.txt");
    if (info.size > 2e5) return;
    const all = await readFile3(folder + "/draw.txt", "utf8");
    if (all.length < drawSeen) drawSeen = 0;
    const end = all.lastIndexOf("\n") + 1;
    const fresh = all.slice(drawSeen, end);
    if (!fresh.trim()) return;
    drawSeen = end;
    const { ops, keys } = parseDrawing(fresh, drawKeys);
    drawKeys = keys;
    for (const op of ops) {
      op.page ??= board.page;
      board = apply(board, op) || board;
      broadcast({ type: "op", op });
    }
  } catch {
  }
}, 700);
var local = http.createServer(handler(false));
var pad = http.createServer(handler(true));
pad.on("error", () => {
});
local.listen(native ? 0 : 8742, "127.0.0.1", () => {
  console.log(local.address().port);
  pad.listen(PAD_PORT, "0.0.0.0");
});
if (native) process.stdin.on("data", () => {
}).on("close", () => process.exit());
