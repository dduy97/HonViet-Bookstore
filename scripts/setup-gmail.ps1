$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
Write-Host 'Cau hinh Gmail gui email khoi phuc mat khau Hon Viet.'
Write-Host 'Tao mat khau ung dung: https://myaccount.google.com/apppasswords'
Write-Host 'Can bat xac minh 2 buoc. Khong nhap mat khau dang nhap Gmail thong thuong.'
$gmailAddress = (Read-Host 'Dia chi Gmail gui thu').Trim()
$gmailSecret = Read-Host 'Mat khau ung dung 16 ky tu (an khi nhap)' -AsSecureString
$previousAddress = $env:HONVIET_GMAIL_ADDRESS
$previousSecret = $env:HONVIET_GMAIL_APP_PASSWORD
$secretPointer = [IntPtr]::Zero
$resultCode = 1
try {
  $secretPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($gmailSecret)
  $env:HONVIET_GMAIL_ADDRESS = $gmailAddress
  $env:HONVIET_GMAIL_APP_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($secretPointer)
  Push-Location $projectRoot
  try {
    & node scripts/configure-gmail.js
    $resultCode = $LASTEXITCODE
  } finally { Pop-Location }
} finally {
  $env:HONVIET_GMAIL_ADDRESS = $previousAddress
  $env:HONVIET_GMAIL_APP_PASSWORD = $previousSecret
  if ($secretPointer -ne [IntPtr]::Zero) {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($secretPointer)
  }
  $gmailSecret.Dispose()
}
exit $resultCode
