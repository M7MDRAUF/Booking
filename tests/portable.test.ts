import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

test('the CLI and server share an isolated, portable configuration', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'rihal fresh checkout '))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const env = { ...process.env, RIHAL_HOME: dir, LOCALAPPDATA: dir }
  mkdirSync(join(dir, '.rihal-stays'))
  const fixture = {
    password: 'test-db-only',
    admin: 'test-staff-only',
    port: 5432,
    host: 'db',
    database: 'rihal',
  }
  writeFileSync(join(dir, 'config.json'), JSON.stringify(fixture))
  writeFileSync(
    join(dir, '.rihal-stays', 'config.json'),
    JSON.stringify({ ...fixture, admin: 'other-test-value' }),
  )
  const run = (...args: string[]) =>
    execFileSync(process.execPath, args, { env, encoding: 'utf8', windowsHide: true }).trim()
  assert.equal(run('scripts/db.mjs', 'admin'), fixture.admin)
  const address = run(
    '--import',
    'tsx',
    '-e',
    `const p=require('./server/db.ts').pool(); console.log([p.options.host,p.options.port,p.options.database].join('/'));p.end()`,
  )
  assert.equal(address, 'db/5432/rihal')
})

test('compose setup retains credentials across restarts and isolates installations', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'rihal-bootstrap-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const setup = (id: string) => {
    const cfg = join(root, id, 'config'),
      db = join(root, id, 'database')
    for (const path of [cfg, db]) mkdirSync(path, { recursive: true })
    execFileSync(process.execPath, ['docker/init.mjs', cfg, db], { windowsHide: true })
    const data = JSON.parse(readFileSync(join(cfg, 'config.json'), 'utf8'))
    assert.equal(data.host, 'db')
    assert.equal(data.port, 5432)
    const sql = readFileSync(join(db, '01-rihal.sql'), 'utf8')
    assert(sql.includes(data.password))
    assert(!sql.includes(data.admin))
    assert(data.password !== data.admin)
    assert(data.password !== readFileSync(join(db, 'owner.password'), 'utf8'))
    return data
  }
  const original = setup('first')
  assert.deepEqual(setup('first'), original)
  const other = setup('second')
  assert(other.password !== original.password && other.admin !== original.admin)
})
