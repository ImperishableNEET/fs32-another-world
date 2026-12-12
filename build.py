"""Build the original motion study or a private extracted-resource scene cartridge."""
import argparse
import os
import struct
import sys
import zlib
from pathlib import Path

HERE = Path(__file__).resolve().parent
STATION = Path(os.environ.get('FS32_STATION_DIR', HERE.parent / 'field-station-32'))
sys.path.insert(0, str(STATION / 'machine'))
from build_cart import HEADER, build_firmware
from build_portable import build


def motion_study():
    shapes = bytearray()

    def polygon(color, width, height, points):
        if len(shapes) % 2:
            shapes.append(0)
        address = len(shapes) // 2
        shapes.extend([192 + color, width, height, len(points)])
        for point in points:
            shapes.extend(point)
        return address

    hill = polygon(2, 244, 80, [(0,80),(38,42),(100,50),(164,0),(244,80),(244,80)])
    mast = polygon(4, 12, 73, [(0,73),(5,0),(8,0),(12,73)])
    sail = polygon(5, 30, 27, [(0,14),(18,0),(30,12),(12,27)])
    reveal = polygon(17, 12, 73, [(0,73),(5,0),(8,0),(12,73)])
    if len(shapes) % 2:
        shapes.append(0)
    reveals = len(shapes) // 2
    # Two disjoint apertures on the same scanlines, encoded as one compound shape.
    shapes.extend([2, 0, 0, 1])
    for x, y in [(60,132),(241,143)]:
        shapes.extend([reveal >> 8, reveal & 255, x, y])
    script = bytearray([0,0,0,160, 0,1,0,82, 11,0,0, 13,0,14,0,1])
    for shape,x,y in [(hill,102,133),(hill,236,145),(mast,60,132),(mast,241,143)]:
        script.extend([128+(shape>>8),shape&255,x,y])
    script.extend([13,1])
    loop = len(script)
    script.extend([15,0,1])
    # Add horizontal and vertical input registers to the glider's coordinates.
    script.extend([2,0,252, 2,1,251])
    for reg, low, high in [(0,15,305),(1,14,186)]:
        for relation, bound in [(3,low),(5,high)]:
            # Skip the assignment when the coordinate is already in bounds.
            skip=len(script)+11
            script.extend([10,64+relation,reg,bound>>8,bound&255,skip>>8,skip&255])
            script.extend([0,reg,bound>>8,bound&255])
    script.extend([0x54,0,sail,0,1])
    # Restore the foreground masts as the sail passes between their apertures.
    script.extend([128+(reveals>>8),reveals&255,0,0,16,1,6,7,0,loop])
    colors = [0x111,0x258,0x365,0x678,0x254,0xfc6,0xabc] + [0]*9
    return script, shapes, struct.pack('>16H',*colors)


def cartridge(resources):
    files={name:(HERE/name).read_bytes() for name in ('index.html','scene.js','player.js')}
    files['indexed.sdk']=b'1'
    files.update(zip(('script.bin','shapes.bin','palette.bin'),resources))
    firmware=build_firmware()
    cart=bytearray(HEADER.pack(b'FC32',1,len(firmware),0,0,len(files)))+firmware
    for name,data in files.items():
        cart.extend(struct.pack('<HI',len(name),len(data))+name.encode()+data)
    return cart+struct.pack('<I',zlib.crc32(cart))


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--scene',nargs=3,type=Path,metavar=('SCRIPT','SHAPES','PALETTE'))
    parser.add_argument('--out',type=Path)
    args=parser.parse_args()
    if args.scene and not args.out:
        parser.error('Provide --out for private data')
    output=args.out or HERE/'motion-study.fc32'
    if args.scene and output.exists():
        parser.error('Private output already exists')
    resources=[p.read_bytes() for p in args.scene] if args.scene else motion_study()
    output.write_bytes(cartridge(resources))
    print(output)
    if not args.scene and not args.out:
        build(HERE/'Motion Study.html',output.read_bytes())
