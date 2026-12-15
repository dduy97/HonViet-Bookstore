param([switch]$Submission)

$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$outputDirectory = Join-Path $projectRoot 'artifacts'
New-Item -ItemType Directory -Force -Path $outputDirectory | Out-Null
$prefix = if ($Submission) { 'HonViet-PTTKHDT-NopBai-' } else { 'HonViet-team-' }
$archivePath = Join-Path $outputDirectory ($prefix + (Get-Date -Format 'yyyyMMdd-HHmmss-fff') + '.zip')

# Explicit seed list: never copy the running database, sessions, uploads or credentials.
$files = @(
  'package.json', 'package-lock.json', 'index.html', 'tsconfig.json', 'vite.config.ts',
  '.github/workflows/ci-cd.yml', '.gitattributes',
  '.env.example', '.gitignore', '.prettierignore', '.prettierrc.json', 'README.md',
  'data/banks.json', 'data/book-categories.json', 'data/book-subcategories.json', 'data/book-covers.json',
  'data/book-enrichment.json', 'data/book-expansion.json', 'data/book-galleries.json',
  'data/books.json', 'data/quality-report.json', 'data/scrape-report.json'
)
foreach ($doc in Get-ChildItem -LiteralPath (Join-Path $projectRoot 'docs') -File -Filter '*.md') {
  $files += 'docs/' + $doc.Name
}
foreach ($folder in @('src', 'server', 'scripts', 'tests', 'public')) {
  $folderPath = Join-Path $projectRoot $folder
  foreach ($item in Get-ChildItem -LiteralPath $folderPath -Recurse -File) {
    if (($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) {
      throw 'Symbolic links are not included in a team package.'
    }
    if ($item.Name -like '.env*' -or $item.Extension -in @('.log', '.sqlite', '.pem', '.key')) { continue }
    $relative = $item.FullName.Substring($projectRoot.Length + 1)
    # Design export utilities depend on a separate design workspace.
    if ($Submission -and $folder -eq 'scripts' -and $item.Name -in @(
      'design-board.html', 'design-board.mjs', 'export-design-pack.mjs',
      'export-use-cases.mjs', 'package-design-export.mjs'
    )) { continue }
    $files += $relative
  }
}

Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$stream = [IO.File]::Open($archivePath, [IO.FileMode]::CreateNew)
$archive = New-Object IO.Compression.ZipArchive($stream, [IO.Compression.ZipArchiveMode]::Create)
try {
  foreach ($relative in $files) {
    $source = Join-Path $projectRoot $relative
    $entry = $relative.Replace('\', '/')
    [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $source, $entry, [IO.Compression.CompressionLevel]::Fastest) | Out-Null
  }
} finally {
  $archive.Dispose()
  $stream.Dispose()
}
$size = [math]::Round((Get-Item -LiteralPath $archivePath).Length / 1MB, 1)
Write-Output "Archive: $archivePath ($size MB)"
Write-Output 'Includes source, seed books, images and testing instructions. No private database or .env.'
