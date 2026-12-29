"""Builds src/data/levels.json. Each level is painted onto a wall-filled grid.

Legend: # wall  . bush (dig)  ' ' floor  O boulder  R red diamond  P purple
        C chest with a key   Q chest with a red diamond   k loose key   L lock (uses a key)
        V lever (flips every lever)   B blue door (opens while levers are on)
        b orange door (closes while levers are on)
        D exit door  K checkpoint  ^ spikes  F fire  @ start  S plate  G gate (all plates held)
        T falling spikes (step on: they slam after a moment, keep moving)
        Z fire vent (cycles off / smoke / fire: only cross it while it is off)
        Boulders cannot enter or land on T and Z cells; T/Z are never orthogonally adjacent.
Every red diamond (R and Q) is required to open the exit.
Run:    python3 scripts/build_levels.py   (then `npm test` replays every level)
"""
import json, os

W, H = 22, 15
LEVELS = []


class Map:
    def __init__(self):
        self.g = [['#'] * W for _ in range(H)]

    def rect(self, x0, y0, x1, y1, ch='.'):
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                self.g[y][x] = ch
        return self

    def set(self, *cells):
        """set((x, y, ch), ...)"""
        for x, y, ch in cells:
            self.g[y][x] = ch
        return self

    def rows(self):
        return [''.join(r) for r in self.g]


HINTS = {
    'angkor-01': 'WALK INTO CHESTS TO OPEN THEM. THE KEY IS IN THE CHEST IN THE LOWER CAVE: GO THERE BEFORE TAKING THE GEM UNDER THE TWO BOULDERS. THE ROUND FLOOR BUTTON NEEDS A BOULDER ON IT TO OPEN THE GATE. SPIKE TILES (T) DROP: KEEP MOVING. VENTS (Z): WAIT FOR THE SMOKE TO CLEAR.',
    'angkor-02': 'PUSH THE TOP BOULDER RIGHT THROUGH BOTH FIRES ONTO THE ROUND FLOOR BUTTON TO OPEN THE GATE. THE KEY IS IN THE TOP-RIGHT CHEST: OPEN IT FROM BELOW. GET IT BEFORE THE ONE-WAY VAULT. SPIKE TILES (T) DROP: KEEP MOVING. VENTS (Z): WAIT FOR THE SMOKE TO CLEAR.',
    'bavaria-01': 'PUSH THE CORRIDOR BOULDER ONTO ITS PLATE BEFORE TAKING THE GEM ABOVE IT. SPIKE TILES (T) DROP: KEEP MOVING. VENTS (Z): WAIT FOR THE SMOKE TO CLEAR.',
    'bavaria-02': 'THREE KEYS, THREE LOCKS. LEVERS OPEN BLUE DOORS AND CLOSE ORANGE ONES. SPIKE TILES (T) DROP: KEEP MOVING. VENTS (Z): WAIT FOR THE SMOKE TO CLEAR.',
    'tibet-01': 'ONE BOULDER CAN PUT OUT BOTH FIRES. EMPTY THE CHEST BEFORE PULLING THE LAST LEVER. SPIKE TILES (T) DROP: KEEP MOVING. VENTS (Z): WAIT FOR THE SMOKE TO CLEAR.',
    'tibet-02': 'LOWER CAVE FIRST. BOTH PLATES OPEN THE GATE. THE VAULT ONLY OPENS ONE WAY. SPIKE TILES (T) DROP: KEEP MOVING. VENTS (Z): WAIT FOR THE SMOKE TO CLEAR.',
}


def place_traps(m, spikes, vents):
    """Put falling-spike (T) and vent (Z) cells on plain floor or bush cells."""
    for ch, cells in (('T', spikes), ('Z', vents)):
        for x, y in cells:
            assert m.g[y][x] in ' .', f'trap {ch} at {x},{y} on {m.g[y][x]!r}'
            m.g[y][x] = ch
    return m


