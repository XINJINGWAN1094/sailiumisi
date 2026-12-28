const knight = ['见习骑士', '正式骑士', '大骑士', '大地骑士', '天空骑士', '圣域骑士', '传奇骑士', '半神骑士'];
const mage = ['法师学徒', '正式法师', '大法师', '魔导师', '大魔导师', '圣魔导师', '传奇法师', '半神法师'];

/** Spoken names are for presentation. The saved rank and combat multiplier stay numeric. */
export function realm(route: string, rank: number, species = '人类'): string {
  const titles = species === '人类' ? (route === '斗气' ? knight : route === '法力' ? mage : []) : [];
  return titles[rank - 1] ?? `${route}第${rank}阶`;
}
