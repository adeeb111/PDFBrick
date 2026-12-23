// @vitest-environment happy-dom
// Web Studio, Story, Workflow Studio and a saved website stand in tabs under the title bar: going to another keeps each open as it is.
import { describe, it, expect, beforeEach } from 'vitest';
import { addSheetTab, frontSheet, moveTab, nameTab, parkSheet, sheetTabs, showTabOf } from '../src/app/sheet-tabs';
import { topLayer } from '../src/app/layers';

const windowOf = (kind: string) => { const el = document.createElement('div'); el.className = kind; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); document.body.append(el); return el; };
const add = (kind: string, name = kind) => { const el = windowOf(kind); addSheetTab(el, () => name, () => false); return el; };
const names = () => sheetTabs().map(x => x.name());

beforeEach(() => {
  document.body.className = '';
  document.body.innerHTML = '<div class="app"><header class="titlebar"></header></div>';
  Object.defineProperty(document.querySelector('.titlebar')!, 'offsetHeight', { value: 40 });
});

describe('full windows as tabs', () => {
  it('a window put behind is no layer any more, is told so once, and its sound stops', () => {
    const story = add('storyapp'), video = document.createElement('video'); let told = 0, stopped = 0;
    video.pause = () => { stopped++; }; story.append(video); story.addEventListener('pb-park', () => told++);
    expect(story.hasAttribute('aria-modal')).toBe(false);
    const web = add('webstudio');
    expect([story.hidden, web.hidden, told, stopped]).toEqual([true, false, 1, 1]);
    expect(topLayer()).toBe(web);
    expect(parkSheet()).toBe(true);
    expect([topLayer(), told, web.isConnected]).toEqual([null, 1, true]);
    showTabOf(story);
    expect(frontSheet()?.el).toBe(story);
  });

  it('a window that takes the place of another keeps its tab, in the same place, behind when that was', () => {
    const web = add('webstudio', 'Web Studio'), id = sheetTabs()[0].id; add('storyapp', 'Story');
    const next = document.createElement('div'); next.className = web.className;
    web.replaceWith(next); moveTab(web, next); nameTab(next, () => 'My site', () => true);
    expect(names()).toEqual(['My site', 'Story']);
    expect([sheetTabs()[0].id, sheetTabs()[0].dirty(), next.hidden]).toEqual([id, true, true]);
  });

  it('a page made for one tool has no tabs: the window covers it as before', () => {
    document.body.classList.add('solo');
    const web = add('webstudio');
    expect([web.classList.contains('tabbed'), web.getAttribute('role'), sheetTabs().length, parkSheet()]).toEqual([false, 'dialog', 0, false]);
  });
});
