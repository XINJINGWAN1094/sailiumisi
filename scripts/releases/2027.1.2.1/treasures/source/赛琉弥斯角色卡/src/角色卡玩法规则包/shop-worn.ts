import type { EquipmentState } from './equipment';
export const shopGearStock='希尔莉特商铺藏室';
export function wearingShopGear(state:EquipmentState,who:string,name:string){for(const ref of Object.values(state.人物[who]?.装备??{})){if(ref?.库存ID!==shopGearStock)continue;const item=state.库存[shopGearStock]?.物品[ref.物品ID];if(item?.名称===name&&item.数量===1&&item.宝物?.归属人物ID===who)return ref.物品ID;}return undefined;}
