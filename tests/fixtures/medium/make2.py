# More synthetic test files: Photoshop, a camera RAW, SPSS, Stata and a MOBI book. Made-up content only.
# python3 make2.py  (needs Pillow, pandas and pyreadstat; the outputs are committed)
import io
import os
import struct
from pathlib import Path

HERE = os.path.dirname(os.path.abspath(__file__)); P = lambda n: os.path.join(HERE, n)

# Photoshop: 40 x 30 RGB, two layers named, the flattened picture in PackBits (one run per line per channel)
W, H = 40, 30
def packbits_row(v):          # a whole row of one value: runs of up to 128
    out = b''; left = W
    while left: n = min(128, left); out += bytes([(257 - n) & 0xFF, v]); left -= n
    return out
def layer(name):
    nm = name.encode('latin1'); pas = bytes([len(nm)]) + nm; pas += b'\0' * (-len(pas) % 4)
    extra = struct.pack('>I', 0) + struct.pack('>I', 0) + pas
    return struct.pack('>4i', 0, 0, 0, 0) + struct.pack('>H', 0) + b'8BIMnorm' + bytes([255, 0, 0, 0]) + struct.pack('>I', len(extra)) + extra
li = struct.pack('>h', 2) + layer('Background') + layer('Title text')
li += b'\0' * (len(li) & 1)
lm = struct.pack('>I', len(li)) + li
rows = [packbits_row(v) for v in (200, 60, 30) for _ in range(H)]
img = struct.pack('>H', 1) + b''.join(struct.pack('>H', len(r)) for r in rows) + b''.join(rows)
psd = b'8BPS' + struct.pack('>H', 1) + b'\0' * 6 + struct.pack('>HIIHH', 3, H, W, 8, 3) + struct.pack('>I', 0) + struct.pack('>I', 0) + struct.pack('>I', len(lm)) + lm + img
Path(P('poster.psd')).write_bytes(psd)

# camera RAW: a TIFF header with make and model, then a small preview JPEG further in, as cameras store it
import random

from PIL import Image

# random numbers only make the same made-up picture every time; nothing secret depends on them
random.seed(7)
im = Image.new('RGB', (160, 120)); im.putdata([(random.randrange(256), 120, 200) for _ in range(160 * 120)])  # nosec B311
j = io.BytesIO(); im.save(j, 'JPEG', quality=80); jpg = j.getvalue()
make, model = b'TestCam\0', b'Model X1\0'
ifd_at = 8; entries = [(0x010f, 2, len(make), None), (0x0110, 2, len(model), None)]
data_at = ifd_at + 2 + 12 * len(entries) + 4
blob = b''; ent = b''
for tag, typ, cnt, _ in entries:
    v = make if tag == 0x010f else model
    ent += struct.pack('<HHII', tag, typ, cnt, data_at + len(blob)); blob += v
tiff = b'II*\0' + struct.pack('<I', ifd_at) + struct.pack('<H', len(entries)) + ent + struct.pack('<I', 0) + blob
raw = tiff + b'\x00' * 3000 + jpg + b'\x11' * 5000     # sensor data stands in after it
Path(P('photo.nef')).write_bytes(raw)

# SPSS and Stata: four made-up survey answers with value labels and a date
import datetime

import pandas as pd
import pyreadstat

df = pd.DataFrame({'id': [1, 2, 3, 4], 'site': ['Ottawa', 'Dhaka', 'Toronto', 'Ottawa'], 'rating': [5, 3, 4, None],
                   'visited': [datetime.date(2026, 11, d) for d in (1, 2, 3, 4)]})
pyreadstat.write_sav(df, P('survey.sav'), column_labels=['Answer number', 'Where', 'Rating out of 5', 'Day visited'],
                     variable_value_labels={'rating': {1: 'Poor', 3: 'Fair', 5: 'Great'}}, row_compress=True)
pyreadstat.write_sav(df, P('survey.zsav'), column_labels=['Answer number', 'Where', 'Rating out of 5', 'Day visited'],
                     variable_value_labels={'rating': {1: 'Poor', 3: 'Fair', 5: 'Great'}}, compress=True)
pyreadstat.write_dta(df, P('survey.dta'), column_labels=['Answer number', 'Where', 'Rating out of 5', 'Day visited'], version=15)

# MOBI: one text record, PalmDOC-packed (literals only, which is valid packing), and a MOBI header with the title
text = b'<html><body><h1>Chapter one</h1><p>The router woke at dawn.</p><mbp:pagebreak/><h2>Chapter two</h2><p>It routed.</p></body></html>'
def literal_pack(t):
    out = b''
    for i in range(0, len(t), 8):
        chunk = t[i:i + 8]
        out += chunk if all(c < 0x80 and c not in range(1, 9) for c in chunk) else bytes([len(chunk)]) + chunk
    return out
rec1 = literal_pack(text)
title = b'A Small Book'
mobi_hdr = bytearray(0xE8)
mobi_hdr[0:4] = b'MOBI'; struct.pack_into('>I', mobi_hdr, 4, 0xE8); struct.pack_into('>I', mobi_hdr, 12, 65001)
struct.pack_into('>I', mobi_hdr, 0x54 - 16, 16 + 0xE8); struct.pack_into('>I', mobi_hdr, 0x58 - 16, len(title))
struct.pack_into('>H', mobi_hdr, 0xE2, 0)
rec0 = struct.pack('>HHIHHHH', 2, 0, len(text), 1, 4096, 0, 0) + bytes(mobi_hdr) + title + b'\0' * 4
n = 2; hdr_len = 78 + n * 8 + 2
offs = [hdr_len, hdr_len + len(rec0)]
pdb = b'A_Small_Book'.ljust(32, b'\0') + b'\0' * 28 + b'BOOKMOBI' + b'\0' * 8 + struct.pack('>H', n)
pdb += b''.join(struct.pack('>II', o, i) for i, o in enumerate(offs)) + b'\0\0' + rec0 + rec1
Path(P('book.mobi')).write_bytes(pdb)
print('made', [f for f in sorted(os.listdir(HERE)) if f.split('.')[-1] in ('psd', 'nef', 'sav', 'dta', 'mobi')])
