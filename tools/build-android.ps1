<#
  SnapArcade AI - Google Play Kapalı Test için imzalı Android App Bundle (.aab)
  PowerShell 5.1 uyumlu. Git gerekmez.

  KULLANIM (PowerShell'de):
    cd C:\Users\mert\snaparcade-ai-main
    powershell -ExecutionPolicy Bypass -File .\build-android.ps1
    (İkon C:\Users\<kullanıcı> altında otomatik bulunur; istersen -IconPath "tam\yol.png" ver.)

  Adımlar (her biri doğrulanır; hata olursa hangi adımda durduğu yazılır):
    0) Ön kontrol: proje, Node/npx, JDK (JAVA_HOME), Android SDK
   0b) Capacitor projesi yoksa sıfırdan kurulur (temiz ZIP için): package.json, @capacitor/core+cli+android,
       capacitor.config.json (appId com.redcakestudio.snaparcadeai, webDir www) ve npx cap add android
    1) www/ temiz kurulur + npx cap sync android + public/ ile birebir karşılaştırma
    2) targetSdk 36, compileSdk >= 36, applicationId, versionCode 1, versionName "1.0.0", release imzası
    3) AndroidManifest: CAMERA + camera özelliği (required=false); galeri izni eklenmez;
       AdMob APPLICATION_ID meta-data + AD_ID izni (tekrarsız); @capacitor/app + @capacitor-community/admob kurulur
    4) İkon: legacy + yuvarlak + adaptive (mipmap-*), açılış ekranı da ikonla değişir
    5) Yükleme anahtarı: C:\Users\mert\redcake-keys\redcake-release.jks + keystore.properties
    6) gradlew bundleRelease -> imza / paket adı / targetSdk / sürüm doğrulaması, Explorer'da açılır
  Tekrar çalıştırmak güvenlidir: var olan anahtarı ASLA değiştirmez, düzenlemeleri iki kez eklemez.
#>
param(
  [string]$IconPath = "",        # boşsa C:\Users\<kullanıcı> altında snaparcade*512*.png otomatik aranır
  [string]$ProjectDir = "C:\Users\mert\snaparcade-ai-main",
  [string]$KeysDir = "C:\Users\mert\redcake-keys",
  [string]$KeyAlias = "redcake",
  [int]$TargetSdk = 36,
  [int]$VersionCode = 1,       # Play'e her yeni yüklemede 1 artır (2, 3, ...)
  [string]$VersionName = "1.0.0",
  [double]$IconScale = 0.80,   # adaptive ikonda görselin oranı (maske kenarları kırpar): 0.70 - 0.95
  [switch]$SkipBuild,
  [switch]$HidePassword        # şifreyi ekrana yazma (keystore.properties içinde durur)
)

$ErrorActionPreference = 'Stop'
$AppId = 'com.redcakestudio.snaparcadeai'
$script:CurStep = 'Başlangıç'
$utf8 = New-Object System.Text.UTF8Encoding $false
function Read-Utf8([string]$p) { return [IO.File]::ReadAllText((Resolve-Path $p).Path, $utf8) }
function Write-Utf8([string]$p, [string]$t) { [IO.File]::WriteAllText([IO.Path]::GetFullPath((Join-Path (Get-Location) $p)), $t, $utf8) }
function Step([string]$m) { $script:CurStep = $m; Write-Host "`n=== $m ===" -ForegroundColor Cyan }
function Ok([string]$m) { Write-Host "  [OK] $m" -ForegroundColor Green }
function Info([string]$m) { Write-Host "  [i] $m" -ForegroundColor Gray }
function Warn([string]$m) { Write-Host "  [UYARI] $m" -ForegroundColor Yellow }
function Fail([string]$m) {
  Write-Host "`n  [HATA] Adım: $script:CurStep" -ForegroundColor Red
  Write-Host "  $m" -ForegroundColor Red
  Write-Host "  Betik burada durdu. Bu kırmızı satırları (ve üstündeki son çıktıyı) Claude'a gönder." -ForegroundColor Red
  exit 1
}
trap {
  Write-Host "`n  [HATA] Adım: $script:CurStep" -ForegroundColor Red
  Write-Host "  Beklenmeyen hata: $($_.Exception.Message)" -ForegroundColor Red
  Write-Host "  Satır $($_.InvocationInfo.ScriptLineNumber): $($_.InvocationInfo.Line.Trim())" -ForegroundColor Red
  exit 1
}
# Native araçları stderr yüzünden durdurmadan çalıştır, çıktıyı metin olarak al
function Run-Capture([scriptblock]$sb) {
  $old = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
  try { return (& $sb 2>&1 | ForEach-Object { "$_" }) -join "`n" } finally { $ErrorActionPreference = $old }
}
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$KeystorePath = Join-Path $KeysDir 'redcake-release.jks'
$KeystoreProps = Join-Path $KeysDir 'keystore.properties'

