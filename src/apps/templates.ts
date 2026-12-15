/* App Builder's templates: ready apps to start from, in the chosen language. Each is a plain App (runtime.d.ts). */
import { t } from '../i18n/i18n';
import type { App, Block } from './runtime.js';

let n = 0;
const id = () => `b${Date.now().toString(36)}${(n++).toString(36)}`;
const app = (name: string, title: string, blocks: Omit<Block, 'id'>[]): App => ({ id: `A${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, name, title, currency: '$', blocks: blocks.map(b => ({ id: id(), ...b }) as Block) });
const buttons: Omit<Block, 'id'> = { kind: 'buttons', actions: ['copy', 'print', 'reset'] };

export interface Template { id: string; name: () => string; hint: () => string; icon: string; make: () => App }
export const TEMPLATES: Template[] = [
  { id: 'quote', name: () => t('Quotation'), hint: () => t('Items, quantity and price; discount and tax; a total to copy or print'), icon: '<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 12h6M10 16h6"/>', make: () => app(t('Quotation'), t('Quotation'), [
    { kind: 'textin', name: 'customer', label: t('Customer') },
    { kind: 'date', name: 'date', label: t('Date') },
    { kind: 'items', name: 'items', label: t('Items'), cols: [{ name: 'item', label: t('Item'), kind: 'text' }, { name: 'qty', label: t('Qty'), kind: 'number' }, { name: 'price', label: t('Price'), kind: 'number' }, { name: 'total', label: t('Total'), kind: 'formula', formula: '=qty*price', fmt: 'money' }], rows: [{ item: t('Item'), qty: '1', price: '100' }] },
    { kind: 'slider', name: 'discount', label: t('Discount (%)'), value: 0, min: 0, max: 50, step: 1 },
    { kind: 'number', name: 'taxrate', label: t('Tax (%)'), value: 13 },
    { kind: 'formula', name: 'subtotal', label: t('Subtotal'), formula: '=SUM(items.total)*(1-discount/100)', fmt: 'money', show: true },
    { kind: 'formula', name: 'tax', label: t('Tax'), formula: '=ROUND(subtotal*taxrate/100, 2)', fmt: 'money', show: true },
    { kind: 'result', name: 'total', label: t('Total'), formula: '=subtotal+tax', fmt: 'money', big: true },
    buttons,
  ]) },
  { id: 'loan', name: () => t('Loan payment'), hint: () => t('Monthly payment, total interest and what it all costs'), icon: '<path d="M3 10 12 4l9 6M5 10v9h14v-9M9 19v-5h6v5"/>', make: () => app(t('Loan payment'), t('Loan payment'), [
    { kind: 'number', name: 'amount', label: t('Amount borrowed'), value: 25000, fmt: 'money' },
    { kind: 'slider', name: 'rate', label: t('Interest rate (% a year)'), value: 6, min: 0, max: 20, step: 0.1 },
    { kind: 'slider', name: 'years', label: t('Years'), value: 5, min: 1, max: 30, step: 1 },
    { kind: 'result', name: 'monthly', label: t('Each month'), formula: '=-PMT(rate/100/12, years*12, amount)', fmt: 'money', big: true },
    { kind: 'result', name: 'interest', label: t('Interest in all'), formula: '=monthly*years*12-amount', fmt: 'money', of: '=monthly*years*12' },
    { kind: 'chart', label: t('What you pay'), type: 'pie', parts: [{ label: t('Amount borrowed'), formula: '=amount' }, { label: t('Interest'), formula: '=interest' }], fmt: 'money' },
    buttons,
  ]) },
  { id: 'split', name: () => t('Split a bill'), hint: () => t('A bill, a tip and the number of people: what each pays'), icon: '<circle cx="8" cy="9" r="3"/><circle cx="16" cy="9" r="3"/><path d="M3 20c0-3 2-5 5-5s5 2 5 5M11 20c0-3 2-5 5-5s5 2 5 5"/>', make: () => app(t('Split a bill'), t('Split a bill'), [
    { kind: 'number', name: 'bill', label: t('Bill'), value: 120, fmt: 'money' },
    { kind: 'choice', name: 'tip', label: t('Tip'), value: '15', options: [{ label: '0%', value: '0' }, { label: '10%', value: '10' }, { label: '15%', value: '15' }, { label: '18%', value: '18' }, { label: '20%', value: '20' }] },
    { kind: 'slider', name: 'people', label: t('People'), value: 4, min: 1, max: 20, step: 1, fmt: 'int' },
    { kind: 'result', name: 'each', label: t('Each person pays'), formula: '=ROUNDUP(bill*(1+tip/100)/people, 2)', fmt: 'money', big: true },
    { kind: 'result', name: 'all', label: t('Total with tip'), formula: '=bill*(1+tip/100)', fmt: 'money' },
    buttons,
  ]) },
  { id: 'unit', name: () => t('Unit price'), hint: () => t('Which pack is cheaper for what you get'), icon: '<path d="M4 7h16l-2 13H6z"/><path d="M9 7V5a3 3 0 0 1 6 0v2"/>', make: () => app(t('Unit price'), t('Which is cheaper?'), [
    { kind: 'items', name: 'packs', label: t('Packs'), cols: [{ name: 'pack', label: t('Pack'), kind: 'text' }, { name: 'price', label: t('Price'), kind: 'number' }, { name: 'size', label: t('Size'), kind: 'number' }, { name: 'unit', label: t('Price per unit'), kind: 'formula', formula: '=price/size', fmt: 'money' }], rows: [{ pack: 'A', price: '4.99', size: '500' }, { pack: 'B', price: '8.49', size: '1000' }] },
    { kind: 'result', label: t('Cheapest per unit'), formula: '=MIN(packs.unit)', fmt: 'money', big: true },
    { kind: 'chart', label: t('Price per unit'), type: 'bar', items: 'packs', labelCol: 'pack', valueCol: 'unit', fmt: 'money' },
  ]) },
  { id: 'savings', name: () => t('Savings goal'), hint: () => t('How much to put away each month to reach a goal'), icon: '<path d="M4 12a8 8 0 1 0 16 0 8 8 0 0 0-16 0z"/><path d="M12 8v4l3 2"/>', make: () => app(t('Savings goal'), t('Savings goal'), [
    { kind: 'number', name: 'goal', label: t('Goal'), value: 10000, fmt: 'money' },
    { kind: 'number', name: 'saved', label: t('Saved already'), value: 2000, fmt: 'money' },
    { kind: 'slider', name: 'months', label: t('Months'), value: 24, min: 1, max: 120, step: 1, fmt: 'int' },
    { kind: 'slider', name: 'rate', label: t('Interest (% a year)'), value: 3, min: 0, max: 10, step: 0.1 },
    { kind: 'result', name: 'monthly', label: t('Put away each month'), formula: '=MAX(0, -PMT(rate/100/12, months, -saved, goal))', fmt: 'money', big: true },
    { kind: 'result', label: t('Saved so far'), formula: '=saved', fmt: 'money', of: '=goal' },
    buttons,
  ]) },
  { id: 'price', name: () => t('Price with tax and discount'), hint: () => t('A price after a discount and tax, and what is saved'), icon: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.5"/>', make: () => app(t('Price with tax and discount'), t('Final price'), [
    { kind: 'number', name: 'price', label: t('Price'), value: 80, fmt: 'money' },
    { kind: 'slider', name: 'discount', label: t('Discount (%)'), value: 20, min: 0, max: 90, step: 1 },
    { kind: 'number', name: 'taxrate', label: t('Tax (%)'), value: 13 },
    { kind: 'result', name: 'final', label: t('You pay'), formula: '=ROUND(price*(1-discount/100)*(1+taxrate/100), 2)', fmt: 'money', big: true },
    { kind: 'result', label: t('You save'), formula: '=price*discount/100', fmt: 'money', of: '=price' },
    buttons,
  ]) },
];
export const blank = (): App => app(t('New app'), t('New app'), [{ kind: 'number', name: 'a', label: 'A', value: 1 }, { kind: 'number', name: 'b', label: 'B', value: 2 }, { kind: 'result', name: 'total', label: t('Total'), formula: '=a+b', big: true }]);
export const newBlockId = id;
