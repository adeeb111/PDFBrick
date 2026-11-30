# Synthetic test files for the medium formats. No real people, patients or mail: every name and value is made up.
# python3 make.py  (needs pyarrow and pydicom; the outputs are committed, so the tests do not)
import datetime
import json
import os
import struct
from pathlib import Path

HERE = os.path.dirname(os.path.abspath(__file__))
P = lambda n: os.path.join(HERE, n)

# 3D: a unit cube as ASCII STL and as binary STL, a tetrahedron as OBJ, the cube as glTF binary
cube = [((0,0,0),(1,0,0),(1,1,0)),((0,0,0),(1,1,0),(0,1,0)),((0,0,1),(1,1,1),(1,0,1)),((0,0,1),(0,1,1),(1,1,1)),
        ((0,0,0),(1,0,1),(1,0,0)),((0,0,0),(0,0,1),(1,0,1)),((0,1,0),(1,1,0),(1,1,1)),((0,1,0),(1,1,1),(0,1,1)),
        ((0,0,0),(0,1,0),(0,1,1)),((0,0,0),(0,1,1),(0,0,1)),((1,0,0),(1,0,1),(1,1,1)),((1,0,0),(1,1,1),(1,1,0))]
with open(P('cube.stl'), 'w') as f:
    f.write('solid cube\n')
    f.writelines(' facet normal 0 0 0\n  outer loop\n' + ''.join(f'   vertex {a} {b} {c}\n' for a, b, c in t) + '  endloop\n endfacet\n' for t in cube)
    f.write('endsolid cube\n')
with open(P('cube-bin.stl'), 'wb') as f:
    f.write(b'binary cube'.ljust(80, b' ') + struct.pack('<I', len(cube)))
    f.writelines(struct.pack('<3f', 0, 0, 0) + b''.join(struct.pack('<3f', *v) for v in t) + b'\0\0' for t in cube)
with open(P('tetra.obj'), 'w') as f:
    f.write('# a tetrahedron\nv 0 0 0\nv 1 0 0\nv 0 1 0\nv 0 0 1\nvn 0 0 1\nf 1//1 3//1 2//1\nf 1 2 4\nf 1 4 3\nf 2 3 4\n')
pos = sorted({v for t in cube for v in t}); idx = [pos.index(v) for t in cube for v in t]
bp = b''.join(struct.pack('<3f', *v) for v in pos); bi = b''.join(struct.pack('<H', i) for i in idx)
bi += b'\0' * (-len(bi) % 4); binb = bp + bi
gl = {"asset": {"version": "2.0"}, "scene": 0, "scenes": [{"nodes": [0]}], "nodes": [{"mesh": 0}],
      "meshes": [{"primitives": [{"attributes": {"POSITION": 0}, "indices": 1}]}],
      "buffers": [{"byteLength": len(binb)}],
      "bufferViews": [{"buffer": 0, "byteOffset": 0, "byteLength": len(bp)}, {"buffer": 0, "byteOffset": len(bp), "byteLength": len(idx) * 2}],
      "accessors": [{"bufferView": 0, "componentType": 5126, "count": len(pos), "type": "VEC3", "min": [0,0,0], "max": [1,1,1]},
                    {"bufferView": 1, "componentType": 5123, "count": len(idx), "type": "SCALAR"}]}
js = json.dumps(gl).encode(); js += b' ' * (-len(js) % 4)
with open(P('cube.glb'), 'wb') as f:
    f.write(struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(binb)))
    f.write(struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(binb), 0x004E4942) + binb)

# DXF: a floor plan with lines, a polyline, a circle, an arc and two texts
def g(code, v): return f'{code}\n{v}\n'
d = g(0,'SECTION') + g(2,'ENTITIES')
d += g(0,'LINE') + g(8,'WALLS') + g(10,0) + g(20,0) + g(11,4000) + g(21,0)
d += g(0,'LWPOLYLINE') + g(8,'WALLS') + g(90,4) + g(70,1) + ''.join(g(10,x) + g(20,y) for x, y in [(0,0),(4000,0),(4000,3000),(0,3000)])
d += g(0,'CIRCLE') + g(8,'FIXTURES') + g(10,2000) + g(20,1500) + g(40,300)
d += g(0,'ARC') + g(8,'DOORS') + g(10,0) + g(20,1000) + g(40,800) + g(50,0) + g(51,90)
d += g(0,'TEXT') + g(8,'TEXT') + g(10,1500) + g(20,2500) + g(40,200) + g(1,'Meeting room')
d += g(0,'MTEXT') + g(8,'TEXT') + g(10,200) + g(20,200) + g(40,150) + g(1,'Scale 1:50\\PDrawn by A. Planner')
d += g(0,'ENDSEC') + g(0,'EOF')
Path(P('plan.dxf')).write_text(d)

# Jupyter: markdown, code with text and table outputs, and a tiny picture
png = bytes.fromhex('89504e470d0a1a0a0000000d4948445200000001000000010806000000'+'1f15c4890000000d49444154789c63f8cfc0f01f0005000201'+'a5b3a1a50000000049454e44ae426082')
import base64

