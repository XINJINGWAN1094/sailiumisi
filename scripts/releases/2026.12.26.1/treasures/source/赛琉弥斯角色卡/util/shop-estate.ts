export const estateGoods=['不凋的第一穗','听脉银钉','七日丰穰卷轴','错季种匣','梦中校场的铜铃','银龙风箱','昨日的铁砧','第二道炉门'] as const;
export type EstateGood=typeof estateGoods[number];
export const seeds=['白穗','铁榛','金苹果'] as const;
export type Seed=typeof seeds[number];
export type EstateAction={verb:string;target:string;label:string;result:string};
export type EstateItem={key:string;name:EstateGood;week:number;seq:number;used:boolean;hasSeed:boolean;summary:string;actions:EstateAction[]};
export interface EstateAPI {
 quote(scope:string,name:string):{price:string;funds:boolean;sold:boolean;free:boolean};
 buy(scope:string,week:number,shop:string,name:string):void;
 list(scope:string):EstateItem[];
 use(scope:string,key:string,seq:number,action:EstateAction):void;
}
