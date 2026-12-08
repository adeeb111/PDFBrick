# Writes src/viz/geo-world.json, geo-detail.json (countries in more detail, for the regional maps), geo-canada.json and
# geo-us.json, geo-india.json, geo-bangladesh.json and geo-china.json from Natural Earth (public domain, naturalearthdata.com): ne_110m_admin_0_countries.geojson,
# ne_50m_admin_0_countries.geojson, ne_50m_admin_1_states_provinces.geojson and ne_10m_admin_1_states_provinces.geojson
# (github.com/nvkelso/natural-earth-vector).
# Each shape: k = its code (ISO 3166 alpha-2 for a country, postal code for a province), a3 = alpha-3, n = names
# [en, fr, es, ar, bn, zh], p = rings as flat [lon, lat, lon, lat, ...] in tenths (world) or hundredths (Canada) of a degree.
# Run: python3 scripts/geo.py <folder with the two .geojson files>
import json, sys, math
src = sys.argv[1]

def dp(pts, tol):
    if len(pts) < 4: return pts
    keep = [False] * len(pts); keep[0] = keep[-1] = True; stack = [(0, len(pts) - 1)]
    while stack:
        a, b = stack.pop(); (x1, y1), (x2, y2) = pts[a], pts[b]; best, at = 0, -1
        for i in range(a + 1, b):
            x, y = pts[i]; dx, dy = x2 - x1, y2 - y1
            d = abs(dy * x - dx * y + x2 * y1 - y2 * x1) / (math.hypot(dx, dy) or 1) if (dx or dy) else math.hypot(x - x1, y - y1)
            if d > best: best, at = d, i
        if best > tol: keep[at] = True; stack += [(a, at), (at, b)]
    return [p for p, k in zip(pts, keep) if k]

def area(r): return abs(sum(r[i][0] * r[i - 1][1] - r[i - 1][0] * r[i][1] for i in range(len(r)))) / 2

def rings(geom, tol, scale, least):
    polys = geom['coordinates'] if geom['type'] == 'MultiPolygon' else [geom['coordinates']]
    out = []
    for poly in polys:
        r = poly[0]
        if area(r) < least: continue
        r = dp(r, tol)
        if len(r) < 4: continue
        flat = []
        for x, y in r: flat += [round(x * scale), round(y * scale)]
        out.append(flat)
    return out

w = json.load(open(f'{src}/ne_110m_admin_0_countries.geojson'))
world = []
for f in w['features']:
    p = f['properties']
    a2 = p['ISO_A2_EH'] if p['ISO_A2_EH'] != '-99' else p['ISO_A2']
    a3 = p['ISO_A3_EH'] if p['ISO_A3_EH'] != '-99' else p['ADM0_A3']
    rs = rings(f['geometry'], 0.0, 10, 0)
    if rs: world.append({'k': a2 if a2 != '-99' else a3, 'a3': a3, 'n': [p['NAME_EN'] or p['NAME'], p['NAME_FR'], p['NAME_ES'], p['NAME_AR'], p['NAME_BN'], p['NAME_ZH']], 'p': rs})
w = json.load(open(f'{src}/ne_50m_admin_0_countries.geojson'))
detail = []
for f in w['features']:
    p = f['properties']
    a2 = p['ISO_A2_EH'] if p['ISO_A2_EH'] != '-99' else p['ISO_A2']
    a3 = p['ISO_A3_EH'] if p['ISO_A3_EH'] != '-99' else p['ADM0_A3']
    rs = rings(f['geometry'], 0.06, 10, 0.02)
    if rs: detail.append({'k': a2 if a2 != '-99' else a3, 'a3': a3, 'n': [p['NAME_EN'] or p['NAME'], p['NAME_FR'], p['NAME_ES'], p['NAME_AR'], p['NAME_BN'], p['NAME_ZH']], 'p': rs})
c = json.load(open(f'{src}/ne_50m_admin_1_states_provinces.geojson'))
c10 = json.load(open(f'{src}/ne_10m_admin_1_states_provinces.geojson'))
POSTAL = {'Gujarat': 'GJ'}
def admin1(code, tol, least, feats=None, iso=False):
    out = []
    for f in (feats or c)['features']:
        p = f['properties']
        if p['adm0_a3'] != code: continue
        if iso and '~' in p['iso_3166_2']: continue
        if iso: p = {**p, 'postal': p['iso_3166_2'].split('-')[-1]}
        out.append({'k': p.get('postal') or POSTAL.get(p['name'], p['iso_3166_2'].split('-')[-1]), 'a3': p['iso_3166_2'], 'n': [p['name'], p.get('name_fr') or p['name'], p.get('name_es') or p['name'], p.get('name_ar') or p['name'], p.get('name_bn') or p['name'], p.get('name_zh') or p['name']], 'p': rings(f['geometry'], tol, 100, least) or rings(f['geometry'], tol / 4, 100, 0)})
    return out
canada, us = admin1('CAN', 0.08, 0.4), admin1('USA', 0.04, 0.02)
india, bangladesh, china = admin1('IND', 0.03, 0.005, c10), admin1('BGD', 0.008, 0.0005, c10), admin1('CHN', 0.05, 0.02, c10, True)
for name, data in (('world', world), ('detail', detail), ('canada', canada), ('us', us), ('india', india), ('bangladesh', bangladesh), ('china', china)):
    s = json.dumps({'source': 'Natural Earth (public domain)', 'shapes': data}, ensure_ascii=False, separators=(',', ':'))
    open(f'src/viz/geo-{name}.json', 'w').write(s)
    print(name, len(data), len(s))
