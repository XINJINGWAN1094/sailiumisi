import { z } from 'zod';
import {wearingShopGear} from './shop-worn';
import { displayAmount } from './display';
import { bonusEligible, worldSeconds } from './progression';
import { conditionalEffectSpec, describeConditionalEffect } from './treasure-effects';
import { PendingTreasureReport, TreasureEventSchema, castReceipt, checkPendingBalance, collectReports, pendingReport } from './treasure-reports';
export { TreasureEventSchema } from './treasure-reports';
import type { TreasureEffect } from './treasure-effects';
import type { TreasureMetadata } from './equipment';
import { deriveEffectiveSkill } from './skills';

const nonnegative = z.number().finite().nonnegative();
export const TreasureCombatSchema = z.object({
  冠冕关口:z.record(z.string(),z.number().int().min(0).max(4)).optional(),
  商铺:z.record(z.string().uuid(),z.object({seq:z.number().int().nonnegative(),spent:z.boolean(),owner:z.string().optional(),route:z.string().optional(),effect:z.enum(['river','apprentice','reservoir','letter','die','starwell','blood','watch','glass','step','foil','prism','protect','lamp']).optional(),pupil:z.string().optional(),allies:z.array(z.string()).max(3).optional(),cast:z.object({actor:z.string(),skill:z.string(),id:z.string(),interrupt:z.boolean(),resolved:z.boolean()}).optional(),foils:z.array(z.union([z.literal(0),z.literal(.5),z.literal(1)])).max(3).optional(),sands:z.array(z.union([z.literal(0),z.literal(1),z.literal(5)])).length(7).optional(),round:z.number().int().nonnegative().optional(),since:nonnegative.optional(),letter:z.object({to:z.string(),out:z.string().max(120),opened:z.boolean(),reply:z.string().max(120).optional(),finished:z.boolean()}).optional(),star:z.string().optional(),amount:nonnegative.optional(),saved:nonnegative.optional(),until:nonnegative.optional(),last:z.string()})).optional(),
  物品: z
    .record(
      z.string(),
      z.object({ 冷却至: nonnegative.optional(), 蓄能: nonnegative.optional(), 强化结束交锋: nonnegative.optional() }),
    )
    .prefault({}),
  护盾: z.record(z.string(), z.object({ 剩余盾值: nonnegative, 结束交锋: nonnegative, 来源: z.string() })).prefault({}),
  侵蚀: z
    .record(
      z.string(),
      z.object({ 目标: z.string(), 伤害: nonnegative, 结束交锋: nonnegative, 已结算交锋: nonnegative }),
    )
    .prefault({}),
  已处理事件: z.array(z.string()).max(120).prefault([]),
  已结施展: z.array(z.string()).max(120).optional(),
  待核事件: z.array(PendingTreasureReport).max(64).optional(),
  最近结果: z.array(z.string()).max(12).prefault([]),
  事件结算至: nonnegative.optional(),
  错误: z.string().optional(),
});
export type TreasureCombat = z.infer<typeof TreasureCombatSchema>;
export type TreasureEvent = z.infer<typeof TreasureEventSchema>;
type State = Record<string, any>;
type WornEffect = {
  key: string;
  name: string;
  meta: TreasureMetadata;
  effect: TreasureEffect;
  spec: NonNullable<ReturnType<typeof conditionalEffectSpec>>;
};
const round = (value: number) => Math.round(value * 1e6) / 1e6;
export const treasureItemKey = (stock: string, item: string) => JSON.stringify([stock, item]);
export function wornTreasureEffects(state: State, personId: string): WornEffect[] {
  const person = state.人物?.[personId];
  if (!person) return [];
  const seen = new Set<string>();
  return Object.values(person.装备 ?? {}).flatMap((ref: any) => {
    const key = treasureItemKey(ref.库存ID, ref.物品ID);
    if (seen.has(key)) return [];
    seen.add(key);
    const item = state.库存?.[ref.库存ID]?.物品?.[ref.物品ID],
      meta = item?.宝物 as TreasureMetadata | undefined;
    if (!meta?.品阶 || meta.归属人物ID !== personId || item.数量 !== 1 || !bonusEligible(person, meta)) return [];
    return (meta.效果 ?? []).flatMap(effect => {
      const spec = conditionalEffectSpec(meta.品阶!, effect);
      return spec ? [{ key, name: item.名称, meta, effect, spec }] : [];
    });
  });
}
const matching = (effects: WornEffect[], type: string) => effects.filter(e => e.effect.类型 === type);
const proportional = (entry: WornEffect, value: number) =>
  Math.min(value * (entry.spec.比例 ?? 0), entry.spec.上限 ?? Infinity);
