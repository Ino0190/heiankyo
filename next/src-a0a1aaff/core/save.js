// The regular Next game keeps its existing keys. The imported game has an immutable
// starting snapshot and its own subsequent writes, including explicit deletions.
const local = window.localStorage;
export const imported = new URL(location.href).searchParams.get('save') === 'legacy';
const marker = 'heiankyo-next-imported';
export const hasSnapshot = () => !!local.getItem(marker);
export const canInherit = () => hasSnapshot() ||
  ['quest','bag','date','notebook','known-places','resume','diary','ach','yado','robot'].some(k => local.getItem('heian-' + k) != null);
export function switchSlot() {
  const url = new URL(location.href);
  if (imported) url.searchParams.delete('save');
  else url.searchParams.set('save', 'legacy');
  location.assign(url);
}

async function snapshot() {
  const db = await new Promise((resolve, reject) => {
    const req = indexedDB.open('heiankyo-next-saves', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('saves');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  function load(initial) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction('saves', initial ? 'readwrite' : 'readonly');
      const store = tx.objectStore('saves');
      const req = store.get('legacy');
      let value;
      req.onsuccess = () => {
        value = req.result;
        if (!value && initial) { value = initial; store.add(value, 'legacy'); }
      };
      tx.oncomplete = () => resolve(value);
      tx.onabort = () => reject(tx.error || new Error('保存を中断しました'));
    });
  }
  try {
    const existing = await load();
    if (existing) return existing;
    if (!canInherit()) throw new Error('旧版の記録が見つかりません');
    const { fromLegacy } = await import('./inherit.js');
    let calendar;
    const oldDate = JSON.parse(local.getItem('heian-date'));
    if (oldDate && oldDate.cal !== 2) {
      const res = await fetch('data/calendar.json.gz');
      if (!res.ok) throw new Error('暦を読み込めません');
      const raw = res.body.pipeThrough(new DecompressionStream('gzip'));
      calendar = (await new Response(raw).json()).days;
    }
    return await load(fromLegacy(local, calendar));
  } finally { db.close(); }
}

let base;
if (imported) {
  try { base = await snapshot(); local.setItem(marker, '1'); }
  catch (e) {
    const box = document.getElementById('wait');
    const back = document.createElement('button');
    back.textContent = 'いつものNext版へ';
    back.onclick = switchSlot;
    box.replaceChildren('旧版の記録を読み込めませんでした。 ', back);
    console.error('旧版の引き継ぎ', e);
    throw e;
  }
}
const keyOf = k => 'heian2-slot-legacy:' + k;
export const saves = !imported ? local : {
  getItem(k) {
    const v = local.getItem(keyOf(k));
    return v === null ? base[k] ?? null : v === '' ? null : v;
  },
  setItem(k, v) { local.setItem(keyOf(k), v); },
  removeItem(k) { local.setItem(keyOf(k), ''); },
};
