import {
  growthVersion,
  realmQuality,
  recalculatePanel,
  settleGameplay,
  worldSeconds,
  type Gameplay,
} from '../../progression';
import { Schema } from '../../schema';
import { firstPanelBasis, registrationSpecies } from './growth-entry';
import { finishEntry } from './growth-boundary';
import { inspectGrowth, legacyBasis, previousRecord, worn, type Game, type Player } from './growth-access';

export type GrowthNotice = {
  reason: string;
  mode?: 'start' | 'restore';
  species?: string;
  template?: string;
  needsLength?: boolean;
  needsRoute?: boolean;
  equipped?: boolean;
  basis?: string;
};
export type GrowthInput = {
  length?: number;
  route?: { name: '斗气' | '法力'; rank: number; balance: number; limit: number; progress: number };
  base?: { hp: number; attack: number; defense: number; energy: number };
};
export type GrowthPreview = { key: string; lines: string[] };
export type GrowthCommand = {
  type: 'confirmGrowth';
  personId: string;
  input: GrowthInput;
  previewKey: string;
  confirmed: true;
  verifiedFirst: boolean;
};
export type GrowthHistory = Pick<ChatMessageSwiped, 'message_id' | 'swipe_id' | 'swipes_data'>[];

function selected(page: GrowthHistory[number]): Game | undefined {
  return page.swipes_data?.[page.swipe_id]?.stat_data?.玩法;
}
export function hadGrowth(pages: GrowthHistory, id: string) {
  return pages.some(page => {
    const p = selected(page)?.人物?.[id];
    return p && (previousRecord(p) || (p._建档记录 && !p._建档记录.待首次成长));
  });
}

/** 只允许从紧邻、同一时点的所选页恢复唯一缺失的字段。不能把“没有查到”当作首次建档证据。 */
function exactRecord(game: Game, id: string, pages: GrowthHistory) {
  const last = pages.at(-1);
  if (!last) return;
  const old = selected(last),
    p = old?.人物?.[id],
    record = p?._成长;
  if (
    !old ||
    !p ||
    record?.规则版本 !== growthVersion ||
    typeof record.结算至 !== 'string' ||
    worldSeconds(record.结算至) === null ||
    Object.keys(record.晋升待报 ?? {}).length ||
    record.结算至 !== game.时间.剧情时间 ||
    !_.isEqual(old.时间, game.时间) ||
    !_.isEqual(old._规则确认, game._规则确认) ||
    !_.isEqual(old.宝物运行?.商铺, game.宝物运行?.商铺) ||
    !_.isEqual(p, { ...game.人物[id], _成长: record })
  )
    return;
  for (const ref of Object.values(p.装备 ?? {})) {
    if (!ref) continue;
    const item = old.库存?.[ref.库存ID]?.物品?.[ref.物品ID];
    if (!item || !_.isEqual(item, game.库存[ref.库存ID]?.物品[ref.物品ID])) return;
  }
  return { record, floor: last.message_id };
}

function describe(game: Game, id: string, reason: string, pages: GrowthHistory): GrowthNotice {
  const p = game.人物[id];
  if (p._成长) return { reason };
  const exact = exactRecord(game, id, pages);
  if (exact)
    return { reason: `上一楼 #${exact.floor} 的人物、装备和时间一致，可核对缺失的成长记录。`, mode: 'restore' };
  if (previousRecord(p) || (p._建档记录 && !p._建档记录.待首次成长) || hadGrowth(pages, id))
    return { reason: '发现历史培养记录，但无法确认缺失期间的变化。请核对原分支，不能按新人物重建。' };
  const template = registrationSpecies(p.种族),
    routes = Object.keys(p.路线);
  if (legacyBasis(p) || !['巨龙', '人类'].includes(template)) return { reason };
  if (
    pages.some(page => {
      const old = selected(page)?.人物?.[id];
      return (
        old &&
        (typeof old.面板依据 !== 'string' ||
          typeof old.种族 !== 'string' ||
          legacyBasis(old) ||
          registrationSpecies(old.种族) !== template)
      );
    })
  )
    return { reason: '同一人物以前的面板或种族来源不同，不能直接按新模板接续。' };
  if (routes.length > 1 || routes.some(k => k !== '斗气' && k !== '法力'))
    return { reason: '请核对修炼路线。兼修或未知路线不能合并为单路线。' };
  if (
    Object.values(game.宝物运行?.商铺 ?? {}).some(
      v =>
        (v.owner === id || v.pupil === id) &&
        ['lamp', 'glass', 'watch', 'river', 'apprentice'].includes(v.effect ?? ''),
    )
  )
    return { reason: '存在关联的修炼物品记录。请核对原存档，不能按首次建档补发。' };
  return {
    reason,
    mode: 'start',
    species: p.种族,
    template,
    basis: p.面板依据,
    needsLength: template === '巨龙' && !p.巨龙体型,
    needsRoute: !routes.length,
    equipped: worn(p),
  };
}

