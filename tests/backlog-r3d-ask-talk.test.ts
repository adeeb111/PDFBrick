// @vitest-environment happy-dom
// Round-3 decisions: questions about Ask itself. What it costs and speaks gets a fixed line (T77-16); its life, feelings
// and skills get small-talk lines (T81-20, T82-20, T83-20); what it is goes to the about card.
import { describe, it, expect } from 'vitest';
import { reply, product } from '../src/agent/talk';
import { respond } from './ask-engine';

const src = { docs: async () => [], attached: [], model: false };

describe('what Ask costs and speaks (T77-16)', () => {
  it.each(['how much do you cost?', 'are you free?', 'is it free?', 'do you cost money?', 'who pays for you?', 'do you get paid?', 'are you expensive?'])('%s', q => expect(product(q)?.key).toBe('me_cost'));
  it.each(['what languages do you speak?', 'how many languages do you speak?', 'can you speak French?', 'do you speak Bangla?'])('%s', q => expect(product(q)?.key).toBe('me_languages'));
  it('answered as a line, not searched in the files', async () => {
    const r = await respond('how much do you cost?', src);
    expect(r.kind === 'say' && r.text).toMatch(/free|don't cost anything/);
    const l = await respond('what languages do you speak?', src);
    expect(l.kind === 'say' && l.text).toContain('English');
  });
  it('a question about a file is not one', () => {
    expect(product('how much does the lease cost?')).toBeNull();
    expect(product('is the parking free?')).toBeNull();
  });
});

describe('Ask\'s life, feelings and skills (T81-20, T82-20, T83-20)', () => {
  it.each([
    ['do you have a family?', 'me_life'], ['do you have friends?', 'me_life'], ['are you married?', 'me_life'], ['are you single?', 'me_life'],
    ['what is your favourite colour?', 'me_life'], ['when is your birthday?', 'me_life'], ['what country are you from?', 'me_life'], ['do you sleep?', 'me_life'], ['do you like music?', 'me_life'],
    ['are you tired?', 'me_feel'], ['are you sad?', 'me_feel'], ['are you lonely?', 'me_feel'], ['do you get bored?', 'me_feel'], ['do you feel pain?', 'me_feel'],
    ['do you love me?', 'me_like'], ['do you like me?', 'me_like'], ['are you my friend?', 'me_like'], ['can you be my friend?', 'me_like'],
    ['can I trust you?', 'me_trust'], ['do you make mistakes?', 'me_trust'], ['can you be wrong?', 'me_trust'],
    ['can you sing?', 'me_can'], ['can you drive?', 'me_can'], ['sing me a song', 'me_can'], ['tell me a story', 'me_can'],
  ])('%s', (q, key) => expect(reply(q)?.key).toBe(key));
  it('said as small talk in the chat', async () => {
    const r = await respond('are you married?', src);
    expect(r.kind).toBe('say');
  });
  it('what Ask is gets the about card or a line about it', async () => {
    for (const q of ['where are you based?', 'are you conscious?', 'do you dream?', 'can you hear me?', 'are you a computer?', 'are you siri?', 'who programmed you?', 'where were you made?', 'what is your purpose?', 'what do you do?', 'what do you look like?']) expect((await respond(q, src)).kind, q).toMatch(/^(about|say)$/);
  });
  it('a question about a file is not small talk', () => {
    expect(reply('do you have the family trust deed?')).toBeNull();
    expect(reply('is the tenant married?')).toBeNull();
  });
});
