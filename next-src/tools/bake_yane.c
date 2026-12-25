/* 屋根の高さを焼く（bake_yane.py が動かす）。0_ のタイルの三角形を真上から見て、0.5m のマスごとに
   いちばん高い面と、頭の上でいちばん低い面を取る。入力は三角形（世界の座標から区画の角を引いた物）、出力は float の表2枚 */
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#define N 480
static float top[N * N], low[N * N], flo[N * N];
static inline void put(int i, int j, float y, float h) {
  if (i < 0 || j < 0 || i >= N || j >= N) return;
  int k = j * N + i;
  if (h > .3f && y > top[k]) top[k] = y;
  if (h > flo[k] + 1.9f && y < low[k]) low[k] = y;
}
int main(void) {
  int n;
  if (fread(&n, 4, 1, stdin) != 1 || fread(flo, 4, N * N, stdin) != N * N) return 1;
  float *T = malloc(n * 48ul);
  if (fread(T, 48, n, stdin) != (size_t)n) return 1;
  for (int k = 0; k < N * N; k++) top[k] = -1e9f, low[k] = 1e9f;
  for (int t = 0; t < n; t++) {
    float *p = T + t * 12; /* x y z h ×3 */
    float x0 = p[0] * 2, z0 = p[2] * 2, x1 = p[4] * 2, z1 = p[6] * 2, x2 = p[8] * 2, z2 = p[10] * 2;
    for (int e = 0; e < 3; e++) { /* 縁：細い物や真横の壁も拾う */
      float *a = p + e * 4, *b = p + (e + 1) % 3 * 4;
      int m = (int)(hypotf(a[0] - b[0], a[2] - b[2]) * 5) + 1;
      if (m > 4000) m = 4000;
      for (int i = 0; i <= m; i++) {
        float u = (float)i / m;
        put((int)floorf((a[0] + (b[0] - a[0]) * u) * 2), (int)floorf((a[2] + (b[2] - a[2]) * u) * 2), a[1] + (b[1] - a[1]) * u, a[3] + (b[3] - a[3]) * u);
      }
    }
    float d = (x1 - x0) * (z2 - z0) - (x2 - x0) * (z1 - z0);
    if (fabsf(d) < 1e-4f) continue;
    int i0 = (int)fmaxf(0, floorf(fminf(x0, fminf(x1, x2)))), i1 = (int)fminf(N - 1, floorf(fmaxf(x0, fmaxf(x1, x2))));
    int j0 = (int)fmaxf(0, floorf(fminf(z0, fminf(z1, z2)))), j1 = (int)fminf(N - 1, floorf(fmaxf(z0, fmaxf(z1, z2))));
    for (int j = j0; j <= j1; j++)
      for (int i = i0; i <= i1; i++) {
        float x = i + .5f, z = j + .5f;
        float b = ((x - x0) * (z2 - z0) - (x2 - x0) * (z - z0)) / d, c = ((x1 - x0) * (z - z0) - (x - x0) * (z1 - z0)) / d, a = 1 - b - c;
        if (a < 0 || b < 0 || c < 0) continue;
        put(i, j, a * p[1] + b * p[5] + c * p[9], a * p[3] + b * p[7] + c * p[11]);
      }
  }
  fwrite(top, 4, N * N, stdout);
  fwrite(low, 4, N * N, stdout);
  return 0;
}
