#!/usr/bin/env bash
# Compiles and signs android/munim-app.apk using installed Android build-tools + OpenJDK.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ANDROID_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
ROOT_DIR="$(cd "$ANDROID_DIR/.." && pwd)"

JAVAC="/opt/homebrew/opt/openjdk@25/bin/javac"
JAVA="/opt/homebrew/opt/openjdk@25/bin/java"
SDK_ROOT="/opt/homebrew/share/android-commandlinetools"
ANDROID_JAR="$SDK_ROOT/platforms/android-37.0/android.jar"
BUILD_TOOLS="$SDK_ROOT/build-tools/36.0.0"
KEYSTORE="${HOME}/.android/debug.keystore"

WORK=".build"
cd "$SCRIPT_DIR"
mkdir -p "$WORK/res-compiled" "$WORK/gen" "$WORK/classes" "$WORK/dex"

# 1. Compile resources with aapt2
"$BUILD_TOOLS/aapt2" compile --dir "res" -o "$WORK/res-compiled/res.zip"
"$BUILD_TOOLS/aapt2" link \
  -o "$WORK/unsigned-unaligned.apk" \
  -I "$ANDROID_JAR" \
  --manifest "AndroidManifest.xml" \
  --java "$WORK/gen" \
  "$WORK/res-compiled/res.zip"

# 2. Compile Java sources + generated R.java
find "$WORK/gen" "src" -name "*.java" > "$WORK/sources.txt"
"$JAVAC" --release 11 -classpath "$ANDROID_JAR" -d "$WORK/classes" @"$WORK/sources.txt"

# 3. Convert JVM bytecode to Android DEX with d8
CLASS_FILES=()
while IFS= read -r -d '' f; do
  CLASS_FILES+=("$f")
done < <(find "$WORK/classes" -name "*.class" -print0)

PATH="/opt/homebrew/opt/openjdk@25/bin:$PATH" "$BUILD_TOOLS/d8" \
  --lib "$ANDROID_JAR" \
  --min-api 26 \
  --output "$WORK/dex" \
  "${CLASS_FILES[@]}"

# 4. Inject classes.dex into APK, zipalign, and sign
cp "$WORK/unsigned-unaligned.apk" "$WORK/with-dex.apk"
(cd "$WORK/dex" && zip -q "../with-dex.apk" classes.dex)

"$BUILD_TOOLS/zipalign" -f -p 4 "$WORK/with-dex.apk" "$WORK/aligned.apk"

OUT_APK="$ANDROID_DIR/munim-app.apk"
PATH="/opt/homebrew/opt/openjdk@25/bin:$PATH" "$BUILD_TOOLS/apksigner" sign \
  --ks "$KEYSTORE" \
  --ks-pass pass:android \
  --key-pass pass:android \
  --out "$OUT_APK" \
  "$WORK/aligned.apk"

PATH="/opt/homebrew/opt/openjdk@25/bin:$PATH" "$BUILD_TOOLS/apksigner" verify --verbose "$OUT_APK"

# Copy into web/public/ so Cloud Run serves it live for 1-tap phone install
cp "$OUT_APK" "$ROOT_DIR/web/public/munim-app.apk"
ls -lh "$OUT_APK" "$ROOT_DIR/web/public/munim-app.apk"
