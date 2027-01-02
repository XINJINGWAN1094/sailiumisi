import JSON5 from 'json5';

// COMMAND_PARSED fires before MVU removes literal quotes from function arguments.
export const parsePersonCommandValue = (value: unknown): any => typeof value === 'string' ? JSON5.parse(value) : value;

export function personCommandPath(raw: unknown): string[] {
  if (typeof raw !== 'string') return [];
  let path = raw.trim();
  if (/^["'`]/u.test(path)) {
    try {
      path = path.startsWith('`') && path.endsWith('`') ? path.slice(1, -1) : JSON5.parse(path);
      if (typeof path !== 'string') return [];
    } catch { return []; }
  }
  const parts = _.toPath(path);
  return ['stat_data', 'status_current_variables'].includes(parts[0]) ? parts.slice(1) : parts;
}

export type PersonCommand = { type: string; args: unknown[] };

/** MVU splits a keyed insert into parent + key. Do not interpret dots in the key as a second path. */
export function personWritePath(command: PersonCommand): string[] {
  const path = personCommandPath(command.args[0]);
  if (path[0] !== '玩法' || path[1] !== '人物') return [];
  if ((command.type === 'insert' && command.args.length === 3) || (command.type === 'delete' && command.args.length === 2)) {
    try { path.push(String(parsePersonCommandValue(command.args[1]))); } catch { return []; }
  }
  return path;
}

// Number(null), Number(false), Number([]) and Number('') are all zero. None reports incapacitation.
// Do not reject a real zero, a numeric string, a delta or a nullable non-balance field.
export function invalidPersonInput(command: PersonCommand): boolean {
  if (!['set', 'insert', 'add'].includes(command.type)) return false;
  const path = personWritePath(command);
  if (path.length < 3) return false;
  const raw = command.args.at(-1);
  if (raw === undefined) return true;
  const bad = (v: unknown) => v == null || typeof v === 'boolean' || typeof v === 'object' || (typeof v === 'string' && !v.trim());
  const badKey = (value: any, key: string) => value != null && Object.hasOwn(value, key) && bad(value[key]);
  const badRoutes = (routes: any) => Object.values(routes ?? {}).some(r => badKey(r, '当前能量'));
  try {
    const value = parsePersonCommandValue(raw);
    if (path.length === 3) return badKey(value?.生命, '当前') || badRoutes(value?.路线);
    if (path[3] === '生命') return path.length === 4 ? badKey(value, '当前') : path.length === 5 && path[4] === '当前' && bad(value);
    if (path[3] === '路线') {
      if (path.length === 4) return badRoutes(value);
      if (path.length === 5) return badKey(value, '当前能量');
      return path.length === 6 && path[5] === '当前能量' && bad(value);
    }
  } catch { /* Leave unsupported legacy syntax to MVU. */ }
  return false;
}
