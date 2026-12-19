import { realmQuality } from '../../progression';
import { parsePersonCommandValue, personCommandPath } from './person-command-values';

/** 只认明确模板及已确认别称。细分称呼仍保留给人物资料，不按字面含“龙”猜测。 */
export function registrationSpecies(label: string): string {
  const text = label.trim();
  if (/混血|杂交|半龙|半人|半精灵|亚龙|龙人|龙裔|龙兽/u.test(text)) return text;
  const aliases: Record<string, string> = {
    人类: '人类',
    人族: '人类',
    巨龙: '巨龙',
    巨龙族: '巨龙',
    银龙: '巨龙',
    银龙族: '巨龙',
  };
  const names = text
    .split(/[\/／、,，|｜·•()（）]/u)
    .map(name => name.trim())
    .filter(Boolean);
  if (!names.length || names.some(name => !Object.hasOwn(aliases, name))) return text;
  const families = new Set(names.map(name => aliases[name]));
  return families.size === 1 ? [...families][0] : text;
}

/** 明确排除质变 V2 的说明，即使未用 N2 字样也不能作为新制来源。 */
export function deniesRealmBasis(text: string): boolean {
  return /(?:非|不是|(?:不|未)(?:再)?(?:用|使用|沿用|采用|套用|混用)|已弃用|排除)\s*质变\s*V\s*2/iu.test(
    text.normalize('NFKC'),
  );
}

/** 只消除明确的旧制否定说明。能否首次建档仍须另行核实来源。 */
export function firstPanelBasis(text: string): string {
  const basis = text.normalize('NFKC');
  if (!/N\s*2/iu.test(basis)) return text;
  // 只剔除明确否定的旧制说明。新旧制并列、实际沿用或无来源时，保留旧制保护。
  const actual = basis.replace(
    /(?:^|[(,;:、。]|质变\s*V\s*2)\s*(?:并非|不是|非|不(?:再)?(?:使用|用|采用|沿用|套用|混用)|已弃用|排除)\s*(?:旧(?:制|版)?)?\s*N\s*2/giu,
    match => match.replace(/N\s*2/iu, ''),
  );
  if (/质变\s*V\s*2/iu.test(actual) && !/N\s*2/iu.test(actual) && !deniesRealmBasis(basis)) return '质变V2';
  return basis.replace(/N\s*2/giu, 'N2');
}

type Labels = Map<string, { original: string; template: string }>;

/** MVU 对每个命令先做结构检查。银龙携带体型时必须在这一步之前转换。 */
export function normalizeStoryInserts(commands: { type: string; args: unknown[] }[], admitted: Set<string>): Labels {
  const labels: Labels = new Map();
  if (!admitted.size) return labels;
  for (const command of commands) {
    if (command.type !== 'insert' || command.args.length !== 3) continue;
    const path = personCommandPath(command.args[0]);
    if (path.length !== 2 || path[0] !== '玩法' || path[1] !== '人物') continue;
    try {
      const id = parsePersonCommandValue(command.args[1]);
      const person = parsePersonCommandValue(command.args[2]);
      if (!admitted.has(id) || person?.姓名 !== id || typeof person.种族 !== 'string') continue;
      const template = registrationSpecies(person.种族);
      if (!['人类', '巨龙'].includes(template)) continue;
      if (template !== person.种族) labels.set(id, { original: person.种族, template });
      // 与独立建档一样只推导确定的派生值，不补余额、路线、体型或积累。
      if (
        typeof person.面板依据 === 'string' &&
        !deniesRealmBasis(person.面板依据) &&
        !firstPanelBasis(person.面板依据).includes('N2')
      ) {
        for (const [name, route] of Object.entries(person.路线 ?? {}) as [string, Record<string, unknown>][]) {
          if (!['斗气', '法力'].includes(name) || !route) continue;
          const rank = Number(route.境界),
            limit = Number(route.能量上限);
          if (Number.isInteger(rank) && rank >= 1 && rank <= 8) route.品质 ??= realmQuality(rank);
          if (Number.isFinite(limit) && limit > 0) route.单次投入上限 ??= limit / 5;
        }
      }
      command.args[2] = JSON.stringify({ ...person, 种族: template });
    } catch {
      /* 无法解析的命令仍交给 MVU 原校验。 */
    }
  }
  return labels;
}
