# Sequentially generate + process G4 clips: video helper (Grok), then
# extract @12fps, chroma-key, and a numbered contact sheet per clip.
# Already-produced clips are skipped, so the script is resumable.
$ErrorActionPreference = 'Continue'
$root = 'C:/Users/qiyu0/.dsh/state/superagent/work/redo-game-from-scratch-7fb6c9c02fa3'
$tools = 'C:/Users/qiyu0/AppData/Local/DeepSeekSuperagent/game-tools'
$py = "$tools/.venv/Scripts/python.exe"
$pipeline = "$tools/asset-pipeline.py"
$names = @(
  'lu-swing', 'guan-slash-return', 'lu-spin', 'guan-finisher',
  'lu-down', 'guan-down', 'lu-grab', 'guan-spin',
  'lu-guard', 'guan-dash', 'lu-idle', 'guan-jumpkick',
  'guan-idle', 'guan-slash-thrust', 'lu-victory', 'guan-victory'
)
foreach ($name in $names) {
  $clip = "$root/production/clips/$name.mp4"
  if (-not (Test-Path $clip)) {
    $before = Get-ChildItem "$root/production/clips/video-*.mp4" -ErrorAction SilentlyContinue | ForEach-Object Name
    Write-Host "=== generating $name ==="
    node "$tools/video-from-file.mjs" "$root/production/clips/request-$name.json"
    $new = Get-ChildItem "$root/production/clips/video-*.mp4" | Where-Object { $before -notcontains $_.Name } | Sort-Object LastWriteTime | Select-Object -Last 1
    if ($new) { Move-Item $new.FullName $clip -Force; Write-Host "saved $clip" }
    else { Write-Host "FAILED to generate $name"; continue }
  } else {
    Write-Host "=== $name clip already exists, skipping generation ==="
  }
  $frames = "$root/production/frames-video/$name"
  if (-not (Test-Path "$frames-keyed")) {
    if (-not (Test-Path $frames)) { & $py $pipeline extract $clip $frames --fps 12 }
    & $py $pipeline remove-bg $frames "$frames-keyed" --method chroma --color ff00ff
    & $py $pipeline pack "$frames-keyed" "$frames-atlas" --fps 12 --name $name --ground-y 650
    Copy-Item "$frames-atlas/contact-sheet.png" "$root/production/sheets/$name-contact-sheet.png" -Force
  }
  Write-Host "=== done $name ==="
}
Write-Host 'ALL CLIPS DONE'
