# Retired demo image

The portfolio previously hosted the unmodified v86 Buildroot demo image (SHA-256 7befbaea31e249d9a518c4b95fa42b2a193d0e3de46250d617cbdeb866ee28b0). It was removed from the published tree by [portfolio PR 12](https://github.com/toaster42/personalpage/pull/12). Git history still contains it.

The backup files in this directory came from [the v86 maintainer](https://github.com/copy/v86/issues/725#issuecomment-1307807275). The versions match the running guest, but the maintainer did not confirm these were the production configs. The referenced rootfs-overlay is missing. These files are recovery evidence, **not** a complete corresponding source archive.

- [Buildroot 2020.05](https://buildroot.org/downloads/buildroot-2020.05.tar.gz), buildroot-config.txt SHA-256 bec85e42182c3b95613ae33e1b67f5f09f70f6aea901bfeffc1bc26c0ced229d
- [Linux 5.6.15](https://cdn.kernel.org/pub/linux/kernel/v5.x/linux-5.6.15.tar.xz), linux-config.txt SHA-256 5f828ef982bb01ffdf6d572fe1ab326f228ac49ebe9923bf19ad73e1de9e350d
- [BusyBox 1.31.1](https://busybox.net/downloads/busybox-1.31.1.tar.bz2), uClibc 1.0.34, GCC 8.4.0. Other guest programs included curl, Lua, JOE, Links, ed, tinysshd and iputils.
- Previous firmware matched [v86's binaries and build files](https://github.com/copy/v86/tree/77214eb/bios) for [SeaBIOS rel-1.16.2](https://github.com/coreboot/seabios/tree/rel-1.16.2). Old BIOS SHA-256 73e3f359102e3a9982c35fce98eb7cd08f18303ac7f1ba6ebfbe6cdc1c244d98 and VGA BIOS a4bc0d80cc3ca028c73dafa8fee396b8d054ce87ebd8abfbd31b06b437607880.

Please open a [source request](https://github.com/toaster42/ToasterOS/issues/new) with the exact hash if you have additional build records or need help locating sources. The new release is built independently.

## Candidate source archives

These are the versions selected by the backup Buildroot configuration. The table lists the files we retrieved and their SHA-256 checksums. We checked package downloads against Buildroot 2020.05 SHA-256 records, except Lua, which had a SHA-1 record. The Buildroot checksum is from our download. The package recipes and patches are inside the Buildroot archive. These checks identify the inputs only. The original overlay and production configuration remain unverified.

| Archive | SHA-256 |
| --- | --- |
| [buildroot-2020.05.tar.gz](https://buildroot.org/downloads/buildroot-2020.05.tar.gz) | `c6cb5ce68462ccd9be44adee1a486c50a28a3d0fff35d06a42f8501f09679b8f` |
| [busybox-1.31.1.tar.bz2](https://busybox.net/downloads/busybox-1.31.1.tar.bz2) | `d0f940a72f648943c1f2211e0e3117387c31d765137d92bd8284a3fb9752a998` |
| [ed-1.16.tar.lz](https://sources.buildroot.net/ed/ed-1.16.tar.lz) | `cfc07a14ab048a758473ce222e784fbf031485bcd54a76f74acfee1f390d8b2c` |
| [iputils-20190709.tar.gz](https://sources.buildroot.net/iputils/iputils-20190709.tar.gz) | `a15720dd741d7538dd2645f9f516d193636ae4300ff7dbc8bfca757bf166490a` |
| [joe-4.6.tar.gz](https://sources.buildroot.net/joe/joe-4.6.tar.gz) | `495a0a61f26404070fe8a719d80406dc7f337623788e445b92a9f6de512ab9de` |
| [curl-7.69.1.tar.xz](https://sources.buildroot.net/libcurl/curl-7.69.1.tar.xz) | `03c7d5e6697f7b7e40ada1b2256e565a555657398e6c1fcfa4cb251ccd819d4f` |
| [libtelnet-0.23.tar.gz](https://sources.buildroot.net/libtelnet/libtelnet-0.23.tar.gz) | `d2f01a9dc0cc01777844b6d27f0f836dad9a4b9a32a31c7bbde0762480262f25` |
| [links-2.20.2.tar.bz2](https://sources.buildroot.net/links/links-2.20.2.tar.bz2) | `4b4f07d0e6261118d1365a5a5bfa31e1eafdbd280cfae6f0e9eedfea51a2f424` |
| [linux-5.6.15.tar.xz](https://cdn.kernel.org/pub/linux/kernel/v5.x/linux-5.6.15.tar.xz) | `65ab799393d490463c610270634874dfcb66440a312837d04b51bbb69323034e` |
| [lua-5.3.5.tar.gz](https://www.lua.org/ftp/lua-5.3.5.tar.gz) | `0c2eed3f960446e1a3e4b9a1ca2f3ff893b6ce41942cf54d5dd59ab4b3b058ac` |
| [tcping-1.3.6.tar.gz](https://sources.buildroot.net/tcping/tcping-1.3.6.tar.gz) | `a731f0e48ff931d7b2a0e896e4db40867043740fe901dd225780f2164fdbdcf3` |
| [tinyssh-7e2b4025bf3a2dae4c6617e3eb39df4bcde37454.tar.gz](https://sources.buildroot.net/tinyssh/tinyssh-7e2b4025bf3a2dae4c6617e3eb39df4bcde37454.tar.gz) | `65a7dc785861a09399419a1e7c42cddf66f32dc233a33277327b11f1bd8a772c` |
| [uClibc-ng-1.0.34.tar.xz](https://sources.buildroot.net/uclibc/uClibc-ng-1.0.34.tar.xz) | `e6776229eee8d3f5a1cd29fb4286630e3cb9e97dded4e8f4a3a9bb4fa8c0d5e3` |
| [util-linux-2.35.1.tar.xz](https://sources.buildroot.net/util-linux/util-linux-2.35.1.tar.xz) | `d9de3edd287366cd908e77677514b9387b22bc7b88f45b83e1922c3597f1d7f9` |
