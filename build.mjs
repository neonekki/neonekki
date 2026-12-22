// Draws every card in assets/ from public GitHub data. Local run: GITHUB_TOKEN=$(gh auth token) node build.mjs
import assert from "node:assert";
import { readFileSync, writeFileSync } from "node:fs";

const query = `{ user(login: "neonekki") {
  createdAt
  pullRequests { totalCount }
  issues { totalCount }
  repositories(first: 100, ownerAffiliations: OWNER, privacy: PUBLIC, isFork: false) {
    nodes { name stargazerCount latestRelease { tagName } languages(first: 10) { edges { size node { name } } } }
  }
  contributionsCollection { contributionCalendar { totalContributions weeks { contributionDays { date contributionCount } } } }
} }`;
const res = await fetch("https://api.github.com/graphql", {
  method: "POST",
  headers: { authorization: `Bearer ${process.env.GITHUB_TOKEN}` },
  body: JSON.stringify({ query }),
});
const reply = await res.json();
assert(res.ok && !reply.errors, JSON.stringify(reply));
const user = reply.data.user;
const repos = user.repositories.nodes;
const tools = repos.filter((r) => r.name !== "neonekki");
const calendar = user.contributionsCollection.contributionCalendar;
const days = calendar.weeks.flatMap((w) => w.contributionDays);
const counts = days.map((d) => d.contributionCount);

// ---------- drawing helpers ----------
const GAP = 10; // transparent strip right of and below every card, so the README images form an even grid
const FOIL = ["#2fe6ff", "#4b6bff", "#a64dff", "#ff3fc0", "#ff7547", "#ffc845"];
const file64 = (f) => readFileSync("src/" + f).toString("base64");
const fonts = [["regular", 400], ["bold", 700]].map(([f, w]) =>
  `@font-face{font-family:n;font-weight:${w};src:url(data:font/woff2;base64,${file64(f + ".woff2")})}`).join("");
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => "&#" + c.charCodeAt(0) + ";");
const t = (x, y, s, { size = 13, fill = "#8c8c8c", bold = false, end = false, mid = false, extra = "" } = {}) =>
  `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}"${bold ? ' font-weight="700"' : ""}${end ? ' text-anchor="end"' : mid ? ' text-anchor="middle"' : ""} ${extra}>${esc(s)}</text>`;
const image = (x, y, w, h, f, extra = "") =>
  `<image x="${x}" y="${y}" width="${w}" height="${h}" href="data:image/webp;base64,${file64(f)}" ${extra}/>`;
const icon = (x, y, d, s = 1.5) =>
  `<path transform="translate(${x} ${y}) scale(${s})" d="${d}" fill="none" stroke="#fff" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>`;
// w and h include the gap
const card = (name, w, h, label, body, css = "") => {
  const cw = w - GAP, ch = h - GAP;
  const stops = FOIL.map((c, i) => `<stop offset="${i / (FOIL.length - 1)}" stop-color="${c}"/>`).join("");
  writeFileSync(`assets/${name}.svg`, `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}">
<style>${fonts}text{font-family:n,"Cascadia Mono",Consolas,Menlo,monospace;white-space:pre}${css}@media (prefers-reduced-motion:reduce){*{animation:none!important}}</style>
<defs><linearGradient id="foil" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="${cw}" y2="0">${stops}</linearGradient><clipPath id="c"><rect width="${cw}" height="${ch}" rx="8"/></clipPath></defs>
<rect width="${cw}" height="${ch}" rx="8" fill="#000"/><g clip-path="url(#c)">${body}</g>
<rect x=".5" y=".5" width="${cw - 1}" height="${ch - 1}" rx="7.5" fill="none" stroke="#1f1f1f"/></svg>\n`);
};
const hue = (k) => { // foil colour at 0..1
  const p = Math.min(0.9999, Math.max(0, k)) * (FOIL.length - 1), i = Math.floor(p), f = p - i;
  const at = (j, o) => parseInt(FOIL[j].slice(o, o + 2), 16);
  return "#" + [1, 3, 5].map((o) => Math.round(at(i, o) * (1 - f) + at(i + 1, o) * f).toString(16).padStart(2, "0")).join("");
};
const shade = (c, k) => "#" + [1, 3, 5].map((o) => Math.round(parseInt(c.slice(o, o + 2), 16) * k).toString(16).padStart(2, "0")).join("");
const fmt = (n) => n.toLocaleString("en-US");
const day = (d) => new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

