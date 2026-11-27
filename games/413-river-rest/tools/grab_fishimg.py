#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""从 Wikimedia Commons 按鱼种下载真实照片到 res/fish/<id>.jpg，并生成 src/fishimg.js 路径映射。
失败的种类不写入映射（运行时走代码兜底，不裂图）。可重复运行，只补缺失的。"""
import json, os, time, urllib.request, urllib.parse

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RES = os.path.join(ROOT, "res", "fish")
OUT = os.path.join(ROOT, "src", "fishimg.js")
os.makedirs(RES, exist_ok=True)

# (id, [候选检索词，优先中文，必要时英文名])
QUERIES = {
    "ji": ["鲫鱼", "Crucian carp"],
    "baitiao": ["白条 鱼", "white bream fish"],
    "xia": ["河虾", "freshwater shrimp"],
    "xiaoji": ["小鲤鱼", "common carp"],
    "jinyu": ["锦鲤", "koi fish"],
    "bian": ["鳊鱼", "white bream"],
    "maisui": ["麦穗鱼", "Pseudorasbora parva"],
    "pangpi": ["鳑鲏", "Rhodeus fish"],
    "cao": ["草鱼", "grass carp"],
    "li": ["红鲤鱼", "red carp"],
    "honglian": ["红白锦鲤", "koi red white"],
    "lian": ["鲢鱼", "silver carp"],
    "huangsa": ["黄颡鱼", "yellow catfish Pelteobagrus"],
    "qing": ["青鱼", "black carp"],
    "hei": ["黑鱼", "snakehead fish"],
    "gui": ["鳜鱼", "mandarin fish Chinese perch"],
    "jinlin": ["金鱼 金色", "golden crucian carp"],
    "nian": ["鲶鱼", "catfish"],
    "lu": ["鲈鱼", "sea bass fish"],
    "dai": ["带鱼", "hairtail fish"],
    "huang": ["黄花鱼", "yellow croaker"],
    "long": ["金龙鱼", "golden arowana"],
    "luofei": ["罗非鱼", "tilapia"],
    "qiaozui": ["翘嘴鲌", "redfin culter"],
}
API = "https://commons.wikimedia.org/w/api.php"
UA = {"User-Agent": "DailyGamesBot/1.0 (educational game asset fetch)"}


def get(url):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=25) as r:
        return json.load(r)


def find_thumb(queries):
    for q in queries:
        for attempt in range(3):
            try:
                p = {"action": "query", "format": "json", "generator": "search",
                     "gsrsearch": q + " filetype:bitmap", "gsrnamespace": 6, "gsrlimit": 12}
                d = get(API + "?" + urllib.parse.urlencode(p))
                pages = (d.get("query") or {}).get("pages", {})
                titles = [pg["title"] for pg in pages.values() if "missing" not in pg]
                if not titles:
                    break
                p2 = {"action": "query", "format": "json", "titles": "|".join(titles),
                      "prop": "imageinfo", "iiprop": "url", "iiurlwidth": 256}
                d2 = get(API + "?" + urllib.parse.urlencode(p2))
                for pg in (d2.get("query") or {}).get("pages", {}).values():
                    ii = pg.get("imageinfo")
                    if ii and ii[0].get("thumburl"):
                        return ii[0]["thumburl"]
                break
            except Exception as e:
                print("  retry", attempt + 1, q, repr(e)[:60])
                time.sleep(2.5 * (attempt + 1))
    return None


ok, fail = [], []
for fid, qs in QUERIES.items():
    path = os.path.join(RES, fid + ".jpg")
    if os.path.exists(path) and os.path.getsize(path) > 1500:
        ok.append(fid)
        continue
    url = find_thumb(qs)
    if not url:
        fail.append(fid)
        continue
    try:
        req = urllib.request.Request(url, headers=UA)
        data = urllib.request.urlopen(req, timeout=25).read()
        if len(data) < 1500:
            fail.append(fid)
            continue
        with open(path, "wb") as f:
            f.write(data)
        ok.append(fid)
    except Exception as e:
        fail.append((fid, repr(e)[:80]))
    time.sleep(1.5)

# 生成 fishimg.js（仅已存在且体积合理的图片）
mapping = {}
for fid in QUERIES:
    p = os.path.join(RES, fid + ".jpg")
    if os.path.exists(p) and os.path.getsize(p) > 1500:
        mapping[fid] = "res/fish/%s.jpg" % fid
with open(OUT, "w", encoding="utf-8") as f:
    f.write("/* 由 tools/grab_fishimg.py 生成：鱼种 id -> 真实照片相对路径。缺图者走代码兜底。 */\n")
    f.write("window.FISH_IMG = " + json.dumps(mapping, ensure_ascii=False) + ";\n")

print("OK", len(ok), sorted(ok))
print("FAIL", fail)
