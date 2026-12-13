import { equipmentSlots, type EquipmentSlot, type EquipmentState, type GameplayCommand } from '../../equipment';
import type { Person, Treasure } from './fixture';
import type { GrowthInput, GrowthNotice, GrowthPreview } from '../../脚本/变量结构/growth-review';
import type { PortraitApi } from './portraits';
import type { TreasureSettings } from '../../treasure-config';
import { promotionRate } from '../../promotion';
import { shopGearStock } from '../../shop-worn';
import { defaultPersonTriggerWords, personTriggerWords } from '../../people-context';
import {
  describeTreasure,
  accumulationName,
  growthVersion,
  growthPerDay,
  promotionSupported,shopPromotion,
  realmTrainingBudget,
  talentMultiplier,
  worldSeconds,
  type Gameplay,
  type GrowingPerson,
} from '../../progression';

export type EquipmentApi = {
  version: number;
  treasureVersion?: number;
  readTreasureSettings?(): TreasureSettings;
  saveTreasureSettings?(data: TreasureSettings): void;
  personTriggersVersion?: number;
  read(): { token: string; gameplay: EquipmentState & Record<string, any>; growth?: Record<string, GrowthNotice>; growthBranch?: string };
  previewGrowth?(id: string, input: GrowthInput, token: string): GrowthPreview;
  apply(command: GameplayCommand, token: string): Promise<ReturnType<EquipmentApi['read']>>;
};
/** 玩法脚本与界面来自不同 iframe，错误不共享原型。只在纯文本节点显示简短原因。 */
export function gameplayError(error: unknown, fallback = '未能确认保存结果，请刷新后核对当前回复。'): string {
  try {
    const message = (error as { message?: unknown } | null)?.message;
    if (typeof message === 'string' && message.trim() && message.length <= 180 && !/[\r\n<>]/u.test(message)) return message;
  } catch { /* 跨窗口异常对象也可能已释放。 */ }
  return fallback;
}

/** 仅给普通命名表单识别同一目标，提交时仍须使用最新的整档令牌。 */
export function renameTargetKey(branch: string, item?: Treasure): string | undefined {
  if (!branch || !item?.inventoryRef || item.inventoryRef.库存ID === shopGearStock) return;
  return JSON.stringify([branch, item]);
}

type MountedWindow = Window & {
  __selyumis_treasure_mount__?: { screen: 'people' | 'treasures'; assets: Record<string, string> };
};
export const mountedOptions = (window as MountedWindow).__selyumis_treasure_mount__;
export function findPortraitApi(): PortraitApi | undefined {
  try {
    return (window.parent as Window & { __selyumis_people_portraits_v1__?: PortraitApi }).__selyumis_people_portraits_v1__;
  } catch { return undefined; }
}
export function requiresLiveRuntime(): boolean {
  if (mountedOptions) return true;
  try {
    return !!(window.parent as Window & { TavernHelper?: unknown }).TavernHelper;
  } catch {
    return false;
  }
}
export function findEquipmentApi(): EquipmentApi | undefined {
  for (const frame of [window, window.parent]) {
    try {
      const api = (frame as unknown as Record<string, any>).__selyumis_equipment_v1__;
      if ([1, 2, 3].includes(api?.version) && typeof api.read === 'function' && typeof api.apply === 'function')
        return api;
    } catch {
      /* 跨源独立预览无权访问宿主，保持演示模式。 */
    }
  }
  return undefined;
}
const knightRealms = ['', '见习骑士', '正式骑士', '大骑士', '大地骑士', '天空骑士', '圣域骑士', '传奇骑士', '半神骑士'];

