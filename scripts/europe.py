"""Turns public-domain Natural Earth data into the map of Europe inside the game (src/sim/europeMap.ts).

Only needed when the map itself should change. The game never runs this and never goes online.
Get these files from https://github.com/nvkelso/natural-earth-vector (folder geojson) into one directory:
  ne_50m_land, ne_50m_rivers_lake_centerlines, ne_50m_geography_regions_polys, ne_50m_lakes
Then: python3 scripts/europe.py DIRECTORY [preview.png]     (needs numpy and Pillow)

North is up on the screen, which means toward the corner (0, 0) of the tile grid.
"""
import json, math, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

N, SS = 512, 4                 # tiles along each edge, samples per tile
KM = 7.4                       # kilometers per tile
MID = (12.5, 46.0)             # longitude and latitude in the middle of the map
GRASS, WATER, FORD, ROCK = 0, 1, 2, 3

# Italy is drawn larger than it is, so that a town and its fields fit between the mountains and the sea.
# Ground near its center grows by GROW, and the sea and land around it give way until nothing changes at FAR.
ITALY, GROW, NEAR, FAR = (12.9, 42.4), 2.0, 370.0, 1900.0


def flat(lon, lat):
    """Lambert's equal-area projection, in kilometers east and south of the middle."""
    a, b, a0, b0 = map(math.radians, (lon, lat, *MID))
    k = 6371 * math.sqrt(2 / (1 + math.sin(b0) * math.sin(b) + math.cos(b0) * math.cos(b) * math.cos(a - a0)))
    return k * math.cos(b) * math.sin(a - a0), -k * (math.cos(b0) * math.sin(b) - math.sin(b0) * math.cos(b) * math.cos(a - a0))


HOME = flat(*ITALY)


def tile(lon, lat):
    e, s = flat(lon, lat)
    dx, dy = e - HOME[0], s - HOME[1]
    r = math.hypot(dx, dy)
    if 0 < r < FAR:
        # GROW up to NEAR, then a smooth curve that meets the untouched rest without a kink.
        if r <= NEAR: to = GROW * r
        else:
            t, h, y0, y1 = (r - NEAR) / (FAR - NEAR), FAR - NEAR, GROW * NEAR, FAR
            m0, m1 = 0.75, 0.75
            to = (2*t**3 - 3*t*t + 1) * y0 + (t**3 - 2*t*t + t) * h * m0 + (-2*t**3 + 3*t*t) * y1 + (t**3 - t*t) * h * m1
        e, s = HOME[0] + dx * to / r, HOME[1] + dy * to / r
    return N / 2 + (e + s) / math.sqrt(2) / KM, N / 2 + (s - e) / math.sqrt(2) / KM


def dense(line, step=0.15):
    """The same line with enough points for the curved projection."""
    out = [line[0]]
    for (a, b), (c, d) in zip(line, line[1:]):
        n = max(1, int(max(abs(c - a), abs(d - b)) / step))
        out += [(a + (c - a) * i / n, b + (d - b) * i / n) for i in range(1, n + 1)]
    return out


def near(line): return any(-30 < p[0] < 60 and 25 < p[1] < 72 for p in line)


def polygons(geometry):
    g = geometry or {'type': 'MultiPolygon', 'coordinates': []}
    return [g['coordinates']] if g['type'] == 'Polygon' else g['coordinates'] if g['type'] == 'MultiPolygon' else []


def lines(geometry):
    g = geometry or {'type': 'MultiLineString', 'coordinates': []}
    return [g['coordinates']] if g['type'] == 'LineString' else g['coordinates'] if g['type'] == 'MultiLineString' else []


class Layer:
    def __init__(self): self.image = Image.new('L', (N * SS, N * SS), 0); self.draw = ImageDraw.Draw(self.image)
    def fill(self, ring, value=255):
        ring = [(max(-40, min(75, p[0])), max(5, min(80, p[1]))) for p in ring]
        self.draw.polygon([(x * SS, y * SS) for x, y in (tile(*p) for p in dense(ring))], fill=value)
    def line(self, points, width, value=255):
        q = [(x * SS, y * SS) for x, y in (tile(*p) for p in dense(points))]; r = width * SS / 2
        self.draw.line(q, fill=value, width=max(1, round(width * SS)))
        for x, y in q: self.draw.ellipse((x - r, y - r, x + r, y + r), fill=value)
    def share(self):
        return np.asarray(self.image, dtype=np.float32).reshape(N, SS, N, SS).mean(axis=(1, 3)) / 255


