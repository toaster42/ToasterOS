// Commands are short enough for the guest tty. Each must succeed independently.
module.exports = [
  'mkdir -p /work/src && echo TODO:old >/work/src/a && echo keep >/work/src/b',
  'grep -l TODO /work/src/* | grep -qx /work/src/a',
  'cp /work/src/a /work/save && sed -i s/old/new/ /work/src/a',
  'grep -qx TODO:new /work/src/a && grep -qx keep /work/src/b',
  'grep -qx TODO:old /work/src/a; test $? -eq 1',
  'cp /work/save /work/src/a && grep -qx TODO:old /work/src/a',
];
