// Which icons the Device menu offers, by the packs the view has on (Adeeb 2026-11-29: "a normal office worker
// shouldn't see this stuff, a coder will see different"). Everyone gets the everyday set; the Network pack adds
// transport, TDM, radio and timing, cabinets and operations; the Developer pack adds software pieces. "Show all icons"
// in the menu lists everything, and a drawing always shows the icons it already has, whatever the view.
import { GLYPH } from './glyphs';
import type { Prefs } from '../ui/settings';
import { t } from '../i18n/i18n';

// software pieces for the Developer pack: line icons on the same 24 x 24 grid
Object.assign(GLYPH, {
  container: 'M3 7.5l9-4 9 4v9l-9 4-9-4zM3 7.5l9 4 9-4M12 11.5v9',
  api: 'M8 4C6 4 5 5 5 7v2.5c0 1.4-.8 2.5-2 2.5 1.2 0 2 1.1 2 2.5V17c0 2 1 3 3 3M16 4c2 0 3 1 3 3v2.5c0 1.4.8 2.5 2 2.5-1.2 0-2 1.1-2 2.5V17c0 2-1 3-3 3',
  queue: 'M3 7h18v10H3zM8 7v10M13 7v10M18 7v10',
  webapp: 'M3 5h18v14H3zM3 9h18M6 7h.01M8.5 7h.01',
  codefile: 'M5 3h10l4 4v14H5zM15 3v4h4M10.5 11.5 8 14l2.5 2.5M13.5 11.5 16 14l-2.5 2.5',
  repo: 'M6 3.5a2 2 0 1 0 0 4a2 2 0 1 0 0-4zM6 16.5a2 2 0 1 0 0 4a2 2 0 1 0 0-4zM18 6.5a2 2 0 1 0 0 4a2 2 0 1 0 0-4zM6 7.5v9M18 10.5c0 4-5 3.5-11.5 6.5',
  lambda: 'M7 4h3l8 16M12.6 10.5 7 20',
  cli: 'M3 5h18v14H3zM7 10l3 2-3 2M12.5 15h5',
  cache: 'M13 3 6 13h5l-1 8 7-10h-5z',
  printer: 'M7 8V3h10v5M7 17H3V8h18v9h-4M7 13h10v8H7zM17.5 10.5h.01',
  scanner: 'M3 13h18v6H3zM4 13 19 7M6.5 16h.01M10 16h6',
});

