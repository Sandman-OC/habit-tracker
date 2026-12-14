# Keeps the graphics driver's worker threads in this test run's WebKit GPU
# processes at Normal priority. The driver starts them at Idle priority, the
# lowest there is, and WebKit's WebGL waits on them: while any other program
# keeps the processors busy, Windows runs them only every few seconds, so
# getContext('webgl') gives up after 15 s and PixiJS never starts.
param([Parameter(Mandatory = $true)][int]$RunnerPid)

$ours = @{}   # GPU process id -> $true when it belongs to this run, $false when not
function Test-Ours([int]$id) {
  # A GPU process's parents: Playwright.exe, then a test worker, then the runner.
  $p = $id
  for ($i = 0; $i -lt 4; $i++) {
    $row = Get-CimInstance Win32_Process -Filter "ProcessId = $p" -Property ParentProcessId -ErrorAction SilentlyContinue
    if (-not $row) { return $false }
    $p = [int]$row.ParentProcessId
    if ($p -eq $RunnerPid) { return $true }
  }
  return $false
}

while (Get-Process -Id $RunnerPid -ErrorAction SilentlyContinue) {
  foreach ($gpu in Get-Process -Name WebKitGPUProcess -ErrorAction SilentlyContinue) {
    if (-not $ours.ContainsKey($gpu.Id)) { $ours[$gpu.Id] = Test-Ours $gpu.Id }
    if (-not $ours[$gpu.Id]) { continue }
    foreach ($t in $gpu.Threads) {
      if ($t.PriorityLevel -eq 'Idle') { try { $t.PriorityLevel = 'Normal' } catch {} }
    }
  }
  Start-Sleep -Milliseconds 250
}
