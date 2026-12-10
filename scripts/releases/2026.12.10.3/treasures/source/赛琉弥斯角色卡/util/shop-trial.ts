export const SHOP_TRIAL_CHAT='商铺测试-丰穰契交易';
// Opt-in belongs to the development card's shop script data, never to a chat or wallet.
export function showShopWorkshop():boolean {
 try { return SillyTavern.getCurrentChatId()===SHOP_TRIAL_CHAT && getCharData('current')?.avatar==='赛琉弥斯·开发测试版.png' && getVariables({type:'script',script_id:'20d3c216-09ee-4c0d-ae47-6d8eb65b1c9e'}).shopWorkshop===true; } catch {return false;}
}
export type TrialSession={seq:number;tested:boolean;state:Record<string,unknown>;last:string};
export type TrialList={scope:string;balance:string;grantTaken:boolean;items:{name:string;group:string;price:string;affordable:boolean;owned:boolean;tested:boolean}[]};
export type TrialDetail={name:string;rule:string;setup:string;actions:string[];session:TrialSession|null};
export interface TrialAPI {
 list():TrialList;
 grant(scope:string):void;
 detail(scope:string,name:string):TrialDetail;
 buy(scope:string,shop:string,name:string):void;
 apply(scope:string,name:string,seq:number,label:string,input:string):void;
 reset(scope:string,name:string,seq:number):void;
}
