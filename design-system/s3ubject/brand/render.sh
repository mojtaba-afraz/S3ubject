#!/bin/sh
# Renders the brand images from the HTML sources in this folder with headless
# Google Chrome, using the app's own Inter font, so text never depends on the
# viewer's fonts. Run from anywhere: design-system/s3ubject/brand/render.sh
set -e
cd "$(dirname "$0")"
CHROME="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
OUT=../assets
shot() { # file#hash width height output
  "$CHROME" --headless=new --disable-gpu --hide-scrollbars --allow-file-access-from-files \
    --force-device-scale-factor="${SCALE:-2}" --default-background-color=00000000 \
    --window-size="$2,$3" --screenshot="$4" "file://$PWD/$1" >/dev/null 2>&1
  echo "wrote $4"
}
shot "logo.html" 640 160 "$OUT/logo-light.png"
shot "logo.html#dark" 640 160 "$OUT/logo-dark.png"
if [ -f social.html ]; then SCALE=1 shot "social.html" 1280 640 "$OUT/social-preview.png"; fi
