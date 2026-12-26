#!/usr/bin/env bash
# Run on a case-sensitive Linux filesystem. Keep downloads across rebuilds.
set -euo pipefail
work=$(realpath -m "${1:?pass a dedicated work directory}")
[[ "$work" != *" "* ]] || { echo 'Use a path without spaces' >&2; exit 1; }
mkdir -p "$work"
cd "$work"
for tool in ninja cmake g++ curl patch cpio flex bison bc rsync; do
    command -v "$tool" >/dev/null || { echo "Missing $tool" >&2; exit 1; }
done
export LW_WORKSPACE="$work/workspace" LW_VARIANT=wasm32_nommu
export LW_JOBS_LLVM_LINK=1 LW_JOBS_LLVM_COMPILE=${JOBS:-3}
export LW_JOBS_KERNEL_COMPILE=${JOBS:-3} LW_JOBS_BUSYBOX_COMPILE=${JOBS:-3} LW_JOBS_MUSL_COMPILE=${JOBS:-3}
mkdir -p workspace/src
fetch() {
    local name=$1 repo=$2 revision=$3 dest=$4
    if [[ -e "$dest/.revision" ]]; then
        [[ $(cat "$dest/.revision") == "$revision" ]] || exit 1
        return
    fi
    if [[ ! -e "$name.tar.gz" ]]; then
        curl --retry 3 -fLsS "https://codeload.github.com/$repo/tar.gz/$revision" -o "$name.part"
        mv "$name.part" "$name.tar.gz"
    fi
    local tmp
    tmp=$(mktemp -d "$work/unpack.XXXXXX")
    tar xzf "$name.tar.gz" --strip-components=1 -C "$tmp"
    if [[ "$name" == musl || "$name" == busybox ]]; then
        patch -d "$tmp" -p1 < upstream/patches/"$name"/0001-*.patch
    fi
    echo "$revision" > "$tmp/.revision"
    test ! -e "$dest"
    mv "$tmp" "$dest"
}
fetch upstream joelseverin/linux-wasm 3103d5c877a8f6251b4b451c866a46941fd1fab3 upstream
fetch llvm joelseverin/llvm 30dfc8fca8c206fa4f483e300937637291f61716 workspace/src/llvm
if [[ ! -e llvm.done ]]; then
    bash upstream/linux-wasm.sh build-tools
    touch llvm.done
fi
fetch kernel joelseverin/linux 039e5f3e583f56f329657d1fe9945510dba10f41 workspace/src/kernel
fetch musl ifduyue/musl 0784374d561435f7c787a555aeab8ede699ed298 workspace/src/musl
fetch busybox mirror/busybox 1a64f6a20aaf6ea4dbba68bbfa8cc1ab7e5c57c4 workspace/src/busybox
bash upstream/linux-wasm.sh build-os
