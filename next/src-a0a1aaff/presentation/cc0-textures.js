import { THREE, image } from '../core/core.js';
import { U } from '../environment/air.js';

const query = new URLSearchParams(typeof location === 'undefined' ? '' : location.search);
// 通常の入口で素材の仕上げを有効にする。materials=off は動作確認用。
export const localMaterials = (query.get('materials') ?? 'cc0') === 'cc0';
export const architectureMaterials = localMaterials && query.get('architecture') !== 'off';
export const roomAndOx = architectureMaterials && query.get('details') !== 'off';
export const refinedFigures = roomAndOx && query.get('figures') !== 'off';
export const timberDetails = refinedFigures && query.get('timber') !== 'off';
export const cityDetails = timberDetails && query.get('city') !== 'off';
export const everydayDetails = cityDetails && query.get('surfaces') !== 'off';
export const auditedDetails = everydayDetails && query.get('finishes') !== 'off';

export async function loadLocalMaterials() {
  if (!localMaterials) return;
  const maps = { uCc0Road: 'road', uCc0Wood: 'wood' };
  if (architectureMaterials) Object.assign(maps, { uCc0Wall: 'wall', uCc0Clay: 'clay' });
  if (timberDetails) maps.uCc0Bark = 'pine-bark';
  if (cityDetails) maps.uCc0Stone = 'river-stone';
  await Promise.all(Object.entries(maps).map(async ([name, asset]) => {
    let texture;
    try {
      const bitmap = await image('cc0/' + asset + '.webp');
      texture = new THREE.Texture(bitmap);
      texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
      texture.minFilter = THREE.LinearMipmapLinearFilter;
      texture.anisotropy = 8;
    } catch (error) {
      // 素材が個別に取得できない場合も、明暗と凹凸が中立の1画素で描画を続ける。
      console.warn('素材を読み込めません', asset, error);
      texture = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
    }
    texture.needsUpdate = true;
    U[name] = { value: texture };
  }));
}
