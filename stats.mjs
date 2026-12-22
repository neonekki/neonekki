// Redraws the graphs in assets/ from the public GitHub data of one user.
import assert from "node:assert";
import { writeFileSync } from "node:fs";

const query = `{ user(login: "neonekki") {
  repositories(first: 100, ownerAffiliations: OWNER, privacy: PUBLIC, isFork: false) {
    nodes { name stargazerCount }
  }
  contributionsCollection { contributionCalendar { totalContributions weeks { contributionDays { contributionCount } } } }
} }`;
const res = await fetch("https://api.github.com/graphql", {
  method: "POST",
  headers: { authorization: `Bearer ${process.env.GITHUB_TOKEN}` },
  body: JSON.stringify({ query }),
});
const body = await res.json();
assert(res.ok && !body.errors, JSON.stringify(body));
const repos = body.data.user.repositories.nodes;
const calendar = body.data.user.contributionsCollection.contributionCalendar;

const text = (x, y, s, size = 13, cls = "mu", anchor = "start") =>
  `<text class="${cls}" x="${x}" y="${y}" font-size="${size}" text-anchor="${anchor}">${s}</text>`;
const theme = `<style>.fg{fill:#1f2328}.mu{fill:#59636e}.ac{fill:#0969da}.ln{fill:none;stroke:#d1d9e0}.al{fill:none;stroke:#0969da}@media (prefers-color-scheme:dark){.fg{fill:#e6edf3}.mu{fill:#8b949e}.ac{fill:#4493f8}.ln{stroke:#30363d}.al{stroke:#4493f8}}</style>`;
const save = (name, w, h, title, sub, body) =>
  writeFileSync(`assets/${name}.svg`, `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${title}: ${sub}" font-family="'Segoe UI',system-ui,sans-serif">${theme}
<rect class="ln" x=".5" y=".5" width="${w - 1}" height="${h - 1}" rx="10"/>
${text(24, 36, title, 18, "fg")}${text(w - 24, 36, sub, 13, "mu", "end")}${body}</svg>\n`);
const area = (points, bottom) => {
  const line = points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" L");
  return `<path class="ac" opacity=".15" d="M${points[0][0]},${bottom} L${line} L${points.at(-1)[0]},${bottom}Z"/><path class="al" d="M${line}" stroke-width="2" stroke-linejoin="round"/>`;
};
const date = (t) => new Date(t).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });

// REST, because the Actions token may not read other repos' stargazers through GraphQL.
const stars = [];
for (const r of repos.filter((r) => r.stargazerCount)) {
  // shortcut: first 100 stars per repo, paginate once a repo passes that
  const list = await fetch(`https://api.github.com/repos/neonekki/${r.name}/stargazers?per_page=100`, {
    headers: { accept: "application/vnd.github.star+json", authorization: `Bearer ${process.env.GITHUB_TOKEN}` },
  });
  assert(list.ok, `stargazers ${r.name}: ${list.status}`);
  stars.push(...(await list.json()).map((e) => Date.parse(e.starred_at)));
}
stars.sort((a, b) => a - b);
if (stars.length) {
  const start = stars[0] - 864e5, span = Date.now() - start;
  const at = (t, n) => [24 + ((t - start) / span) * 422, 200 - (n / stars.length) * 130];
  const points = [at(start, 0), ...stars.flatMap((t, i) => [at(t, i), at(t, i + 1)]), at(Date.now(), stars.length)];
  save("stars", 470, 240, "Stars over time", `${stars.length} total`,
    area(points, 200) + text(24, 222, date(start)) + text(446, 222, "today", 13, "mu", "end"));
}

const top = repos.filter((r) => r.stargazerCount).sort((a, b) => b.stargazerCount - a.stargazerCount).slice(0, 6);
save("top", 470, 240, "Most starred", "stars", top.map((r, i) => {
  const y = 62 + i * 28;
  return text(24, y + 11, r.name) +
    `<rect x="210" y="${y}" width="${(r.stargazerCount / top[0].stargazerCount) * 210}" height="12" rx="6" class="ac"/>` +
    text(446, y + 11, r.stargazerCount, 13, "fg", "end");
}).join(""));

const days = calendar.weeks.flatMap((w) => w.contributionDays.map((d) => d.contributionCount)).slice(-30);
const max = Math.max(1, ...days);
save("activity", 960, 220, "Contributions, last 30 days", `${calendar.totalContributions} in the last year`,
  area(days.map((n, i) => [24 + (i / (days.length - 1)) * 912, 190 - (n / max) * 120]), 190) +
  text(24, 210, "30 days ago") + text(936, 210, "today", 13, "mu", "end"));

console.log({ stars: stars.length, contributions: calendar.totalContributions });