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
  ['From: Studio 54 Ltd', 'Studio 54 Ltd'],
  ['Phase 2 Electrical Ltd 9 Oak Avenue', 'Phase 2 Electrical Ltd'],
  ['Level 3 Communications LLC', 'Level 3 Communications LLC'],
  /* (a number, or Ltd, inside a name does not end it) */
  ['Century 21 Realty\nInvoice 12', 'Century 21 Realty'],
  ['Century 21 Realty 45 Queen Street', 'Century 21 Realty'],
  ['From: Formula 1 Autocentres\nInvoice 4', 'Formula 1 Autocentres'],
  ['Smith Ltd & Sons\nInvoice 4', 'Smith Ltd & Sons'],
  ['From: Forever 21 Inc. Toronto', 'Forever 21 Inc.'],
  ['From: Pier 1 Imports Toronto', 'Pier 1 Imports Toronto'],
  ['From: Pier 1 Imports 12 Mill Lane', 'Pier 1 Imports'],
  ['From: Durand Papiers 12 rue de la Paix', 'Durand Papiers'],
  ['From: Acme Supplies 1200 Broadhurst', 'Acme Supplies'],
  ['3M Example Invoice 12', undefined],
  ['Acme Supplies\n12 Harbour Road', 'Acme Supplies'],
  /* (a number that is the name's own) */
  ['From: Phase 2 Electrical Ltd.\nTotal $5', 'Phase 2 Electrical Ltd.'],
  ['Pier 1 Imports\nReceipt', 'Pier 1 Imports'],
  ['Route 66 Diner 12 King Street Example Town', 'Route 66 Diner'],
  ['Level 3 Example LLC 9 Hill Road', 'Level 3 Example LLC'],
  ['Studio 54 Ltd 12 Queen Street', 'Studio 54 Ltd'],
  ['Motel 6 Ottawa\nReceipt', 'Motel 6 Ottawa'],
  ['From: Forever 21 Inc. 7 Mill Road', 'Forever 21 Inc.'],
  ['Boulangerie Exemple 12, rue Principale', 'Boulangerie Exemple'],
] as [string, string | undefined][])('%s', (text, who) => { expect(factsOf(text).party).toBe(who); });
