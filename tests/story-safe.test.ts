// @vitest-environment happy-dom
// A story read from a project file: a picture's source goes into the exported page's <img src>, so it must be a
// picture and nothing more (PT-034).
import { it, expect } from 'vitest';
import { cleanStory } from '../src/story/model';
import { storyHtml } from '../src/story/html';

it('a picture source with a quote in it is dropped, and a source is escaped in the page', () => {
  const bad = 'data:image/png;base64,iVBORw0KGgo=" onerror="document.title=\'SCRIPT RAN\'" x="';
  const s = cleanStory({ title: 'Trip', scenes: [{ kind: 'text', caption: 'Trip', text: '' }, { kind: 'picture', caption: 'Beach', src: bad }, { kind: 'picture', caption: 'Sea', src: 'data:image/png;base64,iVBORw0KGgo=' }] });
  expect(s.scenes.map(x => x.caption)).toEqual(['Trip', 'Sea']);
  const html = storyHtml({ ...s, scenes: [...s.scenes, { ...s.scenes[1], src: 'data:image/png;base64,AA"x' }] });
  expect(html).not.toContain('"x"');
  const imgs = new DOMParser().parseFromString(html, 'text/html').querySelectorAll('figure img');
  for (const img of imgs) expect([...img.attributes].map(a => a.name).sort()).toEqual(['alt', 'loading', 'src']);
});