function requirePerson(state: State, id: string) {
  const person = state.人物[id];
  if (!person) throw new Error(`宝物事件人物不存在：${id}`);
  return person;
}

/** Costs/shields are derived before narration and included in start snapshots. Fixed definitions stay intact. */
export function applyTreasureSkillBonuses(state: State, personId: string, spec: Record<string, any>): void {
  const effects = wornTreasureEffects(state, personId),
    person = state.人物[personId];
  const cost = spec.固定消耗;
  const discount = Math.min(
    cost * 0.5,
    matching(effects, '技能节能').reduce((sum, e) => sum + proportional(e, cost), 0),
  );
  spec.固定消耗 = round(Math.max(0, cost - discount));
  spec.限制 = (spec.限制 ?? []).filter((reason: string) => reason !== '当前能量不足');
  if (spec.固定消耗 > (person.路线[spec.路线]?.当前能量 ?? 0)) spec.限制.push('当前能量不足');
  if (spec.护盾容量 > 0) {
    const extra = matching(effects, '护盾强化').reduce((sum, e) => sum + proportional(e, spec.护盾容量), 0);
    spec.护盾容量 = round(spec.护盾容量 + Math.min(spec.护盾容量 * 0.5, extra));
    if (matching(effects, '护盾延续').length) spec.持续交锋 += 1;
  }
  spec.可施展 = !spec.限制.length;
  if (discount) spec.宝物费用说明 = '费用已计入节能；不再打折，不扩大原技能威力或投入上限。';
}

