"""Write floor-midnight.css and bookings-midnight.css: the Floor's Midnight (with Pick a table, Move / Merge, Event tables
and Edit layout) and the Bookings app's (the waitlist, the reservations, and the New / Edit reservation and waitlist
forms): Update Pack 10, A (02_screens 01-06).

Run it after any colour change in floor.css, floor-edit.css or bookings.css:   python3 tools/floor_midnight.py

How it works (as tools/qr_midnight.py)
 1. Every rule in the app's stylesheets that sets a colour gets a Midnight twin, scoped to html[data-app-theme="midnight"]
    .floor-app (.bookings-app), each colour the one the pack's Midnight screens draw where the Light screens (Packs 8 and 9)
    draw it, by what it colours: SURFACE for backgrounds, TEXT for words and icons, LINE for edges and lines. Inside the
    pop-ups and the menus (POP) a white turns the raised navy and the pop-up's grey the panels' navy, as drawn.
    A colour with none of its own here stays as it is (listed when the script runs).
 2. TOKENS last: the exact colours where one Light colour turns two ways, and the pack's own looks: the table states
    (A2: bill printed free's navy with a 3 px gold edge, reserved a little more grey), the switch, the chosen area, the
    time wheels' band, the pager chips and the status words (A3).
"""
import os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import midnight as M

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = 'html[data-app-theme="midnight"]'
APPS = {
  'floor': {'src': ['floor.css', 'floor-edit.css'], 'out': 'floor-midnight.css', 'cls': '.floor-app'},
  'bookings': {'src': ['bookings.css'], 'out': 'bookings-midnight.css', 'cls': '.bookings-app'},
}
# ---------- the pack's Midnight colours (A1: page #0B1220, panels #121B2D, raised #1B2539, lines #28344C, hairline
# #1F2A40, words #F1F4FA / #C5CEDD / #8D97AB, picked #E9EEF8 with dark words #0B1220, blue #2F6FDE, links #8FB2FF,
# due / late #FFA066; delete #3A1418 with #FF9C9C words and a #7A3036 edge), measured where each Light colour is drawn ----------
SURFACE = {
  '#FFFFFF': '#121B2D', '#F3F4F7': '#0B1220', '#F6F7F9': '#0B1220', '#FAFAFB': '#0F1727', '#F7F7F8': '#1B2539',
  '#F1EFEC': '#1B2539', '#F1F0EE': '#1B2539', '#F5F4F2': '#1B2539', '#F5F5F4': '#1B2539', '#F3F4F6': '#1B2539', '#EEEDEB': '#1B2539',
  '#EDEFF3': '#1B2539', '#F0EFED': '#1B2539', '#EEF0F4': '#1B2539', '#E2E5EA': '#1B2539', '#EDEBE8': '#28344C', '#EEEEEC': '#1B2539',
  '#E7E5E2': '#1B2539', '#E7E5E4': '#28344C', '#D6D3CF': '#28344C', '#C9C6C2': '#34405A', '#D3D6DC': '#24304A', '#ECEBE9': '#172134',
  '#1C1917': '#E9EEF8', '#292524': '#E9EEF8', '#403D3C': '#D2D7E1', '#3F3B37': '#C5CEDD', '#1F2937': '#E9EEF8',
  '#2F6FDE': '#2F6FDE', '#1E4FB8': '#2F6FDE', '#2A62C6': '#2A62C6', '#2A63C7': '#2A62C6', '#2F7D4F': '#2F7D4F', '#DC2626': '#3A1418',
  '#C9DBFB': '#1B3768', '#FEF3C2': '#121B2D', '#E1DFDB': '#323A4A',
  '#EEF4FF': '#24365E', '#E3ECFC': '#132342', '#EAF1FD': '#1B2539', '#EAF1FC': '#142E57', '#E5EDFC': '#24365E', '#E6EEFC': '#24365E',
  '#DCE8FB': '#142E57', '#E2EBFA': '#162745', '#F5F8FF': '#142C57', '#CFE0FB': '#24365E',
  '#FDECEC': '#3A1418', '#FFEDD5': '#422C10', '#FFF1E8': '#422C10', '#FFF4DB': '#FFF4DB',
  '#EDE7FE': '#221D3D', '#F3EEFF': '#221D3D',
  '#E7A3A6': '#5A2A32', '#8A8480': '#5A6782', '#86AAED': '#4F7FD6', '#A4A3A2': '#636976'}
