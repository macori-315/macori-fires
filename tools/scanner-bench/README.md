# Live scanner benchmark (`scanner.js` -> `CardScanner.detectQuad`)

Synthetic camera frames with known card corners: dark and light cards on dark/light tables, perspective, rotation,
shadow, glare, noise.

```
mkdir /tmp/frames && cd /tmp/frames && cp <repo>/tools/scanner-bench/* . && python3 gen_frames.py 3     # seed
python3 - <<'PY'      # 320x240 RGBA dumps that the Node evaluator reads
import json; from PIL import Image
for g in json.load(open('gt.json')):
    Image.open(f"frame{g['i']}.jpg").convert('RGBA').resize((320,240),Image.BILINEAR).save(f"frame{g['i']}.png")
    open(f"frame{g['i']}.rgba",'wb').write(Image.open(f"frame{g['i']}.jpg").convert('RGBA').resize((320,240),Image.BILINEAR).tobytes())
PY
node eval_detector.js <repo>/scanner.js 1
```
"good" = the detected quad contains the central 92 % of the card and adds <= 15 % background.
Dec 2026: old single-threshold detector 69 % good (dark cards 60 %), current multi-threshold detector 94 % (3 seeds);
the misses are cards almost the same colour as the table (black on black), where the shutter button is the way out.
