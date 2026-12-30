import { start } from '../server/http'
import { sandbox } from './fixture'
async function site() {
  const { db, clean } = await sandbox()
  const code = process.env.RIHAL_TEST_CODE
  if (!code) throw Error('Missing ephemeral test staff credential')
  const app = await start(db, 3419, code)
  process.once('message', async () => {
    await app.close()
    await clean()
    process.disconnect?.()
  })
  process.send?.('ready')
}
site().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