TEXT = {
  '#1C1917': '#F1F4FA', '#292524': '#F1F4FA', '#36312D': '#C5CEDD', '#44403C': '#C5CEDD', '#57534E': '#C5CEDD', '#615C57': '#C5CEDD',
  '#6B6560': '#8D97AB', '#78716C': '#8D97AB', '#8A847E': '#8D97AB', '#6B6478': '#8D97AB',
  '#A8A29E': '#7A869C', '#9A9895': '#7A869C', '#B4AEA8': '#5A6782', '#B5B0AA': '#5A6782', '#B9B2C2': '#6B7590', '#C4C0BC': '#5E6880',
  '#C9C4BE': '#5A6782', '#C9C4BF': '#5A6782', '#D1D0CE': '#4A5468', '#D6D3D1': '#4A5468',
  '#1E4FB8': '#8FB2FF', '#2F6FDE': '#8FB2FF', '#93C5FD': '#2F6FDE',
  '#123572': '#E6EEFF', '#4F3D03': '#F1F4FA', '#836604': '#FFD27A', '#5B5550': '#A0A8B8',
  '#15803D': '#7EE2A8', '#C42B1C': '#FF9C9C', '#C62828': '#FF9C9C', '#B4232A': '#FF8A8A', '#B91C1C': '#FF8A8A', '#9F1D14': '#F2A19B',
  '#DC2626': '#FF9C9C', '#C2410C': '#FFA066', '#EA580C': '#FFA066', '#5B21B6': '#C9B8FF', '#8A5300': '#8A5300',
  '#8799B7': '#586C8F', '#8DA6DB': '#596A8E', '#868380': '#92959C', '#9C9895': '#81848A', '#CBDBF6': '#CBDBF6', '#FFFFFF': '#FFFFFF'}
LINE = {
  '#D3CFCA': '#34405A', '#86AAED': '#4F7FD6', '#E3C04E': '#FFD27A', '#B7B1AB': '#5A6782', '#E59A9C': '#C2545E',
  '#DEDAD5': '#28344C', '#DFDBD6': '#28344C', '#E7E7E9': '#323B4D', '#E7E5E4': '#28344C', '#E7E5E2': '#28344C', '#EEECE9': '#28344C',
  '#E1E3E8': '#28344C', '#ECEDEE': '#28344C', '#EAEAEC': '#28344C', '#E4E5E7': '#28344C', '#F1F1F2': '#28344C', '#DDDEE1': '#28344C',
  '#D4D4DA': '#28344C', '#D6D3CF': '#28344C', '#D6D3D1': '#28344C', '#C9CED6': '#28344C', '#E2DFDB': '#28344C', '#CBC6C0': '#5A6782',
  '#C9C4BE': '#5A6782', '#CFC9C3': '#5A6782', '#C9D7EF': '#24365E', '#E2EBFA': '#162745',
  '#9DBCF2': '#285FBD', '#B9CFF5': '#285FBD', '#CADCFB': '#285FBD', '#C9DBFB': '#285FBD', '#B6CDF4': '#285FBD', '#A9C4F0': '#285FBD',
  '#8FB2EE': '#4F7FD6', '#C2D4F5': '#304D82', '#D3D0CC': '#1F2A3F',
  '#F2B8B5': '#7A3036', '#F3B5B0': '#7A3036', '#F5C2C2': '#7A3036', '#EBA3A6': '#7A3036', '#FDBA74': '#7A4A1C', '#F8C9A0': '#7A4A1C',
  '#D9CCFB': '#3B2F6B', '#E4DCEE': '#28344C',
  '#2F6FDE': '#2F6FDE', '#2A62C6': '#2A62C6', '#1C1917': '#E9EEF8', '#DC2626': '#FF9C9C', '#FFFFFF': '#0B1220'}

# ---------- inside the pop-ups and menus: white turns the raised navy, the pop-up's grey the panels' navy ----------
POP = ('.fl-pop', '.bl-pop', '.bk-pad')
POP_SURFACE = {'#FFFFFF': '#1B2539', '#F3F4F7': '#121B2D'}
MISSING = {}

def hexof(c): return '#%02X%02X%02X' % tuple(int(round(v)) for v in c[:3])
def swap(v, table, kind):
    def one(m):
        c = M.parse(m.group(0))
        if not c or c[3] == 0: return m.group(0)
        h = hexof(c)
        # (a see-through colour: a dark dimming or shadow gets deeper on the dark; a light or coloured one stays as it is)
        if c[3] < 0.9:
            r, g, b = c[:3]
            if max(r, g, b) < 80: return M.fmt((0, 0, 0, min(.7 if kind == 'surface' else 1, c[3] * (2 if kind == 'surface' else 2.4))))
            return m.group(0)
        if h in table:
            d = M.parse(table[h])
            return M.fmt(d[:3] + (c[3],))
        MISSING.setdefault((kind, h), 0); MISSING[(kind, h)] += 1
        return m.group(0)
    return M.COLOR_RE.sub(one, v)

def shadow_swap(v, table):
    # (a drop shadow, see-through, under a raised thing: black on the dark, whatever its colour in Light (as drawn); a
    # ring, a halo or a glow with no offset keeps its colour)
    imp = v.strip().endswith('!important'); body = v.replace('!important', '').strip()
    out = []
    for layer in M.split_top(body, ','):
        m = M.COLOR_RE.search(layer); c = M.parse(m.group(0)) if m else None
        if c and 0 < c[3] < 0.9 and 'inset' not in layer:
            parts = [t for t in M.split_top(M.COLOR_RE.sub('', layer), ' ') if t]
            if len(parts) >= 2 and parts[1] not in ('0', '0px'):
                out.append(layer.replace(m.group(0), M.fmt((0, 0, 0, min(1, c[3] * 2.4))))); continue
        out.append(swap(layer, table, 'shadow'))
    return ','.join(out) + ('!important' if imp else '')