def noise(scale, seed):
    """Smooth random values from 0 to 1."""
    r = np.random.default_rng(seed); k = N // scale + 3
    im = Image.fromarray((r.random((k, k)) * 255).astype('uint8')).resize((k * scale, k * scale), Image.BICUBIC)
    return np.asarray(im, dtype=np.float32)[scale:scale + N, scale:scale + N] / 255


# Ranges as their crest line with a width in tiles. The outlines in Natural Earth are generous: taken whole, they would close half of Italy.
RANGES = {
    'Alps': (13, [(7.6, 44.15), (7.0, 44.5), (6.9, 45.2), (7.0, 45.85), (8.0, 46.35), (9.3, 46.55), (10.6, 46.75), (12.0, 46.95), (13.3, 46.75), (14.3, 46.4)]),
    'High Alps': (9, [(6.4, 44.7), (6.6, 45.5), (7.6, 46.5), (9.0, 46.9), (10.5, 47.15), (12.5, 47.25), (14.5, 47.45)]),
    'Apennines': (5, [(9.0, 44.5), (10.0, 44.35), (11.2, 44.0), (12.2, 43.55), (12.95, 42.95), (13.5, 42.45), (14.0, 41.95), (14.6, 41.45), (15.3, 40.85), (15.9, 40.2), (16.15, 39.75)]),
    'Sila': (4, [(16.3, 39.35), (16.4, 38.9)]),
    'Pyrenees': (8, [(-1.6, 43.05), (-0.5, 42.8), (0.7, 42.65), (1.8, 42.55), (2.6, 42.45)]),
    'Cantabrian Mountains': (6, [(-6.6, 43.0), (-5.0, 43.1), (-3.6, 43.0)]),
    'Iberian System': (5, [(-2.9, 42.0), (-1.9, 41.3), (-1.2, 40.5)]),
    'Sierra Nevada': (5, [(-3.9, 37.0), (-2.9, 37.15), (-2.2, 37.4)]),
    'Sierra Morena': (4, [(-6.4, 38.1), (-5.0, 38.3), (-3.6, 38.45)]),
    'Cévennes': (5, [(3.3, 43.9), (3.8, 44.5), (4.2, 45.2)]),
    'Jura and Vosges': (4, [(6.0, 46.4), (6.8, 47.1)]),
    'Black Forest': (3, [(8.0, 47.9), (8.3, 48.6)]),
    'Bohemian Forest': (5, [(12.4, 49.6), (13.4, 49.0), (14.2, 48.7)]),
    'Ore Mountains and Sudetes': (5, [(12.6, 50.4), (13.6, 50.7), (15.4, 50.8), (16.8, 50.2), (17.5, 49.8)]),
    'Carpathians': (9, [(18.2, 49.3), (19.8, 49.3), (21.5, 49.2), (23.2, 48.7), (24.6, 47.9), (25.5, 47.0), (26.3, 46.0)]),
    'Southern Carpathians': (8, [(26.0, 45.55), (24.8, 45.55), (23.5, 45.4), (22.7, 45.2)]),
    'Dinaric Alps': (6, [(14.7, 45.2), (15.9, 44.4), (17.2, 43.85), (18.5, 43.3), (19.8, 42.6)]),
    'Pindus': (5, [(20.6, 41.4), (21.0, 40.3), (21.5, 39.2)]),
    'Balkan Mountains': (6, [(22.8, 43.3), (24.3, 42.8), (25.8, 42.75), (27.0, 42.8)]),
    'Rhodope': (5, [(23.4, 41.8), (24.5, 41.6), (25.4, 41.5)]),
    'Atlas': (8, [(-5.0, 33.2), (-3.0, 34.2), (0.5, 35.1), (4.0, 36.0), (7.0, 36.0), (9.0, 36.2)]),
    'Scandes': (9, [(7.5, 59.8), (8.3, 61.5), (10.5, 63.0), (13.5, 65.0)]),
    'Scottish Highlands': (4, [(-5.2, 56.6), (-4.0, 57.1)]),
    'Pennines': (3, [(-2.2, 53.6), (-2.4, 54.7)]),
    'Pontic Mountains': (6, [(31.0, 41.0), (34.0, 41.3), (37.0, 40.6)]),
}
# Ways through, as they were used in antiquity. A corridor this many tiles wide stays open along each line.
PASS = 4
PASSES = {
    'Along the Ligurian coast': [(7.3, 43.72), (7.9, 43.9), (8.4, 44.25), (8.9, 44.42), (9.3, 44.35), (9.9, 44.1)],
    'Montgenèvre': [(5.8, 44.55), (6.7, 44.93), (7.4, 45.05), (7.9, 45.05)],
    'Great St Bernard': [(6.9, 46.45), (7.1, 46.1), (7.17, 45.87), (7.4, 45.73), (7.9, 45.45)],
    'Splügen': [(9.5, 47.4), (9.5, 46.9), (9.33, 46.5), (9.4, 46.1), (9.4, 45.6)],
    'Brenner': [(11.4, 47.7), (11.4, 47.25), (11.5, 47.0), (11.4, 46.5), (11.1, 46.0), (11.0, 45.5)],
    'Pass of the pear tree (Julian Alps)': [(13.5, 45.85), (14.1, 45.88), (14.6, 46.1), (15.2, 46.3)],
    'Plöcken': [(13.1, 47.1), (13.0, 46.6), (13.1, 46.1)],
    'Cisa': [(10.2, 44.75), (9.9, 44.45), (9.9, 44.1)],
    'Futa': [(11.35, 44.6), (11.3, 44.1), (11.3, 43.7)],
    'Furlo (Via Flaminia)': [(13.0, 43.8), (12.7, 43.55), (12.6, 43.1), (12.5, 42.6)],
    'Valley of the Aterno': [(14.2, 42.4), (13.8, 42.15), (13.3, 42.05), (12.9, 42.0)],
    'Caudine Forks': [(14.3, 41.1), (14.6, 41.12), (14.9, 41.1), (15.5, 41.35)],
    'Valley of the Ofanto': [(14.9, 40.6), (15.3, 40.75), (15.7, 40.95), (16.0, 41.1)],
    'Valley of the Crati': [(15.9, 39.95), (16.25, 39.65), (16.2, 39.3), (16.2, 38.9)],
    'Le Perthus': [(2.9, 42.7), (2.86, 42.46), (2.95, 42.2)],
    'Along the sea at the Pyrenees': [(-1.4, 43.5), (-1.85, 43.3), (-2.3, 43.0)],
    'Somport': [(-0.45, 43.3), (-0.52, 42.8), (-0.5, 42.4)],
    'Pajares': [(-5.8, 43.4), (-5.75, 43.0), (-5.6, 42.6)],
    'Despeñaperros': [(-3.5, 38.7), (-3.5, 38.38), (-3.7, 38.0)],
    'Vienna gate': [(16.9, 48.2), (17.3, 48.7), (17.6, 49.3), (17.9, 49.7), (18.3, 50.1)],
    'Dukla': [(21.7, 49.8), (21.7, 49.4), (21.6, 48.9)],
    'Verecke': [(23.2, 49.2), (23.17, 48.8), (22.9, 48.4)],
    'Predeal': [(25.6, 45.8), (25.55, 45.5), (25.8, 45.1)],
    'Red Tower': [(24.2, 45.8), (24.25, 45.55), (24.3, 45.1)],
    'Iron Gates': [(21.8, 44.85), (22.4, 44.75), (22.7, 44.5)],
    'Neretva': [(17.6, 43.05), (17.9, 43.4), (18.2, 43.9)],
    'Una': [(15.6, 43.9), (16.1, 44.3), (16.4, 44.8)],
    'Via Egnatia': [(19.5, 41.3), (20.6, 41.1), (21.4, 41.0), (22.2, 40.8)],
    'Metsovo': [(20.8, 39.7), (21.2, 39.75), (21.7, 39.7)],
    'Gate of Trajan': [(23.4, 42.6), (23.9, 42.35), (24.5, 42.2)],
    'Shipka': [(25.3, 43.0), (25.33, 42.75), (25.3, 42.5)],
    'Struma': [(23.1, 42.1), (23.2, 41.6), (23.4, 41.2)],
    'Elbe gap': [(14.1, 50.5), (14.2, 50.8), (14.0, 51.1)],
    'Bohemian Forest pass': [(12.4, 49.0), (13.0, 49.25), (13.5, 49.6)],
    'Belfort Gap': [(6.6, 47.6), (7.2, 47.6), (7.6, 47.6)],
}
# Rivers by the names they carry in the data, with a width in tiles.
RIVERS = {
    'Danube': 2.2, 'Rhine': 2.0, 'Rhein': 2.0, 'Waal': 1.6, 'Rhône': 1.8, 'Po': 1.8, 'Loire': 1.6, 'Seine': 1.5, 'Garonne': 1.5, 'Ebro': 1.6, 'Tagus': 1.6, 'Tajo': 1.6,
    'Duero': 1.5, 'Elbe': 1.7, 'Oder': 1.6, 'Vistula': 1.7, 'Dnieper': 2.2, 'Dnepre': 2.2, 'Dniester': 1.6, 'Drava': 1.4, 'Tisza': 1.5, 'Tisa': 1.5, 'Zapadnaya Dvina': 1.7, 'Don': 2.0, 'Thames': 1.2, 'Göta älv': 1.2, 'Glåma': 1.3,
}
# Too small for the data, but too important for the game to leave out.
MORE = {
    'Tiber': (1.6, [(12.05, 43.65), (12.25, 43.3), (12.4, 42.95), (12.35, 42.7), (12.15, 42.6), (12.45, 42.35), (12.6, 42.15), (12.5, 41.95), (12.45, 41.86), (12.22, 41.72)]),
    'Arno': (1.3, [(11.75, 43.75), (11.6, 43.5), (11.3, 43.76), (10.9, 43.7), (10.4, 43.7), (10.2, 43.68)]),
    'Adige': (1.3, [(11.05, 45.75), (10.95, 45.45), (11.4, 45.2), (12.0, 45.15), (12.4, 45.15)]),
    'Volturno': (1.2, [(14.25, 41.5), (14.35, 41.2), (14.1, 41.1), (13.88, 41.02)]),
    'Sava': (1.4, [(15.3, 46.0), (16.3, 45.5), (17.5, 45.15), (18.8, 44.95), (20.4, 44.82)]),
    'Marne': (1.2, [(4.6, 48.7), (3.6, 49.0), (2.5, 48.8)]),
    'Saône': (1.4, [(5.6, 47.4), (4.9, 46.6), (4.83, 45.8)]),
    'Axios': (1.3, [(21.8, 41.9), (22.2, 41.4), (22.6, 40.9), (22.75, 40.6)]),
    'Hebros': (1.3, [(24.4, 42.2), (25.6, 42.0), (26.5, 41.7), (26.3, 41.1), (26.1, 40.8)]),
    'Guadalquivir': (1.4, [(-3.6, 38.0), (-4.8, 37.85), (-5.9, 37.4), (-6.3, 36.9)]),
    'Pannonian Morava': (1.4, [(21.5, 43.6), (21.2, 44.2), (21.05, 44.65)]),
}
# Too narrow to survive the drawing. Without ships nobody gets across.
STRAITS = {
    'Messina': [(15.75, 38.4), (15.62, 38.2), (15.55, 37.8)], 'Gibraltar': [(-6.2, 35.95), (-5.5, 35.95), (-4.9, 36.0)],
    'Hellespont': [(25.9, 39.95), (26.4, 40.15), (26.8, 40.45), (27.4, 40.65)], 'Bosporus': [(28.9, 40.9), (29.05, 41.1), (29.2, 41.4)],
}
# Every river can be crossed about this often (in tiles along it), and always at these places.
EVERY, FORD_WIDTH = 26, 3.4
CROSSINGS = {
    'Rome, at the island in the Tiber': (12.47, 41.89), 'Placentia': (9.7, 45.07), 'Hostilia': (11.13, 45.05), 'Arausio': (4.75, 44.1), 'Lugdunum': (4.85, 45.7), 'Capua': (14.2, 41.12),
    'Mogontiacum': (8.28, 50.0), 'Caesaraugusta': (-0.88, 41.65), 'Lutetia': (2.35, 48.85), 'Cenabum': (1.9, 47.9), 'Aquincum': (19.05, 47.5), 'Singidunum': (20.5, 44.82), 'Vindobona': (16.4, 48.2), 'Florentia': (11.25, 43.77),
}


