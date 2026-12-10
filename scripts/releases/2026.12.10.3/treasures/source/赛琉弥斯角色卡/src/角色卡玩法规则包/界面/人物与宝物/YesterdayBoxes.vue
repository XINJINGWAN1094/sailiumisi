<script setup lang="ts">
import {ref} from 'vue';
import {harvestAPI,type BoxTarget,type BoxView} from '../../../../util/harvest-contract';
const props=defineProps<{view:BoxView;scope:string}>();const emit=defineEmits<{done:[notice:string]}>();
const picks=ref<Record<number,string>>({});
const target=(week:number,bound?:string)=>props.view.targets.find(t=>t.id===(bound??picks.value[week]));
function submit(w:number,serial:number,op:'bind'|'open',t?:BoxTarget){if(!t)return;let message='';try{const api=harvestAPI(document);if(!api?.useBox)throw Error('领地账本未连接。');api.useBox(props.scope,w,serial,op,t.id,JSON.stringify(t));message=op==='bind'?'已绑定。只有开匣才会领取产物。':'已收入领地仓库：'+t.yield+'。';}catch(e){message=e instanceof Error?e.message:'操作未提交。';}emit('done',message);}
</script>
<template><details v-for="b in view.boxes" :key="b.week"><summary>昨日之匣 · 第 {{ b.week+1 }} 周 <small>{{ !target(b.week,b.building)||!b.building?'待绑定':b.waitDays?'冷却中':'可开匣' }}</small></summary>
<template v-if="b.building && target(b.week,b.building)"><p>{{target(b.week,b.building)?.label}}<br>本次可领：{{target(b.week,b.building)?.yield}}</p><button type="button" :disabled="!!b.waitDays" @click="submit(b.week,b.serial,'open',target(b.week,b.building))">{{b.waitDays?'距下次开启还有约 '+b.waitDays+' 日':'开匣 · 领取以上产物'}}</button></template>
<template v-else><p>{{b.building?'原建筑已不在，可重新绑定；不会清除冷却。':'先选一座完工建筑。绑定不领取产物，建筑仍在时不能改绑。'}}</p><select v-model="picks[b.week]" aria-label="绑定建筑"><option :value="undefined" disabled>选择农田、伐木场或采石场</option><option v-for="t in view.targets" :key="t.id" :value="t.id">{{t.label}}</option></select><p v-if="target(b.week)">每次可领：{{target(b.week)?.yield}}</p><button type="button" :disabled="!target(b.week)" @click="submit(b.week,b.serial,'bind',target(b.week))">确认绑定</button></template></details></template>
<style scoped>details{border-top:1px solid #c1ad8d;padding:.55rem 0}summary{cursor:pointer}small{color:#62503d}button,select{font:inherit;max-width:100%;min-height:44px}button{border:1px solid #99825e;color:#fff6e4;background:#283e49;border-radius:3px;padding:.4rem .9rem;cursor:pointer}button:disabled{opacity:.7;cursor:default}</style>
