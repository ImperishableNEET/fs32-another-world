"""Mount a user's DOS bank files or Interplay's playable preview for private use."""
import argparse
import struct
import zlib
import zipfile
from pathlib import Path
from build import HERE, HEADER, build_firmware, build


def expand(packed, size):
    if len(packed) == size:
        return packed
    if len(packed) < 12 or len(packed) % 4:
        raise ValueError('Invalid ByteKiller block')
    words = iter(reversed([n[0] for n in struct.iter_unpack('>I', packed)]))
    if next(words) != size:
        raise ValueError('ByteKiller size mismatch')
    crc = next(words)
    stream = next(words)
    crc ^= stream

    def bits(length):
        nonlocal stream, crc
        value = 0
        for _ in range(length):
            bit = stream & 1
            stream >>= 1
            if stream == 0:
                refill = next(words)
                crc ^= refill
                bit = refill & 1
                stream = (refill >> 1) | 0x80000000
            value = value * 2 + bit
        return value

    dest = bytearray(size)
    pos = size
    while pos:
        if bits(1):
            tag = bits(2)
            if tag == 3:
                length, distance = bits(8) + 9, 0
            else:
                length = (3, 4, None)[tag]
                if length is None:
                    length = 1 + bits(8)
                distance = bits((9, 10, 12)[tag])
                if distance == 0:
                    raise ValueError('Zero match distance')
        elif bits(1):
            length, distance = 2, bits(8)
            if distance == 0:
                raise ValueError('Zero match distance')
        else:
            length, distance = bits(3) + 1, 0
        for _ in range(min(pos, length)):
            pos -= 1
            if distance and pos + distance >= size:
                raise ValueError('ByteKiller back-reference outside output')
            dest[pos] = dest[pos + distance] if distance else bits(8)
    if crc:
        raise ValueError('ByteKiller checksum mismatch')
    return bytes(dest)


def load_dos(path):
    if path.is_dir():
        files = {p.name.lower(): p.read_bytes() for p in path.iterdir()
                 if p.is_file() and (p.name.lower() in ('memlist.bin','license.txt','readme')
                 or p.name.lower().startswith(('bank','demo')) and len(p.name)==6)}
    else:
        with zipfile.ZipFile(path) as archive:
            files = {Path(info.filename).name.lower(): archive.read(info) for info in archive.infolist()
                     if Path(info.filename).name.lower() in ('memlist.bin','license.txt','readme') or
                     Path(info.filename).name.lower().startswith(('bank','demo')) and len(Path(info.filename).name)==6}
    mem = files['memlist.bin']
    output = {}
    for pos in range(0,len(mem),20):
        if mem[pos]==255:
            break
        kind,bank,offset,packed,size = struct.unpack_from('>xB5xBIII',mem,pos)
        source = files.get('bank%02x'%bank,files.get('demo%02x'%bank))
        if source is None or not size:
            continue
        block=source[offset:offset+packed]
        if len(block)!=packed or size>65535:
            raise ValueError('Invalid DOS resource %d'%(pos//20))
        output[f'{kind}-{pos//20}']=expand(block,size)
    else:
        raise ValueError('Missing DOS resource directory terminator')
    for key in ('3-23','4-24','5-25','3-26','4-27','5-28'):
        if key not in output:
            raise ValueError('Intro/water resource missing: '+key)
    for key in ('license.txt','readme'):
        if key in files:
            output['DOS-'+key]=files[key]
    return output


def build_dos(path, destination):
    return pack_dos(load_dos(path), destination)


def pack_dos(files, destination):
    files.update({name:(HERE/name).read_bytes() for name in ('scene.js','dos-player.js','dos-audio.js')})
    files['index.html']=(HERE/'dos.html').read_bytes()
    files['indexed.sdk']=b'1'
    firmware=build_firmware()
    image=bytearray(HEADER.pack(b'FC32',1,len(firmware),0,0,len(files)))+firmware
    for name,data in files.items():
        image.extend(struct.pack('<HI',len(name),len(data))+name.encode()+data)
    image.extend(struct.pack('<I',zlib.crc32(image)))
    destination.mkdir(parents=True,exist_ok=True)
    cart=destination/'Another World.private.fc32'
    cart.write_bytes(image)
    build(destination/'Another World.private.html',image,files.get('DOS-license.txt',b'').decode('latin1'))
    return cart


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('data',type=Path)
    parser.add_argument('--out',type=Path,required=True)
    args=parser.parse_args()
    print(build_dos(args.data,args.out))
