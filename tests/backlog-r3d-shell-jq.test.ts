// Round-3 backlog, phase 2: the Terminal's jq values is jq's select(. != null), not .[] (T3-13).
import { describe, it, expect } from 'vitest';
import { Shell } from '../src/terminal/sh';
import '../src/terminal/builtins';
import { Folders } from '../src/terminal/vfs';

function make() {
  const fs = new Folders({ names: () => [], text: async () => null, size: () => 0, time: () => 0 });
  const sh = new Shell(fs); sh.cwd = '/home';
  return async (src: string, stdin: string | null = null) => { let out = '', err = ''; const code = await sh.run(src, { stdin, out: s => { out += s; }, err: s => { err += s; } }); return { out, err, code }; };
}

describe('jq values (T3-13)', () => {
  it('passes the input through unless it is null, as jq does', async () => {
    const run = make();
    expect((await run("jq -c 'values'", '{"a":null,"b":1}')).out).toBe('{"a":null,"b":1}\n');
    expect((await run("jq -c 'values'", 'null\n2\n')).out).toBe('2\n');
  });
  it('after .[] it drops the nulls inside, and .[] alone still iterates them all', async () => {
    const run = make();
    expect((await run("jq -c '.[] | values'", '{"a":null,"b":1}')).out).toBe('1\n');
    expect((await run("jq -c '.[]'", '{"a":null,"b":1}')).out).toBe('null\n1\n');
  });
});
