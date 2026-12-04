// The authored/generated lesson Markdown is shared with the app; no second copy of its wording.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

export function parseToolLesson(source, name) {
  const text = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const match = text.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!match) throw new Error(`${name}: missing lesson front matter`);
  const field = key => match[1].match(new RegExp(`^${key}: (.+)$`, 'm'))?.[1]?.trim();
  const id = field('tool'), title = field('title'), question = field('question');
  const code = field('checked_against')?.match(/^\[([^\]]+)\]$/)?.[1].split(',').map(s => s.trim());
  if (!id || !/^[a-z0-9-]+$/.test(id) || !title || !question || !code?.length) throw new Error(`${name}: incomplete lesson metadata`);
  for (const path of code) if (!/^src\/[a-zA-Z0-9_./-]+$/.test(path) || path.split('/').includes('..')) throw new Error(`${name}: invalid source path`);
  const body = match[2].trim();
  if (!body.startsWith(`## ${question}\n`)) throw new Error(`${name}: lesson question differs from metadata`);
  for (const heading of ['While it runs', 'If it fails', 'Read more']) if (!body.includes(`\n## ${heading}\n`)) throw new Error(`${name}: missing ${heading}`);
  return { id, title, question, code, body };
}

export function readToolLessons(directory, knownIds) {
  const lessons = new Map();
  if (!existsSync(directory)) return lessons;
  for (const name of readdirSync(directory).filter(n => n.endsWith('.md')).sort()) {
    const lesson = parseToolLesson(readFileSync(join(directory, name), 'utf8'), name);
    if (!knownIds.has(lesson.id)) throw new Error(`${name}: unknown tool ${lesson.id}`);
    if (lessons.has(lesson.id)) throw new Error(`${name}: duplicate lesson ${lesson.id}`);
    for (const path of lesson.code) if (!existsSync(path)) throw new Error(`${name}: missing source ${path}`);
    lessons.set(lesson.id, lesson);
  }
  return lessons;
}
