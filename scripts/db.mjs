import process from 'node:process'
import console from 'node:console'
import { existsSync, mkdirSync, writeFileSync, readFileSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
const dir = process.env.RIHAL_HOME || join(process.env.LOCALAPPDATA || homedir(), '.rihal-stays')
const data = join(dir, 'data'),
  file = join(dir, 'config.json')
function postgresTools() {
  if (process.env.PG_BIN) return process.env.PG_BIN
  const windows = process.platform === 'win32'
  const tools = windows ? ['initdb.exe', 'pg_ctl.exe'] : ['initdb', 'pg_ctl']
  const dirs = (process.env.PATH || '').split(windows ? ';' : ':').filter(Boolean)
  if (windows) {
    for (const n of [18, 17, 16, 15])
      dirs.push(join(process.env.ProgramFiles || 'C:/Program Files', 'PostgreSQL', String(n), 'bin'))
  } else {
    try {
      dirs.push(
        execFileSync('pg_config', ['--bindir'], {
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'ignore'],
        }).trim(),
      )
    } catch {
      /* pg_config is optional. */
    }
    for (const n of [18, 17, 16, 15]) {
      dirs.push(
        '/usr/lib/postgresql/' + n + '/bin',
        '/opt/homebrew/opt/postgresql@' + n + '/bin',
        '/usr/local/opt/postgresql@' + n + '/bin',
      )
    }
  }
  const dir = dirs.find((d) => tools.every((t) => existsSync(join(d, t))))
  if (!dir)
    throw Error(
      'PostgreSQL tools not found. Set PG_BIN to the PostgreSQL bin folder or run docker compose up --build -d.',
    )
  return dir
}
const run = (tool, ...args) =>
  execFileSync(join(postgresTools(), tool + (process.platform === 'win32' ? '.exe' : '')), args, {
    windowsHide: true,
    stdio: args.includes('start') ? 'ignore' : ['ignore', 'pipe', 'inherit'],
  })
mkdirSync(dir, { recursive: true, mode: 0o700 })
if (!existsSync(file)) {
  const port = Number(process.env.RIHAL_DB_PORT || 55483)
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw Error('Invalid RIHAL_DB_PORT')
  const token = () => randomBytes(24).toString('hex')
  writeFileSync(file, JSON.stringify({ password: token(), admin: token(), port }), {
    mode: 0o600,
    flag: 'wx',
  })
}
const cfg = JSON.parse(readFileSync(file, 'utf8'))
if (process.argv[2] === 'admin') {
  console.log(cfg.admin)
  process.exit()
}
if (cfg.host) throw Error('Use docker compose to manage the database for this installation.')
if (!existsSync(join(data, 'PG_VERSION'))) {
  const pw = join(dir, 'initpw')
  writeFileSync(pw, cfg.password, { mode: 0o600 })
  try {
    run(
      'initdb',
      '-D',
      data,
      '-U',
      'rihal',
      '--pwfile',
      pw,
      '-A',
      'scram-sha-256',
      '-E',
      'UTF8',
      '--no-locale',
    )
  } finally {
    unlinkSync(pw)
  }
}
let running = true
try {
  run('pg_ctl', '-D', data, 'status')
} catch {
  running = false
}
if (process.argv[2] === 'stop') {
  if (running) run('pg_ctl', '-D', data, '-m', 'fast', '-w', 'stop')
} else {
  if (!running)
    run(
      'pg_ctl',
      '-D',
      data,
      '-l',
      join(dir, 'server.log'),
      '-o',
      '-h 127.0.0.1 -p ' + cfg.port + ' -c max_connections=160 -c jit=off',
      '-w',
      'start',
    )
  console.log('Private PostgreSQL running on loopback port ' + cfg.port)
}
