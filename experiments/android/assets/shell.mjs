import {Bash} from 'just-bash/browser';
import {commands} from './commands.mjs';

export async function boot() {
  const vm = new Bash();
  async function exec(command) {
    const result = await vm.exec(command);
    if (result.exitCode !== 0) throw Error('STEP_FAILED');
  }
  return {
    step: i => exec(commands[i]),
    readback: () => Promise.all(['/work/src/a','/work/src/b','/work/save'].map(p => vm.fs.readFile(p))),
    checkEmpty: () => exec('test ! -e /work'),
    reset: () => exec('rm -rf /work'),
  };
}