# =====================================================================================
Step "0) Ön kontrol (proje, Node, JDK, Android SDK)"
if ($PSVersionTable.PSVersion.Major -lt 5) { Fail "PowerShell 5.1 veya üstü gerekli" }
if (-not (Test-Path $ProjectDir)) { Fail "Proje klasörü yok: $ProjectDir" }
Set-Location $ProjectDir
if (-not $IconPath) {
  Info "İkon aranıyor: snaparcade_icon_512x512.png / snaparcade*512*.png"
  $homeDir = $env:USERPROFILE
  $first = @('Downloads', 'Desktop', 'Pictures', 'OneDrive', 'Documents') | ForEach-Object { Join-Path $homeDir $_ } | Where-Object { Test-Path $_ }
  $hits = @()
  foreach ($dir in $first) { $hits += @(Get-ChildItem $dir -Recurse -File -Filter 'snaparcade*512*.png' -ErrorAction SilentlyContinue) }
  if (-not $hits.Count) {
    $hits = @(Get-ChildItem $homeDir -Directory -ErrorAction SilentlyContinue | Where-Object { $_.Name -notin @('AppData', 'node_modules', '.gradle', '.android', '.jdks') } |
      ForEach-Object { Get-ChildItem $_.FullName -Recurse -Depth 5 -File -Filter 'snaparcade*512*.png' -ErrorAction SilentlyContinue })
  }
  # proje içindeki üretilmiş kopyaları dışla; tam adı tutanı ve en yenisini seç
  $hits = @($hits | Where-Object { $_.FullName -notlike "$ProjectDir\android\*" -and $_.FullName -notlike "$ProjectDir\www\*" } |
    Sort-Object @{ Expression = { $_.Name -ne 'snaparcade_icon_512x512.png' } }, @{ Expression = { $_.LastWriteTime }; Descending = $true })
  if (-not $hits.Count) { Fail "snaparcade_icon_512x512.png bulunamadı (Downloads, Desktop, Pictures, OneDrive, Documents ve kullanıcı klasörü tarandı). Dosyayı Downloads'a koyup tekrar çalıştır." }
  $IconPath = $hits[0].FullName
  if ($hits.Count -gt 1) { Info ("Birden fazla aday vardı, seçilen en uygun olan: " + (($hits | Select-Object -First 3 | ForEach-Object { $_.FullName }) -join ' | ')) }
}
if (-not (Test-Path $IconPath)) { Fail "İkon dosyası bulunamadı: $IconPath" }
$IconPath = (Resolve-Path $IconPath).Path
Ok "İkon: $IconPath"
$projFull = (Resolve-Path $ProjectDir).Path.TrimEnd('\')
if ([IO.Path]::GetFullPath($KeysDir).StartsWith($projFull, [StringComparison]::OrdinalIgnoreCase)) { Fail "Anahtar klasörü proje klasörünün DIŞINDA olmalı: $KeysDir" }
Ok "Proje: $projFull"

if (-not (Get-Command npx -ErrorAction SilentlyContinue)) { Fail "npx bulunamadı. Node.js kurulu mu? (nodejs.org) Kurduktan sonra PowerShell'i kapatıp aç." }
Ok ("Node " + (Run-Capture { node -v }))

# JDK: önce JAVA_HOME, yoksa Android Studio'nun kendi JDK'sı (JBR)
if (-not $env:JAVA_HOME -or -not (Test-Path (Join-Path $env:JAVA_HOME 'bin\java.exe'))) {
  $env:JAVA_HOME = $null
  foreach ($jbr in @('C:\Program Files\Android\Android Studio\jbr', (Join-Path $env:LOCALAPPDATA 'Programs\Android Studio\jbr'), 'C:\Program Files\Android\Android Studio\jre')) {
    if (Test-Path (Join-Path $jbr 'bin\java.exe')) { $env:JAVA_HOME = $jbr; break }
  }
}
if (-not $env:JAVA_HOME) {
  Fail ("JDK bulunamadı. Çözüm: Android Studio > File > Settings > Build, Execution, Deployment > Build Tools > Gradle > 'Gradle JDK' yolunu kopyala ve şu komutu çalıştır:`n" +
        "    setx JAVA_HOME `"C:\Program Files\Android\Android Studio\jbr`"`n  sonra PowerShell'i kapatıp açıp betiği tekrar çalıştır.")
}
$java = Join-Path $env:JAVA_HOME 'bin\java.exe'
$keytool = Join-Path $env:JAVA_HOME 'bin\keytool.exe'
$jarsigner = Join-Path $env:JAVA_HOME 'bin\jarsigner.exe'
$jv = Run-Capture { & $java -version }
$jmajor = [int]([regex]::Match($jv, 'version "(\d+)').Groups[1].Value)
if ($jmajor -lt 17) { Fail "JDK $jmajor bulundu; Android Gradle için JDK 17+ gerekli. JAVA_HOME'u Android Studio'nun jbr klasörüne ayarla." }
Ok "JDK $jmajor : $env:JAVA_HOME"

$sdkDir = $env:ANDROID_HOME
if (-not $sdkDir) { $sdkDir = $env:ANDROID_SDK_ROOT }
if (-not $sdkDir) { $sdkDir = Join-Path $env:LOCALAPPDATA 'Android\Sdk' }
if (-not (Test-Path (Join-Path $sdkDir 'platforms'))) {
  Fail "Android SDK bulunamadı ($sdkDir). Android Studio > More Actions > SDK Manager'daki 'Android SDK Location' yolunu kontrol et; farklıysa: setx ANDROID_HOME `"YOL`""
}
$env:ANDROID_HOME = $sdkDir
Ok "Android SDK: $sdkDir"

# =====================================================================================
Step "0b) Capacitor projesi (yoksa sıfırdan kurulur)"
# GitHub ZIP'i yalnızca oyun dosyalarını içerir. package.json, node_modules, capacitor.config.json ve android/
# bu bilgisayarda üretilir; eksik olan oluşturulur, var olana dokunulmaz.
$nodeMajor = [int]([regex]::Match((Run-Capture { node -v }), 'v(\d+)').Groups[1].Value)
if ($nodeMajor -lt 24) { Fail "Node $nodeMajor bulundu; Capacitor 9 için Node 24 veya üstü gerekli (nodejs.org). Kurduktan sonra PowerShell'i kapatıp aç." }
foreach ($alt in @('capacitor.config.ts', 'capacitor.config.js')) {
  if (Test-Path $alt) { Fail "'$alt' var. Capacitor bunu capacitor.config.json yerine okur; sil ve tekrar çalıştır: Remove-Item $alt" }
}
if (-not (Test-Path 'package.json')) {
  $pj = [ordered]@{ name = 'snaparcade-ai'; version = '1.0.0'; private = $true; scripts = [ordered]@{ build = 'node tools/build.mjs' } }
  Write-Utf8 'package.json' (($pj | ConvertTo-Json -Depth 5) + "`n")
  Ok "package.json oluşturuldu"
}
function Has-Dep([string]$name) {
  $p = (Read-Utf8 'package.json') | ConvertFrom-Json
  $listed = $p.dependencies -and ($p.dependencies.PSObject.Properties.Name -contains $name)
  return ($listed -and (Test-Path (Join-Path 'node_modules' $name)))
}
$pjNow = (Read-Utf8 'package.json') | ConvertFrom-Json
if ($pjNow.dependencies -and -not (Test-Path 'node_modules')) {
  Info "node_modules yok: npm install çalışıyor..."
  & npm install --no-fund --no-audit
  if ($LASTEXITCODE -ne 0) { Fail "npm install başarısız (çıkış kodu $LASTEXITCODE). İnternet bağlantısını kontrol et." }
}
$capPkgs = @('@capacitor/core', '@capacitor/cli', '@capacitor/android')
$missing = @($capPkgs | Where-Object { -not (Has-Dep $_) })
if ($missing.Count) {
  # Üçü aynı ana sürümde olmalı: core kuruluysa onun ana sürümü, değilse npm'deki güncel sürüm
  if (Has-Dep '@capacitor/core') { $capVer = (Run-Capture { node -p "require('@capacitor/core/package.json').version" }) }
  else { $capVer = (Run-Capture { npm view '@capacitor/core' version }) }
  # npm uyarı satırları karışabilir: yalnızca tek başına duran sürüm satırı (ör. 9.2.0) alınır
  $capMajor = [regex]::Match([string]$capVer, '(?m)^\s*(\d+)\.\d+\.\d+\s*$').Groups[1].Value
  if (-not $capMajor) { Fail "Capacitor sürümü belirlenemedi (npm view @capacitor/core version: '$capVer'). İnternet bağlantısını kontrol et." }
  $specs = @($capPkgs | ForEach-Object { "$_@^$capMajor" })
  Info ("Kuruluyor: " + ($specs -join ' '))
  & npm install @specs --save --no-fund --no-audit
  if ($LASTEXITCODE -ne 0) { Fail "npm install Capacitor $capMajor başarısız (çıkış kodu $LASTEXITCODE)" }
  Ok "Capacitor $capMajor kuruldu (core + cli + android)"
} else { Ok "Capacitor paketleri kurulu" }
if (-not (Test-Path 'capacitor.config.json')) {
  $cfgNew = [ordered]@{
    appId = $AppId
    appName = 'SnapArcade AI'
    webDir = 'www'
    android = [ordered]@{ backgroundColor = '#070914'; allowMixedContent = $false }
  }
  Write-Utf8 'capacitor.config.json' (($cfgNew | ConvertTo-Json -Depth 5) + "`n")
  Ok "capacitor.config.json oluşturuldu: SnapArcade AI / $AppId / webDir=www"
}
if (-not (Test-Path 'android\app\build.gradle')) {
  if (Test-Path 'android') { Fail "'android' klasörü var ama eksik (android\app\build.gradle yok). Klasörü sil ve tekrar çalıştır: Remove-Item android -Recurse -Force" }
  # cap add android, webDir'in dolu olmasını ister (asıl www/ 1. adımda temiz kurulur)
  if (-not (Test-Path 'www\index.html')) {
    New-Item -ItemType Directory 'www' -Force | Out-Null
    foreach ($i in @('index.html', 'css', 'js', 'fonts')) { if (Test-Path $i) { Copy-Item $i 'www' -Recurse -Force } }
  }
  Info "npx cap add android çalışıyor (ilk kurulum birkaç dakika sürebilir)..."
  & npx cap add android
  if ($LASTEXITCODE -ne 0) { Fail "npx cap add android başarısız (çıkış kodu $LASTEXITCODE)" }
  Ok "android/ oluşturuldu (imza, sürüm, izinler ve ikon sonraki adımlarda uygulanır)"
}
foreach ($f in @('capacitor.config.json', 'android\app\build.gradle', 'android\variables.gradle', 'android\gradlew.bat', 'android\app\src\main\AndroidManifest.xml')) {
  if (-not (Test-Path $f)) { Fail "'$f' bulunamadı (otomatik kurulumdan sonra da yok). 'npx cap add android' çıktısını kontrol et." }
}
Ok "Capacitor projesi hazır"

# =====================================================================================
Step "1) Web dosyaları: www/ + npx cap sync android"
foreach ($i in @('index.html', 'css', 'js', 'fonts')) { if (-not (Test-Path $i)) { Fail "Kökte '$i' yok. ZIP'i tekrar indir (commit efdad53 veya sonrası)." } }
if (Select-String -Path 'index.html' -Pattern 'cdn\.tailwindcss|fonts\.googleapis' -Quiet) { Fail "index.html CDN içeriyor: eski sürüm. GitHub'dan güncel ZIP'i indir." }
$cfg = (Read-Utf8 'capacitor.config.json') | ConvertFrom-Json
if ($cfg.appId -ne $AppId) { Fail "capacitor.config.json appId '$($cfg.appId)' (beklenen $AppId)" }
if ($cfg.webDir -ne 'www') { Fail "capacitor.config.json webDir '$($cfg.webDir)' (beklenen www)" }
Ok "capacitor.config.json: '$($cfg.appName)' / $($cfg.appId) / webDir=www"
# Derleme doğrulaması (npm run build -> tools/build.mjs): sözdizimi, içe aktarma grafiği, yerel dosya başvuruları.
# Yerel package.json'a "build" betiği yalnızca yoksa / farklıysa yazılır (Capacitor bağımlılıklarına dokunulmaz).
if (-not (Test-Path 'tools\build.mjs')) { Fail "tools\build.mjs yok. GitHub'dan güncel ZIP'i indir." }
$curBuild = (& npm pkg get scripts.build 2>$null | Out-String).Trim().Trim('"')
if ($curBuild -ne 'node tools/build.mjs') { & npm pkg set "scripts.build=node tools/build.mjs"; Info "package.json: scripts.build = node tools/build.mjs" }
& npm run build
if ($LASTEXITCODE -ne 0) { Fail "npm run build başarısız: yukarıdaki hatayı düzelt (paket oluşturulmadı)" }
Ok "npm run build: 0 hata"
if (Test-Path 'www') { Remove-Item 'www' -Recurse -Force }
New-Item -ItemType Directory 'www' | Out-Null
foreach ($i in @('index.html', 'privacy.html', 'css', 'js', 'fonts')) { if (Test-Path $i) { Copy-Item $i -Destination 'www' -Recurse } }
# Yerel eklentiler, @capacitor/core ana sürümüyle eşleşen sürümle kurulur (kuruluysa atlanır):
#   @capacitor/app                -> Android geri tuşu (duraklat / kapat / çift basışla çık)
#   @capacitor-community/admob    -> ödüllü + geçiş reklamları ve UMP gizlilik onayı (banner yok)
$coreVer = (& node -p "require('@capacitor/core/package.json').version" 2>$null)
$coreMajor = [regex]::Match([string]$coreVer, '^(\d+)').Groups[1].Value
if (-not $coreMajor) { Fail "@capacitor/core sürümü okunamadı (npm install çalıştırıldı mı?)" }
Info "@capacitor/core $coreVer (ana sürüm $coreMajor)"
function Ensure-Plugin([string]$name, [string]$why) {
  $pkg = (Read-Utf8 'package.json') | ConvertFrom-Json
  $has = $pkg.dependencies -and ($pkg.dependencies.PSObject.Properties.Name -contains $name)
  if ($has) { Ok "$name zaten kurulu ($why)"; return }
  Info "$name@^$coreMajor kuruluyor ($why)..."
  & npm install "$name@^$coreMajor" --save --no-fund --no-audit
  if ($LASTEXITCODE -ne 0) { Fail "npm install $name@^$coreMajor başarısız (çıkış kodu $LASTEXITCODE). Capacitor $coreMajor ile uyumlu sürüm yayımlanmamış olabilir." }
  Ok "$name@^$coreMajor kuruldu"
}
Ensure-Plugin '@capacitor/app' 'geri tuşu'
Ensure-Plugin '@capacitor-community/admob' 'AdMob ödüllü/geçiş reklamı + UMP'
Info "npx cap sync android çalışıyor..."
& npx cap sync android
if ($LASTEXITCODE -ne 0) { Fail "npx cap sync android başarısız (çıkış kodu $LASTEXITCODE)" }
$pub = 'android\app\src\main\assets\public'
$wwwRoot = (Resolve-Path 'www').Path
$wwwFiles = @(Get-ChildItem 'www' -Recurse -File)
$bad = @()
foreach ($f in $wwwFiles) {
  $rel = $f.FullName.Substring($wwwRoot.Length + 1)
  $dst = Join-Path $pub $rel
  if (-not (Test-Path $dst) -or (Get-Item $dst).Length -ne $f.Length) { $bad += $rel }
}
if ($bad.Count) { Fail ("public\ içinde eksik/farklı dosyalar: " + ($bad -join ', ')) }
foreach ($i in @('index.html', 'css\tailwind.css', 'css\fonts.css', 'css\styles.css', 'js\main.js', 'js\games\registry.js', 'fonts\outfit-latin-900-normal.woff2')) {
  if (-not (Test-Path (Join-Path $pub $i))) { Fail "$pub\$i eksik" }
}
$cnt = @{}; foreach ($d in @('css', 'js', 'fonts')) { $cnt[$d] = @(Get-ChildItem (Join-Path $pub $d) -Recurse -File).Count }
Ok "www: $($wwwFiles.Count) dosya -> public\ birebir aynı (css $($cnt.css), js $($cnt.js), fonts $($cnt.fonts) dosya)"

# =====================================================================================
Step "2) SDK ve sürüm ayarları"
$vg = 'android\variables.gradle'
$t = Read-Utf8 $vg
$curC = [int]([regex]::Match($t, 'compileSdkVersion\s*=\s*(\d+)').Groups[1].Value)
$curT = [int]([regex]::Match($t, 'targetSdkVersion\s*=\s*(\d+)').Groups[1].Value)
if ($TargetSdk -lt 36) { Fail "Google Play yeni uygulamalarda targetSdk >= 36 istiyor" }
# compileSdk hedeften düşük olamaz; şablon daha yeni bir değerle geldiyse (ör. Capacitor 9 -> 37) onu koruruz,
# çünkü AndroidX kütüphaneleri onu isteyebilir. Play'in denetlediği değer targetSdk'dır.
$compile = [Math]::Max($TargetSdk, $curC)
$t = $t -replace 'compileSdkVersion\s*=\s*\d+', "compileSdkVersion = $compile"
$t = $t -replace 'targetSdkVersion\s*=\s*\d+', "targetSdkVersion = $TargetSdk"
# AdMob (Google Mobile Ads Next-Gen SDK) en az API 24 ister; 26 altında Java 8+ desugaring zorunlu olur.
# Desugaring eklemek yerine minSdk 26'ya çekilir (yalnızca daha düşükse; daha yüksekse dokunulmaz).
$curM = [int]([regex]::Match($t, 'minSdkVersion\s*=\s*(\d+)').Groups[1].Value)
if ($curM -gt 0 -and $curM -lt 26) {
  $t = $t -replace 'minSdkVersion\s*=\s*\d+', 'minSdkVersion = 26'
  Info "minSdkVersion $curM -> 26 (AdMob Next-Gen SDK; Android 8.0 ve üstü)"
}
Write-Utf8 $vg $t
Ok "variables.gradle: compileSdkVersion = $compile, targetSdkVersion = $TargetSdk (önce: $curC / $curT), minSdk >= 26"
if ($compile -ne 36) { Info "compileSdk $compile kaldı (Capacitor şablonu); targetSdk istediğin gibi $TargetSdk." }

# --- app\build.gradle yamasi: eski (namespace "...") ve yeni (namespace = "...") Capacitor Groovy sablonu ---
$GradleSign = @'
    // Release (yükleme) imzası: bilgiler proje DIŞINDAKİ C:\Users\<kullanıcı>\redcake-keys\keystore.properties
    // dosyasından okunur; anahtar ve şifre asla repoya/GitHub'a girmez.
    signingConfigs {
        release {
            def ksProps = file(System.getenv('REDCAKE_KEYSTORE_PROPS') ?: (System.getProperty('user.home') + '/redcake-keys/keystore.properties'))
            if (ksProps.exists()) {
                def p = new Properties()
                ksProps.withInputStream { p.load(it) }
                storeFile = file(p['storeFile'])
                storePassword = p['storePassword']
                keyAlias = p['keyAlias']
                keyPassword = p['keyPassword']
            } else {
                println("UYARI: imza dosyasi yok: " + ksProps + " (release paketi imzasiz kalir)")
            }
        }
    }
'@
# Imza blogunu 'android {' satirindan SONRA, kendi satir sonuyla ekler. (Here-string son satir sonunu icermez:
# eskiden blogun kapanis '}' karakteri sonraki satirla birlesip '}    namespace = "..."' sozdizimi hatasi uretiyordu.)
# Onceki surumun bozdugu dosyayi da onarir; applicationId / versionCode / versionName hem 'x "..."' hem 'x = "..."' bicimini tanir.
function Repair-GradleSignJoin([string]$t) {
  return [regex]::Replace($t, '(imzasiz kalir\)"\)\r?\n[ \t]*\}\r?\n[ \t]*\}\r?\n[ \t]*\})[ \t]*(?=\S)', ('$1' + "`n    "))
}
function Update-AppGradle([string]$t, [string]$appId, [int]$vCode, [string]$vName) {
  $t = Repair-GradleSignJoin $t
  $t = [regex]::Replace($t, 'applicationId(\s*=\s*|\s+)"[^"]*"', ('applicationId${1}"' + $appId + '"'))
  $t = [regex]::Replace($t, 'versionCode(\s*=\s*|\s+)\d+', ('versionCode${1}' + $vCode))
  $t = [regex]::Replace($t, 'versionName(\s*=\s*|\s+)"[^"]*"', ('versionName${1}"' + $vName + '"'))
  # Önceki betik sürümünün eklediği eski yol varsa yeni klasöre çevir
  $t = $t.Replace("'/redcake-keystore.properties'", "'/redcake-keys/keystore.properties'")
  $eol = if ($t.Contains("`r`n")) { "`r`n" } else { "`n" }
  if ($t -notmatch 'signingConfigs\s*\{') {
    $m = [regex]::Match($t, '(?m)^[ \t]*android[ \t]*\{[ \t]*\r?$')
    if (-not $m.Success) { throw "app\build.gradle içinde 'android {' satırı bulunamadı" }
    $nl = $t.IndexOf("`n", $m.Index + $m.Length)
    if ($nl -lt 0) { $t += $eol; $nl = $t.Length - 1 }
    $blk = ($GradleSign -replace "\r?\n", $eol).TrimEnd() + $eol
    $t = $t.Insert($nl + 1, $blk)
  }
  if ($t -notmatch 'signingConfig\s*=?\s*signingConfigs\.release') {
    $m = [regex]::Match($t, 'buildTypes\s*\{\s*\r?\n(\s*)release\s*\{')
    if (-not $m.Success) { throw "app\build.gradle içinde buildTypes { release { } } bulunamadı" }
    $t = $t.Insert($m.Index + $m.Length, $eol + $m.Groups[1].Value + "    signingConfig = signingConfigs.release")
  }
  return $t
}
function Test-AppGradle([string]$t, [string]$appId, [int]$vCode, [string]$vName, [switch]$Strict) {
  $bad = @()
  foreach ($re in @(('applicationId(\s*=\s*|\s+)"' + [regex]::Escape($appId) + '"'), ('versionCode(\s*=\s*|\s+)' + $vCode + '\b'), ('versionName(\s*=\s*|\s+)"' + [regex]::Escape($vName) + '"'),
                    'signingConfig\s*=?\s*signingConfigs\.release', 'redcake-keys/keystore\.properties')) { if ($t -notmatch $re) { $bad += $re } }
  if ($t -match '\}[ \t]*(namespace|compileSdk)\b') { $bad += "'}' ile namespace/compileSdk ayni satirda" }
  if ($Strict -and ([regex]::Matches($t, '\{')).Count -ne ([regex]::Matches($t, '\}')).Count) { $bad += 'suslu parantez sayisi denk degil' }
  return $bad
}
# Birim kontrolü: yama mantığı eski ve yeni şablon örneklerinde (ve önceki sürümün bozduğu dosyada) doğrulanır
$gradleSamples = @{
  'eski sablon (namespace "...")' = "apply plugin: 'com.android.application'`n`nandroid {`n    namespace `"$AppId`"`n    compileSdkVersion rootProject.ext.compileSdkVersion`n    defaultConfig {`n        applicationId `"$AppId`"`n        minSdkVersion rootProject.ext.minSdkVersion`n        versionCode 1`n        versionName `"1.0`"`n    }`n    buildTypes {`n        release {`n            minifyEnabled false`n        }`n    }`n}`n"
  'yeni sablon (namespace = "...")' = "apply plugin: 'com.android.application'`n`nandroid {`n    namespace = `"$AppId`"`n    compileSdk = rootProject.ext.compileSdkVersion`n    defaultConfig {`n        applicationId `"$AppId`"`n        minSdkVersion rootProject.ext.minSdkVersion`n        versionCode 1`n        versionName `"1.0`"`n    }`n    buildTypes {`n        release {`n            minifyEnabled false`n        }`n    }`n}`n"
  'yeni sablon, = atamali + CRLF' = "android {`r`n    namespace = `"$AppId`"`r`n    compileSdk = 36`r`n    defaultConfig {`r`n        applicationId = `"$AppId`"`r`n        versionCode = 1`r`n        versionName = `"1.0`"`r`n    }`r`n    buildTypes {`r`n        release {`r`n            minifyEnabled = false`r`n        }`r`n    }`r`n}`r`n"
}
$gradleSamples['onceki surumun bozdugu dosya'] = ($gradleSamples['yeni sablon (namespace = "...")']).Replace("android {`n    namespace", "android {`n" + $GradleSign + "    namespace")
foreach ($k in $gradleSamples.Keys) {
  try { $once = Update-AppGradle $gradleSamples[$k] $AppId $VersionCode $VersionName; $twice = Update-AppGradle $once $AppId $VersionCode $VersionName }
  catch { Fail ("build.gradle yama birim kontrolü başarısız [$k]: " + $_.Exception.Message) }
  $bad = @(Test-AppGradle $once $AppId $VersionCode $VersionName -Strict)
  if ($twice -cne $once) { $bad += 'ikinci calistirma dosyayi degistirdi (idempotent degil)' }
  if ($bad.Count) { Fail ("build.gradle yama birim kontrolü başarısız [$k]: " + ($bad -join '; ')) }
}
Ok "build.gradle yama birim kontrolü: $($gradleSamples.Count) örnek (eski / yeni şablon, CRLF, bozuk dosya onarımı) geçti"

