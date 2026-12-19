import type { z } from 'zod';
import { sameItem, type GameplayCommand } from '../../equipment';
import { growthVersion, realmGrowthSupported } from '../../progression';
import type { Schema } from '../../schema';
import type { ShopClockEntry } from '../../shop-clock-growth';
import { shopGearStock } from '../../shop-worn';
import { deniesRealmBasis, firstPanelBasis, registrationSpecies } from './growth-entry';

export type Game = z.output<typeof Schema>['玩法'];
export type Player = Game['人物'][string];
export type Held = Map<string, string>;

/** 师徒共用修业灯的进度，授业与领取必须共同生效。其余时钟归各自的持有人。 */
export function* growthUnits(game: Game) {
  const links = new Map(Object.keys(game.人物).map(id => [id, new Set<string>()]));
  const clocks = new Map<string, [string, ShopClockEntry][]>();
  for (const [uid, v] of Object.entries(game.宝物运行?.商铺 ?? {})) {
    if (!v.owner || !links.has(v.owner)) continue;
    const rows = clocks.get(v.owner) ?? [];
    rows.push([uid, v]);
    clocks.set(v.owner, rows);
    if (v.effect === 'lamp' && v.route && v.pupil && links.has(v.pupil)) {
      links.get(v.owner)!.add(v.pupil);
      links.get(v.pupil)!.add(v.owner);
    }
  }
  for (const id of links.keys()) {
    const ids = new Set([id]);
    for (const member of ids) {
      for (const other of links.get(member) ?? []) ids.add(other);
      links.delete(member);
    }
    const members = [...ids];
    yield { ids: members, clocks: Object.fromEntries(members.flatMap(key => clocks.get(key) ?? [])) };
  }
}

export const worn = (p: Player) => Object.values(p.装备 ?? {}).some(Boolean);
export const previousRecord = (p: Player) => !!(p._成长 || p.天赋 || p.资质);
export const legacyBasis = (p: Player) => deniesRealmBasis(p.面板依据) || firstPanelBasis(p.面板依据).includes('N2');

function missing(p: Player): string | undefined {
  if (p._成长) {
    if (p._成长.规则版本 !== growthVersion) return '旧版成长记录已保留，不自动迁移。';
    if (
      !realmGrowthSupported(p) ||
      !p.天赋 ||
      !p.资质 ||
      Object.keys(p.路线).some(name => !Object.hasOwn(p._成长!.基础面板.路线能量, name))
    )
      return '已有成长与路线、模板或资质不符，请核对原档。';
    return;
  }
  if (previousRecord(p)) return '有历史培养信息，须核对原成长记录。';
  if (legacyBasis(p)) return '面板可能沿用旧数值，保留原档，不直接转换。';
  const species = registrationSpecies(p.种族);
  if (species !== '人类' && species !== '巨龙') return '尚无明确的种族数值模板。';
  if (!Object.keys(p.路线).length) return '修炼路线未登记，资料补齐后再开始成长。';
  if (species === '巨龙' && !p.巨龙体型) return '缺少龙形全长，请核对含尾长度。';
  if (worn(p)) return '建档前已有装备，请核对未加成的基础属性。';
  if (species !== p.种族) return `种族称呼可对应${species}，请核对首次建档资料。`;
  return '尚未完成成长建档，请核对基础属性。';
}

export function groupReady(
  people: Game['人物'],
  ids: string[],
  held: Held,
  prepare?: (p: Player, id: string) => boolean,
) {
  for (const id of ids) {
    const p = people[id],
      reason = missing(p);
    if (reason && !prepare?.(p, id)) held.set(id, reason);
  }
  const failed = ids.find(id => held.has(id));
  if (failed === undefined) return true;
  for (const id of ids) if (!held.has(id)) held.set(id, `修业灯关联的${people[failed].姓名}需先核对成长。`);
  return false;
}

/** 名册、改名后的回读和剧情物品预检都不调用成长结算。 */
export function inspectGrowth(game: Game): Held {
  const held: Held = new Map();
  if (game._规则确认?.数值体系 === '质变V2') {
    for (const { ids } of growthUnits(game)) groupReady(game.人物, ids, held);
  }
  return held;
}

/** 换装会改变原穿戴人与接收者两边；丢弃最后一件也会解除引用。 */
export function affectedPeople(game: Game, command: GameplayCommand, held: Held = inspectGrowth(game)) {
  const ids = new Set<string>();
  if (command.type === 'equip' || command.type === 'consume' || command.type === 'attemptPromotion')
    ids.add(command.personId);
  if (
    command.type === 'equip' ||
    command.type === 'unequip' ||
    command.type === 'discard' ||
    (command.type === 'renameTreasure' && command.ref.库存ID === shopGearStock)
  ) {
    for (const [id, p] of Object.entries(game.人物)) {
      if (Object.values(p.装备 ?? {}).some(ref => ref && sameItem(ref, command.ref))) ids.add(id);
    }
  }
  for (const id of ids)
    if (held.has(id)) throw Error(`请先在「领地人物 → 属性」核对${game.人物[id].姓名}：${held.get(id)}`);
  return ids;
}
