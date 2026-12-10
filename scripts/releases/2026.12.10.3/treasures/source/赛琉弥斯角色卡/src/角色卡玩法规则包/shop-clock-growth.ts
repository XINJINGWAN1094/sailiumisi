import type {TreasureCombat} from './treasure-combat';
export type ShopClockEntry=NonNullable<TreasureCombat['商铺']>[string];
const DAY=86400;
/** At most seven real drop instants per glass. Read-only previews settle a copy of the same saved draw. */
export function advanceShopClock(book:Record<string,ShopClockEntry>|undefined,id:string,route:string,from:number,to:number,speed:()=>number,base:()=>number,advance:(days:number,start:number)=>void,credit:(points:number)=>number){
 const relevant=Object.values(book??{}).filter(e=>e.owner===id&&e.route===route),watch=relevant.find(e=>e.effect==='watch'&&(e.saved??0)>0),glasses=relevant.filter(e=>e.effect==='glass'&&e.sands&&e.since!==undefined&&(e.amount??0)<7);
 let at=from;function natural(end:number){let days=(end-at)/DAY;if(watch?.saved&&days>0){const rate=speed();if(rate>0){const span=Math.min(days,watch.saved/rate);watch.saved=Math.max(0,watch.saved-span*rate);if(watch.saved<1e-9)watch.saved=0;days=Math.max(0,days-span);}}if(days>0)advance(days,end-days*DAY);at=end;}
 while(at<to){let event=Infinity;for(const v of glasses){const k=v.amount??0;if(k<7)event=Math.min(event,v.since!+(k+1)*DAY);}if(event>to)break;natural(Math.max(at,event));for(const v of glasses){const k=v.amount??0;if(k<7&&v.since!+(k+1)*DAY===event){const grain=v.sands![k];v.amount=k+1;const reward=grain*base();if(reward>0)v.saved=(v.saved??0)+reward-credit(reward);}}}
 natural(to);
}
export type Tuition={first:number;spacing:number;count:number;lamp:ShopClockEntry};
export function collectTuition(lamp:ShopClockEntry,out:Tuition[],start:number,days:number,basePerDay:number){if(!(days>0&&basePerDay>0))return;const carry=lamp.amount??0,total=carry+days*basePerDay,count=Math.floor((total+1e-8)/100);lamp.amount=Math.max(0,total-count*100);if(count)out.push({first:start+(100-carry)*DAY/basePerDay,spacing:100*DAY/basePerDay,count,lamp});}
export function payTuition(events:Tuition[],from:number,to:number,natural:(a:number,b:number)=>void,credit:(n:number)=>number,linear:()=>boolean){let at=from;for(const e of events){for(let k=0;k<e.count;){const number=linear()?e.count-k:1,end=Math.max(at,Math.min(to,e.first+(k+number-1)*e.spacing));natural(at,end);at=end;const due=number*50;e.lamp.saved=(e.lamp.saved??0)+Math.max(0,due-credit(due));k+=number;}}natural(at,to);}
