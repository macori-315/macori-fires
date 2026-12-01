"""Synthetic camera frames for the live card scanner: dark/light cards on dark/light tables, with perspective,
rotation, shadow, glare, noise. Writes frame{i}.jpg + gt.json (true corner positions TL,TR,BR,BL in 0..1)."""
import numpy as np, json, random, sys
from PIL import Image, ImageDraw, ImageFilter
random.seed(int(sys.argv[1]) if len(sys.argv) > 1 else 3); np.random.seed(int(sys.argv[1]) if len(sys.argv) > 1 else 3)
W, H = 640, 480
CARDS = {  # name: (base colour, text colour, accent)
 'black':   ((18, 18, 20), (225, 225, 225), (200, 40, 50)),
 'navy':    ((22, 40, 82), (235, 235, 235), (255, 190, 40)),
 'macori':  ((50, 62, 70), (245, 245, 245), (234, 0, 41)),
 'green':   ((20, 60, 38), (230, 240, 230), (240, 210, 60)),
 'maroon':  ((90, 22, 32), (240, 230, 230), (230, 200, 120)),
 'white':   ((245, 245, 240), (40, 40, 40), (0, 90, 160)),
 'cream':   ((235, 228, 205), (50, 45, 40), (160, 40, 40)),
}
TABLES = {
 'dark_wood': (70, 48, 32), 'black_desk': (26, 26, 30), 'dark_gray': (58, 60, 66), 'mid_gray': (125, 128, 130),
 'light_gray': (205, 205, 208), 'green_felt': (40, 90, 60), 'blue_mat': (40, 70, 120), 'beige': (190, 170, 140), 'white_desk': (238, 238, 238),
}
PAIRS = []   # (card, table): every dark card on every table, plus light cards on a few
for c in ['black', 'navy', 'macori', 'green', 'maroon']:
    for t in TABLES: PAIRS.append((c, t))
for c in ['white', 'cream']:
    for t in ['dark_wood', 'black_desk', 'mid_gray', 'green_felt', 'blue_mat']: PAIRS.append((c, t))

def persp_coeffs(src, dst):      # PIL wants output->input coefficients
    A = []; b = []
    for (x, y), (X, Y) in zip(dst, src):
        A.append([x, y, 1, 0, 0, 0, -X * x, -X * y]); A.append([0, 0, 0, x, y, 1, -Y * x, -Y * y]); b += [X, Y]
    return np.linalg.solve(np.array(A, float), np.array(b, float))

def make(i, card, table):
    base, txt, acc = CARDS[card]; tb = np.array(TABLES[table], float)
    # table with slow gradient + grain
    yy, xx = np.mgrid[:H, :W].astype(np.float32)
    grad = 1 + 0.18 * (xx / W - .5) + 0.14 * (yy / H - .5)
    grain = np.random.normal(0, 3, (H, W, 1)) + 5 * np.sin(yy[..., None] / 9 + np.random.rand() * 6)
    T = (tb[None, None, :] * grad[..., None] + grain).clip(0, 255)
    img = Image.fromarray(T.astype(np.uint8))
    # card art (flat) 1050x600
    cw, ch = 1050, 600
    art = Image.new('RGB', (cw, ch), base); d = ImageDraw.Draw(art)
    d.rectangle([0, 0, 16, ch], fill=acc)
    d.rectangle([60, 70, 520, 78 + 30], fill=txt); d.rectangle([60, 130, 300, 150], fill=acc)
    for k in range(6): d.rectangle([60, 360 + k * 32, 60 + 260 + (k % 3) * 70, 372 + k * 32], fill=tuple(int(0.8 * a + 0.2 * b) for a, b in zip(txt, base)))
    d.ellipse([780, 60, 960, 240], fill=acc)
    # random card quad in the frame
    s = random.uniform(0.42, 0.66); w = W * s; h = w * 600 / 1050
    cx = W / 2 + random.uniform(-60, 60); cy = H / 2 + random.uniform(-40, 40); ang = np.radians(random.uniform(-14, 14))
    base_q = np.array([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]])
    R = np.array([[np.cos(ang), -np.sin(ang)], [np.sin(ang), np.cos(ang)]])
    q = base_q @ R.T
    k = random.uniform(0.0, 0.06)                      # keystone: make the top (or a side) narrower
    side = random.choice(['top', 'left', 'none'])
    if side == 'top': q[0, 0] += k * w; q[1, 0] -= k * w
    if side == 'left': q[0, 1] += k * h; q[3, 1] -= k * h
    q = q + np.array([cx, cy])
    # shadow (offset, blurred) under the card
    sh = Image.new('L', (W, H), 0); ImageDraw.Draw(sh).polygon([tuple(p + [6, 9]) for p in q], fill=130); sh = sh.filter(ImageFilter.GaussianBlur(7))
    shd = np.array(sh, np.float32)[..., None] / 255.0
    img = Image.fromarray((np.array(img, np.float32) * (1 - 0.55 * shd)).astype(np.uint8))
    # warp the art into the quad
    coeff = persp_coeffs([(0, 0), (cw, 0), (cw, ch), (0, ch)], [tuple(p) for p in q])
    warped = art.transform((W, H), Image.PERSPECTIVE, coeff, Image.BICUBIC)
    mask = Image.new('L', (cw, ch), 255).transform((W, H), Image.PERSPECTIVE, coeff, Image.BILINEAR)
    # glare band over the card
    arr = np.array(warped, np.float32)
    if random.random() < .6:
        gx = random.uniform(0.2, 0.8) * W; gl = np.exp(-((xx - gx) / random.uniform(25, 60)) ** 2)[..., None] * random.uniform(25, 70)
        arr = (arr + gl).clip(0, 255)
    img = Image.composite(Image.fromarray(arr.astype(np.uint8)), img, mask)
    out = np.array(img, np.float32) + np.random.normal(0, 4, (H, W, 3))
    img = Image.fromarray(out.clip(0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.7))
    img.save(f'frame{i}.jpg', quality=88)
    return dict(i=i, card=card, table=table, gt=[[float(x / W), float(y / H)] for x, y in q])

gt = [make(i, c, t) for i, (c, t) in enumerate(PAIRS)]
json.dump(gt, open('gt.json', 'w'))
print(len(gt), 'frames')
