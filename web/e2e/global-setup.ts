import { spawn } from 'node:child_process';
import { join } from 'node:path';

/**
 * On Windows, raises the graphics driver's Idle-priority threads in this
 * run's WebKit GPU processes to Normal for as long as the run lasts (see
 * raise-gpu-threads.ps1). Without it a busy PC holds off WebGL's start, and
 * openAt() times out waiting for the dashboard or PixiJS.
 */
export default function globalSetup() {
  if (process.platform !== 'win32') return;
  const script = join(import.meta.dirname, 'raise-gpu-threads.ps1');
  const watcher = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, '-RunnerPid', String(process.pid)], {
    stdio: 'ignore',
    windowsHide: true,
  });
  return () => {
    watcher.kill();
  };
}
