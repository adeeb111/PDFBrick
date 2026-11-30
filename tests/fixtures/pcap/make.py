# Synthetic captures (every address and value made up) and the expected header lines from topogram's capread.
import json
import struct
import sys
import types
from pathlib import Path

# topogram's src/py/65z_capread.py (private; only needed to remake expected.json). The developer passes that one file
# by hand; anything else is refused, so this never runs code from a path it was not meant for.
SRC = Path(sys.argv[1])
if SRC.name != '65z_capread.py' or "CAPREAD_SRC = r'''" not in SRC.read_text():
    sys.exit('Pass topogram\'s src/py/65z_capread.py')
code = SRC.read_text().split("CAPREAD_SRC = r'''",1)[1].split("'''\n_CAPREAD",1)[0]
CR = types.ModuleType('capread')
# the developer's own reader, checked by name above
exec(code, CR.__dict__)  # noqa: S102  # nosec B102

def mac(s): return bytes(int(x,16) for x in s.split(':'))
def ip4(s): return bytes(int(x) for x in s.split('.'))
def csum(h):
    s=sum(struct.unpack(f'>{len(h)//2}H',h))
    while s>>16: s=(s&0xffff)+(s>>16)
    return (~s)&0xffff
def ipv4(src,dst,proto,pl,ttl=64,frag=0,ident=1):
    h=struct.pack('>BBHHHBBH4s4s',0x45,0,20+len(pl),ident,frag,ttl,proto,0,ip4(src),ip4(dst))
    h=h[:10]+struct.pack('>H',csum(h))+h[12:]; return h+pl
def ipv6(src,dst,nh,pl):
    import ipaddress
    return struct.pack('>IHBB',0x60000000,len(pl),nh,64)+ipaddress.IPv6Address(src).packed+ipaddress.IPv6Address(dst).packed+pl
def eth(et,pl,vlan=None): 
    t=struct.pack('>HH',0x8100,vlan)+struct.pack('>H',et) if vlan is not None else struct.pack('>H',et)
    return mac('02:00:00:00:00:02')+mac('02:00:00:00:00:01')+t+pl
def tcp(sp,dp,fl,pl=b'',opts=b''):
    off=(20+len(opts))//4
    return struct.pack('>HHIIBBHHH',sp,dp,1000,2000,off<<4,fl,64240,0,0)+opts+pl
