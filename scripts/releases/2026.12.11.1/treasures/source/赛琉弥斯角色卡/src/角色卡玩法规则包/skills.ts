import { realmGrowthSupported, realmQuality, type GrowingPerson } from './progression';
import { dragonCoefficients } from './dragon-growth';

export type SimpleSkillModel = {
  规则版本: 2;
  类型: '小招' | '主力' | '强击' | '个人盾' | '巨龙主力' | '巨龙盾' | '固定';
  最低境界: number;
  /** 已核定的射程、目标、元素等原规格；不得夹带待换算的旧费用/伤害。 */
  不随阶变化规格: string;
};
export type SkillDefinition = {
  名称: string;
  确认状态: '已通过' | '待评审' | '暂定通过·实验性';
  路线: string;
  门槛: string;
  固定消耗: number;
  固定规格: string;
  数值模型?: SimpleSkillModel;
};
export type SkillUser = GrowingPerson & { 已掌握技能: Record<string, true> };
export type EffectiveSkill = {
  技能版本ID: string;
  名称: string;
  路线: string;
  施术境界: number;
  品质: number;
  固定消耗: number;
  原始伤害: number;
  护盾容量: number;
  准备行动: number;
  施展行动: '主要行动' | '反应';
  持续交锋: number;
  不随阶变化规格: string;
  可施展: boolean;
  限制: string[];
};
export type FixedSkill = Pick<EffectiveSkill, '技能版本ID' | '名称' | '路线' | '固定消耗' | '可施展' | '限制'> & {
  固定规格: string;
};
export type SkillResolution =
  | { 状态: '已核定'; 规格: EffectiveSkill }
  | { 状态: '固定规格'; 规格: FixedSkill }
  | { 状态: '待核对'; 原因: string };

/** 纯派生：不改公共定义、不授予技能、不扣费，也不追溯改写已经发出的盾或准备。 */
export function deriveEffectiveSkill(
  person: SkillUser,
  skillId: string,
  definitions: Readonly<Record<string, SkillDefinition>>,
): SkillResolution | null {
  if (!Object.hasOwn(person.已掌握技能, skillId) || person.已掌握技能[skillId] !== true) return null;
  const definition = definitions[skillId],
    model = definition?.数值模型;
  if (!definition || !model) return { 状态: '待核对', 原因: '未登记新制简单技能模型；不从名称或旧文字猜测换算。' };
  if (!realmGrowthSupported(person)) return { 状态: '待核对', 原因: '施术者尚未采用受支持的质变V2模板。' };
  if (
    (definition.确认状态 === '暂定通过·实验性' && model.类型 !== '固定') ||
    model.规则版本 !== 2 ||
    !['小招', '主力', '强击', '个人盾', '巨龙主力', '巨龙盾', '固定'].includes(model.类型) ||
    !Number.isInteger(model.最低境界) ||
    model.最低境界 < 1 ||
    model.最低境界 > 8 ||
    !model.不随阶变化规格?.trim()
  )
    return { 状态: '待核对', 原因: '非已核定的简单模型；控制、范围和地形不整体套倍率。' };
  const route = person.路线[definition.路线];
  if (!route) return { 状态: '待核对', 原因: '人物没有该技能的能量路线。' };
  const q = realmQuality(route.境界);
  const dragon = model.类型 === '巨龙主力' || model.类型 === '巨龙盾';
  if (dragon && (person.种族 !== '巨龙' || !dragonCoefficients(person)))
    return { 状态: '待核对', 原因: '巨龙能力需要已定义的巨龙体型，不授予人类。' };
  const shield = model.类型 === '个人盾' || model.类型 === '巨龙盾';
  const coefficient = dragon
    ? dragonCoefficients(person)!.skill
    : model.类型 === '小招'
      ? 1
      : model.类型 === '强击'
        ? 4
        : 2;
  const cost = model.类型 === '固定' ? definition.固定消耗 : coefficient * q;
  const limits: string[] = [];
  if (route.境界 < model.最低境界) limits.push('境界不足');
  if (cost > route.单次投入上限) limits.push('超过单次投入上限');
  if (cost > route.当前能量) limits.push('当前能量不足');
  if (model.类型 === '固定')
    return {
      状态: '固定规格',
      规格: {
        技能版本ID: skillId,
        名称: definition.名称,
        路线: definition.路线,
        固定消耗: cost,
        固定规格: definition.固定规格,
        可施展: limits.length === 0,
        限制: limits,
      },
    };
  return {
    状态: '已核定',
    规格: {
      技能版本ID: skillId,
      名称: definition.名称,
      路线: definition.路线,
      施术境界: route.境界,
      品质: q,
      固定消耗: cost,
      原始伤害: shield ? 0 : 10 * cost * q,
      护盾容量: shield ? 5 * cost * q : 0,
      准备行动: model.类型 === '强击' ? 1 : 0,
      施展行动: shield ? '反应' : '主要行动',
      持续交锋: shield ? 3 : 0,
      不随阶变化规格: model.不随阶变化规格,
      可施展: limits.length === 0,
      限制: limits,
    },
  };
}

