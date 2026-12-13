export const personalGoods=['无底泉杯','瓶中春秋','重刻星盘','月相琥珀','封在琥珀里的黎明','两河交汇石','不眠学徒','潮汐副心','裂镜杖','第二颗心','缺角的龙牙骰','绯露愈合剂','星井回能剂','赤脉沸血剂','借岁怀表','七夜漏壶','三命银扣','未碎之阶','败者的冠冕','断咒棱镜','银鳞庇护卷轴','双生修业灯'] as const;
export type PersonalName=typeof personalGoods[number];
export type PersonalReceipt={uid:string;name:PersonalName;week:number};
export type PersonalChoice={op:string;who:string;route:string;text:string};
export type PersonalRow={uid:string;name:PersonalName;week:number;seq:number;summary:string;choices:PersonalChoice[]};
export interface PersonalInventory{list(scope:string):PersonalReceipt[];quote(scope:string,name:string):{price:string;sold:boolean;funds:boolean;free:boolean};buy(scope:string,w:number,shop:string,name:string):void;}
export interface PersonalRuntime{rows(scope:string):PersonalRow[];use(scope:string,uid:string,seq:number,choice:PersonalChoice):Promise<void>;}
export function personRuntime(doc:Document):PersonalRuntime|undefined {try{return (doc.defaultView?.parent as any)?.__selyumis_equipment_v1__?.shop;}catch{return undefined;}}
