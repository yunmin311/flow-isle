import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { appendFileSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const root = new URL('../', import.meta.url)
const read = (name) => readFileSync(new URL(name, root), 'utf8')
const run = promisify(execFile)
async function git(...args) {
  const { stdout } = await run('git', args, { cwd: fileURLToPath(root) })
  return stdout.trim()
}

try {
  const { version } = JSON.parse(read('package.json'))
  const tag = process.env.RELEASE_TAG
  if (tag !== `v${version}`) {
    throw new Error(`RELEASE_TAG must be v${version} (got ${tag ?? 'unset'})`)
  }

  const cargoPackage = read('src-tauri/Cargo.toml').split(/^\[package\][ \t]*\r?$/m)[1]?.split(/^\[/m)[0]
  const cargoVersion = cargoPackage?.match(/^version\s*=\s*"([^"]+)"/m)?.[1]
  if (cargoVersion !== version) {
    throw new Error(`Cargo.toml package version must be ${version} (got ${cargoVersion ?? 'missing'})`)
  }

  const tauriVersion = JSON.parse(read('src-tauri/tauri.conf.json')).version
  if (tauriVersion !== '../package.json' && tauriVersion !== version) {
    throw new Error(`tauri.conf.json version must be ../package.json or ${version} (got ${tauriVersion})`)
  }

  const releaseSection = read('CHANGELOG.md').split(/^##[ \t]+/m).slice(1).find(section => {
    const heading = section.split(/\r?\n/, 1)[0].trim()
    return heading.replace(/ - \d{4}-\d{2}-\d{2}$/, '') === tag
  })
  const notes = releaseSection?.split(/\r?\n/).slice(1).join('\n').trim()
  const hasNotes = notes?.split('\n').some(line => {
    const content = line.trim()
    return content && !/^#|^[-*_\s]+$/.test(content)
  })
  if (!hasNotes) {
    throw new Error(`CHANGELOG.md must contain non-empty notes under ## ${tag}`)
  }

  if (await git('tag', '--list', tag)) {
    const taggedCommit = await git('rev-parse', `refs/tags/${tag}^{commit}`)
    const head = await git('rev-parse', 'HEAD')
    if (taggedCommit !== head) {
      throw new Error(`${tag} points to ${taggedCommit}, but HEAD is ${head}`)
    }
  }

  console.log(`[check-release-version] ${tag} passed version, changelog and tag checks`)
  if (process.argv.includes('--notes')) {
    // GitHub Actions outputs support multiline values delimited by an unused line.
    const delimiter = randomUUID()
    appendFileSync(process.env.GITHUB_OUTPUT, `notes<<${delimiter}\n${notes}\n${delimiter}\n`)
  }
} catch (error) {
  console.error(`[check-release-version] ${error.message}`)
  process.exitCode = 1
}