export function growthNotices(game: Game, pages: GrowthHistory): Record<string, GrowthNotice> {
  const issues = inspectGrowth(game);
  return Object.fromEntries(
    Array.from(issues, ([id, reason]) => {
      try {
        return [id, describe(game, id, reason, pages)];
      } catch {
        return [id, { reason: '无法核对历史资料，已保留原记录。' }];
      }
    }),
  );
}

function panel(p: Player, route: string) {
  return { hp: p.生命.上限, attack: p.无资源攻击, defense: p.有效防御, energy: p.路线[route]?.能量上限 };
}
function amount(n: unknown, positive = false): n is number {
  return typeof n === 'number' && Number.isFinite(n) && (positive ? n > 0 : n >= 0);
}
/** 当穿戴后的数值会变化时，不能仅凭“当前总值恰好等于填写值”把加成固化到基础。 */
function verifyBase(
  game: Game,
  id: string,
  pages: GrowthHistory,
  route: string,
  base: NonNullable<GrowthInput['base']>,
  after: Player,
) {
  const original = game.人物[id];
  const before = panel(original, route);
  const agrees = (raw: Player) => {
    const b = panel(raw, route);
    return (
      b.hp === base.hp &&
      b.attack === base.attack &&
      b.defense === base.defense &&
      (b.energy === base.energy || !Object.keys(raw.路线).length)
    );
  };
  const page = pages.findLast(page => {
    const old = selected(page)?.人物?.[id];
    return (
      old?.路线 &&
      (!worn(old) || !Object.keys(old.路线).length) &&
      (!Object.keys(old.路线).length || old.路线[route]?.境界 === after.路线[route].境界)
    );
  });
  if (page && !agrees(selected(page)!.人物[id]))
    throw Error(`填写的基础值和所选分支 #${page.message_id} 的记录不符，暂不保存。`);
  if (_.isEqual(panel(after, route), before)) return '装备试算与原面板一致。';
  if (agrees(original) && (page || !Object.keys(original.路线).length))
    return page ? `已对照所选分支 #${page.message_id} 的未加成记录。` : '原档尚未登记路线，按核实的基础首次计算装备。';
  throw Error('无法核实未加成的基础值，暂不保存。请核对佩戴前的原记录，不要填入穿戴后的总值。');
}
function completeFirst(
  game: Game,
  id: string,
  p: Player,
  info: GrowthNotice,
  input: GrowthInput,
  scope: string,
  pages: GrowthHistory,
) {
  if (info.needsLength) {
    if (!amount(input.length, true)) throw Error('请填写已核实的龙形全长（米，含尾）。');
    p.巨龙体型 = { 全长米: input.length, 年龄: null };
  }
  if (info.needsRoute) {
    const r = input.route;
    if (
      !r ||
      !['斗气', '法力'].includes(r.name) ||
      !Number.isInteger(r.rank) ||
      r.rank < 1 ||
      r.rank > 8 ||
      !amount(r.limit, true) ||
      !amount(r.balance) ||
      r.balance > r.limit ||
      !amount(r.progress)
    )
      throw Error('请核对路线、境界（1～8）、当前能量、能量上限与本阶积累。');
    p.路线 = {
      [r.name]: {
        境界: r.rank,
        品质: realmQuality(r.rank),
        当前能量: r.balance,
        能量上限: r.limit,
        单次投入上限: r.limit / 5,
        修炼进度: r.progress,
      },
    };
  }
  if (p.种族 !== info.template) {
    const note = p._建档记录 ?? { 依据: '', 待补技能: [] };
    p._建档记录 = { ...note, 依据: `种族原文：${p.种族}。${note.依据}`.slice(0, 1200) };
    p.种族 = info.template!;
  }
  p.面板依据 = firstPanelBasis(p.面板依据);
  const route = Object.keys(p.路线)[0],
    energy = p.路线[route].当前能量,
    progress = p.路线[route].修炼进度;
  const refs = p.装备,
    hp = p.生命.当前;
  if (info.equipped) {
    const b = input.base;
    if (!b || !amount(b.hp, true) || !amount(b.energy, true) || !amount(b.defense) || !amount(b.attack))
      throw Error('请按未佩戴时的记录填写四项基础值，不要用含装备增幅的总值。');
    if (info.needsRoute && b.energy !== p.路线[route].能量上限)
      throw Error('补录路线的能量上限应和未佩戴时的基础能量上限一致。');
    p.生命.上限 = b.hp;
    p.有效防御 = b.defense;
    p.无资源攻击 = b.attack;
    p.路线[route].能量上限 = b.energy;
    p.路线[route].单次投入上限 = b.energy / 5;
    // 仅在建档副本内分离装备。加成范围内的余额暂存，穿回原物后必须逐项还原。
    p.生命.当前 = Math.min(hp, b.hp);
    p.路线[route].当前能量 = Math.min(energy, b.energy);
    delete p.装备;
  }
  const draft: Gameplay = { ...game, 人物: { [id]: p }, 宝物运行: undefined };
  settleGameplay(draft, scope);
  if (!p._成长 || p._成长.规则版本 !== growthVersion) throw Error('资料不足，未建立成长。');
  finishEntry(p);
  if (refs) {
    p.装备 = refs;
    p.生命.当前 = hp;
    p.路线[route].当前能量 = energy;
    recalculatePanel(draft, id);
  }
  if (p.生命.当前 !== hp || p.路线[route].当前能量 !== energy || p.路线[route].修炼进度 !== progress)
    throw Error('试算会改变当前生命、能量或积累，暂不保存。');
  return info.equipped ? verifyBase(game, id, pages, route, input.base!, p) : '按原人物未穿戴的基础属性核对。';
}