// ---------- numbers ----------
// The Actions token can't read star dates, so they are kept in stars.json and new stars are dated when first seen.
const history = JSON.parse(readFileSync("stars.json", "utf8"));
const stars = repos.reduce((n, r) => n + r.stargazerCount, 0);
while (history.length < stars) history.push(new Date().toISOString());
history.length = stars;
writeFileSync("stars.json", JSON.stringify(history, null, 1) + "\n");

const streaks = (list) => {
  let run = 0, longest = 0;
  for (const n of list) longest = Math.max(longest, (run = n ? run + 1 : 0));
  // today may still be empty without breaking the streak
  if (!run) for (let i = list.length - 2; i >= 0 && list[i]; i--) run++;
  return { current: run, longest };
};
assert.deepEqual(streaks([1, 1, 1, 0, 1, 1]), { current: 2, longest: 3 });
assert.deepEqual(streaks([0, 1, 1, 0]), { current: 2, longest: 2 });
assert.deepEqual(streaks([1, 0, 0]), { current: 0, longest: 1 });
const streak = streaks(counts);
const best = Math.max(...counts);
const months = Math.floor((Date.now() - Date.parse(user.createdAt)) / (864e5 * 30.4375));
const bytes = {};
for (const r of tools) for (const e of r.languages.edges) bytes[e.node.name] = (bytes[e.node.name] ?? 0) + e.size;
const langs = Object.entries(bytes).sort((a, b) => b[1] - a[1]);
const allBytes = langs.reduce((n, l) => n + l[1], 0);

// ---------- terminal ----------
{
  const rows = [
    ["os", "Windows 11", "tools", `${tools.length} public`],
    ["location", "Kosovo", "stars", fmt(stars)],
    ["uptime", `${Math.floor(months / 12)} years, ${months % 12} months`, "contributions", `${fmt(calendar.totalContributions)} in 12 months`],
    ["languages", "C++, C#, TypeScript", "streak", `${streak.current} days`],
    ["ui", "WinUI 3, WPF, Win32", "building", "NeonTools"],
    ["focus", "display, power, BIOS", "discord", "@neonekki"],
  ];
  const line = (x, y, k, v) => t(x, y, k, { size: 14, fill: "url(#foil)" }) +
    t(x + (k.length + 1) * 8.4, y, ".".repeat(42 - k.length - v.length - 2), { size: 14, fill: "#333" }) +
    t(x + 353, y, v, { size: 14, fill: "#fff", end: true });
  const says = ["Tools for what Windows should already do.", "Small, native and open source.", "Found a bug? Open an issue."];
  const each = 5, total = says.length * each;
  const typed = says.map((s, i) => `<g class="say" style="animation-delay:${i * each}s"><clipPath id="t${i}"><rect class="type" style="animation-delay:${i * each}s" x="40" y="268" width="${(s.length * 8.4).toFixed(1)}" height="24"/></clipPath>${t(40, 285, s, { size: 14, fill: "#fff", extra: `clip-path="url(#t${i})"` })}</g>`).join("");
  card("terminal", 840, 324, "Terminal: " + rows.map((r) => `${r[0]} ${r[1]}, ${r[2]} ${r[3]}`).join(", "),
    `<rect width="830" height="38" fill="#0b0b0b"/><path d="M0 38.5H830" stroke="#1f1f1f"/>` +
    t(20, 24, "neonekki@github", { fill: "#fff", bold: true }) + t(148, 24, "~", {}) +
    `<path d="M722 19.5h10M759.500 14.500h9v9h-9zM796 14.500l9.500 9.500m0-9.500l-9.500 9.500" fill="none" stroke="#8c8c8c"/>` +
    t(20, 70, ">", { size: 14, fill: "url(#foil)", bold: true }) + t(40, 70, "fetch neonekki", { size: 14, fill: "#fff" }) +
    rows.map((r, i) => line(20, 104 + i * 26, r[0], r[1]) + line(457, 104 + i * 26, r[2], r[3])).join("") +
    t(20, 285, ">", { size: 14, fill: "url(#foil)", bold: true }) + typed,
    `.say{opacity:0;animation:say ${total}s step-end infinite}.say:first-of-type{opacity:1}@keyframes say{0%{opacity:1}${(100 / says.length).toFixed(2)}%{opacity:0}}.type{animation:type ${total}s infinite both}@keyframes type{0%{transform:translateX(-380px);animation-timing-function:steps(45)}${(28 / says.length).toFixed(1)}%,100%{transform:none}}`);
}

