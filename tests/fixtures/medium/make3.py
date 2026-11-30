# Synthetic fixtures for HAR, GraphML, GEXF, OPML, GEDCOM, CBZ and CAMT.053. No real data: invented names, example.com
# hosts, a documentation IBAN.
import json
import struct
import zipfile
import zlib
from pathlib import Path


def png(w, h, rgb):
    raw = b''.join(b'\x00' + bytes(rgb) * w for _ in range(h))
    chunk = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(raw)) + chunk(b'IEND', b'')

entries = []
t = [('GET', 'https://www.example.com/', 200, 'text/html', 14200, {'blocked': 2, 'dns': 18, 'connect': 22, 'ssl': 31, 'send': 0.4, 'wait': 120, 'receive': 9}),
     ('GET', 'https://cdn.example.com/app.js?v=3&token=secret', 200, 'application/javascript', 88000, {'blocked': 1, 'dns': 11, 'connect': 15, 'ssl': 20, 'send': 0.2, 'wait': 40, 'receive': 35}),
     ('GET', 'https://cdn.example.com/logo.png', 304, 'image/png', 0, {'blocked': 5, 'dns': -1, 'connect': -1, 'ssl': -1, 'send': 0.1, 'wait': 22, 'receive': 0.5}),
     ('POST', 'https://api.example.com/login', 401, 'application/json', 120, {'blocked': 1, 'dns': 9, 'connect': 12, 'ssl': 18, 'send': 1, 'wait': 210, 'receive': 2}),
     ('GET', 'https://api.example.com/items', 503, 'application/json', 60, {'blocked': 1, 'dns': -1, 'connect': -1, 'ssl': -1, 'send': 0.3, 'wait': 900, 'receive': 1})]
start = [0, 160, 170, 400, 620]
for (m, u, st, mime, size, tm), s in zip(t, start):
    entries.append({'startedDateTime': f'2026-11-20T10:00:00.{s:03d}Z', 'time': sum(v for v in tm.values() if v > 0),
        'request': {'method': m, 'url': u, 'headers': [{'name': 'Cookie', 'value': 'session=secret'}], **({'postData': {'text': 'user=a&pass=b'}} if m == 'POST' else {})},
        'response': {'status': st, 'httpVersion': 'HTTP/2', 'headers': [], 'content': {'size': size, 'mimeType': mime + '; charset=utf-8', 'text': 'x'}, 'bodySize': size},
        'timings': tm, 'serverIPAddress': '192.0.2.10'})
Path('session.har').write_text(json.dumps({'log': {'version': '1.2', 'creator': {'name': 'Firefox', 'version': '133'}, 'pages': [{'title': 'Example shop'}], 'entries': entries}}, indent=1))

Path('ring.graphml').write_text('''<?xml version="1.0" encoding="UTF-8"?>
<graphml xmlns="http://graphml.graphdrawing.org/xmlns">
  <key id="d0" for="node" attr.name="label" attr.type="string"/>
  <key id="d1" for="node" attr.name="group" attr.type="string"/>
  <key id="e0" for="edge" attr.name="label" attr.type="string"/>
  <graph id="G" edgedefault="undirected">
    <node id="r1"><data key="d0">PE-1 Kanata</data><data key="d1">core</data></node>
    <node id="r2"><data key="d0">PE-2 Nepean</data><data key="d1">core</data></node>
    <node id="r3"><data key="d0">P-1</data><data key="d1">transit</data></node>
    <node id="r4"><data key="d0">CE &amp; lab</data><data key="d1">edge</data></node>
    <edge source="r1" target="r3"><data key="e0">10G</data></edge>
    <edge source="r3" target="r2"><data key="e0">10G</data></edge>
    <edge source="r2" target="r1"><data key="e0">1G backup</data></edge>
    <edge source="r4" target="r1"/>
  </graph>
</graphml>''')

Path('flows.gexf').write_text('''<?xml version="1.0" encoding="UTF-8"?>
<gexf xmlns="http://gexf.net/1.3" xmlns:viz="http://gexf.net/1.3/viz" version="1.3">
  <graph defaultedgetype="directed">
    <nodes>
      <node id="a" label="Client"><viz:position x="0" y="0"/></node>
      <node id="b" label="Proxy"><viz:position x="100" y="0"/></node>
      <node id="c" label="Server"><viz:position x="200" y="50"/></node>
    </nodes>
    <edges><edge source="a" target="b" label="HTTPS"/><edge source="b" target="c" label="HTTP"/></edges>
  </graph>
</gexf>''')

Path('plan.opml').write_text('''<?xml version="1.0"?>
<opml version="2.0"><head><title>Lab rebuild plan</title></head><body>
  <outline text="Week 1"><outline text="Rack the routers" _note="Two per shelf"/><outline text="Cable the ring"/></outline>
  <outline text="Week 2"><outline text="Load configs"><outline text="Check BGP"/></outline></outline>
  <outline text="Reading" ><outline text="Example feed" xmlUrl="https://feeds.example.com/rss"/></outline>
</body></opml>''')