/** 预览和提交都重新取证，提交不接受从界面传入的人物、旧记录或计算结果。 */
export function planGrowth(game: Game, id: string, input: GrowthInput, scope: string, pages: GrowthHistory) {
  if (game._规则确认?.数值体系 !== '质变V2' || !Object.hasOwn(game.人物, id) || game.人物[id]._成长)
    throw Error('人物已变化或已有成长记录，请重新查看。');
  const info = describe(game, id, '当前资料不足以安全接续。', pages);
  const person = structuredClone(game.人物[id]);
  let source: string;
  if (info.mode === 'restore') {
    const match = exactRecord(game, id, pages)!;
    person._成长 = structuredClone(match.record);
    source = `仅恢复所选分支 #${match.floor} 的成长记录，不重新抽取或发放。`;
  } else if (info.mode === 'start') {
    const basis = completeFirst(game, id, person, info, input, scope, pages);
    source = `${basis}首次建立${person.种族}成长，从${person._成长!.结算至 ?? '下次有效剧情时间'}起算，不补发过去的培养。`;
  } else throw Error(info.reason);
  const candidate = { ...game, 人物: { ...game.人物, [id]: person } };
  if (!Schema.safeParse({ 玩法: candidate }).success) throw Error('恢复后的数值或引用未通过检查，已保留原记录。');
  if (inspectGrowth(candidate).has(id)) throw Error('人物或关联成长仍不完整，未提交。');
  if (info.mode === 'restore') {
    const check = structuredClone(person);
    recalculatePanel({ ...candidate, 人物: { [id]: check } }, id);
    if (!_.isEqual(check, person)) throw Error('旧成长与原面板不相符，未恢复。');
  }
  const [route, r] = Object.entries(person.路线)[0],
    base = person._成长!.基础面板;
  const lines = [
    source,
    `${route} ${r.境界} 阶，积累 ${r.修炼进度}。生命 ${person.生命.当前}/${person.生命.上限}，能量 ${r.当前能量}/${r.能量上限}。`,
    `基础 → 穿戴后：普攻 ${base.攻击} → ${person.无资源攻击}，防御 ${base.防御} → ${person.有效防御}。`,
    `生命上限 ${base.生命上限} → ${person.生命.上限}，能量上限 ${base.路线能量[route]} → ${r.能量上限}。原装备和技能保留。`,
  ];
  const gear = Object.values(person.装备 ?? {}).map(ref => ref && game.库存[ref.库存ID]?.物品[ref.物品ID]);
  const preview: GrowthPreview = {
    lines,
    key: JSON.stringify([id, scope, source, game.时间, game.人物[id], gear, person]),
  };
  return { preview, person, first: info.mode === 'start' };
}
