// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import { readHar, harRows, readGraph, readOpml, readGedcom, gedcomRows, readCamt } from '../src/formats/cheap';
import { harWaterfall, graphClip, treeClip } from '../src/formats/cheap-draw';
import { readCbz } from '../src/formats/cbz';
import { parseXml } from '../src/formats/xmlite';
import { formatOf, looksLike } from '../src/formats/registry';

const T = (p: string) => fs.readFileSync(`tests/fixtures/medium/${p}`, 'utf8');
const B = (p: string) => new Uint8Array(fs.readFileSync(`tests/fixtures/medium/${p}`));

describe('Cheap formats', () => {
  it('recognises each fixture by its contents', () => {
    for (const f of ['session.har', 'ring.graphml', 'flows.gexf', 'plan.opml', 'family.ged', 'strip.cbz', 'statement.camt']) expect(looksLike(formatOf(f)!, B(f)), f).toBe(true);
  });
  it('reads a HAR log without its secrets', () => {
    const h = readHar(T('session.har'));
    expect(h.entries).toHaveLength(5);
    expect(h.entries[1]).toMatchObject({ host: 'cdn.example.com', path: '/app.js?…', status: 200, start: 160, dns: 11, tls: 20 });
    expect(h.entries[2].dns).toBe(0);
    expect(JSON.stringify(h)).not.toMatch(/secret|pass=/);
    expect(h.dropped.join(' ')).toMatch(/headers.*cookies/);
    expect(harRows(h)[0]).toContain('Wait (TTFB)');
    const c = harWaterfall('x', h);
    expect(c.page.boxes.length).toBeGreaterThan(20);
    expect(c.page.texts.some(t => t.text.startsWith('503'))).toBe(true);
  });
  it('reads GraphML and GEXF and lays them out', () => {
    const g = readGraph(T('ring.graphml'));
    expect(g.nodes.map(n => n.label)).toEqual(['PE-1 Ottawa', 'PE-2 Nepean', 'P-1', 'CE & lab']);
    expect(g.edges).toHaveLength(4); expect(g.directed).toBe(false); expect(g.nodes[0].group).toBe('core');
    const d = graphClip('ring', g);
    expect(d.laid).toBe('spring'); expect(d.clip.page.links).toHaveLength(4);
    const xs = d.clip.page.boxes.map(b => `${Math.round(b.x)},${Math.round(b.y)}`); expect(new Set(xs).size).toBe(4);
    const x = readGraph(T('flows.gexf'));
    expect(x).toMatchObject({ kind: 'GEXF', directed: true }); expect(graphClip('f', x).laid).toBe('file');
  });
  it('reads OPML outlines with nesting and notes', () => {
    const o = readOpml(T('plan.opml'));
    expect(o.title).toBe('Lab rebuild plan'); expect(o.count).toBe(8);
    expect(o.items[0].kids[0]).toMatchObject({ text: 'Rack the routers', note: 'Two per shelf' });
    expect(o.items[2].kids[0].url).toBe('https://feeds.example.com/rss');
  });
  it('reads a GEDCOM family into people, families and a tree', () => {
    const g = readGedcom(T('family.ged'));
    expect(g.people).toHaveLength(5); expect(g.families).toHaveLength(2);
    const { people, families } = gedcomRows(g);
    expect(people.find(r => r[1] === 'Sami Rahman')).toEqual(['I3', 'Sami Rahman', 'M', '1980', '', '', 'Karim Rahman', 'Nasreen Rahman', 'Lina Hossain', '']);
    expect(families[1]).toEqual(['F1', 'Karim Rahman', 'Nasreen Rahman', '1976', 'Sami Rahman']);
    const t = treeClip('tree', g);
    const y = (n: string) => t.clip.page.boxes.find(b => b.text.startsWith(n))!.y;
    expect(y('Karim')).toBe(y('Nasreen')); expect(y('Sami')).toBe(y('Lina')); expect(y('Mira')).toBeGreaterThan(y('Sami')); expect(y('Sami')).toBeGreaterThan(y('Karim'));
  });
  it('reads booked CAMT.053 entries, leaves pending ones out, and shows the account by its last four', () => {
    const c = readCamt(T('statement.camt'));
    expect(c.rows.slice(1).map(r => r[2])).toEqual(['2500.00', '-750.45', '-15.00']);
    expect(c.rows[2][1]).toBe('Rent & parking'); expect(c.rows[2][4]).toBe('Example Rentals');
    expect(c).toMatchObject({ currency: 'EUR', account: '…3000', opening: 1000, closing: 2734.55, booked: 3, pending: 1 });
    expect(JSON.stringify(c)).not.toMatch(/DE89/);
  });
  it('reads CBZ pages in natural order and skips the rest', () => {
    const c = readCbz(B('strip.cbz'));
    expect(c.title).toBe('Router Tales');
    expect(c.pages.map(p => p.name)).toEqual(['pages/page1.png', 'pages/page2.png', 'pages/page10.png']);
    expect(c.skipped).toEqual(['readme.txt']);
  });
  it('never expands declared entities', () => {
    expect(() => parseXml('<?xml version="1.0"?><!DOCTYPE x [<!ENTITY a "aaaa">]><x>&a;</x>')).toThrow(/DOCTYPE/);
    expect(parseXml('<a b="&lt;&#65;&#x42;">&amp;&bogus;</a>').kids[0]).toMatchObject({ attrs: { b: '<AB' }, text: '&&bogus;' });
  });
});

describe('Review fixes', () => {
  it('reads > inside quoted attributes and skips a plain DOCTYPE', () => {
    const o = readOpml('<?xml version="1.0"?><!DOCTYPE opml><opml><head><title>T</title></head><body><outline text="if a > b then c"/></body></opml>');
    expect(o.items[0].text).toBe('if a > b then c');
  });
});