/** Processes declared events, never guesses a lethal event from prose or zero HP. */
export function applyTreasureEvent(state: State, event: TreasureEvent): void {
  state.宝物运行 ??= TreasureCombatSchema.parse({});
  const runtime = state.宝物运行 as TreasureCombat;
  if (runtime.已处理事件.includes(event.事件ID)) return;
  const eventTime = worldSeconds(event.剧情时间),
    current = worldSeconds(state.时间?.剧情时间);
  if (eventTime === null || current === null || eventTime > current)
    throw new Error('宝物事件须有有效且不晚于当前存档的剧情时间。');
  const now: number = eventTime;
  if (now < (runtime.事件结算至 ?? 0)) throw new Error('宝物事件时间倒退，请按本轮实际发生顺序提交。');
  const tonics=Object.values(runtime.商铺??{}).filter(v=>(v.effect==='starwell'||v.effect==='blood')&&(v.amount??0)>0&&now>=(v.since??Infinity)&&event.交锋>(v.round??-1));
  const castId=event.施展ID??(state._宝物施展参考?.[event.人物ID]?.技能版本ID===event.技能ID?state._宝物施展参考?.[event.人物ID]?.施展ID:undefined);
  const reactions=castId&&event.技能ID?Object.values(runtime.商铺??{}).filter(v=>v.effect==='prism'&&v.cast?.actor===event.人物ID&&v.cast.skill===event.技能ID&&v.cast.id===castId):[];
  if((event.类型==='直接命中'||event.类型==='技能施盾')&&reactions.some(v=>v.cast?.interrupt)){runtime.已处理事件=[...runtime.已处理事件,event.事件ID].slice(-120);runtime.事件结算至=now;return;}
  const blood=(id:string)=>tonics.some(v=>v.effect==='blood'&&v.owner===id);
  const actor = requirePerson(state, event.人物ID),
    actorEffects = wornTreasureEffects(state, event.人物ID);
  const log = (message: string) => {
    runtime.最近结果.push(message);
    runtime.最近结果 = runtime.最近结果.slice(-12);
  };
  const ready = (entry: WornEffect) => (runtime.物品[entry.key]?.冷却至 ?? 0) <= now;
  const spend = (entry: WornEffect) => {
    const record = (runtime.物品[entry.key] ??= {});
    if (entry.spec.冷却秒) record.冷却至 = now + entry.spec.冷却秒;
    return record;
  };
  function phoenix(id: string): boolean {
    const item = matching(wornTreasureEffects(state, id), '不死之鸟')[0];
    if (!item) return false;
    delete state.准备?.[id];
    log(`${state.人物[id].姓名}由${item.name}保命，不因此回血；失能约一天及恢复由正文承接，期间可被俘或封印。`);
    return true;
  }
  function heal(id: string, amount: number, amplify: boolean): number {
    const person = requirePerson(state, id);
    const extra = amplify
      ? matching(wornTreasureEffects(state, id), '恢复增效').reduce((sum, e) => sum + proportional(e, amount), 0)
      : 0;
    const actual = Math.min(person.生命.上限 - person.生命.当前, amount + Math.min(amount * 0.5, extra));
    person.生命.当前 = round(person.生命.当前 + Math.max(0, actual));
    return Math.max(0, actual);
  }
  function lowHealth(id: string, lethal = false) {
    if (lethal && !phoenix(id)) return;
    const person = requirePerson(state, id);
    if (person.生命.当前 > person.生命.上限 * 0.25) return;
    // One injury selects only the strongest ready item; other items retain their independent cooldown.
    const effect = matching(wornTreasureEffects(state, id), '瞬间治愈')
      .filter(entry=>ready(entry) && (person.生命.当前>0 || entry.key!==treasureItemKey('希尔莉特商铺藏室',wearingShopGear(state as any,id,'第二颗心')??'')))
      .sort((a, b) => (b.spec.数值 ?? 0) - (a.spec.数值 ?? 0) || a.key.localeCompare(b.key))[0];
    if (!effect) return;
    spend(effect);
    log(`${person.姓名}触发${effect.name}，恢复生命${displayAmount(heal(id, effect.spec.数值 ?? 0, true))}，该宝物冷却1剧情小时。`);
  }
  function damage(id: string, raw: number, extraShield = 0, ignoreDef = 0, element?: string, lethal = false, direct=false): number {
    const person = requirePerson(state, id);
    let shield: { 剩余盾值: number; 结束交锋: number } | undefined = runtime.护盾[id] ?? state.护盾?.[id];
    if (shield && shield.结束交锋 < event.交锋) shield = undefined;
    let remaining = raw;
    if (shield) {
      // Additional shield damage is consumed by the shield and never reaches HP.
      const blocked = Math.min(shield.剩余盾值, raw);
      remaining -= blocked;
      shield.剩余盾值 = round(Math.max(0, shield.剩余盾值 - raw - extraShield));
      if (!shield.剩余盾值) {
        delete runtime.护盾[id];
        if (state.护盾) delete state.护盾[id];
      }
    }
    let loss = Math.max(0, remaining - Math.max(0, person.有效防御 - ignoreDef));
    const resistance = matching(wornTreasureEffects(state, id), '元素抗性')
      .filter(e => e.effect.元素 === element)
      .reduce((sum, e) => sum + proportional(e, loss), 0);
    loss = round(Math.max(0, loss - Math.min(loss * 0.5, resistance)));
    if(blood(id))loss=round(loss*1.2);
    const prism=direct?reactions.find(v=>!v.cast!.resolved&&!v.cast!.interrupt&&v.owner===id):undefined;
    if(prism){loss=round(loss*.5);prism.cast!.resolved=true;prism.seq++;prism.last='已减免这次施法对持有人的一半生命伤害。';}
    if(direct&&loss>0&&person.生命.当前>0){const uid=wearingShopGear(state as any,id,'三命银扣'),foil=uid?runtime.商铺?.[uid]:undefined;if(foil?.foils?.length){const f=foil.foils.pop()!;loss=round(loss*f);foil.seq++;foil.last=`最近一片：${f===1?'原值':f===.5?'减半':'归零'}，余 ${foil.foils.length} 片。`;}}
    const actual = Math.min(person.生命.当前, loss);
    person.生命.当前 = round(Math.max(0, person.生命.当前 - loss));
    lowHealth(id, lethal);
    return actual;
  }
  if (event.类型 === '受伤') {
    // For environmental harm, value is HP AFTER ordinary damage, before automatic treasure healing.
    if (event.数值 === undefined || event.数值 > actor.生命.上限) throw new Error('受伤事件须给出合法的受伤后生命。');
    actor.生命.当前 = event.数值;
    lowHealth(event.人物ID, event.致命);
  } else if (event.类型 === '生命恢复') {
    if (event.数值 === undefined) throw new Error('生命恢复事件缺少已确认手段的基础恢复量。');
    log(`${actor.姓名}实际恢复生命${displayAmount(heal(event.人物ID, event.数值, true))}。`);
  } else if (event.类型 === '直接命中') {
    if (!event.目标ID || event.数值 === undefined) throw new Error('直接命中须提供目标与未计宝物词条的原始伤害。');
    const target = requirePerson(state, event.目标ID);
    const base = event.数值;
    if (event.技能ID) {
      const definition = state.技能定义?.[event.技能ID];
      if (!actor.已掌握技能?.[event.技能ID] || !definition?.固定规格)
        throw new Error('伤害事件须引用实际掌握且有完整机制的技能。');
      const known = deriveEffectiveSkill(actor, event.技能ID, state.技能定义 ?? {});
      const prepared = state._宝物施展参考?.[event.人物ID];
      const snapshot =
        event.施展ID && prepared?.施展ID === event.施展ID && prepared?.技能版本ID === event.技能ID
          ? prepared._施展规格
          : undefined;
      const expected = snapshot?.原始伤害 ?? (known?.状态 === '已核定' ? known.规格.原始伤害 : undefined);
      if (expected !== undefined && Math.abs(base - expected) > 1e-6)
        throw new Error('原始伤害与有效技能或本次启动快照不符。');
      // Complete fixed mechanics remain valid even without a simple numeric-model tag.
    } else if (Math.abs(base - actor.无资源攻击) > 1e-6) throw new Error('普通攻击须使用实际无资源攻击数值。');
    let added = 0;
    for (const entry of actorEffects) {
      if (
        (entry.effect.类型 === '元素专精' && event.技能ID && entry.effect.元素 === event.元素) ||
        (entry.effect.类型 === '对类特攻' && entry.effect.对象类别 === target.种族)
      )
        added += proportional(entry, base);
      const record = runtime.物品[entry.key];
      if (entry.effect.类型 === '蓄能' && record?.蓄能) {
        added += record.蓄能;
        delete record.蓄能;
      }
      if (entry.effect.类型 === '临时强化' && (record?.强化结束交锋 ?? -1) >= event.交锋) added += entry.spec.数值 ?? 0;
    }
    const shieldExtra = matching(actorEffects, '破盾').reduce((sum, e) => sum + proportional(e, base), 0);
    const ignore = Math.min(
      target.有效防御 * 0.5,
      matching(actorEffects, '穿透').reduce((sum, e) => sum + proportional(e, target.有效防御), 0),
    );
    const actual = damage(
      event.目标ID,
      base * (blood(event.人物ID)?1.4:1) + Math.min(base * 0.5, added),
      Math.min(base * 0.5, shieldExtra),
      ignore,
      event.元素,
      event.致命,true,
    );
    const drain = matching(actorEffects, '汲取').reduce((sum, e) => sum + proportional(e, actual), 0);
    if (drain) heal(event.人物ID, Math.min(actual * 0.5, drain), true);
    for (const entry of matching(actorEffects, '持续侵蚀'))
      if (actual > 0) {
        const key = `${entry.key}:${event.目标ID}`;
        if (!runtime.侵蚀[key] || runtime.侵蚀[key].结束交锋 < event.交锋)
          runtime.侵蚀[key] = {
            目标: event.目标ID,
            伤害: entry.spec.数值 ?? 0,
            已结算交锋: event.交锋,
            结束交锋: event.交锋 + 2,
          };
      }
    const reflect = matching(wornTreasureEffects(state, event.目标ID), '反震').reduce(
      (sum, e) => sum + proportional(e, actual),
      0,
    );
    if (reflect) damage(event.人物ID, Math.min(actual * 0.5, reflect));
    log(`${actor.姓名}命中${target.姓名}，本次实际生命伤害${displayAmount(actual)}；附加伤害、破盾及穿透已结算。`);
  } else if (event.类型 === '技能施盾') {
    if (!event.技能ID) throw new Error('技能施盾缺少已掌握技能ID。');
    const known = deriveEffectiveSkill(actor, event.技能ID, state.技能定义 ?? {});
    const definition = state.技能定义?.[event.技能ID];
    let spec: Record<string, any>;
    if (known?.状态 === '已核定') {
      if (known.规格.护盾容量 <= 0) throw new Error('该技能不是个人护盾。');
      spec = structuredClone(known.规格);
    } else {
      // Complete fixed mechanics remain usable; the AI supplies the shield facts from that definition.
      if (
        !actor.已掌握技能?.[event.技能ID] ||
        !definition?.固定规格 ||
        !actor.路线[definition.路线] ||
        (definition.数值模型 && definition.数值模型.类型 !== '固定') ||
        !event.数值 ||
        !event.持续交锋
      )
        throw new Error('固定护盾须引用完整已掌握机制，并给出原始盾量与持续交锋。');
      spec = {
        技能版本ID: event.技能ID,
        名称: definition.名称,
        路线: definition.路线,
        固定消耗: definition.固定消耗,
        护盾容量: event.数值,
        持续交锋: event.持续交锋,
        限制: [],
      };
    }
    applyTreasureSkillBonuses(state, event.人物ID, spec);
    state.护盾 ??= {};
    state.护盾[event.人物ID] = {
      技能版本ID: event.技能ID,
      施展ID: event.事件ID,
      剩余盾值: spec.护盾容量,
      结束交锋: event.交锋 + spec.持续交锋 - 1,
      _施展规格: spec,
    };
    delete runtime.护盾[event.人物ID];
  } else if (event.类型 === '发动') {
    if (actor.生命.当前 <= 0) throw new Error('生命为零的人物不能发动宝物行动。');
    const entry = actorEffects.find(e => e.key === event.宝物键);
    if (!entry || !['主动护盾', '蓄能', '临时强化', '守护', '短距移动', '净化'].includes(entry.effect.类型))
      throw new Error('该宝物没有可发动的能力。');
    if (!ready(entry)) throw new Error('宝物仍在冷却。');
    const record = spend(entry);
    if (entry.effect.类型 === '主动护盾') {
      runtime.护盾[event.人物ID] = { 剩余盾值: entry.spec.数值 ?? 0, 结束交锋: event.交锋 + 2, 来源: entry.key };
      if (state.护盾) delete state.护盾[event.人物ID];
    } else if (entry.effect.类型 === '蓄能') record.蓄能 = entry.spec.数值;
    else if (entry.effect.类型 === '临时强化') record.强化结束交锋 = event.交锋 + 2;
    else if (entry.effect.类型 === '守护') {
      if (!event.目标ID || event.目标ID === event.人物ID || event.数值 === undefined)
        throw new Error('守护须指定同伴及其本次将承受的生命伤害。');
      const target = requirePerson(state, event.目标ID);
      target.生命.当前 = round(
        Math.max(0, target.生命.当前 - Math.max(0, event.数值 - proportional(entry, event.数值))),
      );
      lowHealth(event.目标ID, event.致命);
    } else if (entry.effect.类型 === '净化') {
      if (!event.异常 || !event.异常品阶 || event.异常品阶 > entry.meta.品阶!)
        throw new Error('净化对象须是支持的普通异常，且不高于宝物品阶。');
      const target = event.目标ID ?? event.人物ID;
      requirePerson(state, target);
      if (event.异常 === '侵蚀')
        for (const [key, dot] of Object.entries(runtime.侵蚀)) if (dot.目标 === target) delete runtime.侵蚀[key];
      log(`${state.人物[target].姓名}的${event.异常}已净化；不解除免死失能或封印。`);
    }
    log(`${actor.姓名}发动${entry.name}：${entry.effect.类型}，冷却至剧情时间秒数${record.冷却至}。`);
  } else if (event.类型 === '交锋结束') {
    for (const [key, dot] of Object.entries(runtime.侵蚀)) {
      const count = Math.max(0, Math.min(event.交锋, dot.结束交锋) - dot.已结算交锋);
      // Each turn applies defense independently; at most two ticks per stored effect.
      for (let i = 0; i < count; i++) if (state.人物[dot.目标]) damage(dot.目标, dot.伤害);
      dot.已结算交锋 += count;
      if (dot.结束交锋 <= event.交锋) delete runtime.侵蚀[key];
    }
    for(const v of tonics){const p=state.人物[v.owner!];if(!p||p.生命.当前<=0||(event.人物ID!==v.owner&&!(p.在场&&p.参战)))continue;
      if(v.effect==='starwell'){const route=p.路线[v.route!];if(!route)continue;const gain=Math.min(route.能量上限-route.当前能量,route.能量上限*.1);route.当前能量=round(route.当前能量+gain);log(`${p.姓名}的星井回能剂恢复 ${displayAmount(gain)} 点${v.route}。`);}
      v.round=event.交锋;v.amount!--;}
    for (const [id, shield] of Object.entries(runtime.护盾)) if (shield.结束交锋 <= event.交锋) delete runtime.护盾[id];
    for (const [id, shield] of Object.entries(state.护盾 ?? {}) as [string, any][])
      if (shield.结束交锋 <= event.交锋) delete state.护盾[id];
  }
  runtime.已处理事件 = [...runtime.已处理事件, event.事件ID].slice(-120);
  runtime.事件结算至 = now;
}