def add(id, world, title, entry, m):
    rows = m.rows()
    assert len(rows) == H and all(len(r) == W for r in rows), id
    assert all(r[0] == '#' and r[-1] == '#' for r in rows) and rows[0] == '#' * W and rows[-1] == '#' * W, f'{id}: border'
    assert sum(r.count('@') for r in rows) == 1, f'{id}: start'
    assert sum(r.count('D') for r in rows) == 1, f'{id}: exit'
    nt = sum(r.count('T') for r in rows); nz = sum(r.count('Z') for r in rows)
    assert nt >= 2 and nz >= 2, f'{id}: needs >=2 T and >=2 Z'
    for y, r in enumerate(rows):
        for x, c in enumerate(r):
            if c in 'TZ':
                for dx, dy in ((1, 0), (0, 1)):
                    assert rows[y + dy][x + dx] not in 'TZ', f'{id}: adjacent traps at {x},{y}'
    reds = sum(r.count('R') + r.count('Q') for r in rows)
    LEVELS.append(dict(id=id, world=world, title=title, required=reds,
                       unlocksEntryId=entry, hint=HINTS[id], grid=rows))


def from_rows(rows):
    m = Map()
    for y, r in enumerate(rows):
        assert len(r) == W, (y, len(r), r)
        for x, c in enumerate(r):
            m.g[y][x] = c
    return m

# ─────────────────────────────────────────────────────────────────────────────
# ANGKOR 1 — The Identity Stone
#  * Two boulders sit on a red diamond above the only shaft to the lower cave.
#    Visit the cave first (digging through the bush at the shaft bottom): take the
#    diamond before that and the boulders drop into the shaft and plug it for good.
#  * The lower cave's chest holds the key for the exit hall on the far side.
#  * Push a boulder through the fire and down a shaft onto the plate: the gate opens.
#  * Diamonds under boulders must be taken from the side.
#  * Exit hall: a chest sits behind an ORANGE door, the exit behind a BLUE door.
#    The lever opens blue but closes orange, so empty the chest first.
# ─────────────────────────────────────────────────────────────────────────────
m = from_rows([
 "######################",
 "#@ ..O F ....R#.....R#",
 "#  O..## #....#......#",
 "#R.O..## #.R..#.^.^..#",
 "#..R..## #....#.^.^..#",
 "#.. ..## #....#...^..#",
 "### ####S.....G......#",
 "### #####..O..#.^.^..#",
 "#......#...R..#.^.^..#",
 "#R. ...#.O....###L####",
 "#.. ...#.R....#..RV..#",
 "#.. .C.#......#b....##",
 "#R. ...#..^...#Q#R.BD#",
 "#......#......#.#..###",
 "######################"])
place_traps(m, [(16, 11), (19, 11)], [(17, 6), (19, 6)])
add('angkor-01', 'angkor', 'The Identity Stone', 'entry-identity', m)

# ─────────────────────────────────────────────────────────────────────────────
# ANGKOR 2 — Social Vines
#  * One boulder, two fires: five pushes put out both and drop it onto the plate.
#  * The gate leads to a chest with the key, guarded by spikes.
#  * The way down runs through a one-way vault: boulders drop behind you,
#    so finish everything above first.
#  * Exit hall: a spike wall with one gap; a lever swaps the blue/orange doors.
# ─────────────────────────────────────────────────────────────────────────────
m = Map()
m.rect(1, 1, 4, 5).set((1, 1, '@'), (2, 1, ' '), (1, 2, ' '), (2, 3, 'R'), (4, 4, 'R'))
m.set((5, 1, 'O'), (6, 1, ' '), (7, 1, 'F'), (8, 1, ' '), (9, 1, 'F'), (10, 1, ' '))
for y in range(2, 6): m.set((10, y, ' '))
m.set((10, 6, 'S'))
m.rect(11, 1, 15, 6).set((13, 2, 'R'), (12, 5, 'R'), (11, 1, ' '))
m.set((16, 3, 'G'))
m.rect(17, 1, 20, 6).set((20, 1, 'C'), (18, 5, 'R'), (20, 3, 'Q'),
                         (17, 1, '^'), (18, 1, '^'), (17, 5, '^'), (19, 5, '^'), (20, 6, '^'))   # spikes off the gate's line
