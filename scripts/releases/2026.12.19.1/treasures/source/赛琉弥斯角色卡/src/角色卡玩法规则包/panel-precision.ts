/** 战斗面板写入边界。成长基础、按秒积累和概率不经过这里。 */
export function balanceAmount(value: number): number {
  // 不能把仍有微量生命的人物舍入为零，也不能修复负数等无效输入。
  return value > 0 ? Math.max(0.1, Number(value.toFixed(1))) : value;
}
export const combatAttribute = (value: number) => Number(value.toFixed(4));

/** 读取精确的 20%，也接受这个值按旧面板九位小数保存的形式；不改写输入。 */
export function validInvestment(cap: number, energy: number): boolean {
  const expected = energy / 5;
  return Math.abs(cap - expected) <= Number.EPSILON * Math.abs(expected)
    || (cap > 0 && cap === Number(expected.toFixed(9)));
}
