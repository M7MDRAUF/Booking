import 'reflect-metadata'
import { randomUUID, createHmac, timingSafeEqual, createHash } from 'node:crypto'
import { readFileSync, existsSync } from 'node:fs'
import { Module, HttpException, type ArgumentsHost, Catch, type ExceptionFilter } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import type { NestExpressApplication } from '@nestjs/platform-express'
import type { Pool } from 'pg'
import express, { type Request, type Response, type NextFunction } from 'express'
import helmet from 'helmet'
import { rateLimit } from 'express-rate-limit'
import { parseCookie } from 'cookie'
import { ZodError } from 'zod'
import { Demo } from './demo'
import { Admin } from './admin'
import { Guest, type Visitor } from './api'
import { Problem } from './offers'
import { config, installationDate } from './db'

const sign = (s: string) => createHmac('sha256', config.password).update(s).digest('hex')
const lifetime = 30 * 86400000
function signedByServer(value: string, signature: string | undefined) {
  return (
    !!signature &&
    /^[0-9a-f]{64}$/.test(signature) &&
    timingSafeEqual(Buffer.from(signature, 'hex'), Buffer.from(sign(value), 'hex'))
  )
}
function identity(raw: string | undefined) {
  const parts = raw?.split('.') || []
  const [id, until, signature] = parts
  const now = Date.now()
  if (
    parts.length === 3 &&
    Number.isSafeInteger(Number(until)) &&
    Number(until) > now &&
    signedByServer(id + '.' + until, signature)
  )
    return { user: id }
  // Legacy browser cookies lacked a timestamp. Never extend their lifetime on upgrade.
  const legacyEnd = Math.floor(installationDate) + lifetime
  const legacy = parts.length === 2 && legacyEnd > now && signedByServer(id, until)
  const user = legacy ? id : randomUUID()
  const expires = legacy ? legacyEnd : now + lifetime
  const payload = user + '.' + expires
  return { user, cookie: payload + '.' + sign(payload), remaining: expires - now }
}
function visitor(req: Request, res: Response, next: NextFunction) {
  res.set('Cache-Control', 'no-store')
  if (!req.headers['x-rihal'] || req.headers['sec-fetch-site'] === 'cross-site') {
    res.status(403).json({ error: 'FORBIDDEN' })
    return
  }
  const session = identity(parseCookie(req.headers.cookie || '').rihal)
  if (session.cookie)
    res.cookie('rihal', session.cookie, {
      httpOnly: true,
      sameSite: 'strict',
      secure: req.secure,
      maxAge: session.remaining,
    })
  ;(req as Visitor).actor = session.user
  res.set('X-Server-Time', String(Date.now()))
  next()
}
@Catch()
class Errors implements ExceptionFilter {
  catch(e: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>()
    if (e instanceof Problem) return res.status(e.status).json({ error: e.message })
    if (e instanceof ZodError) return res.status(400).json({ error: 'INVALID' })
    if (e instanceof HttpException) return res.status(e.getStatus()).json({ error: 'INVALID' })
    console.error(
      'Request failed',
      e instanceof Error ? e.name : 'unknown',
      (e as { code?: string })?.code,
    )
    return res.status(500).json({ error: 'SERVER' })
  }
}
export async function start(db: Pool, port: number, staffCode = config.admin, host = '127.0.0.1') {
  @Module({
    controllers: [Guest, Admin, Demo],
    providers: [
      { provide: 'PG', useValue: db },
      { provide: 'STAFF_CODE', useValue: staffCode },
    ],
  })
  class App {}
  const app = await NestFactory.create<NestExpressApplication>(App, {
    logger: false,
    abortOnError: false,
    bodyParser: false,
  })
  const scripts = existsSync('out/index.html')
    ? [
        ...readFileSync('out/index.html', 'utf8').matchAll(/<script(?: [^>]*)?>([\s\S]*?)<\/script>/g),
      ].map((m) => "'sha256-" + createHash('sha256').update(m[1]).digest('base64') + "'")
    : []
  app.use(
    helmet({
      strictTransportSecurity: false,
      contentSecurityPolicy: {
        directives: { 'script-src': ["'self'", ...scripts], 'upgrade-insecure-requests': null },
      },
    }),
  )
  app.use(
    '/api',
    rateLimit({ windowMs: 60000, limit: 1800, legacyHeaders: false }),
    visitor,
    express.json({ limit: '12kb' }),
  )
  app.use('/api/admin/login', rateLimit({ windowMs: 60000, limit: 15 }))
  app.use(
    '/api/holds',
    rateLimit({ windowMs: 60000, limit: 18, keyGenerator: (req: Request) => (req as Visitor).actor }),
  )
  app.useGlobalFilters(new Errors())
  app.use(express.static('out'))
  await app.listen(port, host)
  return app
}
