// Convert a read-only snapshot of v1.229 saves to the formats consumed by Next.
export function fromLegacy(storage, calendar) {
  const read = (key, otherwise) => JSON.parse(storage.getItem('heian-' + key) || 'null') ?? otherwise;
  const date = read('date', null);
  function day(value) {
    if (!date || date.cal === 2 || !calendar) return value;
    const d = Math.max(0, Math.floor(value) - 1) % 360;
    const days = calendar.filter(r => r[0] === 900 && r[1] === Math.floor(d / 30) + 1 && !r[2]);
    return calendar.indexOf(days[Math.min(d % 30, days.length - 1)]) + 1;
  }
  const result = {};
  const set = (key, value) => { result['heian2-' + key] = JSON.stringify(value); };
  const known = Object.entries(read('known-places', {}));
  set('found', known.filter(([, state]) => state === 'visit').map(([id]) => id));
  set('heard-places', known.filter(([, state]) => state && state !== 'visit').map(([id]) => id));
  set('quest', read('quest', {}));
  set('bag', read('bag', {}).items || {});
  set('hito', { kb: read('kb-heard', {}), intro: read('speech-intro', {}) });
  const notes = read('notebook', {}).items || [];
  set('notes', notes.filter(n => n.text && Number.isFinite(n.day)).reverse().map(n => ({
    d: day(n.day), h: n.hour || 0, p: n.place || '', w: n.who || null,
    id: n.char || null, t: n.text, pin: !!n.pin, inherited: true, refer: n.refer || null,
  })));
  set('old-diary', Object.fromEntries(Object.entries(read('diary', {}).days || {}).map(([d, entry]) => [day(+d), entry])));
  set('old-pictures', read('diary-photos', []).filter(p => Number.isFinite(p.day) && /^data:image\/jpeg;base64,/.test(p.url)).map(p => ({d: day(p.day), t: p.place || '', u: p.url})));
  const trail = read('trail', null);
  if (Array.isArray(trail?.cells)) set('ato', { on: trail.on, cells: trail.cells });
  const ach = read('ach', null);
  if (ach) {
    const c = { ...ach.c };
    for (const name of ['walk', 'hover']) if (Number.isFinite(c[name])) c[name] /= 10;
    set('jisseki', { c, s: ach.s || {}, got: ach.got || {} });
  }
  const bed = read('yado', null);
  const chores = read('chores', null);
  if (chores?.picked) set('tsukai', {...chores, yado: bed?.errand || {}});
  const townTalk = read('talk-more', null);
  if (townTalk) set('machi', townTalk);
  const loft = read('loft', null);
  if (loft) set('rojo', loft);
  const serials = read('serial', null);
  if (serials?.s) set('hibi', serials.s);
  const milestones = read('milestones', null);
  if (Array.isArray(milestones)) set('fushi', milestones);
  const hama = read('hirotari-v1', null);
  if (hama?.v === 1) set('hama', {
    start: hama.startDay, night1: hama.firstNightDay, nights: hama.nights, days: hama.visitDays,
    read: hama.read, rumors: hama.rumors, last: hama.lastStoryDay, seen: hama.lastVisitDay,
    back: hama.returnReady, rain: hama.rainReady, later: hama.nameDeferredAt,
    named: hama.hasName, gone: hama.departedDay,
  });
  if (bed?.at) {
    const at = {};
    for (const [id, p] of Object.entries(bed.at)) {
      if ([p?.x,p?.z,p?.r].every(Number.isFinite)) at[id] = {x:p.x / 10, z:p.z / 10, r:p.r / 10};
    }
    set('yado', {...bed, at});
  }
  if (Number.isFinite(date?.day) && Number.isFinite(date.hour)) set('clock', { day: day(date.day), hour: date.hour });
  const r = read('resume', null);
  if (r?.mode === 'walk' && [r.x, r.z, r.deg].every(Number.isFinite))
    set('tsuzuki', { x: r.x / 10, z: r.z / 10, yaw: Math.PI + r.deg * Math.PI / 180 });
  const robot = storage.getItem('heian-robot');
  const kind = ({tin:'tin', spider:'kumo', 'maru-a':'mari', 'maru-b':'mari', 'maru-c':'mari'})[robot];
  if (kind) set('sugata', {kind, back:true, v:2});
  set('hajimari', 1);
  return result;
}
