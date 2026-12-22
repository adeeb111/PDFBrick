/* The sender's name ends where the address starts: a PDF's text comes without its line ends (1.3). */
import { it, expect } from 'vitest';
import { factsOf } from '../src/library/sort';
it.each([
  ['Northwind Supplies Ltd. 12 Harbour Road Example Town Invoice 0412', 'Northwind Supplies Ltd.'],
  ['Northwind Pvt Ltd Example Town', 'Northwind Pvt Ltd'],
  ['Blue Heron Dental 45 Queen Street', 'Blue Heron Dental'],
  ['Blue Heron Dental Clinic 45 Queen Street', 'Blue Heron Dental Clinic'],
  ['From: Maple Print Inc 7B Mill Lane', 'Maple Print Inc'],
  ['Studio 54\nInvoice 12', 'Studio 54'],
  ['From: Forever 21 Inc. Toronto', 'Forever 21 Inc.'],
  ['From: Pier 1 Imports Toronto', 'Pier 1 Imports Toronto'],
  ['From: Pier 1 Imports 12 Mill Lane', 'Pier 1 Imports'],
  ['From: Durand Papiers 12 rue de la Paix', 'Durand Papiers'],
  ['From: Acme Supplies 1200 Broadhurst', 'Acme Supplies'],
  ['3M Example Invoice 12', undefined],
  ['Acme Supplies\n12 Harbour Road', 'Acme Supplies'],
] as [string, string | undefined][])('%s', (text, who) => { expect(factsOf(text).party).toBe(who); });
