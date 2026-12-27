// 같은 출처의 앱들은 갱신 정보만 공유한다. 접근 토큰은 현재 문서의 메모리에만 둔다.
type Stored = { id: string; userId: string; expires: number; refreshToken: string; pending?: string; subject?: string }
type Grant = { userId: string; expires: number; accessToken: string; accessUntil: number; refreshToken?: string }
type State = { current?: Stored; revoked: Stored[] }
const now = () => Math.floor(Date.now() / 1000)
const hex = (a: Uint8Array) => Array.from(a, b => b.toString(16).padStart(2, '0')).join('')
const fresh = () => 'pr_' + hex(crypto.getRandomValues(new Uint8Array(32)))
const unavailable = () => new Error('로그인 서버나 브라우저 저장소에 연결할 수 없습니다.')
const changed = () => new Error('로그인 계정이 바뀌었습니다.')
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

export function createSession(base: string) {
  const key = 'pauly:session:v1:' + base
  let access: (Grant & { id: string; subject?: string }) | undefined
  let previous: string | undefined
  let opening: Promise<IDBDatabase> | undefined
  const supported = () => typeof indexedDB !== 'undefined'
  function open() {
    if (!opening) {
      opening = new Promise<IDBDatabase>((resolve, reject) => {
        const r = indexedDB.open(key, 1)
        r.onupgradeneeded = () => r.result.createObjectStore('state')
        r.onerror = () => { opening = undefined; reject(unavailable()) }
        r.onsuccess = () => {
          r.result.onversionchange = () => { r.result.close(); opening = undefined }
          resolve(r.result)
        }
      })
    }
    return opening
  }
  async function transaction<T>(name: string, update: (value?: T) => T | undefined) {
    const db = await open()
    return new Promise<T | undefined>((resolve, reject) => {
      const tx = db.transaction('state', 'readwrite')
      const store = tx.objectStore('state')
      const r = store.get(name)
      let result: T | undefined
      r.onsuccess = () => {
        try {
          result = update(r.result as T | undefined)
          if (result) store.put(result, name)
          else store.delete(name)
        } catch { tx.abort() }
      }
      tx.oncomplete = () => resolve(result)
      tx.onabort = () => reject(unavailable())
    })
  }
  const edit = (fn: (state: State) => void) => transaction<State>('auth', (value) => {
    const state = value ?? { revoked: [] }
    fn(state)
    return state
  })
  async function locked<T>(fn: () => Promise<T>): Promise<T> {
    if (navigator.locks) return navigator.locks.request(key, fn)
    // Web Locks가 없으면 짧은 IDB 트랜잭션으로 임대권을 얻는다.
    const id = crypto.randomUUID()
    type Lease = { id: string; until: number }
    for (let i = 0; i < 200; i++) {
      const lease = await transaction<Lease>('lease', old => old && old.until > now() ? old : { id, until: now()+60 })
      if (lease?.id === id) {
        try { return await fn() }
        finally { await transaction<Lease>('lease', old => old?.id === id ? undefined : old) }
      }
      await sleep(100)
    }
    throw unavailable()
  }
  function post(path: string, token: string, nextToken?: string) {
    return fetch(base + '/api/v1/auth/' + path, {
      method: 'POST', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(12000),
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: nextToken ? JSON.stringify({ nextToken }) : undefined
    })
  }
  async function grant(r: Response) {
    if (!r.ok) throw unavailable()
    const data = (await r.json()).data as Grant
    if (!data || !/^[a-zA-Z0-9_-]{1,100}$/.test(data.userId) || !/^pa_[a-f0-9]{64}$/.test(data.accessToken)
      || !Number.isSafeInteger(data.accessUntil) || !Number.isSafeInteger(data.expires) || data.accessUntil > data.expires) throw unavailable()
    return data
  }
  const signal = () => {
    try { return localStorage.getItem(key) } catch { return null }
  }
  function retire(state: State) {
    if (state.current) state.revoked.push(state.current)
    delete state.current
  }
  async function drain() {
    const entries = (await edit(s => {
      if (signal() === 'off') retire(s)
      s.revoked = s.revoked.filter(x => x.expires > now())
    }))?.revoked ?? []
    for (const entry of entries) {
      // 폐기 API는 갱신 전 토큰도 인식한다.
      const res = await post('logout', entry.refreshToken).catch(() => null)
      if (!res?.ok && res?.status !== 401) break
      await edit(s => { s.revoked = s.revoked.filter(x => x.id !== entry.id) })
    }
  }
  async function exchange(credential: string, valid: () => boolean, subject?: string) {
    return locked(async () => {
      const old = signal()
      const res = await post('exchange', credential)
      if (!res.ok) return res
      const g = await grant(res)
      if (!g.refreshToken || !/^pr_[a-f0-9]{64}$/.test(g.refreshToken)) throw unavailable()
      const entry: Stored = { id: crypto.randomUUID(), userId:g.userId, refreshToken:g.refreshToken, expires:g.expires, subject }
      if (!valid() || signal() !== old) {
        await edit(s => s.revoked.push(entry))
        void drain().catch(() => {})
        throw changed()
      }
      await edit(s => { retire(s); s.current = entry })
      if (!valid() || signal() !== old) {
        await edit(s => { if (s.current?.id === entry.id) retire(s) })
        void drain().catch(() => {})
        throw changed()
      }
      localStorage.setItem(key, entry.id)
      previous = undefined
      access = { id:entry.id, accessToken:g.accessToken, userId:g.userId, accessUntil:g.accessUntil, expires:g.expires, subject }
      void drain().catch(() => {})
      return Response.json({ data:{ userId:g.userId } })
    })
  }
  async function renew(force = false) {
    const entry = (await edit(() => {}))?.current
    if (!entry || signal() !== entry.id) { access = undefined; return null }
    if (!force && access?.id === entry.id && access.accessUntil > now()+45) return access
    if (entry.expires > now()) {
      const next = entry.pending || fresh()
      if (!entry.pending) await edit(s => {
        if (s.current?.id !== entry.id || s.current.refreshToken !== entry.refreshToken) throw changed()
        s.current.pending = next
      })
      // 응답이 사라진 경우 보류 중인 새 토큰부터 확인한다.
      const attempts = entry.pending ? [[next, fresh()], [entry.refreshToken, next]] : [[entry.refreshToken, next]]
      for (const [token, replacement] of attempts) {
        if (signal() !== entry.id) throw changed()
        const r = await post('refresh', token, replacement)
        if (r.status === 401) continue
        if (r.status === 409) throw unavailable()
        const g = await grant(r)
        if (g.userId !== entry.userId || g.expires !== entry.expires || signal() !== entry.id) throw changed()
        await edit(s => {
          if (s.current?.id !== entry.id || s.current.refreshToken !== entry.refreshToken) throw changed()
          s.current.refreshToken = replacement
          delete s.current.pending
        })
        if (signal() !== entry.id) throw changed()
        previous = access?.id === entry.id ? access.accessToken : undefined
        access = { ...g, id:entry.id, subject:entry.subject }
        return access
      }
    }
    access = undefined
    if (signal() === entry.id) localStorage.setItem(key, 'off')
    await edit(s => { if (s.current?.id === entry.id) delete s.current })
    return null
  }
  function peek(user: string | null) {
    return access && access.userId === user && access.expires > now() && signal() === access.id ? access : undefined
  }
  async function request(token: string, url: string, init: RequestInit, fetcher: typeof fetch) {
    if (!token.startsWith('pa_')) return fetcher(url, init)
    const id = access?.id
    if (!id || (token !== access?.accessToken && token !== previous)) throw changed()
    return locked(async () => {
      for (const retry of [false,true]) {
        if (signal() !== id) throw changed()
        const current = await renew(retry)
        if (!current) return new Response(null,{ status:401 })
        if (current.id !== id) throw changed()
        const headers = new Headers(init.headers)
        headers.set('Authorization','Bearer '+current.accessToken)
        const res = await fetcher(url, { ...init, headers, redirect:'error', signal:AbortSignal.timeout(20000) })
        if (signal() !== id) throw changed()
        if (res.status !== 401 || retry) return res
      }
      throw unavailable()
    })
  }
  function logout() {
    access = undefined
    if (!supported()) return
    previous = undefined
    try { localStorage.setItem(key,'off') } catch { void edit(retire).catch(() => {}) }
    void locked(drain).catch(() => {})
  }
  return { supported, exchange, peek, logout, request, key, signal,
    restore: () => locked(async () => { await drain(); return (await renew())?.userId ?? null }) }
}
