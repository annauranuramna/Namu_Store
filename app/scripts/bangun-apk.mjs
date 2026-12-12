import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const akar = resolve(import.meta.dirname, '..')
const versi = JSON.parse(readFileSync(resolve(akar, 'package.json'), 'utf8')).version
const namaApk = `Namu-Store-${versi}.apk`
const apkSumber = resolve(akar, 'android/app/build/outputs/apk/release/app-release.apk')
const apkTujuan = resolve(akar, 'rilis', namaApk)

const javaHome = process.env.JAVA_HOME || 'F:/Tools/namu-android-tools/jdk-21.0.13.1+2'
const androidHome = process.env.ANDROID_HOME || 'F:/Tools/namu-android-tools/sdk'
if (!existsSync(javaHome)) throw new Error(`JAVA_HOME tidak ditemukan: ${javaHome}`)
if (!existsSync(androidHome)) throw new Error(`ANDROID_HOME tidak ditemukan: ${androidHome}`)

const env = { ...process.env, JAVA_HOME: javaHome, ANDROID_HOME: androidHome }
const jalankan = (perintah, argumen, cwd = akar) =>
  execFileSync(perintah, argumen, { cwd, env, stdio: 'inherit' })

console.log(`\nMembangun APK versi ${versi}`)
const npmCli = process.env.npm_execpath
if (!npmCli) throw new Error('Jalankan lewat npm run apk:bangun.')
jalankan(process.execPath, [npmCli, 'run', 'build'])
jalankan(process.execPath, [resolve(akar, 'node_modules/@capacitor/cli/bin/capacitor'), 'sync', 'android'])
// Jalankan Gradle lewat Java langsung supaya nama berkas gradlew.bat tidak perlu dicari cmd.exe.
jalankan(
  resolve(javaHome, 'bin/java.exe'),
  [
    '-Dorg.gradle.appname=gradlew',
    '-classpath',
    resolve(akar, 'android/gradle/wrapper/gradle-wrapper.jar'),
    'org.gradle.wrapper.GradleWrapperMain',
    'assembleRelease',
    `-PappVersion=${versi}`,
  ],
  resolve(akar, 'android'),
)

if (!existsSync(apkSumber)) throw new Error('APK rilis tidak dihasilkan.')
mkdirSync(resolve(akar, 'rilis'), { recursive: true })
copyFileSync(apkSumber, apkTujuan)

const isi = readFileSync(apkTujuan)
const sha256 = createHash('sha256').update(isi).digest('hex')
const ukuran = statSync(apkTujuan).size
const alamat =
  `https://github.com/annauranuramna/Namu_Store/releases/download/v${versi}/${namaApk}`

writeFileSync(
  resolve(akar, 'rilis', 'android-latest.json'),
  JSON.stringify({ versi, url: alamat, ukuran, sha256 }, null, 2) + '\n',
)

// Versi di dalam APK harus sama dengan package.json. Bangun yang tidak cocok tidak boleh naik.
const aapt2 = resolve(androidHome, 'build-tools/36.0.0/aapt2.exe')
if (existsSync(aapt2)) {
  const badging = execFileSync(aapt2, ['dump', 'badging', apkTujuan], { encoding: 'utf8' })
  const cocok = badging.match(/versionName='([^']+)'/)
  const kode = badging.match(/versionCode='([^']+)'/)
  if (!cocok || cocok[1] !== versi) {
    throw new Error(`Versi APK ${cocok?.[1] ?? 'tidak terbaca'} tidak cocok dengan ${versi}`)
  }
  console.log(`APK: ${namaApk} (${(ukuran / 1024 / 1024).toFixed(1)} MB, versi ${cocok[1]}, kode ${kode?.[1]})`)
} else {
  console.warn('aapt2 tidak ditemukan, versi di dalam APK tidak diperiksa.')
}
console.log(`SHA-256: ${sha256}`)
console.log('Selesai. Unggah APK dan android-latest.json ke GitHub Release yang sama.')