m.set((2, 6, '.'), (2, 7, '.'))
m.rect(1, 8, 7, 13).rect(3, 10, 5, 13, '#')
m.set((3, 8, 'O'), (4, 8, 'O'), (5, 8, 'O'), (3, 9, 'R'), (4, 9, 'R'), (5, 9, 'R'), (1, 12, 'R'), (6, 12, 'R'))
m.set((8, 11, 'L'))
m.rect(9, 8, 20, 13)
for y in range(8, 14): m.set((14, y, '^'))
m.set((14, 11, '.'), (10, 9, 'K'), (12, 9, 'O'), (12, 10, 'R'), (16, 9, 'R'), (11, 12, '^'), (17, 10, '^'), (19, 9, '^'))
# exit behind a blue door; a red chest in a pocket behind an orange door
m.set((20, 12, 'D'), (19, 12, 'B'), (20, 11, '#'), (20, 13, '#'), (19, 11, '#'), (19, 13, '#'))
m.set((17, 13, 'b'), (16, 13, '#'), (18, 13, '#'), (16, 12, 'V'), (17, 12, '.'), (18, 12, 'R'))
m.set((18, 13, 'Q'), (19, 13, '#'))
place_traps(m, [(10, 10), (16, 10)], [(11, 11), (17, 11)])
add('angkor-02', 'angkor', 'Social Vines', 'entry-socials', m)

# ─────────────────────────────────────────────────────────────────────────────
# BAVARIA 1 — Project Alpha
#  * The gate needs BOTH plates held.
#  * Plate 1: push a boulder five cells along a corridor. A boulder hangs over that
#    corridor, held up only by a red diamond. Grab the diamond too early and the
#    boulder drops into the corridor and blocks the push for good.
#  * Plate 2: dig out the bush under a boulder in the lower cave and step aside.
#  * Behind the gate, drop a boulder through the fire to reach the key chest.
#  * The lock opens the exit hall; its lever swaps doors between a chest pocket and the exit.
# ─────────────────────────────────────────────────────────────────────────────
m = Map()
m.rect(1, 1, 6, 6).set((1, 1, '@'), (2, 1, ' '), (2, 2, 'R'), (4, 5, 'R'), (1, 4, 'O'))
m.rect(7, 1, 12, 3).set((8, 1, 'R'), (10, 2, 'O'), (10, 3, 'R'), (11, 1, 'P'))
m.set((7, 4, 'O'))
for x in range(8, 12): m.set((x, 4, ' '))
m.set((12, 4, 'S'), (6, 4, ' '))
m.set((13, 2, 'G'))
m.set((3, 7, '.'))
m.rect(1, 8, 6, 13).set((5, 8, 'O'), (5, 10, ' '), (5, 11, ' '), (5, 12, 'S'), (1, 12, 'R'), (3, 11, 'R'), (2, 9, 'R'))
m.rect(14, 1, 20, 8).set((19, 2, 'R'), (15, 4, 'R'), (16, 4, 'O'), (16, 6, 'F'), (16, 7, ' '), (17, 6, 'C'),
                         (17, 5, '#'), (17, 7, '#'), (18, 6, '#'), (18, 5, '#'), (18, 7, '#'), (17, 8, '#'), (16, 8, '#'), (15, 8, '#'))
m.set((14, 9, '.'), (14, 10, 'L'))
m.rect(15, 10, 20, 13).set((16, 11, 'R'), (17, 12, 'O'), (17, 13, 'R'))
m.set((20, 13, 'D'), (19, 13, 'B'), (20, 12, '#'), (19, 12, '#'))
m.set((20, 10, 'b'), (20, 11, 'Q'), (19, 10, '.'), (19, 11, '#'))
m.set((15, 13, 'V'))
place_traps(m, [(16, 2), (18, 3), (16, 12)], [(17, 10), (18, 12)])
add('bavaria-01', 'bavaria', 'Project Alpha', 'entry-project-1', m)

# ─────────────────────────────────────────────────────────────────────────────
# BAVARIA 2 — Project Beta
#  * Three keys, three locks, in order.
#  * Key 1 sits under a stack of boulders: take it from the side and step away.
#  * Key 2 is behind fire: push a boulder off a ledge so it falls through.
#    In the same hall a lever opens a blue door to a red chest, but it also closes the
#    orange door you need next, so flip it back afterwards.
#  * The plate drop opens the gate to a one-way vault; key 3 is in the chest at its end.
# ─────────────────────────────────────────────────────────────────────────────
m = Map()
m.rect(1, 1, 5, 13).set((1, 1, '@'), (2, 1, ' '), (3, 3, 'O'), (3, 4, 'O'), (3, 5, 'k'), (3, 6, ' '), (3, 7, ' '),
                        (1, 6, 'R'), (5, 2, 'R'), (2, 10, 'R'), (5, 12, 'R'), (4, 9, '^'), (2, 8, '^'))
