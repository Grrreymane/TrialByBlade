#!/usr/bin/env python3
"""把网页导出整理成可以按“单文件不超过 20 MiB”托管的版本。

有的托管环境单个文件不能超过 20 MiB，也不接受 .pck 这种扩展名。这里做三件事：
1. 把 index.wasm 切成几段（engine.partN.wasm）。
2. 把游戏包 index.pck 转成 base64 放进 index.pck.json。
3. 在 index.html 里加一小段脚本：页面请求这两个文件时，改为取回转换后的文件并还原。

引擎本身和游戏包不改动。用法：python3 tools/pack_artifact.py build/web build/artifact
"""
import base64
import json
import pathlib
import shutil
import sys

LIMIT = 16 * 1024 * 1024  # 每段上限，留出余量

SHIM = """<script>
// 分段托管：把对 index.wasm / index.pck 的请求换成“取回转换后的文件再还原”。
(function () {
  var PARTS = __PARTS__;
  var realFetch = window.fetch.bind(window);
  function get(p) {
    return realFetch(p).then(function (r) {
      if (!r.ok) throw new Error('无法载入 ' + p + '（' + r.status + '）');
      return r;
    });
  }
  window.fetch = function (input, init) {
    var url = typeof input === 'string' ? input : (input && input.url) || '';
    if (/index\\.wasm(\\?.*)?$/.test(url)) {
      return Promise.all(PARTS.map(function (p) { return get(p).then(function (r) { return r.arrayBuffer(); }); }))
        .then(function (bufs) {
          return new Response(new Blob(bufs, { type: 'application/wasm' }), { status: 200, headers: { 'content-type': 'application/wasm' } });
        });
    }
    if (/index\\.pck(\\?.*)?$/.test(url)) {
      return get('index.pck.json').then(function (r) { return r.json(); }).then(function (j) {
        var bin = atob(j.data);
        var bytes = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return new Response(bytes, { status: 200, headers: { 'content-type': 'application/octet-stream' } });
      });
    }
    return realFetch(input, init);
  };
})();
</script>
"""


def main():
    src = pathlib.Path(sys.argv[1])
    dst = pathlib.Path(sys.argv[2])
    if dst.exists():
        shutil.rmtree(dst)
    dst.mkdir(parents=True)
    wasm = (src / "index.wasm").read_bytes()
    parts = []
    for i in range(0, len(wasm), LIMIT):
        name = f"engine.part{len(parts)}.wasm"
        (dst / name).write_bytes(wasm[i:i + LIMIT])
        parts.append(name)
    html = (src / "index.html").read_text(encoding="utf-8")
    shim = SHIM.replace("__PARTS__", "[" + ", ".join(f"'{p}'" for p in parts) + "]")
    marker = '<script src="index.js"></script>'
    if marker not in html:
        sys.exit("index.html 里找不到引擎脚本标签，Godot 的页面模板可能变了")
    html = html.replace(marker, shim + marker)
    (dst / "index.html").write_text(html, encoding="utf-8")
    pck = (src / "index.pck").read_bytes()
    (dst / "index.pck.json").write_text(json.dumps({"encoding": "base64", "bytes": len(pck), "data": base64.b64encode(pck).decode("ascii")}))
    for f in src.iterdir():
        if f.name in ("index.wasm", "index.html", "index.pck") or f.suffix == ".import":
            continue
        shutil.copy2(f, dst / f.name)
    total = sum(f.stat().st_size for f in dst.iterdir())
    print(f"引擎 {len(wasm) / 1048576:.1f} MiB 切成 {len(parts)} 段；共 {len(list(dst.iterdir()))} 个文件，{total / 1048576:.1f} MiB")


if __name__ == "__main__":
    main()
