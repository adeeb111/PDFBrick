# Synthetic 5G core capture: PFCP on N4 and the SBI (HTTP/2 + JSON) between an AMF and an SMF. Invented addresses
# (192.0.2.0/24, documentation range) and a test SUPI (MCC 001, MNC 01). Run: python3 make5g.py
import json
import struct

import hpack


def csum(b):
    if len(b) % 2: b += b'\0'
    s = sum(struct.unpack(f'!{len(b) // 2}H', b)); s = (s >> 16) + (s & 0xffff); s += s >> 16
    return (~s) & 0xffff
def ip(src, dst, proto, payload):
    a = bytes(map(int, src.split('.'))); z = bytes(map(int, dst.split('.')))
    h = struct.pack('!BBHHHBBH4s4s', 0x45, 0, 20 + len(payload), 1, 0, 64, proto, 0, a, z)
    return h[:10] + struct.pack('!H', csum(h)) + h[12:] + payload
def udp(sp, dp, p): return struct.pack('!HHHH', sp, dp, 8 + len(p), 0) + p
seqs = {}
def tcp(sp, dp, p, key):
    s = seqs.get(key, 1000); seqs[key] = s + len(p)
    return struct.pack('!HHIIBBHHH', sp, dp, s, 1, 0x50, 0x18, 65535, 0, 0) + p
def eth(p): return b'\x02\0\0\0\0\x02' + b'\x02\0\0\0\0\x01' + b'\x08\x00' + p

pkts = []
# --- PFCP (SMF 192.0.2.10 <-> UPF 192.0.2.20)
def ie(t, v): return struct.pack('!HH', t, len(v)) + v
def pfcp(mt, ies, seid=None, seq=1):
    body = (struct.pack('!Q', seid) if seid is not None else b'') + struct.pack('!I', seq << 8) + b''.join(ies)
    return struct.pack('!BBH', 0x21 if seid is not None else 0x20, mt, len(body)) + body
node = ie(60, b'\x00' + bytes([192, 0, 2, 10]))
fseid = ie(57, b'\x02' + struct.pack('!Q', 0x1122) + bytes([192, 0, 2, 10]))
pdr = ie(1, ie(56, b'\x00\x01')); far = ie(3, ie(108, b'\x00\x00\x00\x01'))
pkts.append(eth(ip('192.0.2.10', '192.0.2.20', 17, udp(8805, 8805, pfcp(5, [node, ie(96, b'\0\0\0\1')], seq=1)))))
pkts.append(eth(ip('192.0.2.20', '192.0.2.10', 17, udp(8805, 8805, pfcp(6, [ie(60, b'\x00' + bytes([192, 0, 2, 20])), ie(19, b'\x01')], seq=1)))))
pkts.append(eth(ip('192.0.2.10', '192.0.2.20', 17, udp(8805, 8805, pfcp(50, [node, fseid, pdr, pdr, far, far, ie(93, b'\x02' + bytes([10, 45, 0, 2]))], seid=0, seq=2)))))
pkts.append(eth(ip('192.0.2.20', '192.0.2.10', 17, udp(8805, 8805, pfcp(51, [node, ie(19, b'\x40'), fseid], seid=0x1122, seq=2)))))
# --- SBI: AMF 192.0.2.30:40000 -> SMF 192.0.2.40:7777
enc_c, enc_s = hpack.Encoder(), hpack.Encoder()
def frame(t, fl, sid, p): return struct.pack('!I', len(p))[1:] + bytes([t, fl]) + struct.pack('!I', sid) + p
def c2s(p): pkts.append(eth(ip('192.0.2.30', '192.0.2.40', 6, tcp(40000, 7777, p, 'c'))))
def s2c(p): pkts.append(eth(ip('192.0.2.40', '192.0.2.30', 6, tcp(7777, 40000, p, 's'))))
c2s(b'PRI * HTTP/2.0\r\n\r\nSM\r\n\r\n' + frame(4, 0, 0, b''))
s2c(frame(4, 0, 0, b''))
for sid, supi in [(1, 'imsi-001010000000001'), (3, 'imsi-001010000000002')]:
    hdr = enc_c.encode([(':method', 'POST'), (':scheme', 'http'), (':authority', '192.0.2.40:7777'), (':path', '/nsmf-pdusession/v1/sm-contexts'), ('content-type', 'application/json')], huffman=True)
    body = json.dumps({'supi': supi, 'pduSessionId': 1, 'dnn': 'internet', 'sNssai': {'sst': 1}, 'anType': '3GPP_ACCESS', 'ratType': 'NR'}).encode()
    c2s(frame(1, 4, sid, hdr) + frame(0, 1, sid, body))
    rh = enc_s.encode([(':status', '201'), ('content-type', 'application/json'), ('location', f'http://192.0.2.40:7777/nsmf-pdusession/v1/sm-contexts/{sid}')], huffman=True)
    s2c(frame(1, 4, sid, rh) + frame(0, 1, sid, json.dumps({'upCnxState': 'ACTIVATING'}).encode()))
err = enc_s.encode([(':status', '404'), ('content-type', 'application/problem+json')], huffman=True)
c2s(frame(1, 4, 5, enc_c.encode([(':method', 'GET'), (':scheme', 'http'), (':path', '/nudm-sdm/v2/imsi-001010000000009/am-data')], huffman=True)))
s2c(frame(1, 4, 5, err) + frame(0, 1, 5, json.dumps({'title': 'Not Found', 'status': 404, 'cause': 'USER_NOT_FOUND'}).encode()))

with open('core5g.pcap', 'wb') as f:
    f.write(struct.pack('<IHHiIII', 0xa1b2c3d4, 2, 4, 0, 0, 65535, 1))
    f.writelines(struct.pack('<IIII', 1764000000 + n, 0, len(p), len(p)) + p for n, p in enumerate(pkts))
print(len(pkts), 'packets')
