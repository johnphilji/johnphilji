// Draws a year of GitHub contributions as a piano roll: Monday to Sunday are the notes C to B.
// Run by .github/workflows/piano-roll.yml:  GITHUB_TOKEN=... node tools/piano-roll.mjs <login> <output.svg>
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

const [login, out] = process.argv.slice(2);
if (!login || !out) throw new Error('Usage: node tools/piano-roll.mjs <login> <output.svg>');

const res = await fetch('https://api.github.com/graphql', {
  method: 'POST',
  headers: { authorization: `Bearer ${process.env.GITHUB_TOKEN}`, 'content-type': 'application/json', 'user-agent': 'piano-roll' },
  body: JSON.stringify({ variables: { login }, query: `query($login:String!){user(login:$login){contributionsCollection{contributionCalendar{
    totalContributions weeks{contributionDays{date weekday contributionCount}}}}}}` }),
});
const body = await res.json();
const calendar = body.data?.user?.contributionsCollection?.contributionCalendar;
if (!calendar) throw new Error(`GitHub sent no calendar (HTTP ${res.status}): ${JSON.stringify(body.errors ?? body)}`);

const NOTES = 'CDEFGAB', COLORS = ['#f0402c', '#ffd21f', '#7fd0ff', '#ff8fc4', '#ff9326', '#8cf0ae', '#6f8aff'];
const W = 1280, LEFT = 118, RIGHT = 24, TOP = 54, ROW = 34, BOTTOM = TOP + ROW * 7, H = BOTTOM + 28, SECONDS = 20;

// Regroup by weeks that start on Monday, so each column reads C to B.
const days = calendar.weeks.flatMap(w => w.contributionDays), columns = [];
for (const d of days) {
  const note = (d.weekday + 6) % 7;
  if (!columns.length || note === 0) columns.push([]);
  columns.at(-1).push({ ...d, note });
}
const step = (W - LEFT - RIGHT) / columns.length, busiest = Math.max(1, ...days.map(d => d.contributionCount));
const y = note => BOTTOM - (note + 1) * ROW, n = v => +v.toFixed(1);

let lanes = '', keys = '', notes = '', months = '', lastMonth = '', lastX = -99;
for (let i = 0; i < 7; i++) {
  lanes += `<rect x="${LEFT}" y="${y(i)}" width="${W - LEFT}" height="${ROW - 1}" fill="${i % 2 ? '#100e14' : '#15121a'}"/>`;
  keys += `<rect x="0" y="${y(i)}" width="${LEFT - 10}" height="${ROW - 1.5}" rx="4" fill="#fff6ec"/><text x="${LEFT - 24}" y="${y(i) + 23}" text-anchor="middle" fill="#150b12" font-weight="700">${NOTES[i]}</text>`;
}
for (const i of [0, 1, 3, 4, 5]) keys += `<rect x="0" y="${y(i) - 10}" width="58" height="19" rx="4" fill="#08070a"/>`; // C# D# F# G# A#
columns.forEach((week, c) => {
  const x = LEFT + c * step, month = new Date(week[0].date + 'T00:00:00Z').toLocaleString('en', { month: 'short', timeZone: 'UTC' });
  const brief = c === 0 && columns[3]?.[0].date.slice(0, 7) !== week[0].date.slice(0, 7); // too little of the first month to label
  if (month !== lastMonth && !brief && x - lastX > 50 && x < W - 50) { months += `<text x="${n(x + 2)}" y="36">${month}</text>`; lastX = x; }
  lastMonth = month;
  for (const d of week) {
    if (!d.contributionCount) { notes += `<circle cx="${n(x + step / 2)}" cy="${y(d.note) + ROW / 2}" r="1.6" fill="#fff6ec" opacity=".16"/>`; continue; }
    const loud = Math.log1p(d.contributionCount) / Math.log1p(busiest), h = 9 + loud * 18; // busier days play louder
    notes += `<rect class="n" style="animation-delay:${n((c + .5) / columns.length * SECONDS)}s" x="${n(x + 1.5)}" y="${n(y(d.note) + (ROW - 1 - h) / 2)}" width="${n(step - 3)}" height="${n(h)}" rx="4" fill="${COLORS[d.note]}"/>`;
  }
});

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" font-family="-apple-system,'Segoe UI',Helvetica,Arial,sans-serif" font-size="18">
<title>${calendar.totalContributions} GitHub contributions in the last year, drawn as a piano roll</title>
<style>
.n{opacity:.82;transform-box:fill-box;transform-origin:center;animation:hit ${SECONDS}s linear infinite}
.head{animation:play ${SECONDS}s linear infinite}
@keyframes hit{0%{opacity:1;transform:scale(1.3);filter:brightness(1.6)}5%,100%{opacity:.82;transform:none;filter:none}}
@keyframes play{to{transform:translateX(${W - LEFT - RIGHT}px)}}
@media(prefers-reduced-motion:reduce){.n,.head{animation:none}.head{display:none}}
</style>
<clipPath id="c"><rect width="${W}" height="${H}" rx="18"/></clipPath>
<linearGradient id="g"><stop stop-color="#fff6ec" stop-opacity="0"/><stop offset="1" stop-color="#fff6ec" stop-opacity=".3"/></linearGradient>
<g clip-path="url(#c)"><rect width="${W}" height="${H}" fill="#08070a"/>${lanes}
<rect width="${W}" height="8" fill="#c3122f"/><g fill="#fff6ec" fill-opacity=".72">${months}</g>
<g class="head"><rect x="${LEFT - 60}" y="${TOP}" width="60" height="${ROW * 7}" fill="url(#g)"/><rect x="${LEFT - 1}" y="${TOP}" width="2" height="${ROW * 7}" fill="#fff6ec"/></g>
${notes}<rect y="${TOP - 10}" width="${LEFT - 6}" height="${ROW * 7 + 10}" fill="#08070a"/>${keys}</g>
</svg>
`;
await mkdir(dirname(out), { recursive: true });
await writeFile(out, svg);
console.log(`${calendar.totalContributions} contributions, ${columns.length} weeks, written to ${out}`);
