"""The contents of a Windows program without its signature: what a build made, whoever signed it afterwards.

Signing by hand changes only three things in the file: the checksum in its header, the header entry that says where the
signature is, and the signature added at the end. This writes the file with those three taken back, so the installer
on a release, signed by hand, can be shown to be the one the build made (.github/workflows/windows.yml):

    python scripts/unsigned.py PDFBrick-Setup.exe PDFBrick-Setup.contents
"""
import struct
import sys


def contents(b: bytes) -> bytes:
    b = bytearray(b)
    if b[:2] != b"MZ":
        raise ValueError("not a Windows program")
    pe = struct.unpack_from("<I", b, 0x3C)[0]
    if b[pe : pe + 4] != b"PE\0\0":
        raise ValueError("not a Windows program")
    opt = pe + 24
    magic = struct.unpack_from("<H", b, opt)[0]
    if magic not in (0x10B, 0x20B):
        raise ValueError("an unknown kind of Windows program")
    # the fifth entry of the data directories: where the signature is (a place in the file) and how long
    entry = opt + (96 if magic == 0x10B else 112) + 4 * 8
    at, size = struct.unpack_from("<II", b, entry)
    if at or size:
        # only a signature that is the very end of the file: anything after it, or before it and not the build's, shows
        if at + size != len(b):
            raise ValueError("there is something after the signature")
        del b[at:]
    struct.pack_into("<I", b, opt + 64, 0)
    struct.pack_into("<II", b, entry, 0, 0)
    # a signer fills the file up to a multiple of 8 with zeros before its signature: filled here too, signed or not
    b.extend(b"\0" * (-len(b) % 8))
    return bytes(b)


if __name__ == "__main__":
    with open(sys.argv[1], "rb") as f:
        made = contents(f.read())
    with open(sys.argv[2], "wb") as f:
        f.write(made)