m.set((6, 11, 'L'))
m.rect(7, 1, 12, 13).set((8, 3, 'O'), (9, 3, ' '), (10, 3, ' '), (8, 4, '#'), (9, 4, '#'), (10, 4, ' '), (11, 4, '#'),
                         (10, 5, 'F'), (11, 5, 'k'), (12, 5, '#'), (11, 6, '#'), (10, 6, ' '), (10, 7, '#'), (11, 3, '#'), (12, 4, '#'),
                         (9, 1, 'R'), (8, 9, 'R'), (10, 12, 'R'), (9, 10, 'O'), (9, 11, 'R'))
m.set((8, 12, 'V'), (11, 12, 'B'), (12, 12, 'Q'), (12, 11, '#'), (12, 13, '#'), (11, 11, '#'), (11, 13, '#'))
m.set((12, 2, 'b'), (12, 1, '#'), (12, 3, '#'))
m.set((13, 2, 'L'))
m.rect(14, 1, 20, 7).set((19, 1, 'O'), (19, 3, ' '), (19, 4, ' '), (19, 5, 'S'), (19, 6, '#'), (15, 3, 'R'), (17, 6, 'R'))
m.set((20, 8, 'G'))
for x in range(15, 20): m.set((x, 8, 'O'), (x, 9, 'R'))
m.set((20, 9, ' '), (14, 9, '.'), (14, 10, 'C'), (14, 11, '.'), (14, 12, '.'), (15, 12, 'L'))
m.rect(16, 11, 20, 13).set((17, 11, 'R'), (20, 12, 'D'), (18, 13, '^'))
place_traps(m, [(1, 8), (8, 7), (17, 2)], [(4, 3), (9, 8), (16, 4)])
add('bavaria-02', 'bavaria', 'Project Beta', 'entry-project-2', m)

# ─────────────────────────────────────────────────────────────────────────────
# TIBET 1 — Experience Vault
#  * A spike maze with a checkpoint; a plate drop at its far end opens the gate down.
#  * One boulder, two fires: six pushes clear the corridor to the key chest.
#  * Exit cave: diamonds under boulders, and a lever that swaps the doors between a
#    red chest and the exit.
# ─────────────────────────────────────────────────────────────────────────────
m = Map()
m.rect(1, 1, 5, 6).set((1, 1, '@'), (2, 1, ' '), (3, 2, 'R'), (2, 5, 'R'), (4, 4, 'O'), (4, 5, 'R'))
m.set((6, 3, '.'))
m.rect(7, 1, 20, 6)
for x, y in [(8, 2), (8, 3), (8, 4), (8, 5), (10, 1), (10, 2), (10, 3), (10, 4), (12, 3), (12, 4), (12, 5), (12, 6),
             (14, 1), (14, 2), (14, 3), (14, 5), (16, 2), (16, 3), (16, 4), (16, 5), (16, 6)]:
    m.set((x, y, '^'))
m.set((9, 6, 'K'), (11, 1, 'R'), (13, 6, 'R'), (15, 4, 'R'), (17, 1, 'R'))
m.set((18, 1, 'O'), (18, 2, '.'), (18, 3, ' '), (18, 4, ' '), (18, 5, 'S'), (18, 6, '#'), (19, 6, 'R'))
m.set((3, 7, 'G'))
m.rect(1, 8, 3, 8).set((2, 9, ' '), (1, 9, '.'))
m.set((3, 9, 'O'), (4, 9, ' '), (5, 9, 'F'), (6, 9, ' '), (7, 9, 'F'), (8, 9, ' '), (8, 10, ' '), (9, 9, ' '), (10, 9, 'C'))
m.rect(1, 10, 2, 13).rect(3, 11, 10, 13).set((2, 12, 'R'), (6, 12, 'R'), (9, 11, 'R'), (5, 11, 'O'), (5, 13, '^'))
m.set((11, 12, 'L'))
m.rect(12, 8, 20, 13).set((14, 9, 'O'), (14, 10, 'R'), (17, 9, 'O'), (17, 10, 'R'), (13, 12, 'R'), (19, 9, 'R'),
                          (15, 12, '^'), (16, 12, '^'), (18, 11, '^'), (16, 8, 'K'))
