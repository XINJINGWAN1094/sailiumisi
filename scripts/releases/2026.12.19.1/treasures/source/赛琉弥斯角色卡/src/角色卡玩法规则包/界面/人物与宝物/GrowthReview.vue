<script setup lang="ts">
import { nextTick, ref } from 'vue';
import type { GrowthCommand, GrowthInput, GrowthNotice, GrowthPreview } from '../../脚本/变量结构/growth-review';
import { gameplayError } from './runtime';

const props = defineProps<{
  id: string;
  name: string;
  info: GrowthNotice;
  saving: boolean;
  preview: (id: string, input: GrowthInput) => GrowthPreview;
  commit: (command: GrowthCommand) => Promise<boolean>;
}>();
const open = ref(false);
const verified = ref(false);
const length = ref('');
const route = ref({ name: '', rank: '', limit: '', balance: '', progress: '' });
const base = ref({ hp: '', defense: '', attack: '', energy: '' });
const labels = { hp: '生命上限', defense: '防御', attack: '普通攻击', energy: '能量上限' };
const error = ref('');
const plan = ref<GrowthPreview>();
const heading = ref<HTMLElement>();
const toggle = ref<HTMLButtonElement>();
const result = ref<HTMLElement>();

function reset() {
  plan.value = undefined;
  verified.value = false;
  error.value = '';
}
async function show(value: boolean) {
  reset();
  open.value = value;
  await nextTick();
  (value ? heading.value : toggle.value)?.focus();
}
function numeric(value: string | number) {
  return String(value).trim() ? Number(value) : NaN;
}
function fields(): GrowthInput {
  const data: GrowthInput = {};
  if (props.info.needsLength) data.length = numeric(length.value);
  if (props.info.needsRoute) {
    const r = route.value;
    if (r.name !== '斗气' && r.name !== '法力') throw Error('请先选择已核实的修炼路线。');
    data.route = {
      name: r.name,
      rank: numeric(r.rank),
      limit: numeric(props.info.equipped ? base.value.energy : r.limit),
      balance: numeric(r.balance),
      progress: numeric(r.progress),
    };
  }
  if (props.info.equipped) {
    const b = base.value;
    data.base = {
      hp: numeric(b.hp),
      attack: numeric(b.attack),
      defense: numeric(b.defense),
      energy: numeric(b.energy),
    };
  }
  return data;
}
async function calculate() {
  reset();
  try {
    plan.value = props.preview(props.id, fields());
  } catch (e) {
    error.value = gameplayError(e);
  }
  await nextTick();
  result.value?.focus();
}
async function confirm() {
  if (!plan.value || !verified.value || props.saving) return;
  const saved = await props.commit({
    type: 'confirmGrowth',
    personId: props.id,
    input: fields(),
    previewKey: plan.value.key,
    confirmed: true,
    verifiedFirst: props.info.mode === 'start',
  });
  if (!saved) reset();
}
</script>

