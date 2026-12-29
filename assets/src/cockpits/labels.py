"""Paints the placard and switch-panel sheet used by the three cockpits.    python labels.py labels.png"""
import sys
from PIL import Image, ImageDraw, ImageFont
from areas import AREA

W = 1024
img = Image.new('RGB', (W, W), (20, 22, 23))
d = ImageDraw.Draw(img)
F = lambda s: ImageFont.truetype('C:/Windows/Fonts/bahnschrift.ttf', s)
INK, DIM = (222, 226, 220), (120, 126, 124)


def key(box, r, fill, outline):
    """Rounded key; older Pillow versions have no rounded_rectangle."""
    a, b, c, e = box
    for g, col in ((0, outline), (1, fill)):
        d.rectangle([a + r, b + g, c - r, e - g], fill=col); d.rectangle([a + g, b + r, c - g, e - r], fill=col)
        for x, y in ((a + g, b + g), (c - 2 * r - g, b + g), (a + g, e - 2 * r - g), (c - 2 * r - g, e - 2 * r - g)):
            d.ellipse([x, y, x + 2 * r, y + 2 * r], fill=col)


def text(t, x, y, s=13, c=INK, a='mm'): d.text((x, y), t, font=F(s), fill=c, anchor=a)


def panel(x, y, w, h, title, names, cols, col=(27, 29, 30)):
    d.rectangle([x + 2, y + 2, x + w - 3, y + h - 3], fill=col, outline=(58, 62, 62), width=2)
    for px in (x + 9, x + w - 10):
        for py in (y + 9, y + h - 10):
            d.ellipse([px - 4, py - 4, px + 4, py + 4], fill=(92, 96, 96)); d.line([px - 3, py, px + 3, py], fill=(30, 30, 30))
    text(title, x + w / 2, y + 12, 13)
    rows = -(-len(names) // cols)
    for i, n in enumerate(names):
        cx, cy = x + (i % cols + .5) * w / cols, y + 24 + (i // cols + .5) * (h - 28) / rows
        text(n, cx, cy + (h - 28) / rows * .38, 10)
        d.ellipse([cx - 8, cy - 12, cx + 8, cy + 4], outline=DIM)


x, y, w, h = AREA['cdu']
d.rectangle([x, y, x + w - 1, y + h - 1], fill=(26, 28, 29), outline=(70, 74, 74), width=3)
for i, r in enumerate(('IDX DIR FPL LEG NAV COM IFF ATC', '1 2 3 A B C D E', '4 5 6 F G H I J', '7 8 9 K L M N O', '. 0 - P Q R S T', 'CLR SP + U V W X Y', 'BRT DIM TST MRK Z / DEL ENT')):
    for j, k in enumerate(r.split()):
        cx, cy = x + 30 + j * 51.5, y + 22 + i * 34
        key([cx - 21, cy - 13, cx + 21, cy + 13], 4, (40, 43, 44), (150, 156, 152)); text(k, cx, cy, 14)
x, y, w, h = AREA['pedestal']
panel(x, y, 180, 120, 'LIGHTING', ('CSL', 'PNL', 'INST', 'FLOOD'), 2); panel(x + 180, y, 180, 120, 'ENGINE OVSP', ('NO 1', 'NO 2', 'TEST', 'FADEC'), 2)
panel(x, y + 120, 180, 120, 'SEARCH LIGHT', ('STOW', 'EXT', 'IR', 'BRT'), 2); panel(x + 180, y + 120, 180, 120, 'WOG / CARGO', ('NORM', 'REL', 'ARM', 'SAFE'), 2)
panel(x, y + 240, 180, 150, 'HOIST CONTROL', ('POWER', 'CUT', 'IN', 'OUT'), 2); panel(x + 180, y + 240, 180, 150, 'BLADE FOLD', ('LOCK', 'PIN', 'FOLD', 'SPRD'), 2)
panel(x, y + 390, 360, 170, 'INTERCOM', ('VHF', 'UHF', 'SAT', 'HOT', 'VOX', 'ICS', 'NAV', 'AUX', 'VOL', 'MSTR'), 5)
for i in range(6):
    d.polygon([(x + 12 + i * 26, y + 372), (x + 26 + i * 26, y + 372), (x + 34 + i * 26, y + 360), (x + 20 + i * 26, y + 360)], fill=(214, 172, 20))
x, y, w, h = AREA['overhead']
panel(x, y, 140, 150, 'ELECTRICAL', ('BAT', 'GEN 1', 'GEN 2', 'EXT'), 2, (46, 49, 48)); panel(x + 140, y, 140, 150, 'FIRE', ('ENG 1', 'ENG 2', 'APU', 'TEST'), 2, (46, 49, 48)); panel(x + 280, y, 140, 150, 'ANTI-ICE', ('PITOT', 'WSHLD', 'ENG 1', 'ENG 2'), 2, (46, 49, 48))
panel(x, y + 150, 210, 150, 'FUEL', ('FWD', 'AFT', 'XFEED', 'PUMP 1', 'PUMP 2', 'CUT'), 3, (46, 49, 48)); panel(x + 210, y + 150, 210, 150, 'EXT LIGHTS', ('NAV', 'ANTI', 'FORM', 'LDG', 'SRCH', 'POS'), 3, (46, 49, 48))
x, y, w, h = AREA['side_l']
panel(x, y, w, 140, 'ENGINE', ('ENG 1', 'ENG 2', 'APU', 'START', 'ROTOR', 'BRAKE'), 3); panel(x, y + 140, w, 140, 'EXT LIGHTS', ('NAV', 'FORM', 'ANTI', 'LDG', 'SRCH', 'IR'), 3)
panel(x, y + 280, w, 140, 'ICS', ('1', '2', '3', '4', 'VOL', 'HOT'), 3); panel(x, y + 420, w, 140, 'ENVIRONMENT', ('AIR', 'TEMP', 'DEFOG', 'VENT', 'RAIN', 'O2'), 3)
x, y, w, h = AREA['annun']
for i in range(18):
    cx, cy = x + 25 + i % 6 * 50, y + 25 + i // 6 * 50
    key([cx - 20, cy - 16, cx + 20, cy + 16], 3, (38, 40, 41), (74, 78, 78)); text(('WPN', 'NAV', 'COM', 'EGI', 'FLIR', 'ASE', 'HUD', 'DAY', 'NVG', 'MSN', 'BIT', 'ACK', 'TAC', 'FUEL', 'ENG', 'HYD', 'ELEC', 'CLR')[i], cx, cy, 13)
x, y, w, h = AREA['caution']
for i in range(14):
    d.rectangle([x + 4 + i * 51, y + 12, x + 50 + i * 51, y + 48], fill=(34, 36, 36), outline=(84, 88, 88))
    text(('MASTER', 'ENG 1', 'ENG 2', 'XMSN', 'HYD 1', 'HYD 2', 'FUEL', 'RPM', 'FIRE', 'GEN', 'ICE', 'IFF', 'WPN', 'TEST')[i], x + 27 + i * 51, y + 30, 11, ((206, 60, 40) if i in (0, 8) else (196, 150, 50) if i % 3 else (110, 116, 112)))
x, y, w, h = AREA['p51_switch']
d.rectangle([x, y, x + w - 1, y + h - 1], fill=(18, 19, 20))
panel(x + 6, y + 6, 130, 180, 'IGNITION', ('OFF  R  L  BOTH',), 1, (18, 19, 20)); panel(x + 142, y + 6, 136, 90, 'BOMB-ROCKET', ('SAFE', 'ARM'), 2, (18, 19, 20)); panel(x + 142, y + 98, 136, 90, 'GUNS', ('CAMERA', 'GUNS'), 2, (18, 19, 20)); panel(x + 284, y + 6, 130, 90, 'LANDING GEAR', ('SAFE', 'UNSAFE'), 2, (18, 19, 20)); panel(x + 284, y + 98, 130, 90, 'STARTER', ('START', 'PRIMER'), 2, (18, 19, 20))
x, y, w, h = AREA['p51_elec']
panel(x, y, w, 150, 'CIRCUIT BREAKERS', ('GEN', 'BAT', 'RADIO', 'PITOT', 'LIGHTS', 'COOL'), 3); panel(x, y + 150, w, 140, 'AN/APS-13', ('ON', 'TEST', 'VOL', 'IND'), 2)
x, y, w, h = AREA['placard']
d.rectangle([x, y, x + w - 1, y + h - 1], fill=(176, 170, 150), outline=(40, 40, 40), width=3)
for i, t in enumerate(('P-51D-15-NA   A.A.F. SERIAL NO. 44-72437', 'MAX. DIVING SPEED 505 M.P.H. I.A.S.', 'DO NOT LOWER FLAPS FULLY ABOVE 165 M.P.H.', 'DO NOT LOWER GEAR ABOVE 170 M.P.H.')):
    text(t, x + w / 2, y + 16 + i * 20, 15, (24, 24, 22))
x, y, w, h = AREA['exit']
d.rectangle([x, y, x + w - 1, y + h - 1], fill=(136, 144, 146)); text('EMERGENCY EXIT', x + w / 2, y + h / 2 + 2, 44, (222, 180, 20))
x, y, w, h = AREA['stripes']
d.rectangle([x, y, x + w - 1, y + h - 1], fill=(216, 174, 20))
for i in range(-2, 7):
    d.polygon([(x + i * 26, y + h - 1), (x + i * 26 + 13, y + h - 1), (x + i * 26 + 13 + h * .6, y), (x + i * 26 + h * .6, y)], fill=(18, 18, 18))
d.rectangle([x + w, y, x + w + 9, y + h], fill=(20, 22, 23))
x, y, w, h = AREA['radio']
panel(x, y, w, h, 'RADIO CONTROL  SCR-522', ('OFF', 'A', 'B', 'C', 'D'), 5)
x, y, w, h = AREA['side_r']
for i, t in enumerate(('WEAPONS', 'ASE', 'IFF', 'COUNTERMEASURES', 'NAV')):
    panel(x + i * 205, y, 204, h, t, ('ARM', 'AUTO', 'MAN', 'JETT'), 4)
if __name__ == '__main__':
    img.save(sys.argv[1])
