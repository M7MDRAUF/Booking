import { readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import pg, { Pool, PoolClient } from 'pg'
pg.types.setTypeParser(1082, (v) => v)
const configPath = join(
  process.env.RIHAL_HOME || join(process.env.LOCALAPPDATA || homedir(), '.rihal-stays'),
  'config.json',
)
export const installationDate = statSync(configPath).birthtimeMs
export const config: {
  port: number
  password: string
  admin: string
  host?: string
  database?: string
} = JSON.parse(readFileSync(configPath, 'utf8'))
export function pool(schema = 'rihal', max = 24) {
  if (!/^(rihal|test_[a-z0-9]+)$/.test(schema)) throw Error('schema')
  return new Pool({
    application_name: schema,
    host: config.host ?? '127.0.0.1',
    port: config.port,
    user: 'rihal',
    password: config.password,
    database: config.database ?? 'postgres',
    max,
    options: '-c search_path=' + schema + ' -c timezone=UTC -c statement_timeout=20000',
    connectionTimeoutMillis: 15000,
  })
}
export type Db = Pool | PoolClient
export async function tx<T>(db: Pool, fn: (c: PoolClient) => Promise<T>) {
  const c = await db.connect()
  try {
    await c.query('begin isolation level read committed')
    const result = await fn(c)
    await c.query('commit')
    return result
  } catch (e) {
    await c.query('rollback')
    throw e
  } finally {
    c.release()
  }
}
export async function init(db: Pool) {
  const schema = db.options.options!.split('=')[1].split(' ')[0]
  await tx(db, async (c) => {
    await c.query('create schema if not exists ' + schema)
    await c.query(readFileSync('server/schema.sql', 'utf8'))
  })
}