PROPS = {'color': ('text', TEXT), 'fill': ('text', TEXT), 'stroke': ('text', TEXT), 'caret-color': ('text', TEXT),
         'background': ('surface', SURFACE), 'background-color': ('surface', SURFACE), 'background-image': ('surface', SURFACE),
         'border': ('line', LINE), 'border-top': ('line', LINE), 'border-right': ('line', LINE), 'border-bottom': ('line', LINE),
         'border-left': ('line', LINE), 'border-color': ('line', LINE), 'border-top-color': ('line', LINE), 'border-right-color': ('line', LINE),
         'border-bottom-color': ('line', LINE), 'border-left-color': ('line', LINE), 'outline': ('line', LINE), 'outline-color': ('line', LINE),
         'box-shadow': ('shadow', LINE), 'text-decoration-color': ('text', TEXT)}

def scoper(cls):
    def scope(s):
        m = re.match(r'html((?:\[[^\]]*\]|:[\w-]+(?:\([^)]*\))?)*)\s+(.*)', s)       # html[data-nav="bar"] .x
        if m: return f'{P}{m.group(1)} {cls} {m.group(2)}'
        if s.startswith((cls, 'dialog' + cls)): return f'{P} {s}'                      # (the app itself)
        return f'{P} {cls} {s}'
    return scope
def twins(app):
    A = APPS[app]; scope = scoper(A['cls']); blocks = []
    for src in A['src']:
        css = open(os.path.join(ROOT, src), encoding='utf-8').read()
        for ctx, sels, decls in M.rules(css):
            if any('print' in c for c in ctx): continue
            pops = [s for s in sels if any(k in s for k in POP)]
            for group, inside in ((pops, True), ([s for s in sels if s not in pops], False)):
                if not group: continue
                out = []
                for p, v in decls:
                    p = p.lower()
                    if p not in PROPS or not M.COLOR_RE.search(v): continue
                    kind, table = PROPS[p]
                    if inside and kind == 'surface': table = {**table, **POP_SURFACE}
                    # (a colour that stays is written too, so the twins keep the light rules' cascade: .on over its base)
                    out.append(f'{p}:{shadow_swap(v, table) if kind == "shadow" else swap(v, table, kind)}')
                if out:
                    rule = ','.join(scope(s) for s in group) + '{' + ';'.join(out) + '}'
                    for c in reversed(ctx): rule = f'{c}{{{rule}}}'
                    blocks.append(rule)
    return blocks

