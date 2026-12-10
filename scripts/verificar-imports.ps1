# ================================================
# verificar-imports.ps1
# Procura nomes que um módulo USA mas nunca importou nem definiu.
#
# Existe porque essa classe de erro é invisível até a linha rodar: o
# navegador carrega o módulo sem reclamar e só estoura
# "ReferenceError: X is not defined" quando o jogador aciona aquele caminho.
# Já aconteceu duas vezes neste projeto — `CURVA_META` faltando em ui.js
# (quebrava o card de Rank no fim de todo ciclo) e `TABELAS_ESTADO` faltando
# em engine.js (quebrava "Consultar o Anjo" DEPOIS de já ter debitado as
# almas do jogador).
#
# Não há Node nesta máquina, então isto roda em PowerShell:
#     powershell -ExecutionPolicy Bypass -File scripts\verificar-imports.ps1
#
# Limite conhecido: é análise textual, não um parser de verdade. Ele ignora
# comentários, strings, chaves de objeto e parâmetros pra não gritar à toa;
# ainda assim, trate o resultado como "vale conferir", não como veredito.
# ================================================
$raiz = Split-Path -Parent $PSScriptRoot

# Remove comentários e strings, preservando o interior de ${...} (que é código).
function Limpar($s) {
  $sb = New-Object System.Text.StringBuilder; $i = 0
  while ($i -lt $s.Length) {
    $c = $s[$i]
    if ($c -eq '/' -and $i + 1 -lt $s.Length -and $s[$i+1] -eq '/') { while ($i -lt $s.Length -and $s[$i] -ne "`n") { $i++ }; continue }
    if ($c -eq '/' -and $i + 1 -lt $s.Length -and $s[$i+1] -eq '*') { $i += 2; while ($i + 1 -lt $s.Length -and -not ($s[$i] -eq '*' -and $s[$i+1] -eq '/')) { $i++ }; $i += 2; continue }
    if ($c -eq "'" -or $c -eq '"') { $q = $c; $i++; while ($i -lt $s.Length) { if ($s[$i] -eq '\') { $i += 2; continue }; if ($s[$i] -eq $q) { break }; $i++ }; $i++; continue }
    if ($c -eq '`') {
      $i++
      while ($i -lt $s.Length) {
        if ($s[$i] -eq '\') { $i += 2; continue }
        if ($s[$i] -eq '`') { break }
        if ($s[$i] -eq '$' -and $i + 1 -lt $s.Length -and $s[$i+1] -eq '{') {
          $d = 0; $ini = $i + 2
          while ($i -lt $s.Length) { if ($s[$i] -eq '{') { $d++ } elseif ($s[$i] -eq '}') { $d--; if ($d -eq 0) { break } }; $i++ }
          # Recursivo de propósito: o interior de ${...} é código, mas pode
          # conter strings (ex.: `${t('no rendimento', 'on yield')}`). Sem
          # limpar de novo, o texto dessas strings entrava na análise e
          # gerava falso positivo — foi exatamente o que aconteceu com 'on'.
          [void]$sb.Append(' ' + (Limpar $s.Substring($ini, $i - $ini)) + ' ')
        }
        $i++
      }
      $i++; continue
    }
    [void]$sb.Append($c); $i++
  }
  return $sb.ToString()
}

$arquivos = Get-ChildItem "$raiz\*.js"

# Tudo que os módulos locais exportam — só esses nomes nos interessam.
$exportados = @()
foreach ($f in $arquivos) {
  $t = Get-Content $f.FullName -Raw -Encoding UTF8
  $exportados += [regex]::Matches($t, "export\s+(?:async\s+)?function\s+([A-Za-z_$][\w$]*)") | ForEach-Object { $_.Groups[1].Value }
  $exportados += [regex]::Matches($t, "export\s+(?:const|let|var|class)\s+([A-Za-z_$][\w$]*)") | ForEach-Object { $_.Groups[1].Value }
  foreach ($m in [regex]::Matches($t, "export\s*\{([^}]*)\}")) {
    $exportados += $m.Groups[1].Value -split ',' | ForEach-Object { ($_ -replace '.*\bas\b', '').Trim() } | Where-Object { $_ }
  }
}
$exportados = $exportados | Sort-Object -Unique

$problemas = @()
foreach ($f in $arquivos) {
  $bruto = Get-Content $f.FullName -Raw -Encoding UTF8
  $codigo = Limpar $bruto

  $importados = @()
  foreach ($m in [regex]::Matches($bruto, "import\s*\{([^}]*)\}\s*from")) {
    $importados += $m.Groups[1].Value -split ',' | ForEach-Object { ($_ -replace '.*\bas\b', '').Trim() } | Where-Object { $_ }
  }
  $importados += [regex]::Matches($bruto, "import\s+\*\s+as\s+([A-Za-z_$][\w$]*)") | ForEach-Object { $_.Groups[1].Value }

  $definidos = @()
  $definidos += [regex]::Matches($codigo, "(?:^|\n)\s*(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)") | ForEach-Object { $_.Groups[1].Value }
  $definidos += [regex]::Matches($codigo, "(?:^|\n)\s*(?:export\s+)?(?:const|let|var|class)\s+([A-Za-z_$][\w$]*)") | ForEach-Object { $_.Groups[1].Value }
  # Parâmetros de função e de arrow function contam como definidos no escopo.
  foreach ($m in [regex]::Matches($codigo, "function\s*[\w$]*\s*\(([^)]*)\)")) {
    $definidos += $m.Groups[1].Value -split ',' | ForEach-Object { ($_ -replace '=.*', '' -replace '\.\.\.', '').Trim() } | Where-Object { $_ -match '^[A-Za-z_$][\w$]*$' }
  }
  foreach ($m in [regex]::Matches($codigo, "\(([^()]*)\)\s*=>")) {
    $definidos += $m.Groups[1].Value -split ',' | ForEach-Object { ($_ -replace '=.*', '' -replace '\.\.\.', '').Trim() } | Where-Object { $_ -match '^[A-Za-z_$][\w$]*$' }
  }
  $definidos += [regex]::Matches($codigo, "(?<![\w$.])([A-Za-z_$][\w$]*)\s*=>") | ForEach-Object { $_.Groups[1].Value }

  foreach ($nome in $exportados) {
    if ($importados -contains $nome -or $definidos -contains $nome) { continue }
    # Ignora acesso a propriedade (.nome) e chave de objeto (nome:).
    if ([regex]::IsMatch($codigo, "(?<![A-Za-z0-9_$.])$([regex]::Escape($nome))(?![A-Za-z0-9_$]|\s*:)")) {
      $problemas += "{0,-24} usa '{1}' sem importar nem definir" -f $f.Name, $nome
    }
  }
}

if ($problemas) {
  Write-Output "FALHOU - nomes usados sem import:"
  $problemas | ForEach-Object { Write-Output "   $_" }
  exit 1
}
Write-Output "OK - todo nome exportado que e usado esta importado ou definido localmente."
exit 0