// The roster, not the number of messages or a practice button, establishes an actual new engagement.
function startPreparedShields(g:State,old:State){const fighting=(p:any)=>p?.在场===true&&p.参战===true&&p.生命?.当前>0;if(Object.values(old?.人物??{}).some(fighting)||!Object.values(g.人物??{}).some(fighting))return;
 const rt=g.宝物运行 as TreasureCombat,first=(old?.时间?.已结束交锋??0)+1;for(const [uid,v] of Object.entries(rt.商铺??{})){if(v.effect!=='protect'||v.spent)continue;const ids=(v.allies??[]).filter(id=>fighting(g.人物[id]));if(!ids.length)continue;
  for(const id of ids){const shield=Math.min(30,g.人物[id].生命.上限*.3);const thick=[rt.护盾[id],g.护盾?.[id]].some(s=>s&&s.结束交锋>=first&&s.剩余盾值>=shield);if(thick)continue;if(g.护盾)delete g.护盾[id];rt.护盾[id]={来源:uid,剩余盾值:shield,结束交锋:first+2};}
  v.spent=true;v.seq++;v.last='已在开战前为'+ids.map(id=>g.人物[id].姓名).join('、')+'结盾；已有较厚护盾保留。';}}
export function protectAndApplyTreasureEvents(next: State, before: State, replyScope = ''): void {
  const state = next.玩法;
  if (!state) return;
  state.宝物运行 = structuredClone(before.玩法?.宝物运行 ?? TreasureCombatSchema.parse({}));
  // A delayed account of the same interrupted cast cannot restore it as a fresh preparation.
  for(const v of Object.values((state.宝物运行 as TreasureCombat).商铺??{})){const c=v.cast;if(c?.interrupt&&state.准备?.[c.actor]?.施展ID===c.id&&state.准备[c.actor].技能版本ID===c.skill)delete state.准备[c.actor];}
  const runtime = state.宝物运行 as TreasureCombat;
  const pending = new Map((runtime.待核事件 ?? []).map(item => [item.报告.事件ID, item]));
  const errors: string[] = [];
  const { reports: events, aliases } = collectReports(
    Array.isArray(state.宝物事件) ? state.宝物事件 : [], pending, runtime.已处理事件, errors,
  );
  state.宝物事件 = [];
  if (!events.size) {
    if (errors.length) runtime.错误 = errors.slice(0, 3).join('；');
    // A final HP balance alone cannot establish which attack a shield would have absorbed.
    if(!Object.entries(state.人物??{}).some(([id,p])=>(p as any).生命.当前<(before.玩法?.人物?.[id]?.生命?.当前??0)))startPreparedShields(state,before.玩法);
    // A plain positive-HP damage update can trigger healing without an extra model command.
    // Zero HP cannot prove death; the AI handles the phoenix's narrative protection without a report.
    if (replyScope && worldSeconds(state.时间?.剧情时间) !== null) {
      for (const [id, person] of Object.entries(state.人物 ?? {}) as [string, any][]) {
        if (person.生命.当前 <= 0 || person.生命.当前 >= (before.玩法?.人物?.[id]?.生命?.当前 ?? 0)) continue;
        if (!matching(wornTreasureEffects(state, id), '瞬间治愈').length) continue;
        try {
          applyTreasureEvent(state, {
            事件ID: `${replyScope}:injury:${id}`,
            类型: '受伤',
            人物ID: id,
            数值: person.生命.当前,
            剧情时间: state.时间.剧情时间,
            交锋: state.时间.已结束交锋,
          });
        } catch (error) {
          state.宝物运行.错误 = error instanceof Error ? error.message : '自动治疗未完成';
        }
      }
    }
    return;
  }
  // A hit, its reactions, shields and cooldowns form one transaction. Only clone
  // mutable combat fields; inventory and skill definitions are read-only here.
  let working: State = state;
  const touched = new Set<string>();
  delete runtime.待核事件;
  startPreparedShields(working, before.玩法);
  for (const [id, report] of events) {
    const previous = pending.get(id);
    try {
      const cast = before.玩法?.准备?.[report.人物ID ?? ''];
      if (cast?.施展ID && (report.类型 === '直接命中' || report.类型 === '技能施盾')) {
        if (!report.施展ID && report.技能ID === cast.技能版本ID) report.施展ID = cast.施展ID;
        if (cast.施展ID === report.施展ID) {
          if (report.技能ID && report.技能ID !== cast.技能版本ID) throw Error('施展与已保存的技能不符。');
          report.技能ID = cast.技能版本ID;
          if (report.类型 === '直接命中' && cast._施展规格?.原始伤害 != null)
            report.数值 ??= cast._施展规格.原始伤害;
        }
      }
      const parsed = TreasureEventSchema.safeParse(report);
      if (!parsed.success) throw Error('待核对：' + parsed.error.issues.map(i => i.path.join('.')).join('、'));
      const event = parsed.data;
      const receipt = castReceipt(event);
      if (receipt && working.宝物运行.已结施展?.includes(receipt)) {
        working.宝物运行.已处理事件 = [...working.宝物运行.已处理事件, id, ...(aliases.get(id) ?? [])].slice(-120);
        pending.delete(id);
        continue;
      }
      if (previous) checkPendingBalance(working, previous, event);
      const people = new Set([event.人物ID]);
      if (event.目标ID) people.add(event.目标ID);
      if (event.类型 === '交锋结束') {
        for (const key of Object.keys(working.人物)) people.add(key);
      }
      const draft: State = {
        ...working, _宝物施展参考: before.玩法?.准备 ?? {}, 人物: { ...working.人物 },
        准备: { ...working.准备 }, 护盾: structuredClone(working.护盾 ?? {}),
        宝物运行: structuredClone(working.宝物运行),
      };
      for (const key of people) {
        if (!working.人物[key]) continue;
        const person = draft.人物[key] = structuredClone(working.人物[key]);
        const affectsBalance = (event.类型 === '直接命中' && (key === event.目标ID ||
          matching(wornTreasureEffects(working, key), '汲取').length > 0 ||
          matching(wornTreasureEffects(working, event.目标ID ?? ''), '反震').length > 0)) ||
          (['生命恢复', '受伤'].includes(event.类型) && key === event.人物ID) ||
          (event.类型 === '发动' && event.目标ID === key && event.数值 !== undefined);
        if (!affectsBalance || touched.has(key) || !before.玩法?.人物?.[key]) continue;
        person.生命.当前 = before.玩法.人物[key].生命.当前;
        if (before.玩法.护盾?.[key] && !draft.宝物运行.护盾[key]) draft.护盾[key] = structuredClone(before.玩法.护盾[key]);
        else delete draft.护盾[key];
      }
      applyTreasureEvent(draft, event);
      if (receipt) draft.宝物运行.已结施展 = [...(draft.宝物运行.已结施展 ?? []), receipt].slice(-120);
      if (aliases.has(id)) draft.宝物运行.已处理事件 = [...draft.宝物运行.已处理事件, ...aliases.get(id)!].slice(-120);
      delete draft._宝物施展参考;
      working = draft;
      people.forEach(key => touched.add(key));
      pending.delete(id);
    } catch (error) {
      errors.push(`${id}：${error instanceof Error ? error.message : '宝物事件未完成'}`);
      // Keep newly confirmed fields across several partial reports without moving the original balance guard.
      pending.set(id, previous ? { ...previous, 报告: report } : pendingReport(working, report, before.玩法, touched));
    }
  }
  if (pending.size) working.宝物运行.待核事件 = [...pending.values()].slice(-64);
  if (errors.length) working.宝物运行.错误 = errors.slice(0, 3).join('；');
  else if (pending.size) working.宝物运行.错误 = `仍待核对原事件：${[...pending.keys()].slice(0, 3).join('、')}`;
  else delete working.宝物运行.错误;
  next.玩法 = working;
}

