# Makes p3-turned.heic, ten-bit.heic and p3.avif beside it: four fields of colour in Display P3 (red, green, blue, grey),
# drawn here, no photo of anything. pip install pillow pillow-heif numpy; python make.py .
import struct, numpy as np, pillow_heif, io, sys
from PIL import Image
def s15(x): return struct.pack('>i', round(x*65536))
def xyz(*v): return b'XYZ \0\0\0\0'+b''.join(map(s15,v))
para=b'para\0\0\0\0'+struct.pack('>HH',3,0)+b''.join(map(s15,(2.4,1/1.055,0.055/1.055,1/12.92,0.04045)))
tags=[(b'rXYZ',xyz(.51512,.2412,-.00105)),(b'gXYZ',xyz(.29198,.69225,.04189)),(b'bXYZ',xyz(.1571,.06657,.78407)),(b'wtpt',xyz(.96419,1,.82489)),(b'rTRC',para),(b'gTRC',para),(b'bTRC',para),(b'desc',b'mluc'+bytes(4)+struct.pack('>IIHHII',1,12,0x656e,0x5553,4,28)+'P3'.encode('utf-16-be')),(b'cprt',b'mluc'+bytes(4)+struct.pack('>IIHHII',1,12,0x656e,0x5553,6,28)+'CC0'.encode('utf-16-be')+b'\0\0')]
off=128+4+12*len(tags); tab=struct.pack('>I',len(tags)); body=b''
for n,d in tags: tab+=n+struct.pack('>II',off+len(body),len(d)); body+=d+bytes(-len(d)%4)
size=off+len(body)
icc=struct.pack('>I4sI4s4s4s',size,b'\0\0\0\0',0x04000000,b'mntr',b'RGB ',b'XYZ ')+struct.pack('>6H',2026,1,1,0,0,0)+b'acsp'+bytes(28)+s15(.9642)+s15(1)+s15(.8249)+bytes(48); icc=icc[:128]+tab+body; assert len(icc)==size
a=np.zeros((48,64,3),'uint8'); a[:24,:32]=(200,60,40); a[:24,32:]=(40,180,60); a[24:,:32]=(50,70,200); a[24:,32:]=(128,128,128)
o=sys.argv[1]
im=Image.fromarray(a); ex=Image.Exif(); ex[0x112]=6
pillow_heif.register_heif_opener()
im.save(o+'/p3-turned.heic',quality=90,icc_profile=icc,exif=ex.tobytes(),chroma=444)
hf=pillow_heif.from_bytes(mode='RGB;16',size=(64,48),data=(a.astype('uint16')*257).tobytes()); hf.save(o+'/ten-bit.heic',quality=90,chroma=444)
im.save(o+'/p3.avif',quality=95,icc_profile=icc,subsampling='4:4:4')
