export const promotionRates = [
  [100,100,100,100,100,100], [100,100,100,100,100,100], [90,95,100,100,100,100],
  [70,80,90,100,100,100], [50,65,75,90,100,100], [30,45,60,75,90,100], [10,20,40,60,80,100],
] as const;

export function promotionRate(rank: number, talent: string | undefined) {
  const tier = ['平常','良好','优秀','卓越','天才','绝世'].indexOf(talent ?? '');
  return promotionRates[rank - 1]?.[Math.max(0, tier)] ?? 100;
}

export function promotionBonus(rank: number, itemRank: number, points: number) {
  return itemRank > rank ? 0 : Number((points / 2 ** (rank - itemRank)).toFixed(2));
}
