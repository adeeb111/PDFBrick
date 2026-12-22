// The Disk the engine uses in the desktop app and from the command line: every call goes to bricks.rs, which allows
// only folders the person chose and refuses links, ".." and renames over a file.
import type { Disk, Entry } from './safe';

const invoke = async <T>(cmd: string, args?: Record<string, unknown> | Uint8Array, headers?: Record<string, string>) => {
  const { invoke } = await import('@tauri-apps/api/core');
  return headers ? invoke<T>(cmd, args as Uint8Array, { headers }) : invoke<T>(cmd, args as Record<string, unknown>);
};
const op = <T>(opName: string, path: string, to?: string) => invoke<T>('brick_disk', { opName, path, to });

export function appDisk(): Required<Omit<Disk, 'resultName'>> {
  const sep = navigator.userAgent.includes('Windows') ? '\\' : '/';
  return {
    sep,
    list: dir => op<string[]>('list', dir),
    files: dir => op<string[]>('files', dir),
    entries: dir => op<Entry[]>('entries', dir),
    read: async p => new Uint8Array(await invoke<ArrayBuffer>('brick_read', { path: p })),
    head: async (p, n) => new Uint8Array(await invoke<ArrayBuffer>('brick_read', { path: p, head: n })),
    write: async (p, b) => { await invoke('brick_write', b, { 'x-path': encodeURIComponent(p) }); },
    rename: async (a, b) => { await op('rename', a, b); },
    remove: async p => { await op('remove', p); },
    exists: p => op<boolean>('exists', p),
    mkdir: async p => { await op('mkdir', p); },
    isLink: p => op<boolean>('isLink', p),
    waits: [100, 400, 1000],
  };
}