$bg = 'android\app\build.gradle'
try { $t = Update-AppGradle (Read-Utf8 $bg) $AppId $VersionCode $VersionName } catch { Fail $_.Exception.Message }
$bad = @(Test-AppGradle $t $AppId $VersionCode $VersionName)
if ($bad.Count) { Fail ("app\build.gradle doğrulanamadı: " + ($bad -join '; ')) }
Write-Utf8 $bg $t
Ok "app\build.gradle: applicationId $AppId, versionCode $VersionCode, versionName $VersionName, release signingConfig bağlı"

if (-not (Test-Path 'android\local.properties')) {
  Write-Utf8 'android\local.properties' ("sdk.dir=" + ($sdkDir -replace '\\', '\\') + "`n")
  Ok "android\local.properties oluşturuldu (sdk.dir)"
}
$needPlatforms = @($TargetSdk, $compile) | Select-Object -Unique
$missingP = @($needPlatforms | Where-Object { -not (Get-ChildItem (Join-Path $sdkDir 'platforms') -Directory -Filter "android-$_*" -ErrorAction SilentlyContinue) })
if ($missingP.Count) {
  $sm = Get-ChildItem (Join-Path $sdkDir 'cmdline-tools\*\bin\sdkmanager.bat') -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($sm) {
    foreach ($p in $missingP) {
      Warn "Android API $p platformu yok; sdkmanager ile kuruluyor (lisans sorarsa y + Enter)"
      & $sm.FullName "platforms;android-$p"
      if ($LASTEXITCODE -ne 0) { Fail "sdkmanager 'platforms;android-$p' kuramadı" }
    }
  } else {
    Fail ("Android API " + ($missingP -join ', ') + " SDK kurulu değil. Kurulum:`n" +
          "    Android Studio > More Actions (veya Tools) > SDK Manager > 'SDK Platforms' sekmesi >`n" +
          "    " + (($missingP | ForEach-Object { "'Android API $_'" }) -join ' ve ') + " işaretle > Apply > OK.`n" +
          "    (İstersen 'SDK Tools' sekmesinden 'Android SDK Command-line Tools' da kur; betik sonra eksikleri kendisi kurar.)`n" +
          "  Bitince betiği tekrar çalıştır.")
  }
}
Ok ("Android platformları kurulu: " + (($needPlatforms | ForEach-Object { "android-$_" }) -join ', '))

