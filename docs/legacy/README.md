# Retired demo image

The portfolio previously hosted the unmodified v86 Buildroot demo image (SHA-256 7befbaea31e249d9a518c4b95fa42b2a193d0e3de46250d617cbdeb866ee28b0). It was removed from the published tree by [portfolio PR 12](https://github.com/toaster42/personalpage/pull/12). Git history still contains it.

The backup files in this directory came from [the v86 maintainer](https://github.com/copy/v86/issues/725#issuecomment-1307807275). The versions match the running guest, but the maintainer did not confirm these were the production configs. The referenced rootfs-overlay is missing. These files are recovery evidence, **not** a complete corresponding source archive.

- [Buildroot 2020.05](https://buildroot.org/downloads/buildroot-2020.05.tar.gz), buildroot-config.txt SHA-256 bec85e42182c3b95613ae33e1b67f5f09f70f6aea901bfeffc1bc26c0ced229d
- [Linux 5.6.15](https://cdn.kernel.org/pub/linux/kernel/v5.x/linux-5.6.15.tar.xz), linux-config.txt SHA-256 5f828ef982bb01ffdf6d572fe1ab326f228ac49ebe9923bf19ad73e1de9e350d
- [BusyBox 1.31.1](https://busybox.net/downloads/busybox-1.31.1.tar.bz2), uClibc 1.0.34, GCC 8.4.0. Other guest programs included curl, Lua, JOE, Links, ed, tinysshd and iputils.
- Previous firmware matched [v86's binaries and build files](https://github.com/copy/v86/tree/77214eb/bios) for [SeaBIOS rel-1.16.2](https://github.com/coreboot/seabios/tree/rel-1.16.2). Old BIOS SHA-256 73e3f359102e3a9982c35fce98eb7cd08f18303ac7f1ba6ebfbe6cdc1c244d98 and VGA BIOS a4bc0d80cc3ca028c73dafa8fee396b8d054ce87ebd8abfbd31b06b437607880.

Please open a [source request](https://github.com/toaster42/ToasterOS/issues/new) with the exact hash if you have additional build records or need help locating sources. The new release is built independently.
