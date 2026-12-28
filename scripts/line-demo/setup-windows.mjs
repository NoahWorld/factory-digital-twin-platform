import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { pythonCommand, toolsDir, windowsPython } from './python.mjs';

const run = (command, ...args) => execFileSync(command, args, {stdio:'inherit', windowsHide:true});
if (process.platform !== 'win32') throw Error('此安装程序仅用于 Windows');
if (!existsSync(windowsPython)) run(pythonCommand(), '-m', 'venv', join(toolsDir, 'venv'));
run(windowsPython, '-m', 'pip', 'install', '--only-binary=:all:', '-r', join(import.meta.dirname, 'requirements-windows.txt'));
run(windowsPython, '-c', 'import cv2, numpy, PIL, playwright, imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())');
console.log('U2 视频与模型依赖准备完毕。');