type Group = [string, [string, string][]];
// the sets are made when the menu is shown, so their names are in the chosen language
const EVERYDAY = (): Group[] => [
  [t('Everyday'), [['pc', t('PC')], ['laptop', t('Laptop')], ['printer', t('Printer')], ['scanner', t('Scanner')], ['phone', t('Mobile')], ['server', t('Server')], ['database', t('Database')], ['cloud', t('Cloud')], ['internet', t('Internet')], ['wifi', t('Wi-Fi')], ['users', t('People')], ['camera', t('Camera')]]],
  [t('Places'), [['building', t('Office')], ['house', t('House')], ['factory', t('Factory')]]],
  [t('People and transport'), [['person', t('Person')], ['car', t('Car')], ['truck', t('Truck')], ['bus', t('Bus')], ['train', t('Train')], ['ship', t('Ship')], ['plane', t('Plane')], ['drone', t('Drone')], ['ambulance', t('Ambulance')]]],
  [t('Markers'), [['warn', t('Warning')], ['ok', t('OK / done')], ['lock', t('Lock')], ['shield', t('Security')], ['key', t('Key')]]],
  [t('Weather'), [['storm', t('Storm')], ['rain', t('Rain')], ['snow', t('Snow / ice')], ['sun', t('Heat / sun')], ['temp', t('Temperature')], ['humidity', t('Humidity')]]],
  [t('Flow'), [['arrow', t('Arrow')], ['arrow2', t('Two-way arrow')], ['loop', t('Loop / return')], ['split', t('Split')], ['merge', t('Merge')], ['contra', t('Opposite directions')], ['stop', t('Stop / blocked')]]],
];
const NETWORK = (): Group[] => [
  [t('Network and transport'), [['switch', t('Switch')], ['firewall', t('Firewall')], ['rack', t('Rack / DC')], ['loadbal', t('Load balancer')], ['olt', t('OLT')], ['ont', t('ONT')], ['splitter', t('PON splitter')], ['patch', t('Patch panel')], ['dwdm', t('DWDM / mux')], ['sfp', t('SFP / optic')], ['cpe', t('CPE / home router')]]],
  [t('TDM and utility'), [['pbx', t('PBX')], ['chanbank', t('Channel bank')], ['rtu', t('RTU / IED')], ['relay', t('Protection relay')], ['adm', t('SDH / SONET ADM')], ['dacs', t('DACS / cross-connect')]]],
  [t('Radio and timing'), [['tower', t('Tower / eNB / gNB')], ['receiver', t('Receiver')], ['gnss', t('GNSS / satellite dish')], ['gnssant', t('GNSS antenna')], ['ptpclock', t('PTP clock / GM')], ['sat', t('Satellite')], ['iot', t('Sensor / IoT')]]],
  [t('Sites, power and cabinets'), [['cabinet', t('Cabinet')], ['roadside', t('Roadside cabinet')], ['pole', t('Pole')], ['power', t('Substation / power')], ['turbine', t('Wind turbine')], ['ups', t('UPS / battery')]]],
  [t('Operations'), [['nms', t('NMS / monitoring')], ['nsp', t('SDN controller')], ['cut', t('Fibre cut')], ['sniff', t('Capture / sniffer')], ['bug', t('Bug / defect')], ['packet', t('Packet')]]],
];
const DEVELOPER = (): Group[] => [
  [t('Software'), [['api', t('API')], ['container', t('Container')], ['queue', t('Queue / topic')], ['database', t('Database')], ['webapp', t('Web app')], ['lambda', t('Function')], ['cache', t('Cache')], ['repo', t('Git repo')], ['codefile', t('Code file')], ['cli', t('Terminal / CLI')], ['rack', t('Rack / DC')], ['bug', t('Bug')], ['nms', t('Monitoring')]]],
];
// what the network view calls the everyday icons
const NET_NAMES = (): Record<string, string> => ({ wifi: t('Wireless'), users: t('Users'), person: t('Field engineer'), lock: t('VPN / lock'), key: t('Auth / key'), ok: t('OK / verified') });

/** The groups the Device menu shows: the packs' own first (that is the work this view is for), then the everyday set. */
export function deviceGroups(p: Pick<Prefs, 'packNetwork' | 'packDev'>, all = false): Group[] {
  const net = all || p.packNetwork === 'on', dev = all || p.packDev === 'on';
  const seen = new Set<string>(), out: Group[] = [];
  const add = (g: Group[]) => { for (const [name, list] of g) { const l = list.filter(([id]) => !seen.has(id)); l.forEach(([id]) => seen.add(id)); if (l.length) out.push([name, l]); } };
  if (net) add(NETWORK());
  if (dev) add(DEVELOPER());
  // names follow the view's own packs, also when every icon is shown
  const names = NET_NAMES();
  add(p.packNetwork === 'on' ? EVERYDAY().map(([g, l]) => [g, l.map(([id, n]) => [id, names[id] ?? n])] as Group) : EVERYDAY());
  return out;
}
/** A device's name as the picker shows it in this view (Wireless and Field engineer in the network view, Wi-Fi and
 *  Person elsewhere), so a placed item is labelled with the name that was picked. */
export const deviceName = (id: string, p: Pick<Prefs, 'packNetwork' | 'packDev'>) => deviceGroups(p, true).flatMap(g => g[1]).find(d => d[0] === id)?.[1] ?? id;
/** Whether "this view" shows fewer icons than all of them (if not, the picker needs no switch). */
export const viewHasFewer = (p: Pick<Prefs, 'packNetwork' | 'packDev'>) => deviceGroups(p).reduce((n, g) => n + g[1].length, 0) < deviceGroups(p, true).reduce((n, g) => n + g[1].length, 0);
