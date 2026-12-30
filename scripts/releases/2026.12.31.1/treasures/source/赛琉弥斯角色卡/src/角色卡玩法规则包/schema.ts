import { TreasureMetadataSchema } from './treasure-effects';
import { validEquipmentReferences } from './equipment';
import { validInvestment } from './panel-precision';
import { TreasureOpportunitiesSchema } from './treasure-opportunities';
import { TreasureCombatSchema } from './treasure-combat';
import { TreasureReportInput } from './treasure-reports';
// 独立 stat_data schema。只做格式与引用校验，不推导战斗、恢复或经济结果。
export const Schema = z
  .object({
    玩法: z
      .object({
        _规则确认: z
          .object({
            数值体系: z.literal('质变V2').optional(),
            N2基础数值: z.literal('待评审测试基准').prefault('待评审测试基准'),
            地缚: z.literal('暂定通过·实验性').prefault('暂定通过·实验性'),
          })
          .prefault({}),
        宝物系统: TreasureOpportunitiesSchema.optional(),
        宝物运行: TreasureCombatSchema.optional(),
        宝物事件: z.array(TreasureReportInput).max(64).prefault([]),
        宝物取得: z.array(z.string().min(1)).max(6).prefault([]),
        玩家人物ID: z.string().min(1).nullable().prefault(null),
        时间: z
          .object({
            剧情时间: z.string().min(1).nullable().prefault(null),
            已结束交锋: z.coerce.number().int().nonnegative().prefault(0),
          })
          .prefault({}),
        人物: z
          .record(
            z.string().min(1).describe('稳定人物ID'),
            z.object({
              姓名: z.string().min(1),
              别名: z.array(z.string().min(1)).prefault([]),
              档案类型: z.enum(['长期', '临时']).prefault('长期'),
              在场: z.boolean().prefault(false),
              参战: z.boolean().prefault(false),
              _发送策略: z.enum(['自动', '暂停自动补漏']).optional(),
              _档案触发词: z.array(z.string().min(1)).optional(),
              _建档记录: z.object({
                依据: z.string().max(1200),
                待首次成长: z.literal(true).optional(),
                待补技能: z.array(z.string().min(1).max(80)).max(32),
              }).optional(),
              种族: z.string().min(1),
              元素亲和: z
                .partialRecord(z.enum(['火', '水', '风', '土', '冰', '雷', '光', '暗']), z.literal(true))
                .nullable()
                .prefault(null),
              面板依据: z.string().min(1),
              体型模板: z.string().nullable().prefault(null),
              巨龙体型: z
                .object({
                  年龄: z.coerce.number().finite().nonnegative().nullable(),
                  全长米: z.coerce.number().finite().positive(),
                })
                .optional(),
              生命: z
                .object({ 当前: z.coerce.number().nonnegative(), 上限: z.coerce.number().positive() })
                .refine(data => data.当前 <= data.上限, '生命不能超过上限'),
              有效防御: z.coerce.number().nonnegative(),
              无资源攻击: z.coerce.number().nonnegative(),
              路线: z.record(
                z.string().min(1).describe('已有能量路线，如斗气或法力'),
                z
                  .object({
                    境界: z.coerce.number().int().min(1).max(8),
                    品质: z.coerce.number().positive(),
                    当前能量: z.coerce.number().nonnegative(),
                    能量上限: z.coerce.number().positive(),
                    单次投入上限: z.coerce.number().nonnegative(),
                    修炼进度: z.coerce.number().nonnegative().prefault(0),
                  })
                  .refine(data => data.当前能量 <= data.能量上限, '能量不能超过上限')
                  .refine(data => validInvestment(data.单次投入上限, data.能量上限), 'C 必须为最大能量的 20%'),
              ),
              已掌握技能: z.record(z.string().min(1).describe('技能版本ID'), z.literal(true)).prefault({}),
              下次药剂可生效时间: z.string().min(1).nullable().prefault(null),
              天赋: z
                .object({
                  等级: z.enum(['平常', '良好', '优秀', '卓越', '天才', '绝世']),
                  初始境界: z.number().int().min(1).max(8),
                  规则版本: z.literal(1),
                })
                .optional(),
              资质: z.object({
                生命: z.number().min(0.8).max(1.2),
                防御: z.number().min(0.8).max(1.2),
                攻击: z.number().min(0.8).max(1.2),
                能量: z.number().min(0.8).max(1.2),
              }).optional(),
              _成长: z
                .object({
                  规则版本: z.literal(3).optional(),
                  待补积累: z.number().finite().nonnegative().optional(),
                  比例起点: z.record(z.string(), z.tuple([z.number().nonnegative(), z.number().positive()])).optional(),
                  结算至: z.string().nullable(),
                  基础面板: z.object({
                    生命上限: z.number().positive(),
                    防御: z.number().nonnegative(),
                    攻击: z.number().nonnegative(),
                    路线能量: z.record(z.string(), z.number().positive()),
                  }),
                  吸收: z.record(
                    z.string(),
                    z.object({ 日期: z.string(), 上限: z.number().nonnegative(), 已用: z.number().nonnegative() }),
                  ),
                  晋升待报: z.record(
                    z.string(),
                    z.object({ 原境界: z.number().int().min(1).max(8), 新境界: z.number().int().min(1).max(8) }),
                  ),
                  巨龙生长: z
                    .object({
                      规则版本: z.literal(1),
                      建档年龄: z.number().finite().nonnegative().nullable(),
                      建档全长米: z.number().finite().positive(),
                      起算时间: z.string().nullable(),
                    })
                    .optional(),
                })
                .optional(),
              装备: z
                .partialRecord(
                  z.enum(['weapon', 'armor', 'accessory1', 'accessory2', 'growth', 'special']),
                  z.object({ 库存ID: z.string().min(1), 物品ID: z.string().min(1) }),
                )
                .optional(),
            }),
          )
          .prefault({}),
        技能定义: z
          .record(
            z.string().min(1).describe('固定技能版本ID，版本升级使用新ID'),
            z.object({
              名称: z.string().min(1),
              确认状态: z.enum(['已通过', '待评审', '暂定通过·实验性']),
              路线: z.string().min(1),
              门槛: z.string().min(1),
              固定消耗: z.coerce.number().nonnegative(),
              固定规格: z.string().min(1),
              数值模型: z
                .object({
                  规则版本: z.literal(2),
                  类型: z.enum(['小招', '主力', '强击', '个人盾', '巨龙主力', '巨龙盾', '固定']),
                  最低境界: z.coerce.number().int().min(1).max(8),
                  不随阶变化规格: z.string().min(1),
                })
                .optional(),
            }),
          )
          .prefault({}),
        护盾: z
          .record(
            z.string().min(1).describe('人物ID，每人最多一盾'),
            z.object({
              技能版本ID: z.string().min(1),
              剩余盾值: z.coerce.number().positive(),
              施展ID: z.string().min(1).optional(),
              _施展规格: z.record(z.string(), z.unknown()).optional(),
              结束交锋: z.coerce.number().int().nonnegative(),
            }),
          )
          .prefault({}),
        准备: z
          .record(
            z.string().min(1).describe('人物ID，每人一项准备'),
            z.object({
              技能版本ID: z.string().min(1),
              剩余准备行动: z.coerce.number().int().nonnegative(),
              施展ID: z.string().min(1).optional(),
              _施展规格: z.record(z.string(), z.unknown()).optional(),
            }),
          )
          .prefault({}),
        实验性地缚: z
          .record(
            z.string().min(1).describe('被束缚人物ID，每人一条有效束缚'),
            z.object({
              技能版本ID: z.string().min(1),
              有效强度: z.coerce.number().positive(),
              结束交锋: z.coerce.number().int().nonnegative(),
            }),
          )
          .prefault({}),
        休整: z
          .record(
            z.string().min(1).describe('正在连续休整的人物ID'),
            z.object({ 开始时间: z.string().min(1), 条件: z.string().min(1) }),
          )
          .prefault({}),
        当日修炼: z
          .record(
            z.string().min(1).describe('当天实际训练的人物ID，全部路线共用每日上限'),
            z.object({ 日期: z.string().min(1), 已得进度: z.coerce.number().min(0).max(4) }),
          )
          .prefault({}),
        库存: z
          .record(
            z.string().min(1).describe('稳定库存ID，同一批资产只登记一次'),
            z.object({
              所属: z.string().min(1),
              资金: z.coerce.number().nonnegative(),
              补给: z.coerce.number().nonnegative(),
              材料: z.coerce.number().nonnegative(),
              物品: z
                .record(
                  z.string().min(1).describe('物品ID，同规格批次合并数量'),
                  z.object({
                    名称: z.string().min(1),
                    数量: z.coerce.number().int().nonnegative(),
                    固定规格: z.string().min(1),
                    宝物: TreasureMetadataSchema.optional(),
                  }),
                )
                .prefault({}),
            }),
          )
          .prefault({}),
        军队: z
          .record(
            z.string().min(1).describe('稳定军队ID'),
            z.object({
              名称: z.string().min(1),
              库存ID: z.string().min(1),
              命令: z.string(),
              构成: z.record(
                z.string().min(1).describe('职业与境界分组ID'),
                z
                  .object({
                    职业: z.string().min(1),
                    境界: z.string().min(1),
                    存活人数: z.coerce.number().int().nonnegative(),
                    其中伤员: z.coerce.number().int().nonnegative(),
                    累计死亡: z.coerce.number().int().nonnegative().prefault(0),
                  })
                  .refine(data => data.其中伤员 <= data.存活人数, '伤员属于存活人数'),
              ),
              关键人物: z
                .record(z.string().min(1).describe('人物ID，仅引用而不额外计数'), z.literal(true))
                .prefault({}),
            }),
          )
          .prefault({}),
        领地: z
          .record(
            z.string().min(1).describe('稳定领地ID'),
            z.object({
              名称: z.string().min(1),
              等级: z.coerce.number().int().min(1).max(5),
              库存ID: z.string().min(1),
              产出结算至: z.string().min(1),
            }),
          )
          .prefault({}),
        合同: z
          .record(
            z.string().min(1).describe('费用合同ID，覆盖对象和费用不得重复'),
            z.object({
              库存ID: z.string().min(1),
              覆盖对象与费用: z.string().min(1),
              资金日率: z.coerce.number().nonnegative(),
              补给日率: z.coerce.number().nonnegative(),
              结算至: z.string().min(1),
            }),
          )
          .prefault({}),
        项目: z
          .record(
            z.string().min(1).describe('实际进行的学习、培养、招募或建设项目ID'),
            z.object({
              类型: z.enum(['启蒙', '学习', '元素学习', '晋阶', '招募', '建设']),
              人物ID: z.string().min(1).nullable().prefault(null),
              军队ID: z.string().min(1).nullable().prefault(null),
              领地ID: z.string().min(1).nullable().prefault(null),
              库存ID: z.string().min(1),
              固定规格: z.string().min(1),
              已支付启动费用: z.boolean(),
              开始时间: z.string().min(1),
              进度单位: z.string().min(1),
              已完成进度: z.coerce.number().nonnegative(),
              所需进度: z.coerce.number().positive(),
              进度结算至: z.string().min(1),
            }),
          )
          .prefault({}),
      })
      .prefault({})
      .refine(data => {
        const owns = (items: object, id: string) => Object.hasOwn(items, id);
        if (!validEquipmentReferences(data)) return false;
        for (const person of Object.values(data.人物)) {
          if (person.种族 !== '巨龙' && (person.巨龙体型 || person._成长?.巨龙生长)) return false;
        }
        if (
          data.玩家人物ID !== null &&
          (!owns(data.人物, data.玩家人物ID) || data.人物[data.玩家人物ID].档案类型 !== '长期')
        )
          return false;
        for (const person of Object.values(data.人物)) {
          for (const id of Object.keys(person.已掌握技能)) {
            if (!owns(data.技能定义, id) || !owns(person.路线, data.技能定义[id].路线)) return false;
          }
        }
        for (const states of [data.护盾, data.准备, data.实验性地缚]) {
          for (const [id, state] of Object.entries(states)) {
            if (!owns(data.人物, id) || !owns(data.技能定义, state.技能版本ID)) return false;
          }
        }
        for (const states of [data.休整, data.当日修炼]) {
          if (Object.keys(states).some(id => !owns(data.人物, id))) return false;
        }
        for (const group of Object.values(data.军队)) {
          if (!owns(data.库存, group.库存ID) || Object.keys(group.关键人物).some(id => !owns(data.人物, id)))
            return false;
        }
        for (const entry of [...Object.values(data.领地), ...Object.values(data.合同), ...Object.values(data.项目)]) {
          if (!owns(data.库存, entry.库存ID)) return false;
        }
        for (const entry of Object.values(data.项目)) {
          if (entry.人物ID !== null && !owns(data.人物, entry.人物ID)) return false;
          if (entry.军队ID !== null && !owns(data.军队, entry.军队ID)) return false;
          if (entry.领地ID !== null && !owns(data.领地, entry.领地ID)) return false;
        }
        return true;
      }, '人物、技能、路线或库存引用不存在；同一轮增删关联记录时须一并更新'),
  })
  .catchall(z.unknown());