Path('family.ged').write_text('''0 HEAD
1 SOUR Synthetic
1 GEDC
2 VERS 5.5.1
1 CHAR UTF-8
0 @I1@ INDI
1 NAME Karim /Rahman/
1 SEX M
1 BIRT
2 DATE 1950
2 PLAC Dhaka
1 FAMS @F1@
0 @I2@ INDI
1 NAME Nasreen /Rahman/
1 SEX F
1 BIRT
2 DATE 1954
1 DEAT
2 DATE 2020
1 FAMS @F1@
0 @I3@ INDI
1 NAME Sami /Rahman/
1 SEX M
1 BIRT
2 DATE 1980
1 FAMC @F1@
1 FAMS @F2@
0 @I4@ INDI
1 NAME Lina /Hossain/
1 SEX F
1 FAMS @F2@
0 @I5@ INDI
1 NAME Mira /Rahman/
1 SEX F
1 BIRT
2 DATE 2010
2 PLAC Ottawa
1 FAMC @F2@
0 @F1@ FAM
1 HUSB @I1@
1 WIFE @I2@
1 CHIL @I3@
1 MARR
2 DATE 1976
0 @F2@ FAM
1 HUSB @I3@
1 WIFE @I4@
1 CHIL @I5@
0 TRLR
''')

with zipfile.ZipFile('strip.cbz', 'w', zipfile.ZIP_DEFLATED) as z:
    z.writestr('ComicInfo.xml', '<?xml version="1.0"?><ComicInfo><Title>Router Tales</Title></ComicInfo>')
    for i, c in [(10, (200, 60, 60)), (2, (60, 160, 90)), (1, (40, 90, 200))]:
        z.writestr(f'pages/page{i}.png', png(60, 90, c))
    z.writestr('readme.txt', 'hello')
    z.writestr('__MACOSX/pages/._page1.png', b'junk')

Path('statement.camt').write_text('''<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.02">
 <BkToCstmrStmt><GrpHdr><MsgId>SYN-1</MsgId></GrpHdr>
  <Stmt><Id>S1</Id>
   <Acct><Id><IBAN>DE89 3704 0044 0532 0130 00</IBAN></Id><Ccy>EUR</Ccy></Acct>
   <Bal><Tp><CdOrPrtry><Cd>OPBD</Cd></CdOrPrtry></Tp><Amt Ccy="EUR">1000.00</Amt><CdtDbtInd>CRDT</CdtDbtInd><Dt><Dt>2026-11-01</Dt></Dt></Bal>
   <Bal><Tp><CdOrPrtry><Cd>CLBD</Cd></CdOrPrtry></Tp><Amt Ccy="EUR">2734.55</Amt><CdtDbtInd>CRDT</CdtDbtInd><Dt><Dt>2026-11-30</Dt></Dt></Bal>
   <Ntry><Amt Ccy="EUR">2500.00</Amt><CdtDbtInd>CRDT</CdtDbtInd><Sts>BOOK</Sts><BookgDt><Dt>2026-11-02</Dt></BookgDt><ValDt><Dt>2026-11-02</Dt></ValDt><AcctSvcrRef>R1</AcctSvcrRef>
    <NtryDtls><TxDtls><RltdPties><Dbtr><Nm>Example Payroll Ltd</Nm></Dbtr></RltdPties><RmtInf><Ustrd>Salary November</Ustrd></RmtInf></TxDtls></NtryDtls></Ntry>
   <Ntry><Amt Ccy="EUR">750.45</Amt><CdtDbtInd>DBIT</CdtDbtInd><Sts><Cd>BOOK</Cd></Sts><BookgDt><Dt>2026-11-03</Dt></BookgDt><ValDt><Dt>2026-11-03</Dt></ValDt><AcctSvcrRef>R2</AcctSvcrRef>
    <NtryDtls><TxDtls><RltdPties><Cdtr><Nm>Example Rentals</Nm></Cdtr></RltdPties><RmtInf><Ustrd>Rent &amp; parking</Ustrd></RmtInf></TxDtls></NtryDtls></Ntry>
   <Ntry><Amt Ccy="EUR">15.00</Amt><CdtDbtInd>DBIT</CdtDbtInd><Sts>BOOK</Sts><BookgDt><Dt>2026-11-04</Dt></BookgDt><AddtlNtryInf>Card fee</AddtlNtryInf></Ntry>
   <Ntry><Amt Ccy="EUR">99.99</Amt><CdtDbtInd>DBIT</CdtDbtInd><Sts>PDNG</Sts><BookgDt><Dt>2026-11-30</Dt></BookgDt><AddtlNtryInf>Pending order</AddtlNtryInf></Ntry>
  </Stmt>
 </BkToCstmrStmt>
</Document>''')
