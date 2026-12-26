/* 星空の表を、今の版から書き出す：星の場所と明るさ、星官の線と名、惑星の軌道（data/hoshi.json）
   使い方: node tools/export_hoshi.mjs <今の版のフォルダ> data
   今の版の index.html に書いてある表（const 名前=…）を、そのまま読む。星の数や名前はここで変えない */
import fs from 'node:fs';
const [now, out] = process.argv.slice(2),
  s = fs.readFileSync(`${now}/CadKit/index.html`, 'utf8');
function read(name) {
  const i = s.indexOf(`const ${name}=`) + `const ${name}=`.length;
  if (i < name.length + 7) throw new Error(`今の版に ${name} がありません`);
  let d = 0, q = null, j = i;
  for (; ; j++) {
    const c = s[j];
    if (q) c === '\\' ? j++ : c === q && (q = null);
    else if ('"\'`'.includes(c)) q = c;
    else if ('[{('.includes(c)) d++;
    else if (']})'.includes(c)) d--;
    else if (c === ';' && !d) break;
  }
  return new Function(`return ${s.slice(i, j)}`)();
}
const hex = (n) => '#' + n.toString(16).padStart(6, '0'),
  names = read('HEIAN_PLANET_NAMES'),
  r = {
    stars: read('HEIAN_STARS'),
    seikan: read('HEIAN_ASTERISMS'),
    named: read('HEIAN_SKY_STARS'),
    planets: read('HEIAN_PLANETS').map((p) => ({ n: p.name, size: p.size, color: hex(p.color), el: p.el, ...names[p.name] })),
    earth: read('HEIAN_EARTH_ORBIT'),
    src: read('HEIAN_SKY_SRC'),
    lat: read('HEIAN_SKY_LAT'), eps: read('HEIAN_OBLIQUITY'), epoch: read('HEIAN_EPOCH_JD'), day0: read('HEIAN_YEARS')[0].jd1,
    equinox: read('HEIAN_SUN_EQUINOX_DOY'), lon0: read('HEIAN_SUN_PRECESSION_LON'),
    line: hex(Number(/asterismLineColor:(\d+)/.exec(s)[1])),
  };
fs.writeFileSync(`${out}/hoshi.json`, JSON.stringify(r));
console.log('星', r.stars.length, '星官', r.seikan.length, '名のある星', r.named.length, '惑星', r.planets.length, '初日の通日', r.day0);