# ---------- the exact colours (the pack's screens) where a Light colour turns two ways, and the pack's own looks ----------
DARK = '#0B1220'
def floor_tokens():
    out = []; scope = scoper('.floor-app')
    def R(sels, *decls): out.append(','.join(scope(x.strip()) for x in sels.split(',')) + '{' + ';'.join(f'{p}:{v}' for p, v in decls) + '}')
    u = lambda n: f'calc({n} * var(--fu))'
    RAISED, EDGE = '#1B2539', '#34405A'
    # the Floor's page on the page's navy (F01); Pick a table's on the panels' navy (N05-N07, B11)
    R('.floor-app', ('background', '#0B1220'))
    R('.fl-root[data-mode="reserve"]', ('background', '#121B2D'))
    # ===== the top row (F01): Back, Home and Waitlist raised; the areas' names quieter; the picked area, the menu button,
    # the party pill and the From tag light with dark words (A1); the booking badges navy (dark on the picked area)
    R('.fl-back,.fl-wait,.fl-home', ('background', f'{RAISED}!important'))
    R('.fl-area', ('color', '#C5CEDD'))
    R('.fl-area.on,.fl-menu-btn,.fl-ctx,.fl-from', ('color', f'{DARK}!important'))
    R('.fl-area.on .fl-free,.fl-area.on .fl-free b', ('background', '#D2D7E1'), ('color', DARK))
    R('.fl-badge', ('background', '#24365E'), ('color', '#B9CEFF'), ('box-shadow', f'0 0 0 {u(2)} #0B1220'))
    R('.fl-area.on .fl-badge', ('background', '#0B1220'), ('color', '#E9EEF8'), ('box-shadow', f'0 0 0 {u(2)} #E9EEF8'))
    R('.fl-wait em', ('color', '#B9CEFF'))
    R('.fl-arrow', ('background', f'{RAISED}!important'), ('color', '#F1F4FA!important'), ('box-shadow', f'inset 0 0 0 1px #323B4D,0 {u(2)} {u(6)} rgba(0,0,0,.14)'))
    R('.fl-root[data-mode="mm"] .fl-arrow,.fl-root[data-mode="items"] .fl-arrow,.fl-root[data-mode="evpick"] .fl-arrow', ('background', '#0B1220!important'))
    # ===== A2: the table states, their legend squares and Move / Merge's chips; the server's initials dark with light
    # words, the edge in the table's own colour; the time on a table in its state's colour
    R('.fl-t.bill', ('background', '#121B2D!important'), ('box-shadow', f'inset 0 0 0 {u(3)} #FFD27A,0 {u(3)} {u(6)} rgba(0,0,0,.14),0 {u(10)} {u(22)} rgba(0,0,0,.17)'))
    R('.fl-t.bill .fl-no,.fl-t.bill .fl-ln.due b', ('color', '#F1F4FA'))
    R('.fl-sw.bill', ('background', '#121B2D'), ('box-shadow', f'inset 0 0 0 {u(2)} #FFD27A'))
    R('.fl-srv,.fl-t.bill .fl-srv', ('background', '#0B1220'), ('color', '#E9EEF8'))
    R('.fl-t.occupied .fl-ln.time,.fl-t.occupied .fl-ln.seat,.fl-t.occupied .fl-ln.due,.fl-ln.qr', ('color', '#A9C4F7'))
    R('.fl-t.bill .fl-ln.time', ('color', '#FFD27A'))
    R('.fl-t.reserved .fl-no,.fl-t.reserved .fl-ln.who b', ('color', '#D9DEE8'))
    # needs attention (F01): blue in the centre to red at the edge, as drawn; the number and the seats icon pink, the
    # rest in the occupied colours; the call white-pink on a dark red
    R('.fl-t.attn', ('background', 'radial-gradient(closest-side,#223360 8%,#262E59 45%,#30294D 70%,#432236 100%,#4D1F2D 125%)!important'))
    R('.fl-t.attn.rect,.fl-t.attn.square', ('background', 'radial-gradient(farthest-side,#223360 8%,#262E59 45%,#30294D 70%,#432236 100%,#4D1F2D 125%)!important'))
    R('.fl-t.attn', ('box-shadow', f'inset 0 0 0 {u(2)} #C2545E,0 0 {u(32)} 0 rgba(194,84,94,.6)'), ('animation-name', 'fl-glow-m'))
    R('.fl-sw.attn', ('background', 'radial-gradient(closest-side,#CADAFA 20%,#F2BCC1 100%)'), ('box-shadow', f'inset 0 0 0 {u(1.5)} #E59A9C,0 0 {u(5)} {u(1.5)} rgba(229,83,90,.28)'))   # (its legend square as in Light, as drawn)
    R('.fl-t.attn .fl-no', ('color', '#FFD9DC'))
    R('.fl-t.attn .fl-ln.seat,.fl-t.attn .fl-ln.due', ('color', '#A9C4F7'))
    R('.fl-t.attn .fl-ln.seat .fi', ('color', '#FFD9DC'))
    R('.fl-t.attn .fl-ln.time', ('color', '#F3B8BE'))
    R('.fl-t.attn .fl-ln.due b', ('color', '#E6EEFF'))
    R('.fl-call', ('background', '#2A1416'))
    R('.fl-call .fi', ('color', '#FFD9DC'))
    R('.fl-next', ('background', RAISED))
    R('.fl-lg b', ('color', '#C5CEDD'))
    # (EVT2) a table's bookings in the event's time: gold on the navy, as drawn
    R('.fl-bktag', ('background', '#121B2D'), ('color', '#FFD27A'))
    # ===== Pick a table (N05-N07) and Seat now (B11): the areas' names light, an area with nothing for the party grey;
    # Join tables' switch off on the raised navy; the tables that can't be picked greyed as drawn; the legend's squares
    R('.fl-root[data-mode="reserve"] .fl-area', ('color', '#F1F4FA'))
    R('.fl-root[data-mode="reserve"] .fl-area.dim,.fl-area.dim .fl-free.rs', ('color', '#A09E9C'))
    R('.fl-top.rs .fl-back', ('background', '#121B2D!important'))
    R('.fl-root[data-mode="reserve"] .fl-arrow', ('background', '#121B2D!important'), ('color', '#9FB8EF!important'))
    R('.fl-root[data-mode="reserve"] .fl-area.on .fl-free.rs', ('background', '#C6CBD7'), ('color', DARK))
    R('.fl-join i', ('background', RAISED))
    R('.fl-join.on i', ('background', '#2F6FDE'))
    R('.fl-t.rs.na .fl-no,.fl-t.rs.na .fl-ln', ('color', '#A09E9D'))
    R('.fl-sw.r-bk', ('background', RAISED))
    R('.fl-sw.r-oc', ('background', '#142C57'))
    R('.fl-hint', ('color', '#B4B3B2'))
    # ===== the menu (F02): on the panels' navy, the Floor dimmed behind it (the menu button stays above it, light); the
    # icons light on raised squares
    R('.fl-catch', ('background', 'rgba(1,6,16,.62)'))
    R('.fl-menu-btn.on', ('background', '#E9EEF8!important'), ('z-index', '22'))
    R('.fl-mi-ic,.fl-mi.app .fl-mi-ic,.fl-mi.blue .fl-mi-ic', ('background', RAISED), ('color', '#F1F4FA'))
    R('.fl-mi em', ('background', '#24365E'), ('color', '#B9CEFF'))
    # ===== the Floor's pop-ups (F04-F07): the Light dimming; the pop-up on the panels' navy with a hairline, its cards
    # raised; the round icons as in Light; the buttons raised with white words, the main one blue, a delete dark red
    R('.fl-scrim', ('background', 'rgba(15,23,42,.42)'))
    R('.fl-pop', ('box-shadow', f'inset 0 0 0 1px #28344C,0 {u(30)} {u(80)} rgba(0,0,0,.5)'))
    R('.fl-card', ('background', RAISED))
    R('.fl-x', ('background', f'{RAISED}!important'))
    R('.fl-pop-ic', ('background', '#E7E5E2'), ('color', '#36312D'))
    R('.fl-pop-ic.red', ('background', '#FDECEC'), ('color', '#C42B1C'))
    R('.fl-pop-ic.blue', ('background', '#E3ECFC'), ('color', '#1E4FB8'))
    R('.fl-pop-ic.orange', ('background', '#FFF1E8'), ('color', '#C2410C'))
    R('.fl-btn.red,.fl-btn.orange,.fl-btn.blue,.fl-btn.white', ('background', f'{RAISED}!important'), ('color', '#F1F4FA!important'), ('box-shadow', f'inset 0 0 0 {u(1.5)} {EDGE}'))
    R('.fl-btn.danger', ('background', '#3A1418!important'), ('color', '#FF9C9C!important'), ('box-shadow', f'inset 0 0 0 {u(1.5)} #7A3036'))
    R('.fl-in-chip,.fl-ochip', ('background', '#24365E'), ('color', '#B9CEFF'), ('box-shadow', 'none'))
    R('.fl-note b,.fl-sum small', ('color', '#C5CEDD'))
    R('.fl-who .fi', ('color', '#78716C'))
    R('.fl-meta .fi', ('color', '#57534E'))
    R('.fl-meta>div+div', ('box-shadow', 'inset 1px 0 0 #EEECE9'))
    R('.fl-meta.big b.green', ('color', '#F1F4FA'))
    R('.fl-meta.big span,.fl-frees span', ('color', '#78716C'))
    R('.fl-ask span', ('color', '#615C57'))
    R('.fl-frees em', ('color', '#1E4FB8'))
    R('.fl-frees-ic', ('background', '#E3ECFC'), ('color', '#1E4FB8'))
    R('.fl-track', ('background', '#EDEBE8'))
    R('.fl-track>i', ('background', '#86AAED'))
    R('.fl-warn', ('background', RAISED), ('color', '#C5CEDD'))
    R('.fl-warn b', ('color', '#F1F4FA'))
    R('.fl-btn.white .fl-b2 small', ('color', '#707A8E'))
    R('.fl-btn.solid .fl-b2 small', ('color', '#758DB7'))
    # ===== Move / Merge (MM1-MM6b), Event tables (EVT2, EVT2b) and Edit layout's pop-ups: the darker dimming; the pop-up
    # on the page's navy with no hairline, its cards, its white buttons and X on the panels' navy (15 of the 19 screens;
    # MM6b, EL7, EL12 and EVT2b draw the pop-up raised); the round icons on dark tints; the tables' chips on dark tints
    R('.fl-scrim:has(.fl-pop.mm),.fl-scrim:has(.fl-pop.evask)', ('background', 'rgba(1,6,16,.62)'))
    R('.fl-pop.mm,.fl-pop.evask', ('background', '#0B1220'), ('box-shadow', f'0 {u(30)} {u(80)} rgba(0,0,0,.5)'))
    R('.fl-pop.mm .fl-card,.fl-pop.evask .fl-card', ('background', '#121B2D'))
    R('.fl-pop.mm .fl-x,.fl-pop.evask .fl-x,.fl-pop.mm .fl-btn.white,.fl-pop.evask .fl-btn.white', ('background', '#121B2D!important'))
    R('.fl-pop-ic.mm,.fl-pop-ic.mm.blue', ('background', '#142E57'), ('color', '#9EBCF0'))
    R('.fl-pop-ic.mm.red', ('background', '#571414'))
    R('.fl-pop-ic.mm.orange,.fl-pop-ic.evbk', ('color', '#F8B295'))
    # a picked table (MM1-MM3, EVT2): the blue ring, a navy halo; its tick with a white ring (in Pick a table, a navy ring)
    R('.fl-root[data-mode="mm"] .fl-t.sel,.fl-root[data-mode="items"] .fl-t.sel,.fl-root[data-mode="evpick"] .fl-t.sel', ('box-shadow', f'inset 0 0 0 {u(3)} #2F6FDE,0 0 0 {u(7)} #102141,0 {u(8)} {u(18)} rgba(0,0,0,.24)'))
    R('.fl-tick', ('border-color', '#28344C'))
    R('.fl-root[data-mode="mm"] .fl-tick,.fl-root[data-mode="items"] .fl-tick,.fl-root[data-mode="evpick"] .fl-tick', ('border-color', '#FFFFFF'))
    # the areas' names light, "‹ Floor" (or "‹ New event") on the panels' navy
    R('.fl-area.mm', ('color', '#F8F7F7'))
    R('.fl-mmt .fl-back', ('background', '#121B2D!important'))
    R('.fl-tchip.occ', ('background', '#142C57'), ('color', '#9EBCF0'))
    R('.fl-tchip.bill', ('background', '#423910'), ('color', '#F8DC81'))
    R('.fl-mminfo,.fl-mminfo b', ('color', '#DCDBDA'))
    R('.fl-mmc small,.fl-mmsel small,.fl-mmsel.ev small', ('color', '#B4B3B2'))
    R('.fl-mmsel>i,.fl-mmsel.ev em,.fl-mmb:disabled,.fl-btn.solid:disabled', ('color', '#A09E9D!important'))
    R('.fl-btn.redtint', ('background', '#571414!important'))
    # ===== Edit layout (F00, EL1-EL19): the side arrows on the panels' navy with light blue arrows; the picked area's
    # pencil dark on a grey; the bottom strip, its tiles and the table's bar raised (Several and the delete on tints);
    # Undo / Redo light (greyed when off); the quiet words as drawn
    R('.fe-canvas .fl-arrow', ('background', '#121B2D!important'), ('color', '#9FB8EF!important'))
    R('.fe-pen', ('background', '#C6CBD7'), ('color', DARK))
    R('.fe-strip,.fe-bar', ('background', RAISED))
    R('.fe-strip>b', ('color', '#DCDBDA'))
    R('.fe-add,.fe-bi,.fe-bi[aria-disabled="true"],.fe-shape', ('background', f'{RAISED}!important'))
    R('.fe-page', ('background', RAISED))
    R('.fe-add.several,.fe-act.blue', ('background', '#142D57!important'))
    R('.fe-bi.del,.fe-act.red', ('background', '#571414!important'))
    R('.fe-ur', ('color', '#F8F7F7!important'))
    R('.fe-ur:disabled', ('color', '#A09E9C!important'))
    R('.fe-bi.wheel small,.fe-will small,.fe-nf small,.fe-hint,.fe-cap2,.fe-qrs figcaption,.fe-qto,.fl-setup small,.fe-page small,.fe-opt small', ('color', '#B4B3B2'))
    R('.fe-qrs svg.plain text', ('fill', '#B4B3B2'))
    R('.fe-cap2 b', ('color', '#CDCCCB'))
    R('.fe-qrs p,.fe-qrs p b', ('color', '#DCDBDA'))
    R('.fe-will,.fe-names.copy .fe-will', ('background', '#142C57'))
    R('.fe-will.bad', ('background', '#571414'))
    R('.fe-opt.on', ('background', '#142C57!important'))
    R('.fl-setup-ic', ('background', '#142C57'))
    # ===== the toast: light with dark words (A1)
    R('.fl-toast', ('color', DARK))
    R('.fl-toast button.x', ('color', f'{DARK}!important'))
    return out
