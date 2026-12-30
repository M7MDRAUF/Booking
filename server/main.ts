import { init, pool } from './db'
import { start } from './http'
async function main() {
  const db = pool()
  await init(db)
  const app = await start(db, Number(process.env.PORT || 3418), undefined, process.env.RIHAL_BIND_HOST)
  console.log('Rihal ready at ' + (await app.getUrl()))
  for (const sig of ['SIGINT', 'SIGTERM'])
    process.once(sig, async () => {
      await app.close()
      await db.end()
    })
}
main().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