export function addTreasureEffectsToView(view: State, state: State): void {
  const now = worldSeconds(state.时间?.剧情时间);
  for (const [id, person] of Object.entries(view.玩法?.人物 ?? {}) as [string, any][]) {
    for (const resolution of Object.values(person.有效技能 ?? {}) as any[])
      if (resolution?.规格) applyTreasureSkillBonuses(state, id, resolution.规格);
    const effects = wornTreasureEffects(state, id);
    if (effects.length)
      person.宝物能力 = effects.map(entry => ({
        宝物键: entry.key,
        名称: entry.name,
        类型: entry.effect.类型,
        规格: describeConditionalEffect(entry.meta.品阶!, entry.effect),
        ...entry.spec,
        当前状态: {
          剩余冷却秒: now === null ? null : Math.max(0, (state.宝物运行?.物品[entry.key]?.冷却至 ?? 0) - now),
          蓄能: state.宝物运行?.物品[entry.key]?.蓄能 ?? 0,
          强化结束交锋: state.宝物运行?.物品[entry.key]?.强化结束交锋 ?? null,
        },
      }));
    if (state.宝物运行?.护盾[id]) person.宝物护盾 = structuredClone(state.宝物运行.护盾[id]);
    const results = (state.宝物运行?.最近结果 ?? []).filter((text: string) => text.includes(person.姓名));
    if (results.length)
      person.宝物已结算记录 = { 说明: '用于接续的既有结果，不重复触发或兑现。', 记录: results.slice(-3) };
  }
  if (state.宝物运行?.错误) view.宝物事件待核对 = state.宝物运行.错误;
}

