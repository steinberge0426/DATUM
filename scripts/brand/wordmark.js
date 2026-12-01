/* eslint-disable @typescript-eslint/no-require-imports */
// Builds the DATUM wordmark from glyph paths with adjustable letter positions and split gap.
// Usage: node scripts/brand/wordmark.js '[{"pos":[0,76,150,218,296],"g":3,"t":18}]' out.png
const sharp = require('sharp');
const r2 = (n) => Math.round(n * 100) / 100;
function glyphs(g, tOver = 20) { // g = half gap (split from 50-g to 50+g); tOver = T crossbar overhang each side
  const tL = 20 - tOver, tR = 46 + tOver;
  const yu = 50 - g, yl = 50 + g;
  const aOuter = (y) => [r2(22 - 0.22 * y), r2(48 + 0.22 * y)];
  const aInner = (y) => [r2(35 - 0.2207 * (y - 27.3)), r2(35 + 0.2207 * (y - 27.3))];
  const [aol, aor] = aOuter(yu), [ail, air] = aInner(yu), [bol, bor] = aOuter(yl), [bil, bir] = aInner(yl);
  const mOut = (y) => [r2(26 + 0.4286 * y), r2(74 - 0.4286 * y)];
  const mIn = (y) => [r2(24 + 0.5 * (y - 44)), r2(76 - 0.5 * (y - 44))];
  const [mol, mor] = mOut(yu), [mil, mir] = mIn(yu), [nol, nor] = mOut(yl), [nil, nir] = mIn(yl);
  return {
    D: { w: 72, up: `M0 0H42A30 30 0 0 1 72 30V${yu}H48V34A10 10 0 0 0 38 24H26V${yu}H0Z`, lo: `M0 ${yl}H26V76H38A10 10 0 0 0 48 66V${yl}H72V70A30 30 0 0 1 42 100H0Z`,
         nav: `M0 0H42A30 30 0 0 1 72 30V70A30 30 0 0 1 42 100H0ZM26 24H38A10 10 0 0 1 48 34V66A10 10 0 0 1 38 76H26Z` },
    A: { w: 70, up: `M22 0H48L${aor} ${yu}H${air}L35 27.3L${ail} ${yu}H${aol}Z`, lo: `M${bol} ${yl}H${bor}L70 100H51L47.9 86H22.1L19 100H0ZM${bil} ${yl}H${bir}L43.1 64L35 77.9L26.9 64Z`, loEvenOdd: true,
         nav: `M22 0H48L70 100H51L47.9 86H22.1L19 100H0ZM35 27.3L43.1 64L35 77.9L26.9 64Z` },
    T: { w: 66, up: `M${tL} 0H${tR}V24H46V${yu}H20V24H${tL}Z`, lo: `M20 ${yl}H46V100H20Z`, nav: `M${tL} 0H${tR}V24H46V100H20V24H${tL}Z` },
    U: { w: 70, up: `M0 0H26V${yu}H0ZM44 0H70V${yu}H44Z`, lo: `M0 ${yl}H26V70A9 9 0 0 0 44 70V${yl}H70V72A28 28 0 0 1 42 100H28A28 28 0 0 1 0 72Z`, nav: `M0 0H26V70A9 9 0 0 0 44 70V0H70V72A28 28 0 0 1 42 100H28A28 28 0 0 1 0 72Z` },
    M: { w: 100, up: `M0 0H26L${mol} ${yu}H${mor}L74 0H100V${yu}H76V44L${mir} ${yu}H${mil}L24 44V${yu}H0Z`, lo: `M0 ${yl}H24V100H0ZM76 ${yl}H100V100H76ZM${nil} ${yl}H${nol}L50 56L${nor} ${yl}H${nir}L56 84H44Z`,
         nav: `M0 0H26L50 56L74 0H100V100H76V44L56 84H44L24 44V100H0Z` },
  };
}
function build(pos, g, split = true, tOver = 20) {
  const G = glyphs(g, tOver); const order = ['D','A','T','U','M'];
  const width = pos[4] + 100;
  const tr = (i) => i ? ` transform="translate(${pos[i]} 0)"` : '';
  if (!split) return { width, body: `<g>${order.map((k,i)=>`<path${tr(i)} fill-rule="evenodd" d="${G[k].nav}"/>`).join('')}</g>` };
  const up = order.map((k,i)=>`<path${tr(i)} d="${G[k].up}"/>`).join('');
  const lo = order.map((k,i)=>`<path${tr(i)}${G[k].loEvenOdd?' fill-rule="evenodd"':''} d="${G[k].lo}"/>`).join('');
  return { width, body: `<g>${up}</g><g>${lo}</g>` };
}
function svg(pos, g, split, color = 'currentColor', tOver = 20) { const b = build(pos, g, split, tOver); return { width: b.width, text: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${b.width} 100" fill="${color}" role="img" aria-label="DATUM">${b.body}</svg>` }; }
module.exports = { svg, build };
if (require.main === module) {
  const variants = JSON.parse(process.argv[2]);
  (async () => {
    const rows = [];
    for (const v of variants) { const s = svg(v.pos, v.g, true, '#F2F2F2', v.t ?? 20); rows.push(await sharp(Buffer.from(s.text)).resize(Math.round(s.width * 2.4), 240).flatten({ background: '#0A0A0A' }).png().toBuffer()); }
    const h = 240 + 24; const W = 1100;
    await sharp({ create: { width: W, height: h * rows.length, channels: 3, background: '#0A0A0A' } }).composite(rows.map((b, i) => ({ input: b, left: 40, top: i * h + 12 }))).png().toFile(process.argv[3]);
    console.log('ok', rows.length);
  })();
}
