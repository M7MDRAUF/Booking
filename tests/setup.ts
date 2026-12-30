import { randomUUID } from 'node:crypto'
import { fork } from 'node:child_process'
import { once } from 'node:events'
export default async function setup() {
  // A failing trace must never contain the real local staff credential.
  process.env.RIHAL_TEST_CODE = randomUUID()
  const child = fork('tests/site.ts', [], {
    execArgv: ['--import', 'tsx'],
    stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
  })
  await new Promise<void>((resolve, reject) => {
    child.once('exit', () => reject(Error('Playwright site failed to start')))
    child.once('message', () => resolve())
  })
  return async () => {
    const exited = once(child, 'exit')
    child.send('stop')
    await exited
  }
}
