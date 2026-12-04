import { readFileSync, existsSync, statSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const appDir = path.resolve(__dirname, '..')
const rilisDir = path.join(appDir, 'rilis')

function bacaJson(p) { return JSON.parse(readFileSync(p, 'utf8')) }

function sha512Base64(p) {
  const buf = readFileSync(p)
  return createHash('sha512').update(buf).digest('base64')
}

function parseYamlSimple(text) {
  // Parser sederhana untuk latest.yml
  const result = { version: '', files: [], path: '', sha512: '', size: 0, releaseDate: '' }
  const lines = text.split('\n')
  let inFiles = false
  for (const line of lines) {
    const trimmed = line.trim()
    if (trimmed.startsWith('version:')) {
      result.version = trimmed.replace('version:', '').trim().replace(/['"]/g, '')
    } else if (trimmed.startsWith('path:')) {
      result.path = trimmed.replace('path:', '').trim().replace(/['"]/g, '')
    } else if (trimmed.startsWith('sha512:')) {
      result.sha512 = trimmed.replace('sha512:', '').trim().replace(/['"]/g, '')
    } else if (trimmed.startsWith('size:')) {
      result.size = parseInt(trimmed.replace('size:', '').trim(), 10)
    } else if (trimmed.startsWith('releaseDate:')) {
      result.releaseDate = trimmed.replace('releaseDate:', '').trim().replace(/['"]/g, '')
    } else if (trimmed === 'files:') {
      inFiles = true
    } else if (inFiles && trimmed.startsWith('- url:')) {
      result.files.push({ url: trimmed.replace('- url:', '').trim().replace(/['"]/g, '') })
    } else if (inFiles && trimmed.startsWith('sha512:')) {
      if (result.files.length > 0) {
        result.files[result.files.length - 1].sha512 = trimmed.replace('sha512:', '').trim().replace(/['"]/g, '')
      }
    } else if (inFiles && trimmed.startsWith('size:')) {
      if (result.files.length > 0) {
        result.files[result.files.length - 1].size = parseInt(trimmed.replace('size:', '').trim(), 10)
      }
    }
  }
  return result
}

let gagal = false
function cek(nama, kondisi, detail = '') {
  if (kondisi) {
    console.log(`  ✅ ${nama}${detail ? ' — ' + detail : ''}`)
  } else {
    console.log(`  ❌ ${nama}${detail ? ' — ' + detail : ''}`)
    gagal = true
  }
}

function main() {
  console.log('\n🔍 VERIFIKASI BUILD NAMU STORE')
  console.log('='.repeat(50))

  // 1. Cek package.json
  console.log('\n📋 1. Versi package.json')
  const pkg = bacaJson(path.join(appDir, 'package.json'))
  const versiPkg = pkg.version
  console.log(`  Versi: ${versiPkg}`)
  cek('package.json ada', existsSync(path.join(appDir, 'package.json')))

  // 2. Cek dist version
  console.log('\n📦 2. Versi di dist/')
  const distIndex = path.join(appDir, 'dist', 'assets')
  let versiDist = ''
  if (existsSync(distIndex)) {
    const files = readdirSync(distIndex).filter(f => f.endsWith('.js'))
    for (const f of files) {
      const content = readFileSync(path.join(distIndex, f), 'utf8')
      // Cari versi spesifik dari package.json di bundle
      if (content.includes(versiPkg)) {
        versiDist = versiPkg
        break
      }
    }
  }
  console.log(`  Versi di dist: ${versiDist || '(tidak ditemukan)'}`)
  cek('dist version cocok dengan package.json', versiDist === versiPkg, `${versiDist} vs ${versiPkg}`)

  // 3. Cek file rilis
  console.log('\n📁 3. File rilis')
  const namaExe = `Namu-Store-Setup-${versiPkg}.exe`
  const namaBlockmap = `Namu-Store-Setup-${versiPkg}.exe.blockmap`
  const pathExe = path.join(rilisDir, namaExe)
  const pathBlockmap = path.join(rilisDir, namaBlockmap)
  const pathLatest = path.join(rilisDir, 'latest.yml')

  cek(`${namaExe} ada`, existsSync(pathExe))
  cek(`${namaBlockmap} ada`, existsSync(pathBlockmap))
  // Cek blockmap valid (gzip compressed, berisi hash blocks)
  if (existsSync(pathBlockmap)) {
    try {
      // Blockmap adalah gzip, cek magic bytes 0x1f 0x8b
      const buf = readFileSync(pathBlockmap)
      const isGzip = buf[0] === 0x1f && buf[1] === 0x8b
      cek('blockmap valid gzip', isGzip, isGzip ? `${buf.length} bytes, gzip OK` : 'bukan file gzip')
      // Cek ukuran minimal (> 100 bytes)
      cek('blockmap ukuran wajar', buf.length > 100, `${buf.length} bytes`)
    } catch (e) {
      cek('blockmap valid', false, e.message)
    }
  }
  cek('latest.yml ada', existsSync(pathLatest))

  // 4. Cek latest.yml
  console.log('\n📄 4. latest.yml')
  if (existsSync(pathLatest)) {
    const yaml = parseYamlSimple(readFileSync(pathLatest, 'utf8'))
    console.log(`  Version di latest.yml: ${yaml.version}`)
    console.log(`  Path di latest.yml: ${yaml.path}`)
    console.log(`  Size di latest.yml: ${yaml.size}`)
    console.log(`  SHA512 di latest.yml: ${yaml.sha512?.substring(0, 20)}...`)

    cek('latest.yml version cocok dengan package.json', yaml.version === versiPkg, `${yaml.version} vs ${versiPkg}`)
    cek('latest.yml path cocok dengan nama exe', yaml.path === namaExe, `${yaml.path} vs ${namaExe}`)

    // Cek size
    if (existsSync(pathExe)) {
      const sizeExe = statSync(pathExe).size
      cek('latest.yml size cocok dengan exe', yaml.size === sizeExe, `${yaml.size} vs ${sizeExe}`)
    }

    // Cek sha512
    if (existsSync(pathExe)) {
      const hashExe = sha512Base64(pathExe)
      cek('latest.yml sha512 cocok dengan exe', yaml.sha512 === hashExe, `${yaml.sha512?.substring(0, 15)}... vs ${hashExe?.substring(0, 15)}...`)
    // Cek releaseDate valid ISO
    try {
      const d = new Date(yaml.releaseDate)
      cek('latest.yml releaseDate valid', !isNaN(d.getTime()), yaml.releaseDate)
    } catch (e) {
      cek('latest.yml releaseDate valid', false, e.message)
    }
    }
  }

  // 5. Cek file lama yang tidak seharusnya ada
  console.log('\n🧹 5. File lama di rilis/')
      const files = readdirSync(rilisDir)
  const oldExes = files.filter(f => f.match(/Namu-Store-Setup-\d+\.\d+\.\d+\.exe/) && !f.includes(versiPkg))
  if (oldExes.length > 0) {
    console.log(`  ⚠️  Ditemukan ${oldExes.length} exe versi lama: ${oldExes.join(', ')}`)
    console.log('  (Ini normal untuk history, tapi pastikan hanya versi terbaru yang diupload ke GitHub)')
  } else {
    console.log('  ✅ Tidak ada exe versi lama')
  }

  // Ringkasan
  console.log('\n' + '='.repeat(50))
  if (gagal) {
    console.log('❌ VERIFIKASI GAGAL — ada ketidaksesuaian yang harus diperbaiki!')
    process.exit(1)
  } else {
    console.log('✅ VERIFIKASI LULUS — semua konsisten!')
    console.log(`   Versi: ${versiPkg}`)
    console.log(`   Exe: ${namaExe} (${existsSync(pathExe) ? (statSync(pathExe).size / 1024 / 1024).toFixed(1) + ' MB' : 'N/A'})`)
    console.log(`   latest.yml: version=${versiPkg}, size=${existsSync(pathExe) ? statSync(pathExe).size : 'N/A'}`)
  }
  console.log('')
}

main()