def main(folder, preview):
    data = lambda name: json.load(open(f'{folder}/{name}.geojson'))['features']
    land = Layer()
    for f in data('ne_50m_land'):
        for p in polygons(f['geometry']):
            if near(p[0]):
                land.fill(p[0])
                for hole in p[1:]: land.fill(hole, 0)
    for f in data('ne_50m_lakes'):
        for p in polygons(f['geometry']):
            if near(p[0]): land.fill(p[0], 0)
    ground = np.where(land.share() > 0.5, GRASS, WATER).astype(np.uint8)
    sea = Layer()
    for way in STRAITS.values(): sea.line(way, 2.4)
    ground[sea.share() > 0.4] = WATER
    # Specks of land and sea help nobody.
    for value, other, size in ((WATER, GRASS, 14), (GRASS, WATER, 10)): specks(ground, value, other, size)

    wild, rough = noise(9, 1), noise(3, 2)
    rock = np.zeros((N, N), bool)
    for width, crest in RANGES.values():
        layer = Layer(); layer.line(crest, 0.5); far = distance(layer.share() > 0)
        rock |= far + (wild - 0.5) * width * 0.55 + (rough - 0.5) * 2.4 < width / 2
    ways = Layer()
    for way in PASSES.values(): ways.line(way, PASS)
    ways = ways.share() > 0.4
    rock &= ~ways

    river, fords, courses = np.zeros((N, N), bool), [], []
    for f in data('ne_50m_rivers_lake_centerlines'):
        p = f['properties']; name = p.get('name') or ''; width = RIVERS.get(name) or RIVERS.get(p.get('name_en') or '')
        if width: courses += [(width, l) for l in lines(f['geometry']) if near(l)]
    courses += list(MORE.values())
    for width, course in courses:
        layer = Layer(); layer.line(course, width); river |= layer.share() > 0.34
        t = [tile(*q) for q in dense(course, 0.03)]; run = EVERY / 2
        for a, b in zip(t, t[1:]):
            run += math.hypot(b[0] - a[0], b[1] - a[1])
            if run > EVERY and 2 < b[0] < N - 3 and 2 < b[1] < N - 3: fords.append(b); run = 0
    fords += [tile(*q) for q in CROSSINGS.values()]
    ys, xs = np.mgrid[0:N, 0:N]
    shallow = np.zeros((N, N), bool)
    for x, y in fords: shallow |= (xs + 0.5 - x) ** 2 + (ys + 0.5 - y) ** 2 < FORD_WIDTH ** 2
    inland = distance(ground == WATER) > 4   # No wading at the mouth of a river, where it would look like a bridge over the sea.
    wet = river & (ground == GRASS)
    ground[rock & (ground == GRASS) & ~wet] = ROCK
    ground[wet] = WATER
    ground[wet & ((shallow & inland) | ways)] = FORD
    # Mountains do not reach the water: a strip along every river and coast stays open.
    specks(ground, ROCK, GRASS, 12)
    write(ground)
    if preview: show(ground, preview)
    print({n: int((ground == v).sum()) for n, v in (('grass', 0), ('water', 1), ('ford', 2), ('rock', 3))}, 'Rome', tile(12.48, 41.89))


