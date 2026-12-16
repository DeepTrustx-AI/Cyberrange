import { execFile } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import http, { type IncomingMessage, type ServerResponse } from 'node:http'
import { join } from 'node:path'
import type { Duplex } from 'node:stream'
import type { Plugin } from 'vite'

// Connects the local preview to a real seat on this machine: cyberrange/seat in
// the kubernetes-workshop repository, driven through its own seat.sh. On the
// platform the backend does this job. This file is for local preview only, and it
// hands out a shell in the seat, so it answers only this page: loopback address,
// same origin, and a header a page on another site cannot send.

const WORKSTATION = 'k8s-workshop-seat-workstation-1'
const CHECKER = 'k8s-workshop-seat-checker-1'
const HAND_INS: Record<string, string> = {
  '05-docker-cis': 'handins/05-docker-cis/Dockerfile',
  '18-falco': 'handins/18-falco/rules.yaml',
  '22-kyverno': 'handins/22-kyverno/policy.yaml',
  '24-grype': 'handins/24-grype/requirements.txt',
}
const FILES = new Set(Object.values(HAND_INS))
const MODULE = /^\d{2}-[a-z0-9-]{2,40}$/
const MAX_BODY = 256 * 1024

type State = 'off' | 'starting' | 'running' | 'stopping' | 'failed'
interface Output { code: number; stdout: string; stderr: string }

const run = (file: string, args: string[], options: { cwd?: string; input?: string; timeout?: number } = {}) =>
  new Promise<Output>((resolve) => {
    const child = execFile(file, args, { cwd: options.cwd, timeout: options.timeout ?? 30_000, maxBuffer: 4 * 1024 * 1024 }, (error, stdout, stderr) => {
      const code = error ? (typeof error.code === 'number' ? error.code : 1) : 0
      resolve({ code, stdout, stderr })
    })
    child.stdin?.on('error', () => undefined)
    child.stdin?.end(options.input ?? '')
  })

const body = (req: IncomingMessage) =>
  new Promise<string>((resolve, reject) => {
    const parts: Buffer[] = []
    let size = 0
    req.on('data', (part: Buffer) => {
      size += part.length
      if (size > MAX_BODY) { reject(new Error('That is too large.')); req.destroy() } else parts.push(part)
    })
    req.on('end', () => resolve(Buffer.concat(parts).toString('utf8')))
    req.on('error', reject)
  })

const json = (res: ServerResponse, code: number, value: unknown) => {
  res.statusCode = code
  res.setHeader('Content-Type', 'application/json')
  res.setHeader('Cache-Control', 'no-store')
  res.end(JSON.stringify(value))
}

const clamp = (value: unknown, low: number, high: number, fallback: number) => {
  const n = Math.round(Number(value))
  return Number.isFinite(n) ? Math.min(high, Math.max(low, n)) : fallback
}