<template>
  <section class="growth-review" aria-label="人物成长待完善">
    <strong>人物成长待完善</strong>
    <p>{{ info.reason }}</p>
    <template v-if="!info.mode">
      <p>原记录已保留。其他人物和藏室仍可用。</p>
    </template>
    <button v-else-if="!open" ref="toggle" class="quiet-button" type="button" @click="show(true)">查看恢复方案</button>
    <form v-else @submit.prevent="calculate" @input="reset" @change="reset" @keydown.esc.stop="show(false)">
      <strong ref="heading" tabindex="-1">核对{{ name }}的成长资料</strong>
      <template v-if="info.mode === 'start'">
        <p>
          模板：{{ info.species }}{{ info.species === info.template ? '' : ` → ${info.template}` }}。原依据：{{
            info.basis
          }}
        </p>
        <p>只适用于从未开始成长的人物。以前培养过，或不确定数值来源时，请暂不处理。</p>
        <label v-if="info.needsLength"
          >含尾全长（米）<input v-model="length" type="number" min="0" step="any" inputmode="decimal" required
        /></label>
        <fieldset v-if="info.needsRoute">
          <legend>补充原路线</legend>
          <label
            >修炼路线<select v-model="route.name" required>
              <option disabled value="">请选择</option>
              <option>斗气</option>
              <option>法力</option>
            </select></label
          >
          <label>境界（1～8）<input v-model="route.rank" type="number" min="1" max="8" required /></label>
          <label v-if="!info.equipped"
            >能量上限<input v-model="route.limit" type="number" min="0" step="any" required
          /></label>
          <label>当前能量<input v-model="route.balance" type="number" min="0" step="any" required /></label>
          <label>本阶积累<input v-model="route.progress" type="number" min="0" step="any" required /></label>
        </fieldset>
        <fieldset v-if="info.equipped">
          <legend>未佩戴时的基础值</legend>
          <p>请对照原记录填写，不要照抄穿戴后的面板。无需先卸下装备。</p>
          <label v-for="(label, key) in labels" :key="key"
            >{{ label }}<input v-model="base[key]" type="number" min="0" step="any" inputmode="decimal" required
          /></label>
        </fieldset>
      </template>
      <p v-else>只取回这名人物缺失的成长记录。当前余额和其他人物不变。</p>
      <button v-if="!plan" class="quiet-button" type="submit" :disabled="saving">预览结果</button>
      <div v-if="plan || error" ref="result" tabindex="-1" aria-live="polite">
        <p v-if="error" role="alert">{{ error }}</p>
        <template v-if="plan">
          <strong>预览 · 尚未保存</strong>
          <p v-for="line in plan.lines" :key="line">{{ line }}</p>
          <label class="review-verify" @input.stop @change.stop>
            <input v-model="verified" type="checkbox" />
            {{ info.mode === 'restore' ? '已核对来源楼层和人物。' : '我已核实此人从未开始成长，基础值未含装备加成。' }}
          </label>
          <button type="button" class="ornate-button" :disabled="!verified || saving" @click="confirm">
            {{ saving ? '正在保存' : '确认接续成长' }}
          </button>
        </template>
      </div>
      <button type="button" class="quiet-button" :disabled="saving" @click="show(false)">暂不处理</button>
    </form>
  </section>
</template>

<style scoped>
.growth-review {
  margin-block: 16px;
  padding-block: 14px;
  border-block: 1px solid var(--line);
  font-size: 16px;
  line-height: 1.6;
  overflow-wrap: anywhere;
  text-align: left;
}
.growth-review strong {
  color: var(--navy);
  font-size: 17px;
}
.growth-review p {
  margin: 6px 0 10px;
  font-size: inherit;
  line-height: inherit;
}
.growth-review form,
.growth-review fieldset {
  display: grid;
  gap: 10px;
  min-width: 0;
}
.growth-review fieldset {
  margin: 0;
  padding: 10px 0;
  border: 0;
  border-top: 1px solid var(--line);
}
.growth-review label {
  display: grid;
  grid-template-columns: 1fr minmax(90px, 44%);
  gap: 6px;
  align-items: center;
}
.growth-review input:not([type='checkbox']),
.growth-review select {
  min-width: 0;
  width: 100%;
  padding: 7px;
  background: #faf1dc;
  border: 1px solid #927850;
}
.growth-review .review-verify {
  grid-template-columns: auto 1fr;
  align-items: start;
  margin-block: 12px;
}
.review-verify input {
  margin: 4px 2px 0 0;
  width: 18px;
  height: 18px;
  accent-color: var(--navy);
}
.growth-review button {
  width: 100%;
  min-height: 40px;
  font-size: 16px;
}
.growth-review [role='alert'] {
  color: #792b20;
}
.growth-review :focus-visible {
  outline: 2px solid var(--navy);
  outline-offset: 2px;
}
</style>