def distance(mask):
    """How far each tile is from the closest one in `mask`, a little rough, but good enough for mountains."""
    d = np.where(mask, 0, 1e6).astype(np.float32)
    for _ in range(60):
        before = d.copy()
        for dy, dx in ((0, 1), (1, 0), (1, 1), (1, -1), (1, 2), (2, 1), (1, -2), (2, -1)):
            c = math.hypot(dx, dy)
            for sy, sx in ((dy, dx), (-dy, -dx)):
                s = np.full_like(d, 1e6); s[max(0, sy):N + min(0, sy), max(0, sx):N + min(0, sx)] = d[max(0, -sy):N + min(0, -sy), max(0, -sx):N + min(0, -sx)]
                d = np.minimum(d, s + c)
        if np.array_equal(before, d): break
    return d


def specks(ground, value, other, size):
    """Areas of `value` smaller than `size` tiles become `other`."""
    seen = np.zeros((N, N), bool)
    for y in range(N):
        for x in range(N):
            if seen[y, x] or ground[y, x] != value: continue
            area = [(y, x)]; seen[y, x] = True
            for a, b in area:
                for c, d in ((a + 1, b), (a - 1, b), (a, b + 1), (a, b - 1)):
                    if 0 <= c < N and 0 <= d < N and not seen[c, d] and ground[c, d] == value: seen[c, d] = True; area.append((c, d))
            if len(area) < size:
                for a, b in area: ground[a, b] = other


