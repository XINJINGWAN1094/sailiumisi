import { z } from 'zod';
import { fingerprint } from '../../util/branch-fingerprint';
import { treasureElements } from './treasure-effects';

const nonnegative = z.number().finite().nonnegative();
export const TreasureEventSchema = z.object({
  事件ID: z.string().min(1).max(160),
  类型: z.enum(['直接命中', '技能施盾', '受伤', '生命恢复', '发动', '交锋结束']),
  人物ID: z.string().min(1),
  目标ID: z.string().optional(),
  宝物键: z.string().optional(),
  技能ID: z.string().optional(),
  施展ID: z.string().optional(),
  数值: nonnegative.optional(),
  持续交锋: z.number().int().positive().optional(),
  元素: z.enum(treasureElements).optional(),
  致命: z.boolean().optional(),
  交锋: z.number().int().nonnegative(),
  剧情时间: z.string().min(1),
  异常: z.enum(['中毒', '灼烧', '迟缓', '侵蚀']).optional(),
  异常品阶: z.number().int().min(1).max(8).optional(),
});
// Incomplete reports are input, never authoritative data. Validate the combined event
// strictly immediately before applying it. One malformed row must not reject the patch.
const Report = TreasureEventSchema.partial();
export const TreasureReportInput = Report.catch({});
export const PendingTreasureReport = z.object({
  报告: Report.required({ 事件ID: true }),
  余额指纹: z.record(z.string(), z.string()),
});
type Pending = z.infer<typeof PendingTreasureReport>;
type PartialEvent = Pending['报告'];
type State = Record<string, any>;

function balance(state: State, id: string) {
  const person = state.人物?.[id];
  const equipment = Object.values(person?.装备 ?? {}).map(
    (ref: any) => state.宝物运行?.物品?.[JSON.stringify([ref.库存ID, ref.物品ID])],
  );
  return fingerprint(
    JSON.stringify([
      person?.生命,
      person?.装备,
      equipment,
      state.护盾?.[id],
      state.宝物运行?.护盾?.[id],
      state.时间?.已结束交锋,
      person?.有效防御,
      person?.无资源攻击,
    ]),
  );
}
function actors(e: PartialEvent) {
  return [e.人物ID, e.目标ID].filter((id): id is string => !!id);
}
export function pendingReport(
  state: State,
  report: PartialEvent,
  before: State | undefined,
  touched: Set<string>,
): Pending {
  // No unique target yet: keep only checksums, not a second copy of every character.
  const ids =
    !report.人物ID || !report.类型 || (!report.目标ID && ['直接命中', '发动'].includes(report.类型))
      ? Object.keys(state.人物 ?? {})
      : actors(report);
  const stamps = ids.map(id => {
    // A parallel direct HP edit might already include this event. Do not later
    // debit that edited balance again just because the missing target arrives.
    const old = before?.人物?.[id];
    const changed = old && !touched.has(id) && old.生命.当前 !== state.人物?.[id]?.生命?.当前;
    return [id, balance(changed ? before! : state, id)];
  });
  return { 报告: report, 余额指纹: Object.fromEntries(stamps) };
}
export function checkPendingBalance(state: State, item: Pending, event: PartialEvent) {
  for (const id of actors(event)) {
    if (item.余额指纹[id] !== balance(state, id)) throw Error('人物、护盾或交锋已变动，未重放旧事件。');
  }
}
export function castReceipt(event: PartialEvent) {
  if (
    !event.施展ID ||
    !event.技能ID ||
    !['直接命中', '技能施盾'].includes(event.类型 ?? '') ||
    (event.类型 === '直接命中' && !event.目标ID)
  )
    return;
  return JSON.stringify([event.施展ID, event.人物ID, event.技能ID, event.类型, event.目标ID ?? event.人物ID]);
}

export function collectReports(input: unknown[], pending: Map<string, Pending>, done: string[], errors: string[]) {
  const reports = new Map<string, PartialEvent>();
  const conflicts = new Set<string>();
  const aliases = new Map<string, Set<string>>();
  for (const value of input) {
    const row = TreasureReportInput.parse(value);
    if (!row.事件ID) {
      errors.push('宝物事件缺少可核对的编号或字段格式不正确。');
      continue;
    }
    if (done.includes(row.事件ID)) continue;
    let id = row.事件ID;
    if (!pending.has(id) && row.施展ID && row.人物ID && row.类型) {
      const matches = [...pending.values()].filter(
        ({ 报告: saved }) =>
          saved.施展ID === row.施展ID &&
          saved.人物ID === row.人物ID &&
          saved.类型 === row.类型 &&
          (!saved.目标ID || saved.目标ID === row.目标ID),
      );
      if (matches.length > 1) {
        errors.push(`${id}：有多项待核对，请沿用原事件ID。`);
        continue;
      }
      if (matches.length === 1) {
        id = matches[0].报告.事件ID;
        const alternateIds = aliases.get(id) ?? new Set<string>();
        alternateIds.add(row.事件ID);
        aliases.set(id, alternateIds);
      }
    }
    const old = reports.get(id) ?? pending.get(id)?.报告;
    if (
      old &&
      Object.entries(row).some(
        ([k, v]) =>
          k !== '事件ID' && v != null && old[k as keyof PartialEvent] != null && old[k as keyof PartialEvent] !== v,
      )
    ) {
      conflicts.add(id);
      continue;
    }
    reports.set(id, { ...old, ...row, 事件ID: id });
  }
  for (const id of conflicts) {
    reports.delete(id);
    errors.push(`${id}：同一事件的资料冲突，未重复结算。`);
  }
  return { reports, aliases };
}
