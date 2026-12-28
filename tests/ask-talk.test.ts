// @vitest-environment happy-dom
// Ask's one voice (talk.ts, voice.ts, habits.ts): small talk and feelings, what you tell it, your dates, a crisis, and
// what it learns from your files. The checks that caught real bugs in Topogram's Ask, brought over.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { SAY, pick, reply, techy, frustrated, opener, todayWords, nextYear, crisis, mdOf } from '../src/agent/talk';
import { instruction, MOMENT_LINES, lifeGet, lifeSet, told } from '../src/agent/voice';
import { learnedFrom, boilerplate } from '../src/agent/habits';
import { respond } from '../src/agent/chat';

beforeEach(() => localStorage.clear());
const src = (docs: { path: string; name: string; units: { where: string; page?: number; text: string }[] }[] = []) => ({ docs: async () => docs, attached: [], model: false } as never);
const lease = [{ path: 'Lease.pdf', name: 'Lease.pdf', units: [{ where: 'Page 1', page: 1, text: 'OFFICE LEASE. Monthly rent: $1,500. Security deposit: $500.' }] }];

describe('the lines', () => {
  it('are short, plain, with no dashes, emoji or unknown placeholders', () => {
    for (const [k, lines] of Object.entries({ ...SAY, ...MOMENT_LINES })) for (const l of lines) {
      expect(l.split(/\s+/).length, `${k}: ${l}`).toBeLessThanOrEqual(16);
      expect(l, k).not.toMatch(/[—–]|\s-\s|--/);
      expect(l, k).not.toMatch(/\p{Extended_Pictographic}/u);
      expect(l.replace(/\{(addr|v)\}/g, ''), k).not.toMatch(/[{}]/);
      expect(l, k).not.toMatch(/great question|let's dive|here's the thing/i);
    }
  });
  it('never come twice in a row', () => {
    let last = '';
    for (let i = 0; i < 30; i++) { const l = pick('how'); expect(l).not.toBe(last); last = l; }
  });
  it('tidy an empty name away, and use yours once given', () => {
    expect(pick('morning').replace('Good morning!', 'Morning.')).not.toMatch(/,\s*[.!]|\s[.!]/);
    lifeSet('name', 'Sam');
    expect(Array.from({ length: 10 }, () => pick('morning')).join(' ')).toContain('Sam');
  });
});

describe('small talk and feelings', () => {
  it('answers how are you, then what you say back', () => {
    expect(reply('how are you?')?.key).toBe('how');
    expect(reply('pretty tired honestly')?.key).toBe('feel_tired');
    expect(reply('pretty tired honestly')).toBeNull();
  });
  it('keeps a message about the files out of small talk', () => {
    expect(techy('my table keeps breaking')).toBe(true);
    expect(reply("I'm so tired of this table breaking")).toBeNull();
    expect(reply('thanks, merge these pdfs')).toBeNull();
  });
  it('asks about the weather, and remembers what it was told that day', () => {
    expect(reply("how's the weather?")?.key).toBe('weather_ask');
    expect(reply("it's snowing like crazy here")?.key).toBe('weather_snow');
    expect(reply('how is the weather today?')?.text).toMatch(/You told me it was snowing/);
  });
  it('says he or she for who is sick, and keeps none of it', () => {
    const r = reply('my dad is in hospital')!;
    expect(r.text).toMatch(/he feels|Wishing him/);
    expect(reply('my grandfather passed away')?.key).toBe('loss');
    expect(localStorage.getItem('pdfbrick.agent.life')).toBeNull();
  });
  it('one kind line for frustration, at most once in 30 minutes', () => {
    expect(frustrated('ugh, why does this keep failing??', 1_000)).toBeTruthy();
    expect(frustrated('ugh, still not working!!', 2_000)).toBeNull();
    expect(frustrated('ugh!!', 1_000 + 1_800_001)).toBeTruthy();
    expect(frustrated('what is the rent?', 9_000_000)).toBeNull();
  });
  it('a crisis gets a person to reach, by where you are, and nothing is kept', () => {
    expect(crisis('I want to die', 'en-CA')).toMatch(/988.*911/);
    expect(crisis('I want to die', 'en-GB')).toMatch(/116 123.*999/);
    expect(crisis('I want to die', 'bn-BD')).toMatch(/your local crisis line.*your local emergency number/);
    expect(crisis('kill the background process')).toBeNull();
  });
});

describe('life events and the day\'s first words', () => {
  it('asks how the exam went once, the day after', () => {
    const mon = new Date(2026, 11, 7, 10);
    expect(reply('I have an exam tomorrow', mon)?.text).toMatch(/tomorrow/);
    expect(opener(new Date(2026, 11, 9, 13))).toMatch(/exam/i);
    expect(opener(new Date(2026, 11, 10, 13)) ?? '').not.toMatch(/exam/i);
  });
  it('wishes you on your birthday, and the day\'s words stay the same all day', () => {
    reply('my birthday is March 3');
    expect(lifeGet('birthday')?.a).toBe('03-03');
    const a = opener(new Date(2027, 2, 3, 9)), b = opener(new Date(2027, 2, 3, 17));
    expect(a).toMatch(/birthday/i);
    expect(b).toBe(a);
  });
  it('good morning is not said in the evening', () => {
    expect(opener(new Date(2027, 2, 9, 9))).toBeTruthy();
    expect(opener(new Date(2027, 2, 9, 20))).toBeNull();
    expect(opener(new Date(2027, 2, 9, 10))).toBeTruthy();
  });
});