def write(ground):
    """Runs of equal tiles: a letter for the ground, then how many more follow, in base 36."""
    out, line = [], ground.flatten().tolist(); i = 0
    digits = '0123456789abcdefghijklmnopqrstuvwxyz'
    base = lambda n: '' if n == 0 else base(n // 36) + digits[n % 36]
    while i < len(line):
        k = i
        while k < len(line) and line[k] == line[i]: k += 1
        out.append('GWFR'[line[i]] + base(k - i - 1)); i = k
    text = ''.join(out)
    with open('src/sim/europeMap.ts', 'w') as f:
        f.write('// Made by scripts/europe.py from Natural Earth data (public domain). Do not edit by hand.\n')
        f.write(f'/** Tiles along each edge of the map of Europe. */\nexport const EUROPE_SIZE = {N};\n')
        f.write("/** Row by row: G grass, W water, F ford, R rock, each followed by how many more of it come next, in base 36. */\nexport const EUROPE_GROUND =\n")
        parts = [text[i:i + 180] for i in range(0, len(text), 180)]
        f.write(' +\n'.join(f"  '{p}'" for p in parts) + ';\n')
        f.write('/** Where Rome and the chief town of each people lie. */\nexport const TOWNS = {\n')
        for name, (lon, lat) in TOWNS.items(): x, y = tile(lon, lat); f.write(f"  {name}: [{math.floor(x)}, {math.floor(y)}],\n")
        f.write('} as const;\n')
        f.write('/** Where Gauls from beyond the Alps gather: north of the Great St Bernard, the Spluegen and the Brenner. */\nexport const GATHERINGS = [' + ', '.join('[%d, %d]' % tuple(math.floor(v) for v in tile(*q)) for q in GATHERINGS) + '] as const;\n')
        f.write('/** Names for towns and where they lay. The first eleven belong to the chief towns, in the order of TOWNS above in this file: Rome, then the peoples. Carthage came later and has its name in OVERSEAS. */\nexport const PLACES: readonly (readonly [name: string, x: number, y: number])[] = [\n')
        where = [(name, *(math.floor(v) for v in tile(*q))) for name, q in PLACES.items()]
        for i in range(0, len(where), 8): f.write('  ' + ' '.join("['%s', %d, %d]," % p for p in where[i:i + 8]) + '\n')
        f.write('];\n')
        f.write('/** Names for towns across the sea and at the far end of Iberia, with their places. They came later, so towns number them from OVERSEAS_FROM on. Names may only be added at the end. */\nexport const OVERSEAS_FROM = 1000;\nexport const OVERSEAS = [\n')
        where = [(name, *(math.floor(v) for v in tile(*q))) for name, q in OVERSEAS.items()]
        for i in range(0, len(where), 8): f.write('  ' + ' '.join("['%s', %d, %d]," % p for p in where[i:i + 8]) + '\n')
        f.write('] as const;\n')
    print(len(text), 'characters')


TOWNS = {
    # Rome, Clusium, the Latin coast, Malventum, Tarentum, Mediolanum, the upper Ebro, Scodra, Pella, the land east of the Rhine, Seuthopolis, Carthage.
    'rome': (12.52, 41.93), 'etruscans': (11.75, 42.95), 'latins': (13.72, 41.38), 'samnites': (15.05, 41.12), 'greeks': (17.0, 40.65), 'gauls': (9.2, 45.5), 'iberians': (-2.6, 41.0),
    'illyrians': (19.5, 42.1), 'macedonians': (22.3, 40.8), 'germans': (9.6, 51.0), 'thracians': (25.4, 42.6),
    'carthaginians': (10.33, 36.85),
}


GATHERINGS = [(6.9, 47.6), (9.4, 47.9), (11.4, 48.3)]
# What a town is called: the chief towns of the peoples in the order of TOWNS, then Roman towns and colonies. A new town takes the name of the closest one.
PLACES = {
    'Rome': (12.48, 41.89), 'Clusium': (11.95, 43.02), 'Circeii': (13.07, 41.24), 'Malventum': (14.78, 41.13), 'Tarentum': (17.24, 40.47), 'Mediolanum': (9.19, 45.46), 'Segontia': (-2.64, 41.07),
    'Scodra': (19.51, 42.07), 'Pella': (22.52, 40.76), 'Mattium': (9.3, 51.13), 'Seuthopolis': (25.4, 42.62),
    'Ostia': (12.29, 41.76), 'Antium': (12.63, 41.45), 'Veii': (12.4, 42.02), 'Cosa': (11.29, 42.41), 'Narnia': (12.52, 42.52), 'Spoletium': (12.74, 42.73), 'Perusia': (12.39, 43.11), 'Arretium': (11.88, 43.46),
    'Florentia': (11.25, 43.77), 'Pisae': (10.4, 43.72), 'Luna': (10.02, 44.06), 'Genua': (8.93, 44.41), 'Ariminum': (12.57, 44.06), 'Ancona': (13.51, 43.62), 'Firmum': (13.72, 43.16), 'Hadria': (13.97, 42.58),
    'Alba Fucens': (13.41, 42.08), 'Aesernia': (14.23, 41.6), 'Capua': (14.25, 41.08), 'Neapolis': (14.25, 40.85), 'Paestum': (15.0, 40.42), 'Luceria': (15.33, 41.5), 'Venusia': (15.82, 40.96), 'Barium': (16.87, 41.13),
    'Brundisium': (17.94, 40.63), 'Croton': (17.12, 39.08), 'Rhegium': (15.65, 38.11), 'Bononia': (11.34, 44.49), 'Mutina': (10.93, 44.65), 'Parma': (10.33, 44.8), 'Placentia': (9.7, 45.05), 'Cremona': (10.02, 45.13),
    'Verona': (10.99, 45.44), 'Patavium': (11.87, 45.4), 'Aquileia': (13.37, 45.77), 'Augusta Taurinorum': (7.68, 45.07),
    'Massilia': (5.37, 43.3), 'Nemausus': (4.36, 43.84), 'Narbo': (3.0, 43.18), 'Tolosa': (1.44, 43.6), 'Burdigala': (-0.58, 44.84), 'Lugdunum': (4.83, 45.76), 'Vesontio': (6.02, 47.24), 'Augustodunum': (4.3, 46.95),
    'Avaricum': (2.4, 47.08), 'Limonum': (0.34, 46.58), 'Cenabum': (1.9, 47.9), 'Lutetia': (2.35, 48.85), 'Durocortorum': (4.03, 49.26), 'Rotomagus': (1.1, 49.44), 'Condate': (-1.68, 48.11),
    'Augusta Treverorum': (6.64, 49.76), 'Colonia Agrippina': (6.96, 50.94), 'Noviomagus': (5.86, 51.84), 'Mogontiacum': (8.27, 50.0), 'Argentorate': (7.75, 48.58), 'Vindonissa': (8.22, 47.48), 'Augusta Vindelicum': (10.9, 48.37),
    'Tarraco': (1.25, 41.12), 'Caesaraugusta': (-0.88, 41.65), 'Valentia': (-0.38, 39.47), 'Carthago Nova': (-0.98, 37.6), 'Corduba': (-4.78, 37.88), 'Hispalis': (-5.99, 37.39), 'Toletum': (-4.02, 39.86),
    'Emerita': (-6.34, 38.92), 'Numantia': (-2.44, 41.81), 'Olisipo': (-9.14, 38.71), 'Bracara': (-8.42, 41.55), 'Asturica': (-6.05, 42.46), 'Pompaelo': (-1.64, 42.82),
    'Emona': (14.5, 46.05), 'Siscia': (16.37, 45.48), 'Salona': (16.48, 43.54), 'Carnuntum': (16.86, 48.11), 'Aquincum': (19.05, 47.56), 'Sirmium': (19.61, 44.97), 'Singidunum': (20.46, 44.82), 'Naissus': (21.9, 43.32),
    'Dyrrachium': (19.45, 41.32), 'Thessalonica': (22.94, 40.64), 'Philippi': (24.29, 41.01), 'Serdica': (23.32, 42.7), 'Philippopolis': (24.75, 42.15), 'Byzantium': (28.98, 41.01), 'Athenae': (23.73, 37.98),
    'Corinthus': (22.88, 37.91), 'Tomis': (28.65, 44.17), 'Sarmizegetusa': (22.79, 45.51), 'Napoca': (23.6, 46.77),
}

OVERSEAS = {
    # Sicily, Sardinia, Corsica, the Balearic Islands, Crete.
    'Messana': (15.55, 38.19), 'Tauromenium': (15.29, 37.85), 'Catana': (15.09, 37.5), 'Syracusae': (15.29, 37.07), 'Gela': (14.25, 37.07), 'Agrigentum': (13.58, 37.31), 'Henna': (14.28, 37.57), 'Lilybaeum': (12.44, 37.8), 'Panormus': (13.36, 38.12),
    'Caralis': (9.11, 39.22), 'Sulci': (8.46, 39.07), 'Tharros': (8.44, 39.87), 'Olbia': (9.5, 40.92), 'Turris Libisonis': (8.4, 40.84), 'Aleria': (9.51, 42.11), 'Mariana': (9.5, 42.54),
    'Palma': (2.65, 39.57), 'Pollentia': (3.12, 39.85), 'Gortyna': (24.95, 35.06), 'Cnossus': (25.16, 35.3),
    # Africa from Cyrene to the Ocean.
    'Cyrene': (21.86, 32.82), 'Berenice': (20.07, 32.12), 'Leptis Magna': (14.29, 32.64), 'Oea': (13.18, 32.9), 'Sabratha': (12.48, 32.79), 'Tacape': (10.1, 33.88), 'Thapsus': (11.04, 35.62), 'Hadrumetum': (10.64, 35.83),
    'Carthago': (10.33, 36.85), 'Utica': (10.06, 37.06), 'Theveste': (8.12, 35.4), 'Hippo Regius': (7.75, 36.88), 'Cirta': (6.61, 36.37), 'Saldae': (5.08, 36.75), 'Icosium': (3.06, 36.78), 'Caesarea': (2.19, 36.61), 'Tingis': (-5.8, 35.78),
    # Britain, and Gades.
    'Rutupiae': (1.33, 51.29), 'Londinium': (-0.09, 51.51), 'Camulodunum': (0.9, 51.89), 'Venta Belgarum': (-1.31, 51.06), 'Isca Dumnoniorum': (-3.53, 50.72), 'Glevum': (-2.24, 51.86), 'Isca Silurum': (-2.96, 51.61), 'Ratae': (-1.13, 52.63),
    'Lindum': (-0.54, 53.23), 'Deva': (-2.89, 53.19), 'Eboracum': (-1.08, 53.96), 'Luguvalium': (-2.94, 54.9), 'Gades': (-6.29, 36.53),
}


def show(ground, path):
    """The map as it lies on the screen, but not squashed: north is up."""
    colors = np.array([[134, 175, 95], [63, 127, 174], [150, 205, 215], [112, 104, 98]], np.uint8)
    im = Image.fromarray(colors[ground]).resize((N * 2, N * 2), Image.NEAREST).rotate(-45, expand=True, fillcolor=(22, 27, 45))
    d = ImageDraw.Draw(im); c = im.size[0] / 2
    for name, q in TOWNS.items():
        x, y = tile(*q); u, v = c + (x - y) * 2 / math.sqrt(2), (x + y) * 2 / math.sqrt(2); d.ellipse((u - 4, v - 4, u + 4, v + 4), fill=(255, 60, 50)); d.text((u + 6, v - 6), name, fill=(255, 255, 255))
    im.save(path); c = tile(12.9, 42.0); u, v = im.size[0] / 2 + (c[0] - c[1]) * 2 / math.sqrt(2), (c[0] + c[1]) * 2 / math.sqrt(2)
    im.crop((int(u) - 260, int(v) - 260, int(u) + 260, int(v) + 260)).resize((1040, 1040), Image.NEAREST).save(path.replace('.png', '-italy.png'))


main(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else None)
