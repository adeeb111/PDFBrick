// A photo stopped with Cancel while it is looked at says it was stopped, not that it could not be read.
import { expect, it } from 'vitest';
import { photoError } from '../src/core/photo';
import { Cancelled } from '../src/app/progress';

it('Cancel is told as stopped, wherever a photo is read; another reason keeps its words', () => {
  expect(photoError({ code: 'cancelled', message: 'stopped' } as never)).toBeInstanceOf(Cancelled);
  const other = photoError({ code: 'too-large', message: 'x' } as never);
  expect(other).not.toBeInstanceOf(Cancelled); expect(other.message).toMatch(/120 million/);
});