def udp(sp,dp,pl): return struct.pack('>HHHH',sp,dp,8+len(pl),0)+pl
F=[]
F.append(eth(0x0800,ipv4('10.0.0.1','10.0.0.2',6,tcp(51000,179,0x02,opts=b'\x02\x04\x05\xb4\x01\x03\x03\x07'))))
F.append(eth(0x0800,ipv4('10.0.0.2','10.0.0.1',6,tcp(179,51000,0x18,b'\xff'*16+struct.pack('>HB',19,4))),vlan=100))
F.append(eth(0x0800,ipv4('10.0.0.1','10.0.0.9',17,udp(49152,3784,bytes([0x20,0xc0,3,24])+struct.pack('>II',7,9)+b'\0'*12))))
F.append(eth(0x0800,ipv4('10.0.0.1','8.8.8.8',17,udp(53000,53,struct.pack('>HHHHHH',0x1234,0x0100,1,0,0,0)+b'\x00\x00\x01\x00\x01'))))
F.append(eth(0x0800,ipv4('10.0.0.5','10.0.0.1',1,struct.pack('>BBHHH',3,4,0,0,1400)+ipv4('10.0.0.1','10.0.0.9',6,tcp(51000,443,0x10))[:28])))
F.append(eth(0x0800,ipv4('10.0.0.1','10.0.0.2',1,struct.pack('>BBHHH',8,0,0,77,3)+b'abcdabcd')))
F.append(eth(0x0806,struct.pack('>HHBBH',1,0x0800,6,4,1)+mac('02:00:00:00:00:01')+ip4('10.0.0.1')+b'\0'*6+ip4('10.0.0.2')))
F.append(eth(0x86dd,ipv6('2001:db8::1','2001:db8::2',58,struct.pack('>BBHHH',128,0,0,5,1))))
F.append(eth(0x86dd,ipv6('fe80::1','ff02::1',58,struct.pack('>BBHI',136,0,0,0xe0000000)+bytes(16))))
mp=struct.pack('>I',(16001<<12)|(0<<9)|(0<<8)|255)+struct.pack('>I',(524289<<12)|(1<<8)|64)
F.append(eth(0x8847,mp+ipv4('192.168.1.1','192.168.2.2',17,udp(5000,5001,b'x'*4))))
F.append(eth(0x8847,struct.pack('>I',(300<<12)|(1<<8)|64)+b'\x00\x00\x00\x07'+b'z'*14))
gtp=struct.pack('>BBHI',0x30,255,0,0xabc)+ipv4('172.16.0.1','172.16.0.2',17,udp(1,2,b''))
F.append(eth(0x0800,ipv4('10.1.1.1','10.1.1.2',17,udp(2152,2152,gtp))))
vx=struct.pack('>II',0x08000000,5000<<8)+eth(0x0800,ipv4('192.0.2.1','192.0.2.2',1,struct.pack('>BBHHH',0,0,0,1,1)))
F.append(eth(0x0800,ipv4('10.2.2.1','10.2.2.2',17,udp(40000,4789,vx))))
F.append(eth(0x0800,ipv4('10.0.0.1','10.0.0.2',17,udp(1,2,b'x'*10),frag=0x2000|0,ident=9)))
F.append(eth(0x0800,ipv4('10.0.0.1','10.0.0.2',17,b'x'*20,frag=3,ident=9)))
F.append(eth(0x0800,ipv4('10.0.0.1','10.0.0.2',89,struct.pack('>BBH4s4sHH',2,1,44,ip4('1.1.1.1'),ip4('0.0.0.0'),0,0)+b'\0'*24)))  # nosec B104
F.append(eth(0x0800,ipv4('10.0.0.1','10.0.0.2',47,struct.pack('>HH',0x2000,0x0800)+struct.pack('>I',42)+ipv4('1.0.0.1','1.0.0.2',6,tcp(1,2,0x04)))))
F.append(eth(0x0800,ipv4('10.0.0.1','10.0.0.2',50,struct.pack('>II',0x1001,5)+b'e'*16)))
F.append(eth(0x0800,ipv4('10.0.0.1','10.0.0.2',132,struct.pack('>HHII',36412,36412,0,0)+struct.pack('>BBH',0,3,16)+b'd'*12)))
F.append(eth(0x88cc,struct.pack('>H',(1<<9)|7)+b'\x04'+mac('02:aa:bb:cc:dd:ee')+struct.pack('>H',(2<<9)|6)+b'\x051/1/1'+struct.pack('>H',(5<<9)|3)+b'PE1'+b'\0\0'))
F.append(mac('01:80:c2:00:00:00')+mac('02:00:00:00:00:01')+struct.pack('>H',38)+b'\x42\x42\x03'+b'\0'*35)
F.append(eth(0x0800,ipv4('10.0.0.1','10.0.0.2',6,b'\x00\x01')))
F.append(eth(0x0800,b'\x45\x00\x00'))
F.append(eth(0x86dd,ipv4('10.0.0.1','10.0.0.2',6,tcp(1,2,2))))
F.append(eth(0x8100,b''))
F.append(b'')
F.append(eth(0x0800,ipv4('10.0.0.1','10.0.0.2',17,udp(51000,51001,b'\x80\x00\x00\x01'))))
F.append(eth(0x88f7,bytes([0x00,0x02,0,44,24])+b'\0'*25+struct.pack('>H',77)+b'\0'*12))
def pcap(fr):
    out=struct.pack('<IHHiIII',0xa1b2c3d4,2,4,0,0,65535,1)
    for k,f in enumerate(fr): out+=struct.pack('<IIII',1790000000+k,500000,len(f),max(len(f),60))+f
    return out
def pad(b): return b+b'\0'*((4-len(b)%4)%4)
def blk(t,body): L=12+len(body); return struct.pack('<II',t,L)+body+struct.pack('<I',L)
def pcapng(fr):
    out=blk(0x0A0D0D0A,struct.pack('<IHHq',0x1A2B3C4D,1,0,-1))
    out+=blk(1,struct.pack('<HHI',1,0,0)+struct.pack('<HH',2,4)+b'eth0'+struct.pack('<HHI',0,0,0)[:4])
    for k,f in enumerate(fr):
        ts=(1790000000+k)*1000000+250
        out+=blk(6,struct.pack('<IIIII',0,ts>>32,ts&0xffffffff,len(f),len(f))+pad(f))
    return out
Path('./syn.pcap').write_bytes(pcap(F))
Path('./syn.pcapng').write_bytes(pcapng(F))
Path('./cut.pcap').write_bytes(pcap(F[:3])[:-7])
def expect(path):
    out=[]
    with open(path,'rb') as f:
        for r in CR.records(f):
            if isinstance(r,CR.Pkt):
                line,s,d,p=CR.headers(r.fr,r.link,r.meta.get('fcs') or 0); out.append({'t':r.t,'line':line,'src':s,'dst':d,'proto':p,'bad':r.meta.get('bad','')})
            elif r[0] in ('damaged','note'): out.append({'k':r[0],'why':r[1]})
    return out
Path('./expected.json').write_text(json.dumps({n:expect('./'+n) for n in ['syn.pcap','syn.pcapng','cut.pcap']},indent=0,ensure_ascii=False))
print(len(F))
