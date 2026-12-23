"""8. Moves an MP4's index to the front, so a browser can start playing before the whole file has arrived."""
import struct, sys
def atoms(b, a, z):
    while a < z:
        n, k = struct.unpack(">I4s", b[a:a + 8]); h = 8
        if n == 1: n, h = struct.unpack(">Q", b[a + 8:a + 16])[0], 16
        yield k, a, n or z - a, h; a += n or z - a
def shift(m, by):
    """Every chunk offset inside the index grows by the size of the index itself."""
    def walk(a, z):
        for k, p, n, h in atoms(m, a, z):
            if k in (b"moov", b"trak", b"mdia", b"minf", b"stbl"): walk(p + h, p + n)
            elif k in (b"stco", b"co64"):
                f, w = (">I", 4) if k == b"stco" else (">Q", 8); c = struct.unpack(">I", m[p + h + 4:p + h + 8])[0]
                for i in range(c): q = p + h + 8 + i * w; m[q:q + w] = struct.pack(f, struct.unpack(f, m[q:q + w])[0] + by)
    walk(0, len(m)); return m
for path in sys.argv[1:]:
    b = open(path, "rb").read(); top = list(atoms(b, 0, len(b))); order = [k for k, *_ in top]
    if order.index(b"moov") < order.index(b"mdat"): print(path, "already"); continue
    cut = {k: b[p:p + n] for k, p, n, _ in top}; m = shift(bytearray(cut[b"moov"]), len(cut[b"moov"]))
    rest = [b[p:p + n] for k, p, n, _ in top if k != b"moov"]; i = next(i for i, r in enumerate(rest) if r[4:8] != b"ftyp")
    open(path, "wb").write(b"".join(rest[:i]) + bytes(m) + b"".join(rest[i:])); print(path, order, "-> index first")