// ---------- projects ----------
const meta = (name) => {
  const r = tools.find((x) => x.name === name);
  assert(r, "missing repo " + name);
  const lang = r.languages.edges.toSorted((a, b) => b.size - a.size)[0]?.node.name;
  return [lang, r.latestRelease?.tagName, `★ ${r.stargazerCount}`].filter(Boolean).join(" · ");
};
const suite = [
  ["ResolutionHub", "Custom and scaled resolutions,", "built on CRU and SRE by ToastyX."],
  ["SwiftRes", "Switch resolution from the desktop", "right-click menu."],
  ["FlipModelSwitcher", "Choose how each fullscreen game", "presents its frames."],
  ["OpenNvramEditor", "Edit AMI BIOS settings, with a review", "and a backup before every write."],
];
for (const [name, a, b] of suite)
  card(name, 420, 390, `${name}: ${a} ${b} ${meta(name)}`,
    image(0, 0, 410, 254, name + ".webp") + `<path d="M0 254.500H410" stroke="#1f1f1f"/><rect y="255" width="410" height="126" fill="#0b0b0b"/>` +
    image(18, 274, 44, 44, name + "-icon.webp") + t(76, 291, name, { size: 17, fill: "#fff", bold: true }) + t(76, 311, meta(name), { size: 12 }) +
    t(18, 341, a, { fill: "#bebebe" }) + t(18, 359, b, { fill: "#bebebe" }));

{
  const parts = [["NeonStart", "Start menu and search"], ["NeonSnip", "screenshots and markup"], ["NeonBar", "taskbar styling"], ["Hub", "one settings window"]];
  card("NeonTools", 840, 190, "NeonTools: small Windows 11 tools that live in one tray icon. " + parts.map((p) => p.join(": ")).join(", "),
    '<rect width="830" height="180" fill="#0b0b0b"/>' + image(22, 26, 128, 128, "NeonTools-icon.webp") +
    t(174, 60, "NeonTools", { size: 26, fill: "#fff", bold: true }) + '<rect x="328" y="41.500" width="58" height="22" rx="5" fill="none" stroke="#3a3a3a"/>' + t(357, 57, "alpha", { size: 12, fill: "#bebebe", mid: true }) +
    t(174, 92, "Small Windows 11 tools that", { fill: "#bebebe", size: 14 }) + t(174, 112, "live in one tray icon.", { fill: "#bebebe", size: 14 }) + t(174, 144, meta("NeonTools"), { size: 12 }) +
    '<path d="M446.500 24V156" stroke="#1f1f1f"/>' +
    parts.map(([k, v], i) => t(476, 50 + i * 30, k, { size: 14, fill: "url(#foil)", bold: true }) + t(576, 50 + i * 30, v, { size: 14, fill: "#bebebe" })).join(""));
}

