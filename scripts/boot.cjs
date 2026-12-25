const { V86 } = require('v86');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const file = name => ({url: 'dist/' + name + '.bin'});
const emulator = new V86({
  wasm_path: 'node_modules/v86/build/v86.wasm',
  bios: file('seabios'), vga_bios: file('vgabios'), bzimage: file('linux'),
  filesystem: {}, cmdline: 'console=ttyS0', memory_size: 64 * 1024 * 1024, autostart: true,
});
let output = '';
let sent = false;
emulator.add_listener('serial0-output-byte', async byte => {
  output += String.fromCharCode(byte);
  if (!sent && output.endsWith('ToasterOS# ')) {
    sent = true;
    await emulator.create_file('/probe', Buffer.from('9P_OK\n'));
    emulator.serial0_send('uname -sr; busybox | head -1; cat /mnt/probe; echo hello | wc -c; echo DONE\n');
  }
  if (output.endsWith('\r\nDONE\r\n')) {
    console.log(output.slice(-380));
    assert.match(output, /Linux 6\.12\.123/);
    assert.match(output, /BusyBox v1\.37\.0/);
    assert.match(output, /9P_OK\r?\n\s*6\r?\nDONE/);
    assert(fs.statSync('dist/linux.bin').size < 6800000, 'Image exceeds portfolio budget');
    process.exit(0);
  }
});
setTimeout(() => { console.error(output.slice(-1800)); process.exit(1); }, 45000);
