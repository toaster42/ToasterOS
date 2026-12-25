#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
work=$(realpath "${WORK:-build}")
out="$work/buildroot-2025.02.21/output"
fw="$work/firmware/seabios-rel-1.16.2"
src=$(mktemp -d "$work/source.XXXXXX")
mkdir -p "$src"/{inputs,resolved,legal}
cp -r Makefile configs rootfs scripts README.md LICENSE package*.json "$src/"
cp "$work"/{buildroot-2025.02.21.tar.xz,firmware/seabios.tar.gz} "$src/inputs/"
cp "$out/../.config" "$src/resolved/buildroot.config"
cp "$out/build/linux-6.12.123/.config" "$src/resolved/linux.config"
cp "$out/build/busybox-1.37.0/.config" "$src/resolved/busybox.config"
cp "$fw/.config" "$src/resolved/seabios.config"
cp "$out/host/opt/ext-toolchain/"{README.txt,buildroot.config} "$src/inputs/"
tar -C "$out/legal-info" --exclude='sources/toolchain-external-bootlin-*' -cf - . | tar -C "$src/legal" -xf -
sed -i '/sources\/toolchain-external-bootlin-/d' "$src/legal/legal-info.sha256"
(cd "$src/legal" && sha256sum --quiet -c legal-info.sha256)
cp "$work"/buildroot-2025.02.21/dl/musl-compat-headers/queue.h "$src/inputs/"
cp "$fw/COPYING" "$src/legal/GPL-3.0"
cp "$fw/COPYING.LESSER" "$src/legal/LGPL-3.0"
# Supplement Buildroot's collection with the static libc and compiler runtime notices.
curl --retry 3 -fsSL https://musl.libc.org/releases/musl-1.2.5.tar.gz -o "$src/inputs/musl.tar.gz"
echo "a9a118bbe84d8764da0ea0d28b3ab3fae8477fc7e4085d90102b8596fc7c75e4  $src/inputs/musl.tar.gz" | sha256sum -c -
tar -xOf "$src/inputs/musl.tar.gz" musl-1.2.5/COPYRIGHT > "$src/legal/musl-COPYRIGHT"
curl --retry 3 -fsSL https://raw.githubusercontent.com/gcc-mirror/gcc/releases/gcc-13.3.0/COPYING.RUNTIME -o "$src/legal/GCC-runtime-exception"
for name in linux-6.12.123.tar.xz busybox-1.37.0.tar.bz2; do
    test -n "$(find "$src/legal/sources" -name "$name" -print -quit)"
done
# Avoid redistributing the build host's prebuilt compiler. Its reproduction instructions are in inputs/.
curl --retry 3 -fsSL https://toolchains.bootlin.com/downloads/releases/toolchains/x86-i686/summaries/x86-i686--musl--stable-2024.05-1.csv -o "$src/legal/toolchain.csv"
cp "$src/legal/manifest.csv" dist/
cat "$src/legal/README"
tar --sort=name --mtime=@1767225600 --owner=0 --group=0 --numeric-owner -cf dist/ToasterOS-source.tar -C "$src" .
(cd dist && sha256sum linux.bin seabios.bin vgabios.bin manifest.csv ToasterOS-source.tar > SHA256SUMS)
