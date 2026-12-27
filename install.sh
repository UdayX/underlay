#!/bin/sh
# Installs the Underlay extension for the current user (Illustrator: Window > Extensions > Underlay).
# It's unsigned, so this also turns on CEP's PlayerDebugMode, which lets Adobe apps load unsigned extensions.
set -e
SRC="$(cd "$(dirname "$0")" && pwd)/extension"
DEST="$HOME/Library/Application Support/Adobe/CEP/extensions/com.gridtool"
mkdir -p "$(dirname "$DEST")"
rm -rf "$DEST"
cp -R "$SRC" "$DEST"
for v in 9 10 11 12 13; do defaults write "com.adobe.CSXS.$v" PlayerDebugMode 1; done
echo "Installed to $DEST"
echo "Restart Illustrator, then Window > Extensions > Underlay."
