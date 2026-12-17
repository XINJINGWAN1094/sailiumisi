import { castleHostDocument } from './castle-panels';
export type BoxTarget={id:string;label:string;yield:string};
export type BoxView={targets:BoxTarget[];boxes:{week:number;building?:string;serial:number;waitDays:number}[];price:string;funds:boolean;sold:boolean;free:boolean};
export type HarvestFarm={id:string;label:string;base:string;stable:string;high:string;low:string;gain:string;windfall:string;blocked:boolean};
export type ShopQuote = { week:number; balance:string; price:string; funds:boolean; sold:boolean; free?:boolean };
export type HarvestView={scope:string;week:number;listed:boolean;sold:boolean;funds:boolean;price:string;balance:string;tickets:{week:number;signed:string}[];farms:HarvestFarm[]};
export interface HarvestAPI {
  quotes?(scope:string, week:number, names:readonly string[]): Record<string, ShopQuote>;
  personal?:import('./shop-personal').PersonalInventory;estate?:import('./shop-estate').EstateAPI;boxView(scope:string):BoxView;buyBox(scope:string,week:number,shop:string):void;useBox(scope:string,week:number,serial:number,op:'bind'|'open',id:string,quote:string):void;trial?:import('./shop-trial').TrialAPI;view():HarvestView; buy(scope:string,week:number,shop:string):void; sign(scope:string,week:number,farm:string,choice:'stable'|'risk',quote:string):void}
export function harvestAPI(doc:Document):HarvestAPI|undefined {const box:{api?:HarvestAPI}={};const host=castleHostDocument(doc);host.dispatchEvent(new CustomEvent('selyumis:harvest-contract:v1',{detail:box}));return box.api;}
export function registerHarvestAPI(doc:Document,api:HarvestAPI){const host=castleHostDocument(doc);const receive=(e:Event)=>{(e as CustomEvent).detail.api=api};host.addEventListener('selyumis:harvest-contract:v1',receive);return ()=>host.removeEventListener('selyumis:harvest-contract:v1',receive);}
