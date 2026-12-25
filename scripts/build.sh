#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
export SOURCE_DATE_EPOCH=1767225600
jobs=${JOBS:-$(nproc)}
work=${WORK:-$PWD/build}
mkdir -p "$work" dist
work=$(realpath "$work")
fetch() {
    local url=$1 name=$2 sha=$3
    if [[ ! -f "$work/$name" ]]; then
        curl --retry 3 -fsSL "$url" -o "$work/$name.part"
        mv "$work/$name.part" "$work/$name"
    fi
    echo "$sha  $work/$name" | sha256sum -c -
}

br=buildroot-2025.02.21
fetch https://buildroot.org/downloads/$br.tar.xz "$br.tar.xz" 858c945fd98894e68c0ee92ed70fe3f083eff32776da25c42605394993ac0a07
fetch https://cdn.kernel.org/pub/linux/kernel/v6.x/linux-6.12.123.tar.xz linux-6.12.123.tar.xz 392e4f76ff9c70efabf4dc6d35ed340934b8b8c58e1c02fe8e19c53d842d37d5
fetch https://codeload.github.com/coreboot/seabios/tar.gz/refs/tags/rel-1.16.2 seabios.tar.gz fcb12b790971dd9918b1c631b34677f996bd283f0f8ee5c57aa98ab90645f5c0

if [[ -d "$work/$br" ]]; then
    echo "Use a fresh WORK directory to avoid mixing build configurations." >&2
    exit 1
fi
tar -xf "$work/$br.tar.xz" -C "$work"
mkdir -p "$work/firmware"
tar -xf "$work/seabios.tar.gz" -C "$work/firmware"
fw="$work/firmware/seabios-rel-1.16.2"
cp configs/seabios.config "$fw/.config"
echo rel-1.16.2 > "$fw/.version"
# Do not let SeaBIOS derive its version from the parent repository.
GIT_CEILING_DIRECTORIES="$work" make -C "$fw" -j"$jobs" PYTHON=python3 EXTRAVERSION=-ToasterOS
cp "$fw/out/bios.bin" dist/seabios.bin
cp "$fw/out/vgabios.bin" dist/

tree="$work/$br"
mkdir -p "$tree/dl/linux" "$tree/board/toaster"
cp "$work/linux-6.12.123.tar.xz" "$tree/dl/linux/"
cp configs/toaster_defconfig "$tree/configs/"
cp configs/linux.config "$tree/board/toaster/"
cp -r rootfs "$tree/board/toaster/"
chmod +x "$tree/board/toaster/rootfs/init"
make -C "$tree" toaster_defconfig
make -C "$tree" -j"$jobs"
make -C "$tree" legal-info
cp "$tree/output/images/bzImage" dist/linux.bin