nb = {"nbformat": 4, "nbformat_minor": 5, "metadata": {"kernelspec": {"language": "python", "name": "python3"}}, "cells": [
  {"cell_type": "markdown", "metadata": {}, "source": ["# Link latency\n", "Round-trip times from the **test lab**."]},
  {"cell_type": "code", "metadata": {}, "execution_count": 1, "source": ["rtt = [12.1, 11.8, 13.4]\n", "print(sum(rtt) / len(rtt))"],
   "outputs": [{"output_type": "stream", "name": "stdout", "text": ["12.433333333333332\n"]}]},
  {"cell_type": "code", "metadata": {}, "execution_count": 2, "source": "plot(rtt)",
   "outputs": [{"output_type": "display_data", "metadata": {}, "data": {"image/png": base64.b64encode(png).decode(), "text/plain": ["<Figure>"]}}]},
  {"cell_type": "code", "metadata": {}, "execution_count": 3, "source": "1/0",
   "outputs": [{"output_type": "error", "ename": "ZeroDivisionError", "evalue": "division by zero", "traceback": ["\u001b[0;31mZeroDivisionError\u001b[0m: division by zero"]}]}]}
Path(P('latency.ipynb')).write_text(json.dumps(nb, indent=1))

# Parquet: 3 columns of made-up router readings, snappy-compressed, and the same gzip-compressed
import pyarrow as pa
import pyarrow.parquet as pq

t = pa.table({"router": ["PE1", "PE2", "P1", "SAR-A"], "cpu": [12.5, 40.0, 7.25, 55.5], "up": [True, True, False, True],
              "seen": [datetime.date(2026, 11, d) for d in (1, 2, 3, 4)]})
pq.write_table(t, P('routers.parquet'), compression='snappy')
pq.write_table(t, P('routers-gzip.parquet'), compression='gzip')

# Mail: one message with HTML and an attachment, and a two-message mbox
eml = """From: Alex Example <alex@example.com>
To: Sam Sample <sam@example.org>
Subject: =?UTF-8?Q?Lab_r=C3=A9sum=C3=A9_and_plan?=
Date: Mon, 2 Nov 2026 09:30:00 -0500
MIME-Version: 1.0
Content-Type: multipart/mixed; boundary="b1"

--b1
Content-Type: multipart/alternative; boundary="b2"

--b2
Content-Type: text/plain; charset=utf-8

Hi Sam, the plan is attached.
--b2
Content-Type: text/html; charset=utf-8

<p>Hi Sam, the <b>plan</b> is attached.</p><script>alert(1)</script>
--b2--
--b1
Content-Type: text/plain; name="plan.txt"
Content-Disposition: attachment; filename="plan.txt"
Content-Transfer-Encoding: base64

U3RlcCAxOiB0ZXN0Lg==
--b1--
"""
Path(P('note.eml')).write_text(eml, newline='\r\n')
mbox = """From alex@example.com Mon Nov  2 09:30:00 2026
From: Alex Example <alex@example.com>
To: Sam Sample <sam@example.org>
Subject: First
Date: Mon, 2 Nov 2026 09:30:00 -0500

Body one.
>From the archive, this line starts with From.

From sam@example.org Tue Nov  3 10:00:00 2026
From: Sam Sample <sam@example.org>
To: Alex Example <alex@example.com>
Subject: Re: First
Date: Tue, 3 Nov 2026 10:00:00 -0500
Content-Type: text/plain; charset=utf-8
Content-Transfer-Encoding: quoted-printable

Body two, caf=C3=A9.
"""
Path(P('inbox.mbox')).write_text(mbox)

# DICOM: a 64 x 48 16-bit gradient with a made-up patient (the tests check those fields can be left out)
import numpy as np
from pydicom.dataset import Dataset, FileMetaDataset
from pydicom.uid import (
    ExplicitVRLittleEndian,
    SecondaryCaptureImageStorage,
    generate_uid,
)

meta = FileMetaDataset(); meta.MediaStorageSOPClassUID = SecondaryCaptureImageStorage; meta.MediaStorageSOPInstanceUID = generate_uid(); meta.TransferSyntaxUID = ExplicitVRLittleEndian
ds = Dataset(); ds.file_meta = meta; ds.is_little_endian = True; ds.is_implicit_VR = False
ds.PatientName = "Test^Synthetic"; ds.PatientID = "SYN-0001"; ds.PatientBirthDate = "19700101"; ds.Modality = "OT"; ds.StudyDescription = "Synthetic gradient"
ds.SOPClassUID = SecondaryCaptureImageStorage; ds.SOPInstanceUID = meta.MediaStorageSOPInstanceUID
ds.Rows, ds.Columns = 48, 64; ds.SamplesPerPixel = 1; ds.PhotometricInterpretation = "MONOCHROME2"; ds.BitsAllocated = 16; ds.BitsStored = 12; ds.HighBit = 11; ds.PixelRepresentation = 0
ds.WindowCenter = 2048; ds.WindowWidth = 4096; ds.RescaleIntercept = 0; ds.RescaleSlope = 1
arr = (np.add.outer(np.arange(48) * 40, np.arange(64) * 30)).astype(np.uint16); ds.PixelData = arr.tobytes()
ds.save_as(P('gradient.dcm'), enforce_file_format=True)
print('made', sorted(os.listdir(HERE)))