# =====================================================================================
Step "3) Kamera ve galeri (AndroidManifest.xml)"
$mf = 'android\app\src\main\AndroidManifest.xml'
$t = Read-Utf8 $mf
$add = @()
if ($t -notmatch 'android\.permission\.CAMERA"') { $add += '    <uses-permission android:name="android.permission.CAMERA" />' }
if ($t -notmatch 'android\.hardware\.camera"') { $add += '    <uses-feature android:name="android.hardware.camera" android:required="false" />' }
# Dokunuş titreşimi (navigator.vibrate) için; normal izin, kullanıcıya sorulmaz
if ($t -notmatch 'android\.permission\.VIBRATE"') { $add += '    <uses-permission android:name="android.permission.VIBRATE" />' }
# AdMob: reklam kimliği izni (Android 13+ için gerekli)
if ($t -notmatch 'com\.google\.android\.gms\.permission\.AD_ID"') { $add += '    <uses-permission android:name="com.google.android.gms.permission.AD_ID" />' }
if ($add.Count) { $pos = $t.LastIndexOf('</manifest>'); $t = $t.Insert($pos, ($add -join "`n") + "`n") }
# Donanım hızlandırma (WebView canvas için): <application> üzerinde açıkça true
if ($t -match 'android:hardwareAccelerated="false"') { $t = $t -replace 'android:hardwareAccelerated="false"', 'android:hardwareAccelerated="true"' }
elseif ($t -notmatch 'android:hardwareAccelerated="true"') { $t = ([regex]'<application\b').Replace($t, '<application' + "`n        android:hardwareAccelerated=`"true`"", 1) }
# AdMob uygulama kimliği: <application> içinde tek bir meta-data (varsa değeri güncellenir, iki kez eklenmez)
$admobAppId = 'ca-app-pub-6832110583035636~1807552321'
$metaRx = '<meta-data\s+android:name="com\.google\.android\.gms\.ads\.APPLICATION_ID"\s+android:value="[^"]*"\s*/>'
if ($t -match $metaRx) {
  $t = [regex]::Replace($t, $metaRx, "<meta-data android:name=`"com.google.android.gms.ads.APPLICATION_ID`" android:value=`"$admobAppId`"/>")
} elseif ($t -match 'com\.google\.android\.gms\.ads\.APPLICATION_ID') {
  Fail "Manifest'te farklı biçimde bir AdMob APPLICATION_ID meta-data'sı var; elle kontrol et (iki kez eklenmedi)"
} else {
  $pos = $t.LastIndexOf('</application>')
  if ($pos -lt 0) { Fail "Manifest'te </application> bulunamadı" }
  $t = $t.Insert($pos, "    <meta-data android:name=`"com.google.android.gms.ads.APPLICATION_ID`" android:value=`"$admobAppId`"/>`n    ")
}
Write-Utf8 $mf $t
if (([regex]::Matches($t, 'com\.google\.android\.gms\.ads\.APPLICATION_ID')).Count -ne 1) { Fail "Manifest: AdMob APPLICATION_ID tam olarak bir kez olmalı" }
if ($t -notmatch 'com\.google\.android\.gms\.permission\.AD_ID"') { Fail "Manifest: AD_ID izni doğrulanamadı" }
Ok "AdMob: APPLICATION_ID meta-data (1 kez) + AD_ID izni"
if ($t -match 'READ_MEDIA_IMAGES|READ_EXTERNAL_STORAGE') { Warn "Manifest'te galeri okuma izni var; gerekmiyor, silmen önerilir" }
if (($t -notmatch 'android\.permission\.CAMERA"') -or ($t -notmatch 'android\.hardware\.camera" android:required="false"')) { Fail "Manifest doğrulanamadı" }
if ($t -notmatch '<application[^>]*android:hardwareAccelerated="true"') { Fail "Manifest: <application> üzerinde hardwareAccelerated=true doğrulanamadı" }
Ok "CAMERA + VIBRATE izinleri, <uses-feature camera required=false> var; READ_MEDIA_IMAGES yok; hardwareAccelerated=true"
# getUserMedia: Capacitor'ın WebChromeClient'i kamera isteğinde Android çalışma zamanı iznini kendisi sorar
$wcc = Get-ChildItem 'node_modules\@capacitor\android' -Recurse -Filter 'BridgeWebChromeClient.java' -ErrorAction SilentlyContinue | Select-Object -First 1
if ($wcc -and (Select-String -Path $wcc.FullName -Pattern 'VIDEO_CAPTURE' -Quiet)) {
  Ok "getUserMedia: Capacitor kamera isteğini çalışma zamanı CAMERA iznine bağlıyor (ek kod gerekmez)"
} else { Warn "Capacitor'ın WebChromeClient kaynağı bulunamadı; kamera izni yine de Capacitor tarafından yönetilir" }
$capVer = Run-Capture { npx cap --version }
Info "Capacitor CLI: $capVer"

# =====================================================================================
Step "4) Uygulama ikonu (mipmap legacy + round + adaptive) ve açılış ekranı"
Add-Type -AssemblyName System.Drawing
$src = New-Object System.Drawing.Bitmap $IconPath
Info "İkon: $($src.Width)x$($src.Height)"
if ($src.Width -lt 432 -or $src.Height -lt 432) { Warn "512x512 veya büyüğü önerilir; küçük ikon bulanık görünebilir" }
$c = $src.GetPixel(2, 2)
if ($c.A -lt 200) { $c = [System.Drawing.Color]::FromArgb(255, 7, 9, 20) }   # saydam köşe -> oyunun koyu arka planı
$bgHex = '#{0:X2}{1:X2}{2:X2}' -f $c.R, $c.G, $c.B
$res = 'android\app\src\main\res'
function New-Png([int]$w, [int]$h, [string]$path, [scriptblock]$draw) {
  $bmp = New-Object System.Drawing.Bitmap $w, $h, ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
  $g.Clear([System.Drawing.Color]::Transparent)
  & $draw $g $w $h
  $g.Dispose()
  $bmp.Save([IO.Path]::GetFullPath((Join-Path (Get-Location) $path)), [System.Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
}
$dens = [ordered]@{ 'mdpi' = 1.0; 'hdpi' = 1.5; 'xhdpi' = 2.0; 'xxhdpi' = 3.0; 'xxxhdpi' = 4.0 }
$made = 0
foreach ($d in $dens.Keys) {
  $dir = Join-Path $res "mipmap-$d"
  if (-not (Test-Path $dir)) { New-Item -ItemType Directory $dir | Out-Null }
  $L = [int](48 * $dens[$d]); $F = [int](108 * $dens[$d])
  New-Png $L $L "$dir\ic_launcher.png" { param($g, $w, $h) $g.DrawImage($src, 0, 0, $w, $h) }
  New-Png $L $L "$dir\ic_launcher_round.png" {
    param($g, $w, $h)
    $gp = New-Object System.Drawing.Drawing2D.GraphicsPath
    $gp.AddEllipse(0, 0, $w, $h); $g.SetClip($gp); $g.DrawImage($src, 0, 0, $w, $h)
  }
  New-Png $F $F "$dir\ic_launcher_foreground.png" {
    param($g, $w, $h)
    $s = [int]($w * $IconScale); $o = [int](($w - $s) / 2)
    $g.DrawImage($src, $o, $o, $s, $s)
  }
  $made += 3
}
$adaptive = "<?xml version=`"1.0`" encoding=`"utf-8`"?>`n<adaptive-icon xmlns:android=`"http://schemas.android.com/apk/res/android`">`n    <background android:drawable=`"@color/ic_launcher_background`"/>`n    <foreground android:drawable=`"@mipmap/ic_launcher_foreground`"/>`n</adaptive-icon>`n"
New-Item -ItemType Directory "$res\mipmap-anydpi-v26" -Force | Out-Null
Write-Utf8 "$res\mipmap-anydpi-v26\ic_launcher.xml" $adaptive
Write-Utf8 "$res\mipmap-anydpi-v26\ic_launcher_round.xml" $adaptive
Write-Utf8 "$res\values\ic_launcher_background.xml" "<?xml version=`"1.0`" encoding=`"utf-8`"?>`n<resources>`n    <color name=`"ic_launcher_background`">$bgHex</color>`n</resources>`n"
# Açılış ekranı: Capacitor logosu yerine koyu zemin + ortada ikon (aynı boyutlarda)
$splash = 0
foreach ($sf in @(Get-ChildItem $res -Recurse -Filter 'splash.png')) {
  $im = [System.Drawing.Image]::FromFile($sf.FullName); $sw = $im.Width; $sh = $im.Height; $im.Dispose()
  $relp = $sf.FullName.Substring((Get-Location).Path.Length + 1)
  New-Png $sw $sh $relp {
    param($g, $w, $h)
    $g.Clear([System.Drawing.Color]::FromArgb(255, 7, 9, 20))
    $s = [int]([Math]::Min($w, $h) * 0.32); $g.DrawImage($src, [int](($w - $s) / 2), [int](($h - $s) / 2), $s, $s)
  }
  $splash++
}
$src.Dispose()
foreach ($d in $dens.Keys) { foreach ($n in @('ic_launcher.png', 'ic_launcher_round.png', 'ic_launcher_foreground.png')) { if (-not (Test-Path "$res\mipmap-$d\$n")) { Fail "$res\mipmap-$d\$n oluşmadı" } } }
Ok "$made ikon dosyası (mdpi..xxxhdpi x legacy/round/adaptive), adaptive arka plan $bgHex, $splash açılış görseli"

# =====================================================================================
Step "5) Yükleme anahtarı (Upload Keystore) - proje DIŞINDA"
if (-not (Test-Path $KeysDir)) { New-Item -ItemType Directory $KeysDir | Out-Null }
# Önceki betik sürümüyle C:\Users\mert\ altında oluşturulmuş anahtar varsa yenisini üretme, taşı
$oldJks = Join-Path $env:USERPROFILE 'redcake-release.jks'
$oldProps = Join-Path $env:USERPROFILE 'redcake-keystore.properties'
if (-not (Test-Path $KeystorePath) -and (Test-Path $oldJks) -and (Test-Path $oldProps)) {
  Move-Item $oldJks $KeystorePath
  $pt = (Read-Utf8 $oldProps) -replace 'storeFile=.*', ('storeFile=' + ($KeystorePath -replace '\\', '/'))
  [IO.File]::WriteAllText($KeystoreProps, $pt, $utf8); Remove-Item $oldProps
  Warn "Önceden oluşturulmuş anahtar bulundu ve $KeysDir klasörüne taşındı (yeni anahtar ÜRETİLMEDİ)"
}
$newPassword = $null
if (Test-Path $KeystorePath) {
  if (-not (Test-Path $KeystoreProps)) { Fail "Anahtar var ama $KeystoreProps yok. Şifreyi biliyorsan bu dosyayı elle oluştur (storeFile/storePassword/keyAlias/keyPassword). Var olan anahtarı SİLME." }
  Ok "Var olan anahtar kullanılıyor (değiştirilmedi): $KeystorePath"
} else {
  $chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'
  $bytes = New-Object byte[] 24
  [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  $newPassword = -join ($bytes | ForEach-Object { $chars[$_ % $chars.Length] })
  # PKCS12: depo ve anahtar şifresi aynı olmak zorundadır
  $out = Run-Capture { & $keytool -genkeypair -v -storetype PKCS12 -keystore $KeystorePath -alias $KeyAlias -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=RedCake Studio, OU=Mobile, O=RedCake Studio, C=TR" -storepass $newPassword -keypass $newPassword }
  if (-not (Test-Path $KeystorePath)) { Fail "keytool anahtar oluşturamadı:`n$out" }
  [IO.File]::WriteAllText($KeystoreProps, ("storeFile=" + ($KeystorePath -replace '\\', '/') + "`nstorePassword=$newPassword`nkeyAlias=$KeyAlias`nkeyPassword=$newPassword`n"), $utf8)
  Ok "Oluşturuldu: $KeystorePath"
}
$props = @{}; foreach ($line in (Read-Utf8 $KeystoreProps) -split "`n") { if ($line -match '^\s*([^=#]+?)\s*=\s*(.*?)\s*$') { $props[$Matches[1]] = $Matches[2] } }
$ksList = Run-Capture { & $keytool -list -keystore $KeystorePath -storepass $props['storePassword'] -alias $props['keyAlias'] }
if ($ksList -notmatch 'PrivateKeyEntry') { Fail "Anahtar dosyası şifre/alias ile açılamadı:`n$ksList" }
Ok "keystore.properties ile anahtar açılıyor (alias: $($props['keyAlias']))"
$env:REDCAKE_KEYSTORE_PROPS = $KeystoreProps
# Güvenlik ağı: anahtar dosyaları ve derleme çıktıları yanlışlıkla repoya girmesin
$gi = '.gitignore'; $giText = ''
if (Test-Path $gi) { $giText = Read-Utf8 $gi }
$need = @(@('*.jks', '*.keystore', 'keystore.properties', '*keystore.properties', 'www/', 'node_modules/') | Where-Object { $giText -notmatch [regex]::Escape($_) })
if ($need.Count) { [IO.File]::AppendAllText((Join-Path $projFull $gi), ("`n# Android imza anahtarları ve derleme çıktıları repoya girmez`n" + ($need -join "`n") + "`n"), $utf8); Ok ".gitignore: $($need -join ', ')" }

if ($SkipBuild) { Warn "-SkipBuild verildi: derleme atlandı"; exit 0 }

# =====================================================================================
Step "6) İmzalı release .aab derlemesi (ilk seferde Gradle indirdiği için 5-15 dk sürebilir)"
Push-Location 'android'
& .\gradlew.bat clean bundleRelease
$code = $LASTEXITCODE
Pop-Location
if ($code -ne 0) { Fail "gradlew bundleRelease başarısız (çıkış kodu $code). Yukarıdaki 'What went wrong' bölümünü Claude'a gönder." }
$aabRel = 'android\app\build\outputs\bundle\release\app-release.aab'
if (-not (Test-Path $aabRel)) { Fail "$aabRel oluşmadı" }
$aab = (Resolve-Path $aabRel).Path
Ok "Derlendi: $aab ($([Math]::Round((Get-Item $aab).Length / 1MB, 2)) MB)"

Step "6b) .aab doğrulaması (imza, paket adı, targetSdk, sürüm, izinler)"
$v = Run-Capture { & $jarsigner -verify $aab }
if ($v -notmatch 'jar verified') { Fail "İmza doğrulanamadı (paket imzasız olabilir):`n$v" }
$cert = Run-Capture { & $keytool -printcert -jarfile $aab }
$owner = ([regex]::Match($cert, 'Owner:\s*(.+)')).Groups[1].Value.Trim()
$sha256 = ([regex]::Match($cert, 'SHA256:\s*([0-9A-F:]+)')).Groups[1].Value
if ($owner -notmatch 'RedCake Studio') { Fail "İmza sertifikası beklenen değil: '$owner'" }
Ok "İmzalı (jar verified) - sertifika: $owner"
$bt = Join-Path $env:TEMP 'bundletool-all.jar'
if (-not (Test-Path $bt)) {
  Info "bundletool indiriliyor (Google'ın resmi aracı, yalnızca doğrulama için)..."
  $rel = Invoke-RestMethod -UseBasicParsing 'https://api.github.com/repos/google/bundletool/releases/latest'
  $url = ($rel.assets | Where-Object { $_.name -like 'bundletool-all-*.jar' } | Select-Object -First 1).browser_download_url
  Invoke-WebRequest -UseBasicParsing $url -OutFile $bt
}
# bundletool: yalnızca stdout okunur. Yeni JDK'ların stderr'e bastığı "WARNING: sun.misc.Unsafe ..." gibi satırlar
# değeri bozmasın diye stderr ayrı tutulur (hata ayıklama için $btErr'de saklanır) ve kalan WARNING: satırları da atılır.
$script:btErr = @()
function Dump-Lines([string]$xp) {
  $old = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
  $errFile = [IO.Path]::GetTempFileName()
  try {
    $out = & $java -jar $bt dump manifest --bundle $aab --xpath $xp 2> $errFile
    $code = $LASTEXITCODE
  } finally { $ErrorActionPreference = $old }
  $err = @(Get-Content $errFile -ErrorAction SilentlyContinue); Remove-Item $errFile -ErrorAction SilentlyContinue
  $script:btErr += $err
  $lines = @($out | ForEach-Object { "$_".Trim() } | Where-Object { $_ -and $_ -notmatch '^(WARNING|Warning):' })
  if ($code -ne 0 -or -not $lines.Count) {
    Fail ("bundletool '$xp' okunamadı (çıkış kodu $code). stderr:`n" + (($err | Where-Object { $_ -notmatch 'WARNING:' }) -join "`n"))
  }
  return ,$lines
}
function Dump([string]$xp) { $l = Dump-Lines $xp; return $l[$l.Count - 1] }   # tek değerli alanlar: son geçerli satır
$pkg = Dump '/manifest/@package'
$tsdk = Dump '/manifest/uses-sdk/@android:targetSdkVersion'
$msdk = Dump '/manifest/uses-sdk/@android:minSdkVersion'
$vc = Dump '/manifest/@android:versionCode'
$vn = Dump '/manifest/@android:versionName'
$perms = (Dump-Lines '/manifest/uses-permission/@android:name') -join "`n"
$warnCount = @($script:btErr | Where-Object { $_ -match 'WARNING:' }).Count
if ($warnCount) { Info "bundletool/JDK $warnCount WARNING satırı bastı (stderr; doğrulamayı etkilemez)" }
if ($pkg -ne $AppId) { Fail "Paket adı '$pkg' (beklenen $AppId)" }
# Play şartı "en az 36": güncel Capacitor/SDK 37 üretebilir, bu da geçerlidir
if (-not ($tsdk -match '^\d+$') -or [int]$tsdk -lt 36) { Fail "targetSdk '$tsdk' (Google Play için en az 36 olmalı)" }
if ([int]$tsdk -ne $TargetSdk) { Info "targetSdk $tsdk (istenen $TargetSdk; Play şartı >= 36 sağlanıyor)" }
if ($vc -ne "$VersionCode" -or $vn -ne $VersionName) { Fail "Sürüm '$vc' / '$vn' (beklenen $VersionCode / $VersionName)" }
if ($perms -notmatch 'android\.permission\.CAMERA') { Fail "CAMERA izni paket manifestinde yok" }
if ($perms -match 'READ_MEDIA_IMAGES') { Warn "Pakette READ_MEDIA_IMAGES var (bir eklentiden geliyor olabilir)" }
if ($perms -notmatch 'com\.google\.android\.gms\.permission\.AD_ID') { Fail "AD_ID izni paket manifestinde yok" }
$metas = (Dump-Lines '/manifest/application/meta-data/@android:name') -join "`n"
if ($metas -notmatch 'com\.google\.android\.gms\.ads\.APPLICATION_ID') { Fail "AdMob APPLICATION_ID meta-data'sı paket manifestinde yok" }
Ok "AdMob: APPLICATION_ID meta-data ve AD_ID izni pakette"
Ok "Paket: $pkg | targetSdk: $tsdk | minSdk: $msdk | versionCode: $vc | versionName: $vn"
Ok ("İzinler: " + (($perms -split "`n" | ForEach-Object { $_.Trim() -replace 'android\.permission\.', '' }) -join ', '))

# =====================================================================================
Write-Host "`n==================== TAMAM ====================" -ForegroundColor Green
Write-Host "Play Console'a yükleyeceğin dosya:" -ForegroundColor Green
Write-Host "  $aab" -ForegroundColor White
Write-Host "Yükleme sertifikası SHA-256: $sha256"
Write-Host "`n!!! YÜKLEME ANAHTARI - HEMEN YEDEKLE (GitHub'a ASLA yükleme) !!!" -ForegroundColor Yellow
Write-Host "  Klasör : $KeysDir"
Write-Host "  Dosyalar:"
Write-Host "    $KeystorePath"
Write-Host "    $KeystoreProps"
Write-Host "  Alias  : $($props['keyAlias'])"
if ($HidePassword) { Write-Host "  Şifre  : (gizlendi) - $KeystoreProps dosyasında 'storePassword=' satırında   (depo ve anahtar şifresi aynı)" }
else { Write-Host "  Şifre  : $($props['storePassword'])   (depo ve anahtar şifresi aynı)" }
if (-not $newPassword) { Write-Host "  (Bu çalıştırmada yeni anahtar üretilmedi; var olan kullanıldı.)" -ForegroundColor Gray }
Write-Host "  Bu klasörü şifre yöneticisine + USB/bulut yedeğine kopyala." -ForegroundColor Yellow
Start-Process explorer.exe "/select,`"$aab`""
# Özet dosyası (şifresiz): proje klasöründe
$summary = "SnapArcade AI build $(Get-Date -Format 'yyyy-MM-dd HH:mm')`r`nAAB: $aab`r`nPaket: $pkg  targetSdk: $tsdk  versionCode: $vc  versionName: $vn`r`nSertifika: $owner`r`nSHA-256: $sha256`r`nAnahtar klasörü: $KeysDir`r`n"
[IO.File]::WriteAllText((Join-Path $projFull 'build-android-sonuc.txt'), $summary, $utf8)
Write-Host "`nÖzet: $(Join-Path $projFull 'build-android-sonuc.txt')" -ForegroundColor Gray