export function seatBridge(seatDir: string): Plugin {
  let state: State = 'off'
  let detail: string | undefined
  let socketPath = ''
  const passed = new Set<string>()
  const terminals = new Map<string, { exec: string; socket: Duplex }>()

  const seat = (...args: string[]) => run('bash', ['./seat.sh', ...args], { cwd: seatDir, timeout: 15 * 60_000 })

  const alive = async () => {
    const { code, stdout } = await run('docker', ['inspect', '-f', '{{.State.Running}}', WORKSTATION, CHECKER])
    return code === 0 && stdout.trim().split(/\s+/).every((value) => value === 'true')
  }

  const status = async () => {
    if (state !== 'starting' && state !== 'stopping') {
      const up = await alive()
      if (up) { state = 'running'; detail = undefined } else if (state === 'running') { state = 'off'; passed.clear() }
    }
    return { state, detail, passed: [...passed] }
  }

  const closeTerminals = () => {
    for (const { socket } of terminals.values()) socket.destroy()
    terminals.clear()
  }

  const docker = async (path: string, payload: unknown) => {
    if (!socketPath) {
      const { stdout } = await run('docker', ['context', 'inspect', '--format', '{{.Endpoints.docker.Host}}'])
      socketPath = stdout.trim().replace(/^unix:\/\//, '') || '/var/run/docker.sock'
    }
    const data = JSON.stringify(payload)
    return { socketPath, path, method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } as Record<string, string | number>, data }
  }

  const dockerJson = async (path: string, payload: unknown) => {
    const { data, ...options } = await docker(path, payload)
    return new Promise<Record<string, unknown>>((resolve, reject) => {
      const req = http.request(options, (res) => {
        let text = ''
        res.on('data', (part) => { text += part })
        res.on('end', () => ((res.statusCode ?? 500) < 300 ? resolve(text ? JSON.parse(text) : {}) : reject(new Error('Docker refused the terminal.'))))
      })
      req.on('error', reject)
      req.end(data)
    })
  }

  // A real terminal: an interactive exec in the workstation, with its stream handed over raw.
  const openTerminal = async (cols: number, rows: number) => {
    const { Id } = await dockerJson(`/containers/${WORKSTATION}/exec`, {
      AttachStdin: true, AttachStdout: true, AttachStderr: true, Tty: true,
      Env: ['TERM=xterm-256color', 'COLORTERM=truecolor'], Cmd: ['bash', '-l'], ConsoleSize: [rows, cols],
    })
    const exec = String(Id)
    const { data, headers, ...options } = await docker(`/exec/${exec}/start`, { Detach: false, Tty: true, ConsoleSize: [rows, cols] })
    const socket = await new Promise<{ socket: Duplex; head: Buffer }>((resolve, reject) => {
      const req = http.request({ ...options, headers: { ...headers, Connection: 'Upgrade', Upgrade: 'tcp' } })
      req.on('upgrade', (_res, upgraded, head) => resolve({ socket: upgraded, head }))
      req.on('response', (res) => { res.resume(); reject(new Error('Docker did not open the terminal.')) })
      req.on('error', reject)
      req.end(data)
    })
    return { exec, ...socket }
  }

  const check = async (module: string) => {
    if (!MODULE.test(module)) throw new Error('There is no such module.')
    const file = HAND_INS[module]
    if (file) {
      const { stdout } = await seat('grade', module, file)
      const line = stdout.trim().split('\n').pop() ?? ''
      const result = JSON.parse(line.startsWith('{') ? line : '{}') as { passed?: boolean; feedback?: string }
      if (typeof result.passed !== 'boolean') throw new Error('The grader did not answer. Try again in a moment.')
      return { passed: result.passed, feedback: result.feedback ?? '' }
    }
    const { code, stdout } = await seat('check', module)
    const match = stdout.match(/^\S+: (PASS|FAIL) - (.*)$/m)
    if (code !== 0 || !match) throw new Error('The checker did not answer. Try again in a moment.')
    return { passed: match[1] === 'PASS', feedback: match[2] }
  }

  const handle = async (req: IncomingMessage, res: ServerResponse) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1')
    const origin = req.headers.origin
    const local = /^(127\.0\.0\.1|localhost):\d+$/.test(req.headers.host ?? '')
    if (!local || req.headers['x-seat'] !== '1' || (origin && origin !== `http://${req.headers.host}`)) return json(res, 403, { error: 'Not allowed.' })
    const route = `${req.method} ${url.pathname}`

    if (route === 'GET /status') return json(res, 200, await status())

    if (route === 'POST /start') {
      if (!existsSync(join(seatDir, 'seat.sh'))) { state = 'failed'; detail = 'The lab files were not found. Set K8S_SEAT_DIR to the cyberrange/seat folder.'; return json(res, 200, { ok: false }) }
      if (state !== 'starting' && state !== 'stopping') {
        state = 'starting'
        detail = undefined
        passed.clear()
        void seat('up').then(({ code, stderr }) => {
          state = code === 0 ? 'running' : 'failed'
          detail = code === 0 ? undefined : 'The containers did not come up. The preview server log says why.'
          if (code !== 0) console.error(stderr)
        })
      }
      return json(res, 202, { ok: true })
    }

    if (route === 'POST /stop') {
      state = 'stopping'
      closeTerminals()
      void seat('down').then(({ code }) => {
        passed.clear()
        state = code === 0 ? 'off' : 'failed'
        detail = code === 0 ? undefined : 'The lab did not close cleanly.'
      })
      return json(res, 202, { ok: true })
    }

    if (route === 'POST /check') {
      const { module } = JSON.parse(await body(req)) as { module: string }
      const result = await check(module)
      if (result.passed) passed.add(module)
      return json(res, 200, result)
    }

    if (url.pathname === '/file') {
      const path = url.searchParams.get('path') ?? ''
      if (!FILES.has(path)) return json(res, 400, { error: 'That file is not part of a hand-in.' })
      if (req.method === 'GET') {
        const { code, stdout } = await run('docker', ['exec', WORKSTATION, 'cat', `/home/learner/${path}`])
        return code === 0 ? json(res, 200, { text: stdout }) : json(res, 404, { error: 'The file is not in your home folder any more.' })
      }
      if (req.method === 'PUT') {
        const text = await body(req)
        const { code } = await run('docker', ['exec', '-i', WORKSTATION, 'sh', '-c', 'cat > "$1"', 'sh', `/home/learner/${path}`], { input: text })
        return code === 0 ? json(res, 200, { ok: true }) : json(res, 500, { error: 'The file could not be saved.' })
      }
    }

    if (route === 'POST /terminal') {
      const size = JSON.parse(await body(req)) as { cols: number; rows: number }
      const { exec, socket, head } = await openTerminal(clamp(size.cols, 20, 400, 100), clamp(size.rows, 5, 200, 30))
      const id = randomBytes(16).toString('hex')
      terminals.set(id, { exec, socket })
      res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store', 'X-Terminal': id })
      res.flushHeaders()
      if (head.length) res.write(head)
      socket.on('data', (chunk: Buffer) => res.write(chunk))
      socket.on('close', () => { terminals.delete(id); res.end() })
      socket.on('end', () => res.end())
      socket.on('error', () => socket.destroy())
      res.on('close', () => {
        // Clear the line and leave, so no shell stays behind in the workstation.
        if (terminals.delete(id)) socket.end('\x03\x15exit\n')
      })
      return
    }

    const input = url.pathname.match(/^\/terminal\/([0-9a-f]{32})\/(input|size)$/)
    if (input && req.method === 'POST') {
      const terminal = terminals.get(input[1])
      if (!terminal) return json(res, 404, { error: 'That terminal has closed.' })
      const text = await body(req)
      if (input[2] === 'input') terminal.socket.write(text)
      else {
        const size = JSON.parse(text) as { cols: number; rows: number }
        await dockerJson(`/exec/${terminal.exec}/resize?h=${clamp(size.rows, 5, 200, 30)}&w=${clamp(size.cols, 20, 400, 100)}`, {})
      }
      return json(res, 200, { ok: true })
    }

    return json(res, 404, { error: 'Not found.' })
  }

  return {
    name: 'k8s-workshop-seat-bridge',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__seat', (req, res) => {
        handle(req, res).catch((error: unknown) => {
          if (res.headersSent) res.end()
          else json(res, 500, { error: error instanceof Error ? error.message : 'Something went wrong.' })
        })
      })
      server.httpServer?.on('close', closeTerminals)
    },
  }
}
