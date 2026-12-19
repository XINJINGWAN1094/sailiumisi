export const OPPORTUNITY_LIMIT = 6;
export const PITY_ROUNDS = 40;
export const frequencyFactors = { 极频繁: 0.25, 频繁: 0.5, 正常: 1, 极慢: 2 } as const;
export type TreasureSettings = { frequency: keyof typeof frequencyFactors; ai: boolean; url: string; model: string; key: string };
export const defaultTreasureSettings: TreasureSettings = { frequency: '正常', ai: false, url: '', model: '', key: '' };
export const TREASURE_INVENTORY_LIMIT = 200;
