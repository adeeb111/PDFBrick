// Explicitly run with node --test; keep outside Vitest's *.test.* discovery.
import test from 'node:test';
import assert from 'node:assert/strict';
import { contentDate, normalizeContent } from './seo-dates.mjs';
import { parseCsv, releaseProblems } from './discovery-audit.mjs';
import { readFileSync } from 'node:fs';
import { parseToolLesson, readToolLessons } from './tool-lessons.mjs';

test('unchanged content keeps its date when another release is reviewed', () => {
  const previous = {};
  contentDate('tools/merge.html', 'Merge selected pages.', '2026-12-02', {}, previous, '2026-12-02');
  const next = {};
  assert.equal(contentDate('tools/merge.html', 'Merge selected pages.', '2026-12-09', previous, next), '2026-12-02');
});
test('a substantive change gets the later of its own day and the review date', () => {
  const previous = {};
  contentDate('ocr', 'One OCR language.', '2026-12-02', {}, previous, '2026-12-02');
  assert.equal(contentDate('ocr', 'Two OCR languages.', '2026-12-09', previous, {}, '2026-12-05'), '2026-12-09');
  assert.equal(contentDate('ocr', 'Two OCR languages.', '2026-12-02', previous, {}, '2026-12-06'), '2026-12-06');
});
test('review labels, release labels and Windows newlines are not content changes', () => {
  const before = 'PDFBrick 1.0.0\r\nReviewed <time datetime="2026-12-02">2 December 2026</time>';
  const after = 'PDFBrick 1.0.1\nReviewed <time datetime="2026-12-09">9 December 2026</time>';
  assert.equal(normalizeContent(before), normalizeContent(after));
});
const facts = { released_version: '1.0.0', release_status: 'stable release' };
const release = { tag_name: 'v1.0.0', draft: false, prerelease: false, published_at: '2026-12-02T23:59:09Z', assets: [{ name: 'PDFBrick-Setup.exe', state: 'uploaded', browser_download_url: 'https://github.com/adeeb111/PDFBrick/releases/download/v1.0.0/PDFBrick-Setup.exe' }, { name: 'PDFBrick-Setup.exe.sha256', state: 'uploaded' }] };
test('stable release facts require a published uploaded installer', () => {
  assert.deepEqual(releaseProblems(facts, release), []);
  assert.ok(releaseProblems(facts, { ...release, draft: true }).length);
  assert.ok(releaseProblems(facts, { ...release, assets: [] }).length);
  assert.ok(releaseProblems(facts, { ...release, assets: release.assets.slice(0, 1) }).length);
  assert.ok(releaseProblems(facts, { ...release, prerelease: true }).length);
  assert.ok(releaseProblems(facts, { ...release, tag_name: 'v1.1.0' }).length);
});
test('question/evidence CSV preserves quoted commas and Windows line endings', () => {
  assert.deepEqual(parseCsv('id,question\r\nPB01,"Merge, then save"\r\n'), [{ id: 'PB01', question: 'Merge, then save' }]);
  assert.throws(() => parseCsv('id,question\na,"unfinished'));
  assert.throws(() => parseCsv('id,question\na,b,c\n'));
});
test('lesson metadata and browser-independent text survive Windows line endings', () => {
  const source = readFileSync('content/how-it-works/merge.md', 'utf8');
  const lesson = parseToolLesson(source.replace(/\r?\n/g, '\r\n'), 'merge.md');
  assert.equal(lesson.id, 'merge');
  assert.ok(lesson.body.includes('## If it fails'));
  assert.ok(lesson.body.includes('### Nothing is redrawn'));
  assert.ok(lesson.body.includes('aria-label='));
  assert.throws(() => parseToolLesson(source.replace('tool: merge', 'tool: ../merge'), 'bad.md'));
  assert.throws(() => parseToolLesson(source.replace('## Read more', '## Missing section'), 'bad.md'));
  assert.throws(() => parseToolLesson(source.replace('checked_against: [', 'checked_against: [../'), 'bad.md'));
});
test('every authored lesson maps to a real tool and has source evidence', () => {
  const ids = new Set([...readFileSync('src/tools/registry.ts', 'utf8').matchAll(/t\(\{ id: '([^']+)'/g)].map(m => m[1]));
  const lessons = readToolLessons('content/how-it-works', ids);
  assert.equal(lessons.size, ids.size);
  assert.throws(() => readToolLessons('content/how-it-works', new Set()), /unknown tool/);
});