export function viewFromEquipmentState(gameplay: EquipmentState & Record<string, any>, growth: Record<string, GrowthNotice> = {}): {
  people: Person[];
  treasures: Treasure[];
} {
  const people = Object.entries(gameplay.人物).map(([id, value]) => {
    const data = value as Record<string, any>;
    const routes = Object.keys(data.路线);
    const routeName = routes.includes('斗气') ? '斗气' : routes.includes('法力') ? '法力' : routes[0];
    const route = data.路线[routeName];
    const held = Object.hasOwn(growth, id);
    return {
      id,
      name: data.姓名,
      promotion: !held && route && route.境界 < 8 && data._成长?.规则版本 === growthVersion && promotionSupported(data as GrowingPerson)
        ? { chance: promotionRate(route.境界,data.天赋?.等级), rank: route.境界, route: routeName,...shopPromotion(gameplay as Gameplay,id,routeName) } : undefined,
      profileType: data.档案类型 ?? '长期',
      isPlayer: gameplay.玩家人物ID === id,
      present: data.在场 === true,
      combat: data.参战 === true,
      triggerWords: personTriggerWords(value),
      defaultTriggerWords: defaultPersonTriggerWords(value),
      customTriggerWords: data._档案触发词 !== undefined,
      realm: !route ? '路线未登记' : routeName === '斗气'
        ? (knightRealms[route.境界] ?? `斗气 ${route.境界}阶`) : `${routeName} ${route.境界}阶`,
      hp: data.生命.当前,
      hpMax: data.生命.上限,
      energy: route?.当前能量 ?? 0,
      energyMax: route?.能量上限 ?? 0,
      defense: data.有效防御,
      attack: data.无资源攻击,
      cap: route?.单次投入上限 ?? 0,
      progress: route?.修炼进度 ?? 0,
      progressLabel: `${accumulationName(routeName ?? '成长')}积累`,
      demigod: route?.境界 === 8,
      aptitudes: data.资质,
      baseStats: data._成长?.基础面板 ? {
        生命: data._成长.基础面板.生命上限,
        防御: data._成长.基础面板.防御,
        普攻: data._成长.基础面板.攻击,
        能量: data._成长.基础面板.路线能量[routeName],
      } : undefined,
      progressMax: route && route.境界 < 8
        ? data._成长?.规则版本 === growthVersion
          ? realmTrainingBudget(route.境界)
          : 100 * route.境界 * route.品质
        : 0,
      nextRealm: !route ? '待定' : route.境界 === 8 ? '成神尚未开放' :
        routeName === '斗气' ? (knightRealms[route.境界 + 1] ?? '待定') : `${routeName === '法力' ? '法师' : routeName} ${route.境界 + 1}阶`,
      routes,
      routeRanks: Object.fromEntries(routes.map(name => [name, data.路线[name].境界])),
      talent: data.天赋?.等级,
      talentFactor: data.天赋 ? talentMultiplier(data as GrowingPerson) : undefined,
      growthNote: held ? growth[id].reason : !route ? '登记修炼路线后可查看成长进度' : !data.天赋
        ? '随世界时间成长'
        : worldSeconds(gameplay.时间?.剧情时间) === null
          ? '待剧情时间确定'
          : !promotionSupported(data as GrowingPerson)
              ? '晋阶面板待明确'
              : `每日 +${growthPerDay(gameplay as Gameplay, id, routeName).toFixed(1)} ${accumulationName(routeName)}积累；${
                route?.境界 === 8 ? '四维持续增长，无培养上限' : '积累满额后按境界和天赋晋升'}`,
    };
  });
  const treasures: Treasure[] = [];
  for (const [stockId, stock] of Object.entries(gameplay.库存)) {
    for (const [itemId, item] of Object.entries(stock.物品)) {
      if (!item.宝物 || item.数量 <= 0) continue;
      let ownerId = item.宝物.归属人物ID ?? undefined;
      let slot: EquipmentSlot | undefined;
      for (const [personId, person] of Object.entries(gameplay.人物)) {
        for (const slotId of equipmentSlots) {
          const ref = person.装备?.[slotId];
          if (ref?.库存ID === stockId && ref.物品ID === itemId) {
            ownerId = personId;
            slot = slotId;
          }
        }
      }
      treasures.push({
        id: JSON.stringify([stockId, itemId]),
        name: item.名称,
        category: item.宝物.大类,
        quantity: item.数量,
        use: item.宝物.使用方式 === '佩戴' ? 'wear' : item.宝物.使用方式 === '消耗' ? 'consume' : 'special',
        effect: describeTreasure(item.宝物) ?? item.固定规格,
        description: '',
        ownerId,
        slot,
        metadata: item.宝物,
        inventoryRef: { 库存ID: stockId, 物品ID: itemId },
      });
    }
  }
  return { people, treasures };
}
