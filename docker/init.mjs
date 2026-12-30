import { randomBytes } from 'node:crypto'
import { existsSync, writeFileSync, readFileSync, chownSync } from 'node:fs'
import { join } from 'node:path'
import { argv } from 'node:process'

// Only the setup container sees both volumes. The application never receives the
// PostgreSQL superuser password, and PostgreSQL never needs the staff code.
const [configDir = '/config', initDir = '/initdb'] = argv.slice(2)
const file = join(configDir, 'config.json')
const sql = join(initDir, '01-rihal.sql')
const owner = join(initDir, 'owner.password')
const token = () => randomBytes(32).toString('hex')
if (!existsSync(file)) {
  if (existsSync(sql) || existsSync(owner))
    throw Error('The app configuration volume is missing. Restore it before starting.')
  const config = { host: 'db', database: 'rihal', port: 5432, admin: token(), password: token() }
  writeFileSync(file, JSON.stringify(config), { mode: 0o600, flag: 'wx' })
}
const { password } = JSON.parse(readFileSync(file, 'utf8'))
if (!/^[a-f0-9]{64}$/.test(password)) throw Error('Invalid database configuration')
if (!existsSync(owner)) writeFileSync(owner, token(), { mode: 0o600, flag: 'wx' })
// The init SQL lives on the private PostgreSQL setup volume only.
if (!existsSync(sql)) {
  writeFileSync(
    sql,
    `CREATE ROLE rihal LOGIN PASSWORD '${password}';
GRANT CONNECT, CREATE ON DATABASE rihal TO rihal;
`,
    { mode: 0o644, flag: 'wx' },
  )
}
// The official Node image runs the app as uid 1000.
if (configDir === '/config') chownSync(file, 1000, 1000)
