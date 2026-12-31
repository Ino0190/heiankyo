/* 今の版の台詞・人物・頼みごとのファイルを、元のまま <script> で順に読む（写さない・直さない）。
   読む順: heian-lines.js → heian-people.js → quests/manifest.js → manifest に並ぶパック（上から順）。
   置き場所は ?legacy=… で変えられる。既定は ../heiankyo/terrain/。公開（GitHub Pages）では next/ の隣の今の版の terrain、
   手元では tools/serve.mjs がこの道を今の版の terrain/ に向ける */
import { en, lend } from '../core/eigo.js';
const BASE = new URLSearchParams(location.search).get('legacy') || '../heiankyo/terrain/';
export const failed = [];
const script = (f) =>
  new Promise((ok) => {
    const s = document.createElement('script');
    s.src = BASE + f;
    s.onload = () => ok(true);
    s.onerror = () => {
      failed.push(f);
      console.error('今の版のファイルが読めません: ' + f);
      ok(false);
    };
    document.head.append(s);
  });
export async function load() {
  for (const f of ['heian-lines.js', 'heian-people.js', 'quests/manifest.js']) await script(f);
  for (const f of window.HEIAN_CONTENT_FILES || []) await script(f);
  if (!window.HEIAN_LINES?.dialogs) throw new Error('HEIAN_LINES が読めませんでした（' + failed.join('、') + '）');
  if (en) await script('heian-lines-en.js');
  lend(window.HEIAN_LINES, window.HEIAN_LINES_EN, window.HEIAN_HIROTARI_STORY);
  return { L: window.HEIAN_LINES, P: window.HEIAN_PEOPLE || {} };
}