/** 调用方只传入本轮已选中的人物；结果是视图，不回写人物或共享技能库。 */
export function derivePersonSkills(person: SkillUser, definitions: Readonly<Record<string, SkillDefinition>>) {
  return Object.fromEntries(
    Object.keys(person.已掌握技能).map(id => [id, deriveEffectiveSkill(person, id, definitions)!]),
  );
}

/** 准备/施盾开始时可保留此规格，晋阶后不将已支付的旧招自动放大。扣费和行动仍由战斗流程处理。 */
export function snapshotEffectiveSkill(spec: EffectiveSkill): Readonly<EffectiveSkill> {
  if (!spec.可施展) throw new Error('技能当前不可施展，不能建立施展快照。');
  return structuredClone(spec);
}

/** 在本轮成长结算前锁定新施展；AI 仍负责实际扣费、受击和释放，不重算战斗。 */
export function protectSkillStates(next: Record<string, any>, previous: Record<string, any>): void {
  const after = next.玩法,
    before = previous.玩法;
  if (!after || after._规则确认?.数值体系 !== '质变V2') return;
  after.技能定义 ??= {};
  for (const [id, definition] of Object.entries(before?.技能定义 ?? {}))
    after.技能定义[id] = structuredClone(definition);
  for (const kind of ['准备', '护盾']) {
    for (const [id, effect] of Object.entries(after[kind] ?? {}) as [string, Record<string, any>][]) {
      delete effect._施展规格;
      const old = before?.[kind]?.[id];
      if (old && old.技能版本ID === effect.技能版本ID && old.施展ID === effect.施展ID) {
        if (old._施展规格) effect._施展规格 = structuredClone(old._施展规格);
        continue;
      }
      // 本回复新增人物或新学技能没有请求前规格，不猜造已核定施展。
      const actor = before?.人物?.[id];
      const resolution = actor && deriveEffectiveSkill(actor, effect.技能版本ID, before.技能定义);
      if (!resolution || resolution.状态 === '待核对' || !resolution.规格.可施展) continue;
      effect._施展规格 = structuredClone(resolution.规格);
    }
  }
}

/** 只加工已筛选人物；公共定义不携带会与施术者有效规格冲突的旧数值。 */
export function addSkillsToView(view: Record<string, any>, state: Record<string, any>): void {
  if (state._规则确认?.数值体系 !== '质变V2') return;
  if (view.玩法?._规则确认) delete view.玩法._规则确认.N2基础数值;
  for (const [id, person] of Object.entries(view.玩法?.人物 ?? {}) as [string, Record<string, any>][]) {
    person.有效技能 = derivePersonSkills(state.人物[id], state.技能定义);
    for (const kind of ['准备', '护盾']) {
      const effect = view.玩法[kind]?.[id];
      if (!effect) continue;
      effect.施展规格 = effect._施展规格 ?? { 状态: '待核对', 原因: '缺少启动快照，不按晋阶后规格追溯放大。' };
      delete effect._施展规格;
    }
  }
  for (const [id, definition] of Object.entries(view.玩法?.技能定义 ?? {}) as [string, SkillDefinition][]) {
    view.玩法.技能定义[id] = {
      名称: definition.名称,
      确认状态: definition.确认状态,
      路线: definition.路线,
      门槛: definition.门槛,
      读取: '读取施术者有效技能；已启动准备/护盾读取施展规格，快照费用仅为已付启动费，不重复支付。',
    };
  }
}
