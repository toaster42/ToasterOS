# ToasterOS

A tiny 32-bit Linux guest for [v86](https://github.com/copy/v86). It boots straight to a BusyBox shell on ttyS0, without a disk or a network relay. The [portfolio](https://toaster42.github.io/personalpage/) adds its own project files, prompt and Easter eggs over the in-memory 9p mount at /mnt. Closing the worker discards the session.

## Use a release

Download the three .bin files and SHA256SUMS from the [same release](https://github.com/toaster42/ToasterOS/releases). Verify the checksums before use. Configure v86 with 64 MiB RAM, linux.bin as bzimage, both firmware images, an empty filesystem object and the kernel command line `console=ttyS0`. Wait for `ToasterOS# ` before sending input to serial port 0. The uncustomized guest runs a disposable root shell.

## Build on Linux

Use a clean x86-64 Ubuntu 24.04 environment, Node 24 and a case-sensitive Linux filesystem outside any path containing spaces. Use an unprivileged account. The build downloads pinned upstream inputs, so the first build needs network access.

```sh
sudo apt-get update
sudo apt-get install -y build-essential bc bison flex cpio rsync libelf-dev libssl-dev gawk wget file unzip bzip2 xz-utils
npm ci --ignore-scripts
WORK="$(mktemp -d)" make release
(cd dist && sha256sum -c SHA256SUMS)
```

Use a fresh WORK directory for each build. Set JOBS to limit parallelism. The default build target compiles the guest and firmware. `make test` boots the local dist files in v86 and tests the console, shell pipeline and file share. CI retains the tested outputs together. Review the legal-info warnings and publish the full set of release files together.

## Sources and notices

The release's ToasterOS-source.tar includes the build scripts, overlay, input and resolved configurations, Buildroot 2025.02.21, Linux 6.12.123, BusyBox 1.37.0, applied package patches, SeaBIOS rel-1.16.2, musl 1.2.5 and the Buildroot legal-info output. To reuse those inputs, extract the archive, use its root as the project directory and copy inputs/buildroot-*.tar.xz, inputs/seabios.tar.gz and the Linux archive from legal/sources into an empty WORK directory before building. Other host tools are fetched by Buildroot. The external compiler is Bootlin x86-i686 musl stable 2024.05-1. See inputs/README.txt and inputs/buildroot.config for toolchain reproduction.

The Linux configuration starts from i386 tinyconfig. The firmware configuration comes from [v86](https://github.com/copy/v86/blob/77214eb/bios/seabios.config). The guest build enables Buildroot reproducibility settings. Host tool versions may affect output, so compare release hashes before deployment. This project does not claim byte-identical builds on every host.

The original scripts and overlay are GPL-2.0-only. Third-party components retain their own licenses. See the release manifest and legal directory for upstream terms and notices. This release does not reconstruct the [retired demo image](docs/legacy/README.md).
