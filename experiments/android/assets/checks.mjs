export function validateFiles(files) {
  if (files.length !== 3 || files[0] !== 'TODO:old\n' || files[1] !== 'keep\n' ||
      files[2] !== 'TODO:old\n') throw Error('READBACK');
}

export function serialResult(buffer, token) {
  const normalized = buffer.replaceAll('\r\n', '\n');
  const start = token + '-begin\n';
  const i = normalized.indexOf(start);
  if (i < 0) return null;
  const output = normalized.slice(i + start.length);
  const end = new RegExp(token + '-end-([0-9]+)\\n').exec(output);
  if (!end) return null;
  if (end[1] !== '0') throw Error('STEP_FAILED');
  return output.slice(0, end.index);
}
