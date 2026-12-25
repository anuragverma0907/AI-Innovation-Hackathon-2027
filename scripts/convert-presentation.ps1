param(
  [Parameter(Mandatory = $true)][string]$InputFile,
  [Parameter(Mandatory = $true)][string]$OutputFile
)

$ErrorActionPreference = "Stop"
$inputFullPath = [System.IO.Path]::GetFullPath($InputFile)
$outputFullPath = [System.IO.Path]::GetFullPath($OutputFile)
Unblock-File -LiteralPath $inputFullPath -ErrorAction SilentlyContinue

$hadPowerPoint = @(Get-Process -Name POWERPNT -ErrorAction SilentlyContinue).Count -gt 0
$powerPoint = $null
$presentation = $null

try {
  $powerPoint = New-Object -ComObject PowerPoint.Application
  $powerPoint.DisplayAlerts = 1
  try { $powerPoint.AutomationSecurity = 3 } catch {}
  $presentation = $powerPoint.Presentations.Open($inputFullPath, -1, 0, 0)
  try {
    $presentation.SaveAs($outputFullPath, 32)
  } catch {
    $presentation.ExportAsFixedFormat($outputFullPath, 2)
  }
  if (-not (Test-Path -LiteralPath $outputFullPath) -or (Get-Item -LiteralPath $outputFullPath).Length -eq 0) {
    $presentation.ExportAsFixedFormat($outputFullPath, 2)
  }
  if (-not (Test-Path -LiteralPath $outputFullPath) -or (Get-Item -LiteralPath $outputFullPath).Length -eq 0) {
    throw "PowerPoint did not create a valid PDF file."
  }
}
finally {
  if ($presentation -ne $null) {
    try { $presentation.Close() } catch {}
    [void][Runtime.InteropServices.Marshal]::ReleaseComObject($presentation)
  }
  if ($powerPoint -ne $null) {
    try {
      if (-not $hadPowerPoint -and $powerPoint.Presentations.Count -eq 0) {
        $powerPoint.Quit()
      }
    } catch {}
    [void][Runtime.InteropServices.Marshal]::ReleaseComObject($powerPoint)
  }
  [GC]::Collect()
  [GC]::WaitForPendingFinalizers()
}
