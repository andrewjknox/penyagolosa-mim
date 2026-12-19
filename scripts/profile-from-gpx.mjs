// Resample a GPX track to [km, elevation] pairs every N metres (default 250).
// Usage: node scripts/profile-from-gpx.mjs <file.gpx> [stepMetres] > data/refs/course-profile.json
import fs from 'node:fs';
const x = fs.readFileSync(process.argv[2], 'utf8');
const re = /<rtept lat="([-\d.]+)" lon="([-\d.]+)"><ele>([-\d.]+)<\/ele>/g;
let m, pts = [];
while ((m = re.exec(x))) pts.push([+m[1], +m[2], +m[3]]);
const R = 6371000, rad = d => d * Math.PI / 180;
let d = 0, out = [[0, pts[0][2]]];
for (let i = 1; i < pts.length; i++) {
  const [a, b] = [pts[i-1], pts[i]];
  const dl = rad(b[0]-a[0]), dn = rad(b[1]-a[1]);
  const h = Math.sin(dl/2)**2 + Math.cos(rad(a[0]))*Math.cos(rad(b[0]))*Math.sin(dn/2)**2;
  d += 2*R*Math.asin(Math.sqrt(h));
  out.push([d, b[2]]);
}
// resample every 250 m
const total = d, step = +(process.argv[3] || 250), res = [];
let j = 0;
for (let s = 0; s <= total; s += step) { while (j < out.length-1 && out[j+1][0] < s) j++; res.push([+(s/1000).toFixed(2), Math.round(out[j][1])]); }
res.push([+(total/1000).toFixed(2), Math.round(out.at(-1)[1])]);
console.error('points', pts.length, 'km', (total/1000).toFixed(1), 'min', Math.min(...res.map(r=>r[1])), 'max', Math.max(...res.map(r=>r[1])));
process.stdout.write(JSON.stringify(res));