describe('what you tell Ask', () => {
  it('reads dates in any of the usual ways, and refuses ones that are not', () => {
    expect(mdOf('Oct 22')).toBe('10-22'); expect(mdOf('22nd of October')).toBe('10-22'); expect(mdOf('10/22')).toBe('10-22');
    expect(mdOf('Feb 29')).toBe('02-29'); expect(mdOf('Feb 31')).toBeNull();
    expect(instruction('on Oct 22 wish me happy anniversary', undefined, mdOf)).toEqual({ kind: 'wish', md: '10-22', what: 'happy anniversary', how: 'wish', once: false });
    expect(instruction("remind me Dec 26 I'm off to NYC", undefined, mdOf)).toMatchObject({ kind: 'wish', md: '12-26', how: 'remind', once: true });
    expect(instruction('wish me happy anniversary on 22nd of October, just this year', undefined, mdOf)).toMatchObject({ md: '10-22', once: true });
    expect(instruction('on Feb 31 wish me', undefined, mdOf)).toBeNull();
    expect(instruction('keep it short', undefined, mdOf)).toBeNull();
  });
  it('a wish comes back every year, a reminder only once', async () => {
    /* (told in June: at the end of December "Dec 26" is next year's) */
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 5, 1, 9) }); try {
    await respond('on Dec 25 wish me merry christmas', src());
    await respond('remind me Dec 26 to pack for NYC', src());
    const y = new Date().getFullYear();
    expect(todayWords(new Date(y, 11, 25, 9))).toMatch(/merry christmas/i);
    expect(todayWords(new Date(y + 3, 11, 25, 9))).toMatch(/merry christmas/i);
    expect(todayWords(new Date(y, 11, 26, 9))).toMatch(/pack for NYC/);
    expect(todayWords(new Date(y + 1, 11, 26, 9))).toBeNull();
    } finally { vi.useRealTimers(); }
  });
  it('your words for a moment, for your own words, and for the line it just said', async () => {
    const r = await respond('when a file is done say Sorted, boss', src());
    expect(r).toMatchObject({ kind: 'say', undo: { q: 'line done.file' } });
    await respond('when I say yo, say what\'s good boss', src());
    expect(await respond('yo', src())).toMatchObject({ kind: 'say', text: "what's good boss" });
    expect((await respond('tell me a joke', src())).kind).toBe('say');
    await respond('say it like "Ha. Good one." instead', src());
    expect(await respond('tell me a joke', src())).toMatchObject({ kind: 'say', text: 'Ha. Good one.' });
    await respond('call me Sam', src());
    expect(told(md => md).map(x => x.label).join(' | ')).toMatch(/Calls you Sam.*joke|joke.*Calls you Sam/);
    expect((await respond('what have you been told?', src())).kind === 'say').toBe(true);
    await respond('forget my name', src());
    expect(lifeGet('name')).toBeUndefined();
  });
  it('"no small talk" is facts only; "you can talk again" brings it back', async () => {
    await respond('no small talk', src());
    expect((await respond('how are you?', src())).kind).not.toBe('say');
    await respond('you can talk again', src());
    expect((await respond('how are you?', src())).kind).toBe('say');
  });
});

describe('with the answers', () => {
  it('greets back in one line, then answers; a frustrated question gets one kind line first', async () => {
    expect((await respond('hi', src(lease))).kind).toBe('say');
    const r = await respond('hi, what is the monthly rent?', src(lease));
    expect(r).toMatchObject({ kind: 'answer', lead: expect.stringMatching(/^(Hi|Hello|Hey)/) });
    const f = await respond('ugh, what is the security deposit??', src(lease));
    expect(f.kind === 'answer' && f.lead).toBeTruthy();
    expect(JSON.stringify(f)).toContain('$500');
  });
});

describe('learning from your files', () => {
  const doc = (n: number, body: string) => ({ path: `F${n}.pdf`, name: `F${n}.pdf`, units: [{ where: 'Page 1', page: 1, text: `${body} This document is confidential and intended only for the named recipient.` }] });
  it('counts names across files and marks lines in nearly every file; a deleted file takes its learning with it', () => {
    const docs = [doc(1, 'INVOICE. From: Acme Supplies Ltd. Total due: $500.'), doc(2, 'INVOICE. From: Acme Supplies Ltd. Total due: $700.'), doc(3, 'QUOTE. From: Globex Inc. Total: $90.')];
    const l = learnedFrom(docs);
    expect(l.names.map(n => [n.name, n.files.length])).toContainEqual(['Acme Supplies Ltd', 2]);
    expect(l.repeated[0]).toMatchObject({ files: 3 });
    expect(boilerplate('This document is confidential and intended only for the named recipient.', l)).toBe(true);
    expect(boilerplate('INVOICE. From: Acme Supplies Ltd. Total due: $500.', l)).toBe(false);
    const after = learnedFrom(docs.slice(1));
    expect(after.names.find(n => /acme/i.test(n.name))).toBeUndefined();
    expect(after.repeated).toEqual([]);
  });
  it('answers "what have you learned from my files?" with counts', async () => {
    const docs = [doc(1, 'INVOICE. From: Acme Supplies Ltd.'), doc(2, 'INVOICE. From: Acme Supplies Ltd.'), doc(3, 'Notes.')];
    const r = await respond('what have you learned from my files?', src(docs));
    expect(r.kind === 'learned' && r.names[0].files.length).toBe(2);
  });
});

