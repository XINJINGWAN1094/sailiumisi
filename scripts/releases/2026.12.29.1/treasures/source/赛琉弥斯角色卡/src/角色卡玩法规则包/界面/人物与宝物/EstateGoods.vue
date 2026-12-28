<script setup lang="ts">
import {ref} from 'vue';
import type {EstateItem} from '../../../../util/shop-estate';
import {harvestAPI} from '../../../../util/harvest-contract';
const props=defineProps<{scope:string;items:EstateItem[]}>();const emit=defineEmits<{done:[message:string]}>();
const picks=ref<Record<string,string>>({});const key=(v:{verb:string;target:string})=>JSON.stringify([v.verb,v.target]);
const picked=(i:EstateItem)=>i.actions.find(a=>key(a)===picks.value[i.key]);
function use(i:EstateItem,draw=false){const a=draw?i.actions.find(a=>a.verb==='draw'):picked(i);if(!a)return;try{const api=harvestAPI(document)?.estate;if(!api)throw Error('领地暂不可用，宝物仍然保留。');api.use(props.scope,i.key,i.seq,a);delete picks.value[i.key];emit('done',draw?'种子已揭晓。':a.result);}catch(e){emit('done',e instanceof Error?e.message:'未提交。');}}
</script>
<template><details v-for="i in items" :key="i.key"><summary>{{i.name}} · 第 {{i.week+1}} 周</summary><p>{{i.summary}}</p><button v-if="i.actions.some(a=>a.verb==='draw')" type="button" @click="use(i,true)">抽一粒种子</button>
<template v-if="i.actions.some(a=>a.verb!=='draw')"><label>作用对象 <select v-model="picks[i.key]"><option :value="undefined" disabled>请选择建筑</option><option v-for="a in i.actions.filter(a=>a.verb!=='draw')" :key="key(a)" :value="key(a)">{{a.label}}</option></select></label><p v-if="picked(i)">{{picked(i)?.result}}</p><button type="button" :disabled="!picked(i)" @click="use(i)">{{i.name==='错季种匣'?'确认播种':'确认使用'}}</button></template><p v-else-if="!i.used && (i.name!=='错季种匣'||i.hasSeed)">没有合适的完工建筑，或已有冲突效果。宝物仍保留。</p></details></template>
<style scoped>details{border-top:1px solid #c1ad8d;padding:.55rem 0}summary{cursor:pointer}label{display:block;margin:.55rem 0}select,button{max-width:100%;min-height:44px;font:inherit}button{background:#283e49;color:#fff6e4;border:1px solid #99825e;border-radius:3px;padding:.4rem .9rem;cursor:pointer}button:disabled{opacity:.65;cursor:default}</style>
