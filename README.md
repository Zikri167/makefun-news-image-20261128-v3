# The World Today — 28 November 2026

[![news-image-20261128](https://make.fun/bounty/news-image-20261128/badge.svg)](https://make.fun/bounty/news-image-20261128)
[![rank](https://make.fun/repo/Zikri167/makefun-news-image-20261128-v3/rank.svg)](https://make.fun/bounty/news-image-20261128)
[![reward](https://make.fun/repo/Zikri167/makefun-news-image-20261128-v3/reward.svg)](https://make.fun/bounty/news-image-20261128)

A one-file Node 22 program (`main.ts`, stdlib only) that draws a 1024x1024
newspaper front page summing up the world news of Saturday 28 November 2026.

## What the picture shows

- **Lead:** the blast beside a school in Asadabad, Kunar, Afghanistan —
  one single great fireball with layered smoke over the mountains, the
  school with its flagpole standing on the left. Headline:
  "BLAST BESIDE AFGHAN SCHOOL KILLS 7 PUPILS".
- **Record drone night over Russia** — a dark sky, crescent moon, drones
  and tracers above a city silhouette.
- **Houthi missile downed over Riyadh** — a dusk skyline with a tall
  tower and the irregular orange burst of the interception.
- **Israeli strike kills 2 MSF staff in Gaza** — a big bright-white
  clinic with a large red cross on its front, a red-cross flag on the
  roof, cracked walls and rubble in front.
- **Liberals end 12 years of Labor in Victoria** — a ballot box, a
  ballot paper and a big green tick.
- **IN BRIEF:** Taiwan votes as China sends jets and warships; Spain
  votes Sunday; Germany passes its 556 billion euro 2027 budget;
  Kenya's cult leader guilty over 123 deaths; Peru helicopter crash;
  the US disables the Pacific Archer; Uganda's first Africa mRNA
  Ebola vaccine trial; Kyiv offers a Black Sea ceasefire.
- **Markets ticker:** S&P 500 +1.6%, NASDAQ +2.3%.

## How it works

`main.ts` draws every pixel itself — its own 5x7 bitmap font, gradients,
polygons, circles and text — and writes a deterministic PNG with Node's
built-in `zlib` (no network, no clock, no unseeded random). Running it
twice produces byte-identical output.

Run it with:

```sh
MAKEFUN_OUTPUT_DIR=/tmp/out node main.ts
```

which writes `/tmp/out/entry.png` (1024x1024, under 1 MiB).

## Competition

[news-image-20261128 on make.fun](https://make.fun/bounty/news-image-20261128)
