#!/bin/sh
# Bump the cache-busting version on CSS/JS so browsers fetch the new files after a deploy.
cd "$(dirname "$0")/.." || exit 1
V=$(date +%Y%m%d%H%M)
sed -i '' -E "s#css/style.css(\?v=[0-9]+)?\"#css/style.css?v=$V\"#; s#js/main.js(\?v=[0-9]+)?\"#js/main.js?v=$V\"#" index.html
sed -i '' -E "s#'\./shapes\.js(\?v=[0-9]+)?'#'./shapes.js?v=$V'#; s#'\./content\.js(\?v=[0-9]+)?'#'./content.js?v=$V'#" js/main.js
echo "version $V"