const small = [
  ["AnticheatManager", "One-click profiles for VBS,", "BIOS and anticheats.", "M12 3l8 3v6c0 5-3.500 7.500-8 9-4.500-1.500-8-4-8-9V6zM9 12l2.200 2.200L15 10.500"],
  ["TaskbarLite", "Transparent taskbar for", "Windows 11.", "M3 5h18v14H3zM3 15h18M7 17h.01M11 17h2"],
  ["PowerPlanHub", "Edit, compare and import", "Windows power plans.", "M13 3L5 13.500h6L10.500 21 19 10.500h-6z"],
  ["PowerPlanImporter", "Imports power plans that", "fail after updates.", "M12 3v11M8 10.500l4 4 4-4M4 16v4h16v-4"],
  ["NvidiaControlPanelOnDemand", "NVIDIA services run only", "while the panel is open.", "M12 3v8M7 6.300a8 8 0 1 0 10 0"],
  ["opencode-token-hud", "Token status band for", "OpenCode Desktop.", "M4 17a8.500 8.500 0 1 1 16 0M12 15l4-5M12 15h.01"],
];
for (const [name, a, b, d] of small)
  card(name, 280, 168, `${name}: ${a} ${b} ${meta(name)}`,
    '<rect width="270" height="158" fill="#0b0b0b"/>' + icon(16, 14, d, 1.25) + t(254, 34, meta(name), { size: 11, end: true }) +
    t(18, 76, name, { size: 14.5, fill: "#fff", bold: true }) + t(18, 104, a, { fill: "#bebebe" }) + t(18, 123, b, { fill: "#bebebe" }));

// ---------- trophies ----------
{
  const items = [
    ["tools", tools.length, "M14.500 6.500a4 4 0 0 0-5 5L4 17l3 3 5.500-5.500a4 4 0 0 0 5-5L15 12l-3-3z"],
    ["stars", stars, "M12 3.500l2.600 5.400 5.900.8-4.300 4.100 1.100 5.900L12 16.800l-5.300 2.900 1.100-5.900L3.500 9.700l5.900-.8z"],
    ["contributions", calendar.totalContributions, "M3 12h5M16 12h5M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z"],
    ["pull requests", user.pullRequests.totalCount, "M6 8v13M6 3a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5M18 16a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5M18 16V9a3 3 0 0 0-3-3h-3M14 3.500L11.500 6 14 8.500"],
    ["issues", user.issues.totalCount, "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 11.500v1"],
    ["best day", best, "M12 3c1 4 5 5.500 5 10.500a5 5 0 0 1-10 0c0-2 1-3 2-4 .3 1.500 1 2.200 1.800 2.500C10.500 9 11 6 12 3z"],
  ];
  const w = 830 / items.length;
  card("trophies", 840, 160, "Totals: " + items.map((i) => `${i[1]} ${i[0]}`).join(", "), items.map(([k, n, d], i) =>
    (i ? `<path d="M${Math.round(w * i) + 0.5} 0V150" stroke="#1f1f1f"/>` : "") + icon(w * (i + 0.5) - 15, 22, d, 1.25) +
    t(w * (i + 0.5), 94, fmt(n), { size: 28, fill: "url(#foil)", bold: true, mid: true }) + t(w * (i + 0.5), 122, k, { size: 12, mid: true })).join(""));
}

