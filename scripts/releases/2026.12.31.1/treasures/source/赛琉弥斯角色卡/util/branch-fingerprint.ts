/** Shared identity checksum for maid/codex branches, not a security signature. */
export interface BranchIdentityMessage {
  id: number;
  swipe: number;
  role: string;
  name: string;
  text: string;
  sentAt?: string;
}
export function selectedPageDate(
  message: (SillyTavern.ChatMessage & { send_date?: unknown }) | undefined,
  swipe: number,
) {
  const date = message?.swipe_info?.[swipe]?.send_date ?? message?.send_date;
  return typeof date === 'string' || typeof date === 'number' ? String(date) : undefined;
}
/** A saved operation follows the selected pages even when their prose is edited in place. */
export function advancePagePrefix(prefix: string, message: BranchIdentityMessage): string {
  return fingerprint(JSON.stringify([prefix, message.id, message.swipe, message.role, message.sentAt]));
}
export type LegacyOperationPage = { messageId: number; recordId: string; pagePrefix: string; storyPrefix?: string };
export function saveLegacyOperationPages(namespace: string, pages: LegacyOperationPage[]) {
  for (const { messageId, recordId, pagePrefix, storyPrefix } of pages) {
    try {
      updateVariablesWith(
        vars => {
          const record = vars[namespace];
          if (record?.id !== recordId) return vars;
          if (record.pagePrefix !== undefined && (storyPrefix === undefined || record.storyPrefix !== undefined))
            return vars;
          const updated = { ...record, pagePrefix: record.pagePrefix ?? pagePrefix };
          if (storyPrefix !== undefined) updated.storyPrefix ??= storyPrefix;
          return { ...vars, [namespace]: updated };
        },
        { type: 'message', message_id: messageId },
      );
    } catch (error) {
      console.warn('暂未保存旧操作的分支信息，下次读取聊天时重试。', namespace, messageId, error);
    }
  }
}
export function fingerprint(text: string): string {
  let a = 2166136261,
    b = 3339675911;
  for (let i = 0; i < text.length; i++) {
    a = Math.imul(a ^ text.charCodeAt(i), 16777619);
    b = Math.imul(b ^ text.charCodeAt(i), 2246822519);
  }
  return `${(a >>> 0).toString(36)}.${(b >>> 0).toString(36)}`;
}
export function advanceFingerprint(prefix: string, message: BranchIdentityMessage): string {
  return fingerprint(JSON.stringify([prefix, message.id, message.swipe, message.role, message.name, message.text]));
}
/** Holds only this chat's selected-page identities, never operation records or restored facts. */
export function createBranchPrefixReader() {
  let scope = '';
  const entries: Array<BranchIdentityMessage & { parent: string; prefix: string }> = [];
  return {
    clear() {
      entries.length = 0;
      scope = '';
    },
    read(messages: readonly BranchIdentityMessage[], identity: string): string[] {
      if (scope !== identity) {
        entries.length = 0;
        scope = identity;
      }
      const prefixes = ['root'];
      for (let index = 0; index < messages.length; index++) {
        const message = messages[index],
          previous = entries[index],
          parent = prefixes[index];
        if (
          previous &&
          previous.parent === parent &&
          previous.id === message.id &&
          previous.swipe === message.swipe &&
          previous.role === message.role &&
          previous.name === message.name &&
          previous.text === message.text
        ) {
          prefixes.push(previous.prefix);
        } else {
          const prefix = advanceFingerprint(parent, message);
          // Do not retain fields such as record/portrait even if callers pass a larger object.
          entries[index] = {
            id: message.id,
            swipe: message.swipe,
            role: message.role,
            name: message.name,
            text: message.text,
            parent,
            prefix,
          };
          prefixes.push(prefix);
        }
      }
      entries.length = messages.length;
      return prefixes;
    },
  };
}
