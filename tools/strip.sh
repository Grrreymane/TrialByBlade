#!/bin/bash
# 把若干动作各拍一条，竖着拼成一张图。用法：tools/strip.sh 输出.png 兵器 角色 俯角 动作...
out=$1; w=$2; who=$3; pitch=$4; shift 4
files=()
for c in "$@"; do
  node tools/shot.mjs "lab.html?view=clip&who=$who&w=$w&clip=$c&r=5.4&gap=1.75&pitch=$pitch&face=${FACE:-315}&n=7" /tmp/strip_$c.png 1500x${H:-400} 800 2>&1 | grep -v "GL Driver\|404\|saved"
  files+=(/tmp/strip_$c.png)
done
python3 - "$out" "${files[@]}" <<'PY'
import sys
from PIL import Image
out, *files = sys.argv[1:]
ims = [Image.open(f) for f in files]
W = max(i.width for i in ims); H = sum(i.height for i in ims)
canvas = Image.new('RGB', (W, H))
y = 0
for i in ims:
    canvas.paste(i, (0, y)); y += i.height
canvas.save(out)
PY