// ---------- skyline: last 26 weeks as towers ----------
{
  const weeks = calendar.weeks.slice(-26), W = 24, G = 4, DX = 10, DY = 11, bx = 32, by = 268;
  const top = Math.sqrt(Math.max(1, ...weeks.flatMap((w) => w.contributionDays.map((d) => d.contributionCount))));
  let out = "";
  for (let r = 0; r < 7; r++) weeks.forEach((w, c) => {
    const d = w.contributionDays[r];
    if (!d) return;
    const n = d.contributionCount, H = n ? 6 + (Math.sqrt(n) / top) * 165 : 0;
    const x = bx + c * (W + G) + (6 - r) * DX * 0.9, y = by - (6 - r) * DY, dx = DX * 0.7, dy = DY * 0.7;
    const col = hue(0.02 + 0.96 * (Math.sqrt(n) / top));
    const P = (p) => p.map((q) => q.map((v) => v.toFixed(1)).join(" ")).join("L");
    const lid = (h) => P([[x, y - h], [x + W, y - h], [x + W + dx, y - h - dy], [x + dx, y - h - dy]]);
    out += n
      ? `<g class="up" style="animation-delay:${(c * 0.02 + r * 0.05).toFixed(2)}s"><path d="M${P([[x, y], [x + W, y], [x + W, y - H], [x, y - H]])}Z" fill="${shade(col, 0.5)}"/><path d="M${P([[x + W, y], [x + W + dx, y - dy], [x + W + dx, y - dy - H], [x + W, y - H]])}Z" fill="${shade(col, 0.28)}"/><path d="M${lid(H)}Z" fill="${col}"/></g>`
      : `<path d="M${lid(0)}Z" fill="#0d0d0d" stroke="#1f1f1f" stroke-width=".8"/>`;
  });
  card("skyline", 840, 310, `Contribution skyline: ${calendar.totalContributions} contributions in the last year, best day ${best}`,
    out + t(20, 34, "Skyline", { size: 15, fill: "#fff", bold: true }) + t(20, 58, "last 26 weeks", { size: 12 }) + t(20, 78, `best day: ${best} on ${day(days[counts.indexOf(best)].date)}`, { size: 12 }),
    ".up{animation:up .7s cubic-bezier(.16,1,.3,1) backwards;transform-box:fill-box;transform-origin:50% 100%}@keyframes up{from{transform:scaleY(0)}}");
}

// ---------- half-width stats ----------
const half = (name, title, sub, body, label) =>
  card(name, 420, 230, `${title}: ${label}`, t(20, 34, title, { size: 15, fill: "#fff", bold: true }) + t(390, 34, sub, { size: 12, end: true }) + body);

{
  const R = 52, C = 2 * Math.PI * R, k = streak.longest ? streak.current / streak.longest : 0;
  const stat = (y, k, v) => t(180, y, k) + t(390, y, v, { fill: "#fff", size: 15, bold: true, end: true });
  half("streak", "Streak", "last 12 months", `<circle cx="86" cy="128" r="${R}" fill="none" stroke="#1f1f1f" stroke-width="7"/><circle cx="86" cy="128" r="${R}" fill="none" stroke="url(#ring)" stroke-width="7" stroke-linecap="round" stroke-dasharray="${(C * k).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 86 128)"/><linearGradient id="ring" x1="0" x2="1">${FOIL.map((c, i) => `<stop offset="${i / 5}" stop-color="${c}"/>`).join("")}</linearGradient>` +
    t(86, 134, streak.current, { size: 34, fill: "#fff", bold: true, mid: true }) + t(86, 153, "days", { size: 12, mid: true }) +
    stat(98, "current", streak.current + " days") + stat(134, "longest", streak.longest + " days") + stat(170, "active days", counts.filter(Boolean).length) +
    '<path d="M180 112.500H390M180 148.500H390" stroke="#1f1f1f"/>', `current ${streak.current} days, longest ${streak.longest} days`);
}
{
  const shown = langs.slice(0, 5), pct = (n) => (n / allBytes) * 100;
  let x = 20;
  const bar = shown.map(([, n], i) => { const w = Math.max(3, (n / allBytes) * 370), s = `<rect x="${x.toFixed(1)}" y="56" width="${Math.max(1, w - 2).toFixed(1)}" height="8" fill="${hue(i / 5)}"/>`; x += w; return s; }).join("");
  half("languages", "Languages", `across ${tools.length} tools`, bar + shown.map(([k, n], i) =>
    `<rect x="20" y="${84 + i * 25}" width="10" height="10" rx="2" fill="${hue(i / 5)}"/>` + t(42, 94 + i * 25, k, { fill: "#fff" }) + t(390, 94 + i * 25, pct(n) < 0.1 ? "<0.1%" : pct(n).toFixed(1) + "%", { end: true })).join(""),
    shown.map(([k, n]) => `${k} ${pct(n).toFixed(1)}%`).join(", "));
}
const area = (points, bottom) => {
  const line = points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join("L");
  return `<path fill="url(#foil)" opacity=".16" d="M${points[0][0]},${bottom}L${line}L${points.at(-1)[0]},${bottom}Z"/><path fill="none" stroke="url(#foil)" stroke-width="2" stroke-linejoin="round" d="M${line}"/>`;
};
const axis = (a) => '<path d="M20 186.500H390" stroke="#1f1f1f"/>' + t(20, 206, a, { size: 12 }) + t(390, 206, "today", { size: 12, end: true });
if (stars) {
  const seen = history.map((d) => Date.parse(d)), start = seen[0] - 864e5, span = Date.now() - start;
  const at = (when, n) => [20 + ((when - start) / span) * 370, 186 - (n / stars) * 122];
  half("stars", "Star history", `${stars} total`, area([at(start, 0), ...seen.flatMap((d, i) => [at(d, i), at(d, i + 1)]), at(Date.now(), stars)], 186) + axis(day(start)), stars + " stars");
}
{
  const last = days.slice(-30), top = Math.sqrt(Math.max(1, ...last.map((d) => d.contributionCount)));
  half("activity", "Activity", "last 30 days", area(last.map((d, i) => [20 + (i / (last.length - 1)) * 370, 186 - (Math.sqrt(d.contributionCount) / top) * 122]), 186) + axis(day(last[0].date)),
    last.reduce((n, d) => n + d.contributionCount, 0) + " contributions in the last 30 days");
}

