"""Where each part of the P-51D sits on the 4096 px skin atlas. Used by the painter and by the Blender script.

Metres: s = distance behind the spinner tip, y = left of the centre line, z = above the thrust line.
"""
PPM, SIZE = 300, 4096
ZT, SIDE = 1.75, 930                     # top of the side views, rows per side view
WY, WS, WROW = 5.7, 2.2, 960             # wing half span, front edge and rows
Y_WT, Y_WB, Y_TOP = 1860, 2820, 3780
X_ST, X_SB, TS, TY = 3020, 3440, 7.85, 2.05


def left(s, z): return s * PPM, (ZT - z) * PPM
def right(s, z): return (10 - s) * PPM, SIDE + (ZT - z) * PPM
def wing_top(s, y): return (WY - y) * PPM, Y_WT + (s - WS) * PPM
def wing_bottom(s, y): return (WY + y) * PPM, Y_WB + (s - WS) * PPM
def spine(s, y): return s * PPM, Y_TOP + (y + .515) * PPM
def stab_top(s, y): return X_ST + (s - TS) * PPM, (y + TY) * PPM
def stab_bottom(s, y): return X_SB + (s - TS) * PPM, (y + TY) * PPM