m.set((20, 13, 'D'), (20, 12, 'B'), (19, 13, '#'), (19, 12, '#'))
m.set((20, 8, 'b'), (20, 9, '#'), (19, 8, '.'), (20, 6, '#'))
m.g[7][20] = 'Q'
m.set((12, 13, 'V'))
place_traps(m, [(2, 4), (11, 6), (3, 12), (16, 11)], [(1, 3), (10, 5), (7, 12), (13, 11)])
add('tibet-01', 'tibet', 'Experience Vault', 'entry-job-1', m)

# ─────────────────────────────────────────────────────────────────────────────
# TIBET 2 — Achievement Cave  (everything at once)
#  * Visit the cave below before taking the diamond under the boulder stack.
#  * Two plates for the gate: a plate drop in the lower cave and a two-fire push chain.
#  * Key 1 in a chest behind the gate, key 2 in a chest at the end of a one-way vault.
#  * A lever opens the blue door to the vault but closes the orange door behind you.
# ─────────────────────────────────────────────────────────────────────────────
m = Map()
m.rect(1, 1, 4, 6).set((1, 1, '@'), (2, 1, ' '), (3, 2, 'O'), (3, 3, 'O'), (3, 4, 'R'), (1, 5, 'R'))
m.set((3, 7, ' '))
m.rect(1, 8, 7, 13).set((3, 8, ' '), (3, 9, ' '), (3, 10, ' '), (3, 11, ' '), (3, 12, ' '),
                        (6, 8, 'O'), (6, 10, ' '), (6, 11, ' '), (6, 12, 'S'), (1, 10, 'R'), (5, 13, 'R'), (7, 9, 'Q'))
m.set((5, 1, 'O'), (6, 1, ' '), (7, 1, 'F'), (8, 1, ' '), (9, 1, 'F'), (10, 1, ' '))
for y in range(2, 6): m.set((10, y, ' '))
m.set((10, 6, 'S'))
m.rect(11, 1, 15, 6).set((11, 1, ' '), (13, 3, 'R'), (15, 6, 'R'), (12, 5, '^'), (14, 2, '^'))
m.set((16, 4, 'G'))
m.rect(17, 1, 20, 6).set((20, 1, 'C'), (18, 3, 'R'), (19, 2, '^'), (18, 5, '^'))
m.set((13, 7, 'L'))
m.rect(9, 8, 20, 9).set((10, 8, 'R'), (12, 9, 'K'), (14, 8, 'B'), (14, 9, '#'), (11, 8, 'V'))
for x in (15, 16, 17, 18): m.set((x, 9, 'R'), (x, 8, 'O'))
m.set((14, 8, 'B'), (15, 8, ' '), (19, 9, ' '), (19, 8, '#'), (20, 8, '#'), (20, 9, 'C'))
for x in (15, 16, 17, 18): m.set((x, 8, 'O'))
m.set((14, 8, 'B'))
m.set((14, 8, '#'), (14, 9, 'B'))                 # blue door into the vault
m.rect(15, 10, 20, 13, '#')
m.rect(9, 10, 12, 10, '#').set((13, 10, 'b'), (14, 10, '#'))   # orange door to the lower hall
m.rect(9, 11, 14, 13).set((10, 12, 'R'), (12, 11, 'O'), (12, 12, 'R'), (14, 13, 'R'))
m.set((19, 10, ' '), (19, 11, 'L'))               # vault end: key 2 opens the way down
m.rect(16, 12, 20, 13).set((17, 12, 'R'), (20, 13, 'D'), (18, 13, '^'))
place_traps(m, [(2, 6), (14, 4), (17, 2), (10, 11)], [(1, 3), (12, 3), (19, 4), (18, 12)])
add('tibet-02', 'tibet', 'Achievement Cave', 'entry-achievement-1', m)

out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src', 'data', 'levels.json')
with open(out, 'w') as f:
    json.dump(LEVELS, f, indent=2)
for l in LEVELS:
    print(f"--- {l['id']}  (all {l['required']} reds required)")
    print('    ' + ''.join(str(i % 10) for i in range(W)))
    for y, r in enumerate(l['grid']):
        print(f'{y:2d}  {r}')