// ---------- snake ----------
for (const still of [false, true]) {
  const S = 15, ox = 18, oy = 23, LEN = 6, STEP = 0.11;
  const food = calendar.weeks.flatMap((w, x) => w.contributionDays.map((d) => ({ x, y: new Date(d.date).getUTCDay(), n: d.contributionCount })));
  const path = [[-LEN - 2, 3]], eaten = new Map();
  for (const f of [...food.filter((f) => f.n), { x: calendar.weeks.length + LEN + 1, y: 3 }]) {
    if (eaten.has(f.x + "," + f.y)) continue;
    let [x, y] = path.at(-1);
    while (x !== f.x || y !== f.y) {
      if (x !== f.x) x += Math.sign(f.x - x); else y += Math.sign(f.y - y);
      path.push([x, y]);
      if (!eaten.has(x + "," + y)) eaten.set(x + "," + y, path.length - 1);
    }
  }
  const dur = path.length * STEP, top = Math.sqrt(Math.max(1, best));
  const cells = food.map((f) => {
    const c = f.n ? hue(0.02 + 0.96 * (Math.sqrt(f.n) / top)) : "#111";
    const rect = `<rect x="${ox + f.x * S}" y="${oy + f.y * S}" width="12" height="12" rx="2.500" fill="${c}"`;
    return still || !f.n ? rect + "/>" : `${rect}><animate attributeName="fill" calcMode="discrete" values="${c};#111" keyTimes="0;${(eaten.get(f.x + "," + f.y) / path.length).toFixed(4)}" dur="${dur.toFixed(2)}s" repeatCount="indefinite"/></rect>`;
  }).join("");
  const route = "M" + path.map(([x, y]) => `${ox + x * S} ${oy + y * S}`).join("L");
  const body = still ? "" : Array.from({ length: LEN }, (_, i) => {
    const s = 12 - i * 0.9, o = (12 - s) / 2;
    return `<rect x="${o}" y="${o}" width="${s}" height="${s}" rx="3" fill="#fff" opacity="${1 - i * 0.12}"><animateMotion path="${route}" dur="${dur.toFixed(2)}s" begin="${(i * STEP).toFixed(2)}s" repeatCount="indefinite"/></rect>`;
  }).reverse().join("");
  card(still ? "snake-still" : "snake", 840, 158, "Snake eating the contribution graph", cells + body);
}

console.log({ tools: tools.length, stars, contributions: calendar.totalContributions, prs: user.pullRequests.totalCount, issues: user.issues.totalCount, streak });
