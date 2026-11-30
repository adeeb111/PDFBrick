# Synthetic 4G / 5G core frames (topogram's test builders; IMSI 001010000000001, documentation addresses) and what
# topogram's decoders say about each, for PDFBrick's parity test.
import json
import os
import struct
import sys
from pathlib import Path

sys.path.insert(0, '/home/claude/topogram'); os.environ.setdefault("TOPOGRAM_STRICT", "1"); os.environ.setdefault("TOPOGRAM_JSON", "1")
import topogram as T
from tests.test_pcap_4gcore_v22 import build_frames as b4
from tests.test_pcap_5gcore_v22 import build_frames as b5
from tests.test_pcap_5gcore_v22 import pcap

F = b4() + b5()
Path('core.pcap').write_bytes(pcap(F) if not isinstance(pcap(F), str) else Path(pcap(F)).read_bytes())
exp = []
for fr in F:
    info = T.decode_frame(fr, 1)
    facts = []
    st = info['stack']
    # find payloads the same way PDFBrick does
    ip = 14
    if fr[12:14] == b'\x81\x00': ip = 18
    ihl = (fr[ip] & 15) * 4; proto = fr[ip + 9]; tot = int.from_bytes(fr[ip+2:ip+4], 'big'); end = ip + tot; o = ip + ihl
    if proto == 132:
        sp, dp = struct.unpack('>HH', fr[o:o+4]); j = o + 12
        while j + 4 <= end:
            ct, cl = fr[j], int.from_bytes(fr[j+2:j+4], 'big')
            if ct == 0 and cl > 16:
                ppid = int.from_bytes(fr[j+12:j+16], 'big'); data = fr[j+16:min(end, j+cl)]
                try:
                    if ppid == 18 or 36412 in (sp, dp):
                        d = T.s1ap_decode(data); facts += [d['name'], d['pdu']] + ([d['cause']] if d.get('cause') else []) + [T.nas_summary(T.eps_decode(n)) for n in d['nas']]
                        facts += [f"MME-UE-S1AP-ID {d['mme']}"] if 'mme' in d else []
                    elif ppid == 60 or 38412 in (sp, dp):
                        d = T.ngap_decode(data); facts += [d['name'], d['pdu']] + ([d['cause']] if d.get('cause') else []) + [T.nas_summary(T.nas5gs_decode(n)) for n in d['nas']]
                        facts += [f"AMF-UE-NGAP-ID {d['amf']}"] if 'amf' in d else []
                    elif ppid == 46 or 3868 in (sp, dp):
                        d = T.diameter_decode(data); facts += [d['name'], d['app_name']] + [f'{k} {v}' for k, v in d['avps'].items() if k in ('Origin-Host', 'User-Name', 'authentication vector')]
                except (KeyError, ValueError, IndexError, struct.error):
                    facts.append('ERROR')
            if cl < 4: break
            j += (cl + 3) & ~3
    elif proto == 17:
        sp, dp = struct.unpack('>HH', fr[o:o+4])
        if 2123 in (sp, dp):
            try:
                for d in T.gtpv2_decode(fr[o+8:end]):
                    facts += [d['name'], f"seq {d['seq']}"] + ([d['cause']] if d.get('cause') else []) + (['IMSI ' + d['imsi']] if d.get('imsi') else []) + (['APN ' + d['apn']] if d.get('apn') else [])
            except (KeyError, ValueError, IndexError, struct.error):
                facts.append('ERROR')   # a message the decoder cannot read is marked, as above
    elif proto == 6:
        sp, dp = struct.unpack('>HH', fr[o:o+4]); off = (fr[o+12] >> 4) * 4
        if 3868 in (sp, dp) and T.diameter_ok(fr[o+off:end]):
            d = T.diameter_decode(fr[o+off:end]); facts += [d['name'], d['app_name']] + [f'{k} {v}' for k, v in d['avps'].items() if k in ('Origin-Host', 'User-Name', 'authentication vector')]
    exp.append(facts)
Path('core-expected.json').write_text(json.dumps(exp, indent=0))
print(len(F)); [print(i, e) for i, e in enumerate(exp)]