def bookings_tokens():
    out = []; scope = scoper('.bookings-app')
    def R(sels, *decls): out.append(','.join(scope(x.strip()) for x in sels.split(',')) + '{' + ';'.join(f'{p}:{v}' for p, v in decls) + '}')
    u = lambda n: f'calc({n} * var(--fu))'
    RAISED, EDGE = '#1B2539', '#34405A'
    # ===== the Bookings app (B01-B14) =====
    # the top: "‹ Floor" a blue link on the page (as drawn); Home and the Floor pill raised; the switch on a navy track,
    # the open tab light with dark words and its icon blue (A3)
    R('.bl-top', ('background', '#0B1220'))
    R('.bk-back.bl-floor', ('background', 'transparent!important'), ('box-shadow', 'none'), ('color', '#8FB2FF'))
    R('.bl-home,.bl-tofloor', ('background', f'{RAISED}!important'))
    R('.bl-tabs', ('background', '#121B2D'))
    R('.bl-tabs button.on', ('background', '#E9EEF8!important'), ('color', f'{DARK}!important'))
    R('.bl-tabs .on .fi', ('color', '#2F6FDE'))
    # the filters: their icons as drawn; the menus on the panels' navy, the picked one light with dark words
    R('.bl-dd>.fi', ('color', '#57534E'))
    R('.bl-menu.fl button.on,.bl-menu.fl button.on em', ('background', '#E9EEF8!important'), ('color', DARK))
    R('.bl-days>button:not(.bl-pick) small', ('color', '#B4B3B2'))
    R('.bl-cal-g button.off', ('color', '#A09E9C'))
    R('.bl-cal-n', ('color', '#B4B3B2'))
    # the list: the place in the queue a light circle with a dark number; the picked row a lighter navy; the pager chips
    # violet as drawn; the section titles quieter; the guests' counts secondary
    R('.bl-pos', ('background', '#E9EEF8'), ('color', DARK))
    R('.bl-row.on', ('background', '#16213A!important'), ('box-shadow', f'inset 0 0 0 {u(2)} #8FB2FF,0 {u(1)} {u(2)} rgba(0,0,0,.12),0 {u(2)} {u(6)} rgba(0,0,0,.1)'))
    R('.bl-row.past.on', ('box-shadow', f'inset 0 0 0 {u(2)} #8FB2FF'))
    R('.bl-pg', ('background', '#2A2350'))
    R('.bl-pg.none', ('background', 'transparent'))
    R('.bl-sec', ('color', '#8D97AB'))
    R('.bl-who>span b', ('color', '#C5CEDD'))
    R('.bl-tm small', ('color', '#6B6375'))
    R('.bl-time b', ('color', '#F1F4FA'))
    # the details: Edit raised; the lines secondary; Messages, and a failed message red as drawn; the tiles' "None" grey
    R('.bl-edit', ('background', f'{RAISED}!important'), ('border-color', f'{EDGE}!important'))
    R('.bl-lines p,.bl-lines p b', ('color', '#C5CEDD'))
    R('.bl-ml', ('color', '#C5CEDD'))
    R('.bl-msg.no', ('color', '#C42B1C'))
    R('.bl-line.msgs>em', ('color', '#7B6E8C'))
    R('.bl-tile>b.off,.bl-tile>b.off em,.bl-tile>b.off .fi', ('color', '#A8A29E'))
    # the wait ring: the track and the arc as drawn (B01, B02); its number readable (drawn dark on dark)
    R('.bl-track', ('stroke', '#EEEAF2'))
    R('.bl-arc', ('stroke', '#2F6FDE'))   # (owner, 9 Dec 2026: the on-time arc is the app's blue, not B01's near-black)
    R('.bl-ring small,.bl-ring.o small', ('color', '#6B6375'))
    R('.bl-ring.o .bl-arc', ('stroke', '#EA580C'))   # (the late ring's arc as in Light, its number orange, as drawn)
    R('.bl-bar.no', ('background', '#C42B1C'))
    # the buttons: Notify and Buzz raised with white words (as the Floor's); a disabled one with the drawn light edge
    R('.bl-db.blue:not(:disabled)', ('border-color', f'{EDGE}!important'), ('background', f'{RAISED}!important'), ('color', '#F1F4FA!important'))
    R('.bl-db:disabled', ('border-color', '#E7E5E2!important'), ('background', '#151D2E!important'))
    R('.bl-pb.danger', ('background', '#3A1418!important'), ('color', '#FF9C9C!important'), ('box-shadow', f'inset 0 0 0 {u(1.5)} #7A3036'))
    # the pop-ups (B09, B10) and the guests pad (N03): the darker dimming (the pad the Light one, as drawn); on the
    # page's navy, the cards, X and Keep it on the panels' navy (as the Floor's Move / Merge pop-ups); the icon and the
    # warning on a deeper red
    R('.bl-scrim', ('background', 'rgba(1,6,16,.62)'))
    R('.bk-scrim', ('background', 'rgba(15,23,42,.42)'))
    R('.bl-pop,.bk-pad', ('background', '#0B1220'), ('box-shadow', f'0 {u(30)} {u(80)} rgba(0,0,0,.35)'))
    R('.bl-pcard', ('background', '#121B2D'))
    R('.bl-pop .bl-x,.bl-pb.white', ('background', '#121B2D!important'))
    R('.bl-pop-ic,.bl-warn', ('background', '#571414'))
    R('.bl-info,.bl-info b', ('color', '#DCDBDA'))
    R('.bl-sum small', ('color', '#B4B3B2'))
    R('.bl-tno.big', ('background', RAISED), ('border-color', EDGE))
    R('.bl-sq.violet', ('background', '#261457'))
    # ===== the New / Edit reservation and waitlist forms (N01-N10, B12-B14) =====
    # Phone / Walk-in and the days: the picked one on the panels' navy with light words (as drawn)
    R('.bk-seg button.on', ('background', '#121B2D!important'), ('color', '#F8F7F7!important'))
    # the quiet words as drawn: labels' "optional", +91, the pencil, the wheels' other values, the summary's labels
    R('.bk-fl small,.bk-wh-row,.bk-ph small,.bk-sc.off b,.bk-prepay.paid', ('color', '#A09E9D'))
    R('.bk-pre,.bk-pencil,.bk-ph,.bk-sc small,.bw-ph,.bk-guest.none,.bk-panel.bw .bk-free', ('color', '#B4B3B2'))
    R('.bk-free', ('color', '#B4B3B2'))
    R('.bk-free b', ('color', '#DCDBDA'))
    R('.bw-chips button small', ('color', '#A09E9D'))
    R('.bk-pencil', ('fill', '#B4B3B2'))
    R('.bk-guest', ('color', '#9FEFBD'))
    R('.bw-why', ('color', '#C6C5C4'))
    # the time wheels: the picked value on a #24365E band, light blue (A3)
    R('.bk-wh-band', ('background', '#24365E'))
    R('.bk-wh-row.sel', ('color', '#B9CEFF'))
    # the chosen area: a light row with dark words and a blue radio (A3)
    R('.bk-area.on', ('background', '#E9EEF8!important'))
    R('.bk-area.on>b,.bk-area.on>span', ('color', DARK))
    R('.bk-area.on .bk-radio', ('border-color', '#2F6FDE'), ('background', 'radial-gradient(circle,#E9EEF8 0 calc(4.5 * var(--fu)),#2F6FDE calc(4.75 * var(--fu)))'))
    # the guests' − and +: no edge, as drawn
    R('.bk-sb', ('box-shadow', f'0 {u(1)} {u(1.5)} rgba(0,0,0,.24),0 {u(6)} {u(14)} rgba(0,0,0,.14)'))
    # Assign pager raised; a pager picked violet as drawn (A3)
    R('.bk-pager', ('background', f'{RAISED}!important'))
    R('.bk-pager.on', ('background', '#261457!important'))
    # the guests pad: its value on the panels' navy
    R('.bk-pad-v', ('background', '#121B2D'), ('color', '#9FB8EF'))
    R('.bk-key', ('box-shadow', 'none'))
    # the table number badges: the reserved colours (A2)
    R('.bl-tno', ('border-color', '#5A6782'), ('background', '#323A4A'), ('color', '#D9DEE8'))
    # the status words (A3): Seated, Cancelled, No-show, Left
    R('.bl-ps.blue,.bl-st.blue', ('color', '#8FB2FF'))
    R('.bl-ps.red,.bl-st.red', ('color', '#FF8A8A'))
    R('.bl-ps.orange,.bl-st.orange', ('color', '#FFA066'))
    R('.bl-ps.grey,.bl-st.grey', ('color', '#8D97AB'))
    # the toast: light with dark words (A1)
    R('.bk-toast', ('color', DARK))
    return out

