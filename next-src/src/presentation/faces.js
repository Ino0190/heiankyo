// 座標・法線・色を積む三角形。タイルを読むワーカーでも使える。
export class Faces {
  // 頂点を積んでいくだけの箱。m は表面の種類（下の SURFACE が描き分ける）
  constructor() {
    this.p = [];
    this.n = [];
    this.c = [];
    this.q = [];
    this.m = [];
  }
  tri(a, b, c, k, m, ua = [0, 0], ub = [1, 0], uc = [0, 1], ns) {
    const e = b.map((v, i) => v - a[i]),
      f = c.map((v, i) => v - a[i]);
    let n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
    const l = Math.hypot(...n) || 1;
    n = n.map((v) => v / l);
    this.p.push(...a, ...b, ...c);
    ns ? this.n.push(...ns[0], ...ns[1], ...ns[2]) : this.n.push(...n, ...n, ...n);
    for (const o of [ua, ub, uc]) {
      this.q.push(...o);
      this.c.push(k.r, k.g, k.b);
      this.m.push(m);
    }
  }
  quad(a, b, c, d, k, m = 0, w = 1, h = 1) {
    this.tri(a, b, c, k, m, [0, 0], [w, 0], [w, h]);
    this.tri(a, c, d, k, m, [0, 0], [w, h], [0, h]);
  }
  box(x, y, z, w, h, d, k, m = 0, faces = 'nsewt') {
    // y は底
    const X = x - w / 2,
      x2 = x + w / 2,
      Z = z - d / 2,
      z2 = z + d / 2,
      y2 = y + h;
    if (faces.includes('s')) this.quad([X, y, z2], [x2, y, z2], [x2, y2, z2], [X, y2, z2], k, m, w, h);
    if (faces.includes('n')) this.quad([x2, y, Z], [X, y, Z], [X, y2, Z], [x2, y2, Z], k, m, w, h);
    if (faces.includes('e')) this.quad([x2, y, z2], [x2, y, Z], [x2, y2, Z], [x2, y2, z2], k, m, d, h);
    if (faces.includes('w')) this.quad([X, y, Z], [X, y, z2], [X, y2, z2], [X, y2, Z], k, m, d, h);
    if (faces.includes('t')) this.quad([X, y2, z2], [x2, y2, z2], [x2, y2, Z], [X, y2, Z], k, m >= 20 ? m : 0, w, d);
    if (faces.includes('b')) this.quad([X, y, Z], [x2, y, Z], [x2, y, z2], [X, y, z2], k, 0, w, d);
  }
}