export function pruneTreasureRuntime(state: State): void {
  const runtime = state.宝物运行 as TreasureCombat | undefined;
  if (!runtime) return;
  const keys = new Set(
    Object.entries(state.库存 ?? {}).flatMap(([stockId, stock]: [string, any]) =>
      Object.entries(stock.物品 ?? {})
        .filter(([, item]: [string, any]) => item.宝物 && item.数量 > 0)
        .map(([id]) => treasureItemKey(stockId, id)),
    ),
  );
  for (const key of Object.keys(runtime.物品)) if (!keys.has(key)) delete runtime.物品[key];
  for (const [id, shield] of Object.entries(runtime.护盾))
    if (!state.人物[id] || (!keys.has(shield.来源)&&!(runtime.商铺?.[shield.来源]?.effect==='protect'&&runtime.商铺[shield.来源].spent)) || shield.结束交锋 <= state.时间.已结束交锋) delete runtime.护盾[id];
  for (const [key, dot] of Object.entries(runtime.侵蚀)) if (!state.人物[dot.目标]) delete runtime.侵蚀[key];
}

export function enhanceTreasureSkillSnapshots(next: State, before: State): void {
  for (const kind of ['准备', '护盾'])
    for (const [id, value] of Object.entries(next.玩法?.[kind] ?? {}) as [string, any][]) {
      const previous = before.玩法?.[kind]?.[id];
      if (
        value._施展规格 &&
        (!previous || previous.施展ID !== value.施展ID || previous.技能版本ID !== value.技能版本ID)
      )
        applyTreasureSkillBonuses(before.玩法, id, value._施展规格);
    }
}