def head(app, cls):
    name = {'floor': 'the Floor', 'bookings': 'the Bookings app'}[app]
    return f'''/* Midnight: {name}'s dark theme (Update Pack 10, A). Home on Aurora Dark: the apps use Midnight (themes.js sets
   html[data-app-theme]). Written by tools/floor_midnight.py from {' and '.join(APPS[app]['src'])}: change those and run it
   again rather than editing the colours here. */
/* While it is open: the banner on the page's navy with a hairline and the top bar's shadow (as Orders), the swipe handle
   and the lock button (B: the battery and the padlock as in every app) */
{P}:has(dialog{cls}[open]){{--bar-bg:#0B1220;--bar-blur:none;--bar-line:#1F2A40;--bar-shadow:0 calc(1 * var(--bn-u)) 0 #1F2A40,0 calc(6 * var(--bn-u)) calc(20 * var(--bn-u)) rgba(0,0,0,.45);--bar-text:#F1F4FA;--bar-muted:#C5CEDD;--bar-mark-bg:#D9DFEA;--bar-mark-text:#0B1220;--bar-bat-low-bg:#4A1414;--bar-bat-low:#FF9C9C;--bar-bat-charge:#7EE2A8;--bar-bat-bolt:#0B1220;--bar-pill-bg:#1B2539;--bar-pill-edge:rgba(255,255,255,.06);--bar-pill-text:#F1F4FA;--bar-dot:#16A34A;--bar-off-bg:#3A2008;--bar-off-edge:#7A4A1C;--bar-off-dot:#FFA066;--bar-off-text:#FFC48A}}
{P}:has(dialog{cls}[open]) .home-indicator{{background:rgba(233,238,248,.35)}}
{P}:not([data-nav="bar"]):has(dialog{cls}[open]) .system-lock{{background:#1E2A42;color:#F5F5F4;box-shadow:inset 0 0 0 calc(1.5 * var(--fu)) rgba(255,255,255,.18),0 calc(6 * var(--fu)) calc(16 * var(--fu)) rgba(0,0,0,.5)}}
{P}:not([data-nav="bar"]):has(dialog{cls}[open]) .system-lock:active{{background:#000000}}
{P} {cls}{{color-scheme:dark}}
'''
GLOW = ('@keyframes fl-glow-m{0%{box-shadow:inset 0 0 0 calc(2 * var(--fu)) #C2545E,0 0 calc(32 * var(--fu)) 0 rgba(194,84,94,.6)}'
        '70%{box-shadow:inset 0 0 0 calc(2 * var(--fu)) #C2545E,0 0 calc(48 * var(--fu)) calc(16 * var(--fu)) rgba(194,84,94,0)}'
        '100%{box-shadow:inset 0 0 0 calc(2 * var(--fu)) #C2545E,0 0 calc(32 * var(--fu)) 0 rgba(194,84,94,0)}}\n'
        # (no pulse where Light has none: a picked table, and when the tablet asks for less motion)
        f'{P} .floor-app .fl-root[data-mode="mm"] .fl-t.sel,{P} .floor-app .fl-root[data-mode="items"] .fl-t.sel,{P} .floor-app .fl-root[data-mode="evpick"] .fl-t.sel{{animation:none}}\n'
        f'@media (prefers-reduced-motion:reduce){{{P} .floor-app .fl-t.attn{{animation:none}}}}')
def write(app):
    A = APPS[app]; MISSING.clear()
    toks = floor_tokens() + [GLOW] if app == 'floor' else bookings_tokens()
    css = (head(app, A['cls']) + '/* ----- the light rules, turned Midnight ----- */\n' + '\n'.join(twins(app)) +
           "\n/* ----- exact colours where a Light colour turns two ways, and the pack's own looks ----- */\n" + '\n'.join(toks) + '\n')
    open(os.path.join(ROOT, A['out']), 'w', encoding='utf-8').write(css)
    print(A['out'] + ':', css.count('\n'), 'lines,', len(css), 'bytes')
    if MISSING: print('  kept as they are:', ', '.join(f'{k[0]} {k[1]}×{n}' for k, n in sorted(MISSING.items())))
if __name__ == '__main__':
    for app in (sys.argv[1:] or APPS): write(app)
