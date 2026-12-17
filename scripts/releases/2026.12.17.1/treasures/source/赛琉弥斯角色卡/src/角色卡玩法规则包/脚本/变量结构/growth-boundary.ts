import type { PersonalChoice } from '../../../../util/shop-personal';
import { realmBasePanel, settleGameplay, type Gameplay } from '../../progression';
import { Schema } from '../../schema';
import {
  groupReady,
  growthUnits,
  legacyBasis,
  previousRecord,
  worn,
  type Game,
  type Held,
  type Player,
} from './growth-access';
import { firstPanelBasis, registrationSpecies } from './growth-entry';

const personSchema = Schema.shape.玩法.unwrap().shape.人物.unwrap().valueType;
const clockSchema = Schema.shape.玩法.unwrap().shape.宝物运行.unwrap().shape.商铺.unwrap().valueType;
type Origin = { opening?: boolean; before?: Game['人物']; admitted?: Set<string>; hadGrowth?: (id: string) => boolean };

// 首次加载可能已错过初始化事件。只认开场楼的两条原定初值，不能靠“全员没有成长”判断新档。
function openingSeed(p: Player, id: string) {
  const rank = id === 'user' ? 1 : id === '莉娅' ? 3 : 0;
  const r = p.路线.斗气;
  if (
    !rank ||
    !r ||
    r.境界 !== rank ||
    r.修炼进度 !== 0 ||
    p.种族 !== '人类' ||
    p._建档记录 ||
    !/质变\s*V2/iu.test(p.面板依据) ||
    p.生命.当前 !== p.生命.上限 ||
    r.当前能量 !== r.能量上限
  )
    return false;
  const template = realmBasePanel('斗气', rank, '人类');
  return (
    p.生命.上限 === template.生命上限 &&
    p.无资源攻击 === template.攻击 &&
    p.有效防御 === template.防御 &&
    r.能量上限 === template.路线能量.斗气
  );
}

export function finishEntry(p: Player) {
  const note = p._建档记录;
  if (!note?.待首次成长) return;
  delete note.待首次成长;
  if (!note.依据 && !note.待补技能.length) delete p._建档记录;
}

function prepareFirst(p: Player, id: string, source: Origin): boolean {
  if (previousRecord(p) || worn(p) || legacyBasis(p) || Object.keys(p.路线).length !== 1) return false;
  const old = source.before?.[id];
  const fresh = source.admitted?.has(id) && !old;
  const completing =
    old?._建档记录?.待首次成长 &&
    !previousRecord(old) &&
    !worn(old) &&
    !legacyBasis(old) &&
    registrationSpecies(old.种族) === registrationSpecies(p.种族) &&
    (!Object.keys(old.路线).length || (!old.巨龙体型 && !!p.巨龙体型));
  if (!fresh && !completing && !(source.opening && openingSeed(p, id))) return false;
  if (completing && source.hadGrowth?.(id)) return false;
  const species = registrationSpecies(p.种族);
  if (species !== '人类' && (species !== '巨龙' || !p.巨龙体型)) return false;
  if (species !== p.种族) {
    p._建档记录 ??= { 依据: '', 待补技能: [] };
    p._建档记录.依据 ||= `种族原文：${p.种族}`.slice(0, 1200);
    p.种族 = species;
  }
  p.面板依据 = firstPanelBasis(p.面板依据);
  return true;
}

/** 只接管运行时的容错；独立建档、诊断仍直接调用严格版。库存只读，所有可变计数与人物一同提交。 */
export function settleAvailable(game: Game, scope: string, source: Origin = {}): Held {
  const held: Held = new Map();
  if (game._规则确认?.数值体系 !== '质变V2') {
    settleGameplay(game, scope);
    return held;
  }
  for (const { ids, clocks } of growthUnits(game)) {
    try {
      const draft = structuredClone(Object.fromEntries(ids.map(id => [id, game.人物[id]])));
      if (!groupReady(draft, ids, held, (p, id) => prepareFirst(p, id, source))) continue;
      const shop = game.宝物运行?.商铺 && structuredClone(clocks);
      const isolated: Gameplay = { ...game, 人物: draft, 宝物运行: game.宝物运行 && { ...game.宝物运行, 商铺: shop } };
      settleGameplay(isolated, scope);
      for (const id of ids) {
        if (draft[id]._成长) finishEntry(draft[id]);
        personSchema.parse(draft[id]);
      }
      for (const row of Object.values(shop ?? {})) clockSchema.parse(row);
      for (const id of ids) game.人物[id] = draft[id];
      if (shop) Object.assign(game.宝物运行!.商铺!, shop);
    } catch (error) {
      const message =
        error instanceof Error && /^(属性数值|积累数值|基础属性|建档须使用|新制建档须提供)/u.test(error.message)
          ? error.message
          : '成长试算未通过，请核对境界、积累和基础属性。';
      for (const id of ids) held.set(id, message);
    }
  }
  return held;
}

/** 只有依赖成长或装备的商铺选择受限。治疗、能量转存、货币与实物不依赖这次成长。 */
export function shopChoiceReady(choice: PersonalChoice, held: Held): boolean {
  if (
    ![
      'wear',
      'remove',
      'lamp',
      'lampAward',
      'star',
      'river',
      'apprentice',
      'unbind',
      'watch',
      'glass',
      'glassAward',
      'award',
      'absorb',
      'step',
    ].includes(choice.op)
  )
    return true;
  if (held.has(choice.who)) return false;
  if (choice.op !== 'lamp') return true;
  try {
    return !held.has(JSON.parse(choice.route)[0]);
  } catch {
    return false;
  }
}