describe('your usual choices and your words in the app', () => {
  it('a choice made 3 times starts the form, marked, with the default one click away', async () => {
    const { chose, usual } = await import('../src/agent/usual');
    const { askForm, setFormTool } = await import('../src/app/form');
    for (let i = 0; i < 3; i++) chose('compress', 'level', 'strong');
    expect(usual('compress', 'level', 'balanced')).toBe('strong');
    expect(usual('compress', 'level', 'strong')).toBeNull();
    setFormTool('compress');
    const p = askForm('Compress', [{ k: 'select', id: 'level', label: 'Level', value: 'balanced', options: [['light', 'Light'], ['balanced', 'Balanced'], ['strong', 'Strong']] }]);
    const sel = document.querySelector<HTMLSelectElement>('select[name="level"]')!;
    expect(sel.value).toBe('strong');
    expect(document.querySelector('.fusual')?.textContent).toMatch(/Your usual/);
    document.querySelector<HTMLButtonElement>('[data-default]')!.click();
    expect(sel.value).toBe('balanced');
    document.querySelector<HTMLFormElement>('form.dialog')!.requestSubmit();
    expect(await p).toEqual({ level: 'balanced' });
    setFormTool('');
  });
  it('a flow\'s end says your words for "done" and keeps the reason for "stopped"', async () => {
    const { verdict } = await import('../src/workflow/bricks-ui');
    expect(verdict({ review: [], stopped: undefined } as never, 0)).toBe('Done');
    await respond('when a file is done say Sorted, boss', src());
    await respond('when I stop a job say No problem', src());
    expect(verdict({ review: [], stopped: undefined } as never, 0)).toBe('Sorted, boss');
    expect(verdict({ review: [], stopped: 'you pressed Stop' } as never, 0)).toMatch(/^No problem\. Stopped: you pressed Stop/);
  });
});

describe('what you ask Ask to keep, and reminders', () => {
  it('keeps what you tell it to remember, health too, and answers it back when the files don\'t', async () => {
    const r = await respond('remember that my blood pressure pill is amlodipine 5 mg', src(lease));
    expect(r).toMatchObject({ kind: 'say', text: expect.stringMatching(/I'll remember: my blood pressure pill is amlodipine 5 mg/) });
    expect(await respond('what is my blood pressure pill?', src(lease))).toMatchObject({ kind: 'say', text: 'You told me: my blood pressure pill is amlodipine 5 mg' });
    expect(JSON.stringify(await respond('what is the monthly rent?', src(lease)))).toContain('$1,500');
    expect((await respond('remember that PO means purchase order', src())).kind).not.toBe('say');
  });
  it('a mention in passing is answered with care and not kept', () => {
    reply("I'm sick today");
    expect(localStorage.getItem('pdfbrick.agent.life')).toBeNull();
  });
  it('reads repeating reminders', async () => {
    expect(instruction('remind me every day at 8pm to take my pills', undefined, mdOf)).toEqual({ kind: 'every', every: { rule: 'day', at: '20:00', what: 'take my pills' } });
    expect(instruction('remind me every Monday to send the timesheet at 9:30', undefined, mdOf)).toMatchObject({ every: { rule: 'dow:1', at: '09:30', what: 'send the timesheet' } });
    expect(instruction('remind me every month on the 1st to pay the rent', undefined, mdOf)).toMatchObject({ every: { rule: 'month:1', at: '09:00' } });
    expect(instruction('remind me every morning to check my sugar', undefined, mdOf)).toMatchObject({ every: { rule: 'day', at: '08:00' } });
    /* (saying them on their day was the old engine's learner; MindBot keeps reminders now: MindBot pilot MB-26) */
  });
});

it('Feb 29 next comes in a leap year', () => {
  const y = (md: string, ...d: [number, number, number, number?]) => nextYear(md, new Date(...d as [number, number, number]));
  expect([y('02-29', 2027, 0, 15), y('02-29', 2028, 1, 29, 9), y('02-29', 2028, 2, 1), y('02-29', 2097, 0, 1)]).toEqual([2028, 2028, 2032, 2104]);
  expect([y('10-22', 2026, 9, 22, 23), y('10-22', 2026, 9, 23), y('12-26', 2026, 0, 1)]).toEqual([2026, 2027, 2026]);
});
