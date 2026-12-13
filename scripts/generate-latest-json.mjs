import { execFile } from 'node:child_process'
import fs from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { promisify } from 'node:util'

const releaseTag = process.env.RELEASE_TAG
const repo = process.env.GITHUB_REPOSITORY
const metadataDir = path.resolve(process.env.METADATA_DIR ?? 'release-metadata')
const outputPath = path.resolve(process.env.LATEST_JSON_OUT ?? 'latest.json')

if (!releaseTag) throw new Error('RELEASE_TAG is required')
if (!repo) throw new Error('GITHUB_REPOSITORY is required')

const version = releaseTag.replace(/^v/, '')
const commit = (process.env.GITHUB_SHA || (await promisify(execFile)(
  'git', ['rev-parse', '--short=7', 'HEAD'],
)).stdout).trim().slice(0, 7)
const releaseBase = `https://github.com/${repo}/releases/download/${releaseTag}/`

async function walkJsonFiles(dir, out = []) {
  const entries = await fs.readdir(dir, { withFileTypes: true })
  for (const entry of entries) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      await walkJsonFiles(full, out)
      continue
    }
    if (entry.name.endsWith('.json')) {
      out.push(full)
    }
  }
  return out
}

const files = (await walkJsonFiles(metadataDir)).sort()
if (files.length === 0) {
  throw new Error(`no metadata json files found under ${metadataDir}`)
}

const platformMap = new Map()
const assets = new Map()
for (const file of files) {
  const parsed = JSON.parse(await fs.readFile(file, 'utf8'))
  if (!Array.isArray(parsed.uploadedAssets) || !parsed.uploadedAssets.length || !Array.isArray(parsed.entries)) {
    throw new Error(`missing release asset metadata in ${file}`)
  }

  const platformAssets = new Map()
  for (const asset of parsed.uploadedAssets) {
    if (!asset || typeof asset.filename !== 'string' || !asset.filename || /[\r\n/\\]/.test(asset.filename)
        || !/^[0-9a-f]{64}$/.test(asset.sha256) || !Number.isSafeInteger(asset.size) || asset.size <= 0
        || asset.url !== releaseBase + encodeURIComponent(asset.filename)) {
      throw new Error(`invalid release asset metadata in ${file}: ${JSON.stringify(asset)}`)
    }
    if (assets.has(asset.filename)) throw new Error(`duplicate release filename: ${asset.filename}`)
    assets.set(asset.filename, asset)
    platformAssets.set(asset.url, asset)
  }

  for (const entry of parsed.entries) {
    const asset = platformAssets.get(entry?.url)
    if (!entry?.key || !asset || typeof entry.signature !== 'string' || !entry.signature.trim()) {
      throw new Error(`invalid updater metadata entry in ${file}: ${JSON.stringify(entry)}`)
    }
    if (platformMap.has(entry.key)) throw new Error(`duplicate updater platform: ${entry.key}`)
    platformMap.set(entry.key, {
      url: entry.url,
      signature: entry.signature,
      sha256: asset.sha256,
    })
  }
}

for (const linuxBase of ['linux-x86_64', 'linux-aarch64']) {
  if (platformMap.has(linuxBase)) continue
  for (const suffix of ['appimage', 'deb', 'rpm']) {
    const fromKey = `${linuxBase}-${suffix}`
    if (platformMap.has(fromKey)) {
      platformMap.set(linuxBase, platformMap.get(fromKey))
      break
    }
  }
}

if (platformMap.size === 0) {
  throw new Error('no updater platforms were collected')
}

const orderedPlatforms = Object.fromEntries(
  [...platformMap.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => [key, value]),
)

const portableName = `FlowIsle-${releaseTag}-windows-x64-portable.zip`
const portable = assets.get(portableName)
if (!portable) throw new Error(`missing Windows x64 portable asset: ${portableName}`)

const latest = {
  version,
  commit,
  portable,
  notes: `See https://github.com/${repo}/releases/tag/${releaseTag} for release notes.`,
  pub_date: new Date().toISOString(),
  platforms: orderedPlatforms,
}

await fs.writeFile(outputPath, `${JSON.stringify(latest, null, 2)}\n`)
console.log(`generated ${outputPath}`)
const sumsPath = path.join(path.dirname(outputPath), 'SHA256SUMS.txt')
const sums = [...assets.keys()].sort().map(filename => `${assets.get(filename).sha256}  ${filename}\n`).join('')
await fs.writeFile(sumsPath, sums)
console.log(`generated ${sumsPath}`)
