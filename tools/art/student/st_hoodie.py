# Hoodie: heavy cotton, hood lying on the shoulders, kangaroo pocket, cords, ribbed hem and cuffs.
from st_more import *
HOOD = [(.650, .1595, .1210, -.004, 2.3), (.700, .1595, .1210, -.004, 2.3), (.718, .1620, .1235, -.001, 2.3), (.748, .1705, .1340, .004, 2.3), (.800, .1705, .1340, .007, 2.3), (.870, .1665, .1300, .009, 2.25), (.940, .1650, .1240, .008, 2.25), (.995, .1630, .1130, .004, 2.3), (1.035, .1560, .0960, -.003, 2.3), (1.072, .1210, .0770, -.010, 2.1), (1.100, .0860, .0690, -.011, 2.0), (1.130, .0680, .0640, -.010, 2.0), (1.160, .062, .060, -.006, 2.0)]
END = .960
def hoodie(p):
    d = shoulders(p, stack(p, HOOD, .0), .0570, .055, .005)
    for s in (-1, 1): d = smin(d, cuffed(p, s, .0620, .0600, .0530, end=END, band=.0325), .042)
    return d
def keep(v):
    return ((v[:, 1] > .656) | (np.abs(v[:, 0]) > .178)) & ~neckline(v, *NECK) & (wrist_dist(v, END) < 0)
NECK = (.0830, .0720, .0720)
GARMENTS = dict(shirt=(hoodie, (-.43, .60, -.17), (.43, 1.18, .17), keep)); REUSE = dict(trousers='shirt_1.npz'); UNDER = dict(shirt=lambda p: trousers(p))
def sim(name, v):
    x, y, z = v.T; pin = (y < .712) & (np.abs(x) < .182) | neckline(v, *NECK, .013) | (wrist_dist(v, .86) > -.004)
    def loose(m):
        g = np.zeros_like(m); a = np.abs(m[:, 0]) > .180; belly = np.exp(-((m[:, 1] - .770) / .070) ** 2); free = rise(1.08, .99, m[:, 1]); g[:, 0] = g[:, 2] = .014 * free; g[:, 1] = .018 * free + .060 * belly; g[a] = (.03, .090, .05); return g
    return pin, loose, dict(bend=((.024, .75), (.050, .35)), reach=(.075,), run=dict(gap=.0055))
def hood(p):
    """The hood, down: its rim rolls around the neck from a V in front and opens into a soft bag on the back."""
    x, y, z = p; q = mirror(p)
    roll = tube(q, [(-.004, 1.0670, .0800), (.014, 1.0745, .0785), (.037, 1.0880, .0670), (.064, 1.1080, .0390), (.0805, 1.1240, -.004), (.0735, 1.1290, -.046), (.0410, 1.1280, -.080), (-.002, 1.1255, -.094)], [.0110, .0130, .0155, .0185, .0210, .0235, .0250, .0255], 30)
    bag = smin(ell(p, (0, 1.058, -.119), (.108, .062, .039), euler(rx=-10)), ell(p, (0, .998, -.124), (.066, .052, .028), euler(rx=-6)), .070)
    for y0, a_ in ((1.040, .0052), (1.004, .0046), (.972, .0030)): bag = bag - F(a_) * np.exp(-((y - F(y0) - F(4.2) * x * x) / F(.0095)) ** 2) * step(.100, .060, np.abs(x)) + F(a_ * .8) * np.exp(-((y - F(y0 + .018) - F(4.2) * x * x) / F(.0080)) ** 2) * step(.092, .050, np.abs(x))
    d = smin(roll, bag, .030); mouth = ell(p, (0, 1.142, -.090), (.062, .046, .022), euler(rx=-28)); d = smax(d, -mouth, .016)                # the opening, looking up
    neck_ = stack(p, [(1.00, .050, .048, -.010, 2.0), (1.10, .0530, .0510, -.010, 2.0), (1.16, .0560, .0550, -.006, 2.0), (1.24, .066, .066, .0, 2.0)]); d = smax(d, -neck_, .008)
    return d + F(.0016) * noise(x * F(38), y * F(30), z * F(38)) * step(-.06, -.10, z)
def outfit(D, piece, flat, decimated, copy):
    c = shirt_piece(D, piece, tris=2600, waist=(.720, .860), k=10, end=.86, flaps=dict(top=.735, low=.630, most=.7))
    v, q = Field(hood, (-.13, .94, -.18), (.13, 1.20, .12), .0032).mesh(); v = np.asarray(v, float); piece('hood', (v, q), 1000, SLOT['top'], bone='torso', k=6); inner_tee(piece)
    pants_only(D, piece, top=.698); shoes_pieces(piece, flat, decimated, copy); strings(flat, c, hoodie, ((-.020, -.030), (.020, .027)), 1.046, .930, r=.0027); patch_piece(piece, c, hoodie, 'badge', .048, .100, .968, 1.006)
def paint(S):
    from paint import line, edge, stitch, print_
    m, V = S.at('shirt'); x, y, z = V; v = V.T.astype(float); h = np.zeros(m.sum()); f = z > 0; body_ = np.abs(x) < .175; w = wrist_dist(v, .86); R = S.M[..., 0]
    hem = body_ & (y < .713); h[hem] += rib(np.arctan2(x, z) * .140, .0046, .0010)[hem]; h += .0012 * edge(.713 - y, .0011) * body_; cuff = w > -.002; ang = np.where(x > 0, arm_angle(v, 1), arm_angle(v, -1)); h[cuff] += rib(ang, .0046, .0010)[cuff]; h += .0012 * edge(w + .002, .0011); pr = print_(S, m, lettering('NGUYỄN TRÃI', arc=.30), x, y, 0., .908, .158) * f * body_; pr = np.maximum(pr, print_(S, m, lettering('1965', font='BeVietnamPro-Black.ttf'), x, y, 0., .868, .062) * f * body_); R[m] = pr; h += .0005 * pr
    h -= .0013 * line(np.abs(x) - .160, .0014) * (y > .92) + .0005 * (stitch(np.abs(x) - .1565, y, .0008) + stitch(np.abs(x) - .1635, y, .0008)) * (y > .92); h -= .0009 * line(z + .004, .0012) * (np.abs(x) > .128) * body_ * (y > .713)
    # kangaroo pocket, sewn on as relief: straight top and bottom, slanted hand openings
    e = np.clip((y - .752) / .070, 0, 1); half = .098 - .036 * e; d = np.minimum(np.minimum(half - np.abs(x), y - .7165), .826 - y); on = f & body_ & (y > .713); side_ = half - np.abs(x)
    h[on] += (.0019 * edge(d, .0011) - .0005 * (stitch(d - .0032, x + y) + stitch(d - .0064, x + y)))[on]; open_ = on & (y > .752) & (y < .826); h[open_] += (.0012 * edge(side_, .0010) * line(side_ - .0035, .0045))[open_]; S.shade[m] *= 1 - .55 * line(side_ + .0016, .0022) * open_ - .22 * line(d + .0012, .0018) * on
    S.raise_(m, h)
    m, (x, y, z) = S.at('hood'); S.raise_(m, -.0009 * line(x, .0012) * (z < -.05)); paint_trousers(S); paint_shoes(S); paint_badge(S); paint_tee(S)
