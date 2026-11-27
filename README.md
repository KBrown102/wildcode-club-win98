# wildcode.club · Win98 桌面版

这个仓库就是站点本身，根目录即 `win98.wildcode.club` 的发布目录。

- `index.html` — 整个桌面，单文件，CSS 和 JS 全内联
- `games/` — 40 个实验原型，各自一个目录；`games/covers/` 是封面
- `games/` 里另有 6 个 daily-games 作品（下面是清单），目录结构与原型一致
- `CNAME` — GitHub Pages 的自定义域名
- `404.html` — 找不到文件时回落到的一个 Win98 错误框

不带构建，改完 `index.html` 直接推即可。

## 桌面上的作品（2026-11-27 换过一轮）

原来桌面右侧挂的是 GitHub 上那批独立站，现在换成 daily-games 里最新的六个，取的是
`wildcode-tier-tools/build-tier.py` 的分级结果（全库 455 条，A 档 33 条，这里只取近期且分最高的）：

| 桌面名字 | 目录 | 日期 | 档 | 分 | 玩法 |
| --- | --- | --- | --- | --- | --- |
| 赶潮 · Tide Glean | `games/443-tide-glean/` | 11-27 | A | 68 | 竞速 |
| 一锅端 · One Pan | `games/442-one-pan/` | 11-26 | A | 68 | 经营模拟 |
| 桃核杯 · Peach Pit Cup | `games/439-peach-pit/` | 11-25 | A | 71 | 弹球弹射 |
| 夜班邮局 · Night Post | `games/437-night-post/` | 11-24 | A | 71 | 收纳 |
| 光果园 · Sun Orchard | `games/431-sun-orchard/` | 11-22 | A | 68 | 反应街机 |
| 垂纶·溪钓 · River Rest | `games/413-river-rest/` | 11-13 | A | 74 | 钓鱼 |

图标不是手画的，是用封面降采样生成的 32×32「缩略图窗口」，脚本在
`tools/make-work-icons.py`，重挑作品时改脚本里的 `PICKS` 重跑即可；它会同时改
`index.html` 的 `I` 图标表、`WORKS` 作品表、手机端清单和 IE 收藏夹，并自动备份 `index.html`。

注意：全库只有 S 档两个（烟花工坊、无人机表演），就是这轮被换下去的那两个，所以桌面没有再放它们。

## 本地预览

    python -m http.server 8002

然后开 http://localhost:8002/ 。必须走 http，`file://` 下所有 iframe 都会被浏览器当跨域，游戏窗口会白屏。

## 部署

GitHub Pages，来源 `main` 分支根目录，自定义域名 `win98.wildcode.club`，HTTPS 强制开启。
