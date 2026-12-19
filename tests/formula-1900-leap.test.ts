// Excel's day 60 is 29 February 1900, a day the calendar never had: every date function agrees with Excel on it and
// on the days around it.
import { it, expect } from 'vitest';
import { Calc } from '../src/office/formula';

const z = (f: string, cells: Record<string, string> = {}) => {
  const all: Record<string, string> = { ...cells, Z1: f };
  const v = new Calc({ raw: (_s, r, c) => all[`${String.fromCharCode(65 + c)}${r + 1}`] ?? '', sheets: () => ['Sheet1'] }).value('Sheet1', 0, 25);
  return typeof v === 'object' && v ? String(v) : v;
};

it('DATEVALUE and a typed date read 29 February 1900 as day 60, as Excel does', () => {
  expect(z('=DATEVALUE("1900-02-28")')).toBe(59);
  expect(z('=DATEVALUE("1900-02-29")')).toBe(60);
  expect(z('=DATEVALUE("1900-03-01")')).toBe(61);
  expect(z('=DATEVALUE("1900-01-01")')).toBe(1);
  expect(z('=A1+0', { A1: '1900-02-29' })).toBe(60);
  expect(z('=DATEVALUE("1901-02-29")')).toBe('#VALUE!');
});

it('DATE and EDATE land on day 60 where Excel does, and EOMONTH stops at 28 February (measured in Excel 16)', () => {
  expect(z('=DATE(1900,2,29)')).toBe(60);
  expect(z('=DATE(1900,3,0)')).toBe(60);
  expect(z('=DATE(1900,3,1)')).toBe(61);
  expect(z('=EOMONTH(DATE(1900,2,1),0)')).toBe(59);
  expect(z('=EOMONTH("1900-02-10",0)')).toBe(59);
  expect(z('=EOMONTH(DATE(1900,1,15),1)')).toBe(59);
  expect(z('=EOMONTH(60,0)')).toBe(59);
  expect(z('=EOMONTH(60,1)')).toBe(91);
  expect(z('=EOMONTH(60,-1)')).toBe(31);
  expect(z('=EOMONTH(DATE(1900,1,1),0)')).toBe(31);
  expect(z('=EDATE(DATE(1900,1,29),1)')).toBe(60);
  expect(z('=EDATE(DATE(1900,1,31),1)')).toBe(60);
  expect(z('=EDATE(60,1)')).toBe(89);
  expect(z('=EDATE(60,-1)')).toBe(29);
  expect(z('=EDATE(DATE(1900,3,29),-1)')).toBe(60);
  expect(z('=DAY(60)')).toBe(29);
  expect(z('=MONTH(60)')).toBe(2);
  expect(z('=DAY(EOMONTH("1900-02-10",0))')).toBe(28);
  expect(z('=EDATE("2024-01-31",1)')).toBe(45351);
  expect(z('=EOMONTH(45000.7,0)')).toBe(45016);
  expect(z('=EDATE(DATE(9999,12,1),1)')).toBe('#NUM!');
  expect(z('=EOMONTH("soon",0)')).toBe('#VALUE!');
});

it('DAYS, WORKDAY and NETWORKDAYS count day 60 as a day, as Excel does', () => {
  expect(z('=DAYS(61,59)')).toBe(2);
  expect(z('=DAYS("2024-03-01","2024-02-01")')).toBe(29);
  expect(z('=WORKDAY(58,3)')).toBe(61);
  expect(z('=WORKDAY(61,-2)')).toBe(59);
  expect(z('=NETWORKDAYS(58,62)')).toBe(5);
  expect(z('=NETWORKDAYS.INTL(58,62)')).toBe(5);
  expect(z('=WORKDAY.INTL(58,3)')).toBe(61);
});

it('WORKDAY and NETWORKDAYS keep their weekends and holidays (2024-01-01 is a Monday)', () => {
  expect(z('=NETWORKDAYS(DATE(2024,1,1),DATE(2024,1,31))')).toBe(23);
  expect(z('=NETWORKDAYS(DATE(2024,1,31),DATE(2024,1,1))')).toBe(-23);
  expect(z('=NETWORKDAYS(DATE(2024,1,1),DATE(2024,1,31),DATE(2024,1,15))')).toBe(22);
  expect(z('=NETWORKDAYS(DATE(2024,1,1),DATE(2024,1,31),A1:A3)', { A1: '2024-01-15', A2: '2024-01-15', A3: '2024-01-13' })).toBe(22);
  expect(z('=NETWORKDAYS.INTL(DATE(2024,1,1),DATE(2024,1,31),"0000011")')).toBe(23);
  expect(z('=NETWORKDAYS.INTL(DATE(2024,1,1),DATE(2024,1,31),7)')).toBe(23);
  expect(z('=NETWORKDAYS.INTL(DATE(2024,1,1),DATE(2024,1,31),11)')).toBe(27);
  expect(z('=WORKDAY(DATE(2024,1,5),1)')).toBe(45299);
  expect(z('=WORKDAY(DATE(2024,1,8),-1)')).toBe(45296);
  expect(z('=WORKDAY(DATE(2024,1,5),0)')).toBe(45296);
  expect(z('=WORKDAY(DATE(2024,1,5),1,DATE(2024,1,8))')).toBe(45300);
  expect(z('=WORKDAY.INTL(DATE(2024,1,5),1,"1111111")')).toBe('#VALUE!');
  expect(z('=WORKDAY.INTL(DATE(2024,1,5),1,99)')).toBe('#NUM!');
  expect(z('=WORKDAY(DATE(2024,1,5),1,"soon")')).toBe('#VALUE!');
});
