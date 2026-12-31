#!/bin/sh
# ゲーム本体（../omusubi-rpg, ../omusubi-rpg-2, ../omusubi-rpg-3）をコピーして Cloudflare に反映する
set -e
D=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$D/public/1" "$D/public/2" "$D/public/3"
cp "$D/../omusubi-rpg/index.html" "$D/public/1/index.html"
cp "$D/../omusubi-rpg-2/index.html" "$D/public/2/index.html"
cp "$D/../omusubi-rpg-3/index.html" "$D/public/3/index.html"
"$D/../../node_modules/.bin/wrangler" deploy --config "$D/wrangler.jsonc" "$@"
