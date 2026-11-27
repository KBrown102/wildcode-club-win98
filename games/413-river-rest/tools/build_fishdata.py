#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""由 config/fish.csv 编译出 src/fish-data.js（运行时数据源，零 fetch，离线可用）。
CSV 为唯一可编辑源；改完鱼种/数值后重跑本脚本即可同步。"""
import csv, os, json

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CSV_PATH = os.path.join(ROOT, "config", "fish.csv")
OUT_PATH = os.path.join(ROOT, "src", "fish-data.js")

WATERS = {
    "brook": {"name": "浅溪", "cost": 0},
    "pond":  {"name": "荷塘", "cost": 120},
    "deep":  {"name": "深潭", "cost": 320},
    "sea":   {"name": "沧海", "cost": 800},
}
SPOT_ORDER = ["brook", "pond", "deep", "sea"]
RARITY_W = {1: 6, 2: 4, 3: 2.4, 4: 1.2, 5: 0.5, 6: 0.16}
RARITY_LABEL = {1: "常见", 2: "少见", 3: "稀有", 4: "珍奇", 5: "传说", 6: "神话"}

fish = []
with open(CSV_PATH, newline="", encoding="utf-8-sig") as f:
    for row in csv.DictReader(f):  # 文件以 utf-8-sig 读取，自动去 BOM
        fish.append({
            "id": row["id"].strip(),
            "name": row["name"].strip(),
            "rarity": int(row["rarity"]),
            "water": row["water"].strip(),
            "len": [float(row["len_min"]), float(row["len_max"])],
            "kg": [float(row["kg_min"]), float(row["kg_max"])],
            "value": int(row["value"]),
            "col": row["col"].strip(),
        })

lines = []
lines.append("/* 本文件由 tools/build_fishdata.py 自动生成，请勿手改。编辑请改 config/fish.csv 后重跑脚本。 */")
lines.append("window.WATERS = " + json.dumps(WATERS, ensure_ascii=False) + ";")
lines.append("window.SPOT_ORDER = " + json.dumps(SPOT_ORDER, ensure_ascii=False) + ";")
lines.append("window.RARITY_W = " + json.dumps(RARITY_W) + ";")
lines.append("window.RARITY_LABEL = " + json.dumps(RARITY_LABEL, ensure_ascii=False) + ";")
lines.append("window.FISH = " + json.dumps(fish, ensure_ascii=False) + ";")
out = "\n".join(lines) + "\n"

os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
with open(OUT_PATH, "w", encoding="utf-8") as f:
    f.write(out)

print("OK 鱼种数 =", len(fish), "->", OUT_PATH)
