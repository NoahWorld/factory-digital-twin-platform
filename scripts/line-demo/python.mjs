import { existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const toolsDir = fileURLToPath(new URL('../../deploy/local/.local/line-tools/', import.meta.url));
export const windowsPython = join(toolsDir, 'venv', 'Scripts', 'python.exe');

// Never launch the Windows Store alias when looking for a real interpreter.
export function pythonCommand() {
  if (process.env.LINE_PYTHON) return process.env.LINE_PYTHON;
  if (process.platform !== 'win32') return 'python3';
  if (existsSync(windowsPython)) return windowsPython;
  const dirs = (process.env.PATH ?? '').split(';')
    .map(dir => dir.replace(/^"|"$/g, ''))
    .filter(dir => dir && !/[\\/]WindowsApps[\\/]?$/i.test(dir));
  for (const dir of dirs) {
    for (const exe of ['python.exe', 'python3.exe', 'py.exe']) {
      const cmd = join(dir, exe);
      if (!existsSync(cmd)) continue;
      try {
        const python = execFileSync(cmd, [...(exe === 'py.exe' ? ['-3'] : []), '-c',
          'import sys; assert sys.version_info.major == 3; print(sys.executable)'], {
          windowsHide: true, timeout: 5000, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
          env: { ...process.env, PYTHONIOENCODING: 'utf-8' }
        }).trim();
        if (existsSync(python)) return python;
      } catch { /* Check the next interpreter. */ }
    }
  }
  throw new Error('未找到可用的 Python 3，请安装 Python 3 或将 LINE_PYTHON 设为 python.exe 的完整路径。');
}
