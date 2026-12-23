/**
 * dsh-aliyun-student-coupon-web —— DSH（Harness 网页版 / 桌面版）Host 半部。
 *
 * 只调用阿里云 BSS OpenAPI 的只读接口查询卡券：
 *   1) DescribeCoupon（2023-09-30，ACS3-HMAC-SHA256 签名）
 *   2) QueryCashCoupons（2017-12-14，RPC HMAC-SHA1 签名，作回退）
 * 凭据从环境变量或 ~/.dsh/aliyun-coupon.json 读取，只在宿主机上用于签名，
 * 下发给浏览器的只有汇总数字、掩码后的 AccessKey ID 和脱敏券号。
 */

import { createHash, createHmac, randomUUID } from 'node:crypto'
import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

export const ROUTE_PREFIX = '/api/dsh-aliyun-student-coupon-web'

const CONFIG_PATH = join(homedir(), '.dsh', 'aliyun-coupon.json')
const CACHE_PATH = join(homedir(), '.dsh', 'aliyun-coupon-cache.json')
const DEFAULT_ENDPOINT = 'business.aliyuncs.com'
const ENDPOINT_RE = /^[a-z0-9-]+(\.[a-z0-9-]+)*\.aliyuncs\.com$/
const REQUEST_TIMEOUT_MS = 15_000
const MAX_RESPONSE_CHARS = 512 * 1024
const DAY_MS = 24 * 60 * 60 * 1000

const ENV_KEYS = {
  akId: ['ALIBABA_CLOUD_ACCESS_KEY_ID', 'ALIYUN_ACCESS_KEY_ID', 'ALIYUN_AK_ID'],
  akSecret: ['ALIBABA_CLOUD_ACCESS_KEY_SECRET', 'ALIYUN_ACCESS_KEY_SECRET', 'ALIYUN_AK_SECRET'],
  stsToken: ['ALIBABA_CLOUD_SECURITY_TOKEN', 'ALIYUN_STS_TOKEN'],
  endpoint: ['ALIYUN_BSS_ENDPOINT'],
}
const FILE_KEYS = {
  akId: ['akId', 'accessKeyId', 'AccessKeyId', 'aliyunAkId'],
  akSecret: ['akSecret', 'accessKeySecret', 'AccessKeySecret', 'aliyunAkSecret'],
  stsToken: ['stsToken', 'securityToken', 'SecurityToken', 'aliyunStsToken'],
  endpoint: ['endpoint', 'bssEndpoint'],
}

export const inject = ['webServer']

// ---------------------------------------------------------------- 小工具

function sha256Hex(value) {
  return createHash('sha256').update(value).digest('hex')
}

/** RFC 3986 百分号编码：encodeURIComponent 另外漏掉 !'()*。 */
function percentEncode(value) {
  return encodeURIComponent(String(value)).replace(
    /[!'()*]/g,
    character => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  )
}

function canonicalQuery(params) {
  return Object.entries(params)
    .filter(([, value]) => value !== undefined && value !== null && value !== '')
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
    .map(([key, value]) => `${percentEncode(key)}=${percentEncode(value)}`)
    .join('&')
}

function isoTime(date) {
  return date.toISOString().replace(/\.\d{3}Z$/, 'Z')
}

function asMoney(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  const text = String(value ?? '').trim()
  if (!/^[+-]?\d+(\.\d+)?$/.test(text)) return null
  const amount = Number(text)
  return Number.isFinite(amount) ? amount : null
}

function maskAccessKeyId(akId) {
  const text = String(akId ?? '')
  if (!text) return ''
  if (text.length <= 8) return `${text.slice(0, 2)}***`
  return `${text.slice(0, 6)}…${text.slice(-4)}`
}

function maskCouponNumber(value) {
  const text = String(value ?? '')
  if (!text) return ''
  if (text.length <= 8) return `${text.slice(0, 2)}***`
  return `${text.slice(0, 4)}****${text.slice(-4)}`
}

function safeEndpoint(candidate) {
  const text = String(candidate ?? '')
    .trim()
    .toLowerCase()
    .replace(/^[a-z]+:\/\//, '')
    .replace(/[/?#].*$/, '')
  return ENDPOINT_RE.test(text) ? text : DEFAULT_ENDPOINT
}

function firstString(source, keys) {
  for (const key of keys) {
    const value = source?.[key]
    if (typeof value === 'string' && value.trim()) return value.trim()
  }
  return ''
}

// ---------------------------------------------------------------- 凭据

async function resolveCredentials() {
  let fileSettings = null
  let fileError = ''
  try {
    const raw = await readFile(CONFIG_PATH, 'utf8')
    fileSettings = JSON.parse(raw.replace(/^\uFEFF/, ''))
  } catch (error) {
    if (error?.code !== 'ENOENT') {
      fileError =
        error instanceof SyntaxError
          ? '配置文件不是合法 JSON：~/.dsh/aliyun-coupon.json'
          : `配置文件读不了（${error?.code ?? '错误'}）：~/.dsh/aliyun-coupon.json`
    }
  }

  const envSource = {}
  for (const [field, names] of Object.entries(ENV_KEYS)) {
    for (const key of names) {
      if (process.env[key]) {
        envSource[field] = process.env[key]
        break
      }
    }
  }

  const pick = field => firstString(envSource, [field]) || firstString(fileSettings, FILE_KEYS[field])
  const akId = pick('akId')
  const akSecret = pick('akSecret')
  const stsToken = pick('stsToken')
  const endpoint = safeEndpoint(pick('endpoint'))

  return {
    akId,
    akSecret,
    stsToken,
    endpoint,
    configured: Boolean(akId && akSecret),
    fileError,
  }
}

// ---------------------------------------------------------------- 阿里云请求

class CouponError extends Error {
  constructor(zh, en, code = 'error') {
    super(zh)
    this.name = 'CouponError'
    this.zh = zh
    this.en = en
    this.code = code
  }
}

function errorForCode(rawCode) {
  const code = String(rawCode ?? '').slice(0, 40).replace(/[^A-Za-z0-9.]/g, '')
  if (/InvalidAccessKeyId/i.test(code)) {
    return new CouponError('AccessKey ID 不存在，检查配置文件里的 akId', 'Invalid AccessKey ID', code)
  }
  if (/SignatureDoesNotMatch/i.test(code)) {
    return new CouponError('AccessKey Secret 不正确', 'AccessKey Secret mismatch', code)
  }
  if (/NotAuthorized|Forbidden|NoPermission|NoAccess/i.test(code)) {
    return new CouponError(
      '这个 AccessKey 没有读取优惠券的权限（需要 bss:DescribeCoupon 只读权限）',
      'This AccessKey cannot read coupons (needs read-only bss:DescribeCoupon)',
      code,
    )
  }
  if (/Throttl/i.test(code)) {
    return new CouponError('请求太频繁，稍后再试', 'Rate limited — try again later', code)
  }
  if (/NotApplicable/i.test(code)) {
    return new CouponError('当前账号类型不支持查询优惠券', 'This account type cannot query coupons', code)
  }
  return new CouponError(`阿里云返回错误：${code || '未知错误'}`, `Alibaba Cloud returned ${code || 'an error'}`, code || 'api')
}

function throwIfApiError(data, status) {
  const code = String(data?.Code ?? '')
  if (code && !/^success$/i.test(code)) throw errorForCode(code)
  if (data?.Success === false) throw errorForCode(data?.Code ?? 'Failed')
  if (status === 401 || status === 403) throw errorForCode('Forbidden')
}

async function readJson(response) {
  const text = await response.text()
  if (text.length > MAX_RESPONSE_CHARS) {
    throw new CouponError('阿里云返回内容过大', 'Response from Alibaba Cloud is too large', 'payload')
  }
  try {
    return JSON.parse(text)
  } catch {
    throw new CouponError('阿里云返回的不是 JSON', 'Alibaba Cloud returned non-JSON', 'payload')
  }
}

/** DescribeCoupon：POST + 查询串，ACS3-HMAC-SHA256 签名。 */
export function buildDescribeRequest(credentials, options = {}) {
  const { page = 1, pageSize = 50, now = new Date(), nonce = randomUUID() } = options
  const endpoint = safeEndpoint(credentials?.endpoint ?? options.endpoint)
  const query = canonicalQuery({ CurrentPage: page, PageSize: pageSize })
  const headers = {
    'content-type': 'application/x-www-form-urlencoded',
    host: endpoint,
    'x-acs-action': 'DescribeCoupon',
    'x-acs-content-sha256': sha256Hex(''),
    'x-acs-date': isoTime(now),
    'x-acs-signature-nonce': nonce,
    'x-acs-version': '2023-09-30',
  }
  if (credentials?.stsToken) headers['x-acs-security-token'] = credentials.stsToken
  const names = Object.keys(headers).sort()
  const canonicalHeaders = names.map(key => `${key}:${headers[key].trim()}\n`).join('')
  const signedHeaders = names.join(';')
  const canonicalRequest = ['POST', '/', query, canonicalHeaders, signedHeaders, sha256Hex('')].join('\n')
  const signature = createHmac('sha256', credentials?.akSecret ?? '')
    .update(`ACS3-HMAC-SHA256\n${sha256Hex(canonicalRequest)}`)
    .digest('hex')
  headers.authorization = `ACS3-HMAC-SHA256 Credential=${credentials?.akId ?? ''},SignedHeaders=${signedHeaders},Signature=${signature}`
  headers.accept = 'application/json'
  return {
    url: `https://${endpoint}/?${query}`,
    init: { method: 'POST', headers, body: '', redirect: 'error' },
  }
}

/** QueryCashCoupons：RPC 风格 HMAC-SHA1（SignatureVersion 1.0）。 */
export function buildCashCouponsRequest(credentials, options = {}) {
  const { now = new Date(), nonce = randomUUID() } = options
  const endpoint = safeEndpoint(credentials?.endpoint ?? options.endpoint)
  const params = {
    AccessKeyId: credentials?.akId ?? '',
    Action: 'QueryCashCoupons',
    EffectiveOrNot: 'true',
    Format: 'JSON',
    SignatureMethod: 'HMAC-SHA1',
    SignatureNonce: nonce,
    SignatureVersion: '1.0',
    Timestamp: isoTime(now),
    Version: '2017-12-14',
  }
  if (credentials?.stsToken) params.SecurityToken = credentials.stsToken
  const query = canonicalQuery(params)
  const stringToSign = `POST&${percentEncode('/')}&${percentEncode(query)}`
  const signature = createHmac('sha1', `${credentials?.akSecret ?? ''}&`).update(stringToSign).digest('base64')
  return {
    url: `https://${endpoint}/`,
    init: {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
      body: `${query}&Signature=${percentEncode(signature)}`,
      redirect: 'error',
    },
  }
}

// ---------------------------------------------------------------- 响应解析

export function parseDescribeCoupon(item) {
  const raw = item ?? {}
  return {
    no: String(raw.CouponNo ?? raw.CouponId ?? ''),
    typeName: String(raw.CouponTypeName ?? raw.CouponType ?? ''),
    status: String(raw.Status ?? ''),
    currency: String(raw.Currency ?? 'CNY'),
    nominal: asMoney(raw.Amount),
    remaining: asMoney(raw.RemainAmount),
    start: String(raw.StartTime ?? ''),
    expiry: String(raw.EndTime ?? ''),
    products: Array.isArray(raw.ItemNames) ? raw.ItemNames.join('、') : String(raw.ItemNames ?? ''),
    remark: String(raw.Remark ?? ''),
  }
}

export function parseCashCoupon(item) {
  const raw = item ?? {}
  return {
    no: String(raw.CashCouponNo ?? raw.CashCouponId ?? ''),
    typeName: '代金券',
    status: String(raw.Status ?? ''),
    currency: 'CNY',
    nominal: asMoney(raw.NominalValue),
    remaining: asMoney(raw.Balance),
    start: String(raw.EffectiveTime ?? ''),
    expiry: String(raw.ExpiryTime ?? ''),
    products: String(raw.ApplicableProducts ?? ''),
    remark: String(raw.Description ?? ''),
  }
}

async function fetchDescribePage(credentials, page, signal) {
  const { url, init } = buildDescribeRequest(credentials, { page, pageSize: 50 })
  const response = await fetch(url, { ...init, signal })
  const data = await readJson(response)
  throwIfApiError(data, response.status)
  return data
}

async function fetchCashCoupons(credentials, signal) {
  const { url, init } = buildCashCouponsRequest(credentials)
  const response = await fetch(url, { ...init, signal })
  const data = await readJson(response)
  throwIfApiError(data, response.status)
  const raw = data?.Data?.CashCoupon ?? data?.CashCoupon
  return Array.isArray(raw) ? raw.map(parseCashCoupon) : []
}

async function queryCoupons(credentials, signal) {
  let describeOk = false
  let describeError = null
  let coupons = []

  try {
    for (let page = 1; page <= 5; page += 1) {
      const data = await fetchDescribePage(credentials, page, signal)
      const list = Array.isArray(data?.Data) ? data.Data : []
      coupons = coupons.concat(list.map(parseDescribeCoupon))
      const total = Number(data?.TotalCount)
      if (list.length === 0) break
      if (Number.isFinite(total) && coupons.length >= total) break
      if (list.length < 50) break
    }
    describeOk = true
  } catch (error) {
    if (error?.name === 'AbortError' || error?.name === 'TimeoutError') throw error
    describeError = error
  }

  if (coupons.length === 0) {
    try {
      const cash = await fetchCashCoupons(credentials, signal)
      if (cash.length > 0) return { coupons: cash, source: 'QueryCashCoupons' }
      if (describeOk) return { coupons: [], source: 'DescribeCoupon' }
    } catch (error) {
      if (error?.name === 'AbortError' || error?.name === 'TimeoutError') throw error
      if (!describeOk && !describeError) describeError = error
    }
  }

  if (!describeOk && coupons.length === 0 && describeError) throw describeError
  return { coupons, source: describeOk ? 'DescribeCoupon' : 'QueryCashCoupons' }
}

// ---------------------------------------------------------------- 汇总

const STUDENT_WORDS = /学生|高校|校园|云工开物|student|campus|edu/i

function buildCoupons(rawCoupons) {
  const now = Date.now()
  return (rawCoupons ?? []).map(item => {
    const nominal = asMoney(item?.nominal)
    const remaining = asMoney(item?.remaining)
    const expiryMs = Date.parse(item?.expiry ?? '')
    const validExpiry = Number.isFinite(expiryMs)
    const statusOk = /available/i.test(String(item?.status ?? ''))
    const expired = validExpiry && expiryMs <= now
    const usable = statusOk && !expired && (remaining ?? 0) > 0
    return {
      no: String(item?.no ?? ''),
      typeName: String(item?.typeName ?? ''),
      status: String(item?.status ?? ''),
      currency: String(item?.currency ?? 'CNY'),
      nominal,
      remaining,
      start: String(item?.start ?? ''),
      expiry: String(item?.expiry ?? ''),
      products: String(item?.products ?? ''),
      remark: String(item?.remark ?? ''),
      expiryMs,
      expired,
      usable,
      daysLeft: validExpiry ? Math.ceil((expiryMs - now) / DAY_MS) : null,
    }
  })
}

export function pickStudentCoupon(coupons) {
  const byAmount = coupons.filter(item => Math.abs((item.nominal ?? 0) - 300) < 0.01)
  const byName = coupons.filter(item => STUDENT_WORDS.test(`${item.remark} ${item.typeName} ${item.products}`))
  const pool = byAmount.length > 0 ? byAmount : byName
  if (pool.length === 0) return null
  return (
    [...pool].sort(
      (a, b) =>
        Number(b.usable) - Number(a.usable) ||
        (b.remaining ?? 0) - (a.remaining ?? 0) ||
        (a.expiryMs || Infinity) - (b.expiryMs || Infinity),
    )[0] ?? null
  )
}

export function summarizeCoupons(rawCoupons) {
  const coupons = buildCoupons(rawCoupons)
  const available = coupons.filter(item => item.usable)
  const student = pickStudentCoupon(coupons)
  const focus = student ? [student] : available.length > 0 ? available : coupons
  const nominal = focus.reduce((sum, item) => sum + (item.nominal ?? 0), 0)
  const remaining = focus.reduce((sum, item) => sum + (item.remaining ?? 0), 0)
  const used = Math.max(0, nominal - remaining)
  const expiries = focus.map(item => item.expiryMs).filter(Number.isFinite)
  const expiryMs = expiries.length > 0 ? Math.min(...expiries) : NaN
  const daysLeft = Number.isFinite(expiryMs) ? Math.ceil((expiryMs - Date.now()) / DAY_MS) : null
  return {
    coupons,
    student,
    focusCount: focus.length,
    nominal,
    remaining,
    used,
    percent: nominal > 0 ? Math.round((used / nominal) * 1000) / 10 : 0,
    expiryMs,
    daysLeft,
    allExpired: focus.length > 0 && focus.every(item => !item.usable),
  }
}

// ---------------------------------------------------------------- 录入 AccessKey

function readBody(request, limit) {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks = []
    request.on('data', chunk => {
      size += chunk.length
      if (size > limit) {
        reject(new Error('too-large'))
        return
      }
      chunks.push(chunk)
    })
    request.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    request.on('error', reject)
  })
}

/** 校验浏览器提交的 AccessKey 字段，返回 null 表示格式不对。 */
function normalizeSetup(input) {
  if (!input || typeof input !== 'object') return null
  const akId = String(input.akId ?? input.accessKeyId ?? input.AccessKeyId ?? '').trim()
  const akSecret = String(input.akSecret ?? input.accessKeySecret ?? input.AccessKeySecret ?? '').trim()
  const stsToken = String(input.stsToken ?? input.securityToken ?? input.SecurityToken ?? '').trim()
  if (!/^[A-Za-z0-9._-]{8,64}$/.test(akId)) return null
  if (akSecret.length < 8 || akSecret.length > 128 || /\s/.test(akSecret)) return null
  if (stsToken && (stsToken.length > 2048 || /\s/.test(stsToken))) return null
  return { akId, akSecret, stsToken }
}

async function saveCredentials(credentials) {
  let existing = {}
  try {
    const raw = await readFile(CONFIG_PATH, 'utf8')
    const parsed = JSON.parse(raw.replace(/^\uFEFF/, ''))
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) existing = parsed
  } catch {
    // 没有旧配置或旧配置损坏，直接覆盖
  }
  const next = { ...existing, akId: credentials.akId, akSecret: credentials.akSecret }
  if (credentials.stsToken) next.stsToken = credentials.stsToken
  else delete next.stsToken
  await mkdir(join(homedir(), '.dsh'), { recursive: true })
  await writeFile(CONFIG_PATH, `${JSON.stringify(next, null, 2)}\n`, 'utf8')
  try {
    await chmod(CONFIG_PATH, 0o600)
  } catch {
    // Windows 等文件系统可能不支持 chmod，忽略
  }
}

// ---------------------------------------------------------------- 路由防护与响应

function isLoopback(request) {
  const address = request.socket?.remoteAddress ?? ''
  return address === '127.0.0.1' || address === '::1' || address === '::ffff:127.0.0.1'
}

function requestGuard(request, method) {
  if (!isLoopback(request)) return { status: 403, error: 'forbidden: loopback-only' }
  const headers = request.headers ?? {}
  if (headers['x-forwarded-for'] || headers['x-real-ip'] || headers.forwarded) {
    return { status: 403, error: 'forbidden: proxied request' }
  }
  if (String(headers['sec-fetch-site'] ?? '').toLowerCase() === 'cross-site') {
    return { status: 403, error: 'forbidden: cross-site request' }
  }
  if (method && request.method !== method) return { status: 405, error: 'method not allowed' }
  return null
}

function sendJson(response, status, payload) {
  const body = JSON.stringify(payload)
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(body),
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
  })
  response.end(body)
}

// ---------------------------------------------------------------- 插件主体

const clampNumber = (value, min, max, fallback) => {
  const number = Number(value)
  if (!Number.isFinite(number)) return fallback
  return Math.min(max, Math.max(min, Math.round(number)))
}

export function apply(ctx, config = {}) {
  const options = {
    refreshMinutes: clampNumber(config?.refreshMinutes, 1, 1440, 10),
    endpoint: typeof config?.endpoint === 'string' ? config.endpoint.trim() : '',
  }

  const state = {
    at: null,
    busy: false,
    configured: false,
    akMask: '',
    hint: '',
    error: null,
    source: '',
    summary: null,
  }

  // 先用上次的缓存把数字显示出来。
  try {
    const cached = JSON.parse(readFileSync(CACHE_PATH, 'utf8').replace(/^\uFEFF/, ''))
    if (cached && Array.isArray(cached.coupons)) {
      state.summary = summarizeCoupons(cached.coupons)
      state.at = Number(cached.at) || Date.now()
      state.configured = true
      state.source = String(cached.source ?? '')
    }
  } catch {
    // 没有缓存也无所谓
  }

  function errorText(error) {
    if (error instanceof CouponError) return error.zh
    if (error?.name === 'TimeoutError' || error?.name === 'AbortError') return '阿里云接口超时，稍后再试'
    return '连不上阿里云，检查网络后重试'
  }

  async function refresh() {
    if (state.busy) return
    state.busy = true
    try {
      const credentials = await resolveCredentials()
      state.configured = credentials.configured
      state.akMask = credentials.configured ? maskAccessKeyId(credentials.akId) : ''
      if (!credentials.configured) {
        state.hint =
          credentials.fileError ||
          '未配置 AccessKey：把只读 RAM AccessKey 写进 ~/.dsh/aliyun-coupon.json'
        state.error = null
        return
      }
      if (options.endpoint) credentials.endpoint = safeEndpoint(options.endpoint)
      const result = await queryCoupons(credentials, AbortSignal.timeout(REQUEST_TIMEOUT_MS))
      state.summary = summarizeCoupons(result.coupons)
      state.source = result.source
      state.hint = ''
      state.error = null
      state.at = Date.now()
      void persistCache(state)
    } catch (error) {
      // 失败保留上一次的数字，只记错误
      state.error = errorText(error)
      state.at = Date.now()
    } finally {
      state.busy = false
    }
  }

  async function persistCache(snapshot) {
    try {
      await mkdir(join(homedir(), '.dsh'), { recursive: true })
      await writeFile(
        CACHE_PATH,
        JSON.stringify({
          version: 1,
          at: snapshot.at,
          lastAttempt: snapshot.at,
          source: snapshot.source,
          coupons: snapshot.summary?.coupons ?? [],
        }),
        'utf8',
      )
    } catch {
      // 缓存写不了不影响主流程
    }
  }

  function payload() {
    const summary = state.summary
    const student = summary?.student ?? null
    return {
      ok: Boolean(summary) && !state.error,
      at: state.at,
      busy: state.busy,
      configured: state.configured,
      akMask: state.akMask,
      hint: state.hint,
      error: state.error,
      source: state.source,
      refreshMinutes: options.refreshMinutes,
      focus: summary
        ? {
            hasStudent: Boolean(student),
            label: student ? '学生券' : '可用券',
            nominal: summary.nominal,
            remaining: summary.remaining,
            used: summary.used,
            percent: summary.percent,
            count: summary.focusCount,
            expiry: Number.isFinite(summary.expiryMs) ? new Date(summary.expiryMs).toISOString() : '',
            daysLeft: summary.daysLeft,
            allExpired: summary.allExpired,
          }
        : null,
      coupons: (summary?.coupons ?? []).slice(0, 20).map(item => ({
        no: maskCouponNumber(item.no),
        typeName: item.typeName,
        status: item.status,
        nominal: item.nominal,
        remaining: item.remaining,
        expiry: item.expiry,
        daysLeft: item.daysLeft,
        usable: item.usable,
        expired: item.expired,
        isStudent: student ? item.no === student.no && item.expiry === student.expiry : false,
      })),
    }
  }

  const overview = async (request, response) => {
    const rejection = requestGuard(request, 'GET')
    if (rejection) {
      sendJson(response, rejection.status, { ok: false, error: rejection.error })
      return
    }
    if (!state.at) await refresh()
    sendJson(response, 200, payload())
  }

  const manualRefresh = async (request, response) => {
    const rejection = requestGuard(request, 'POST')
    if (rejection) {
      sendJson(response, rejection.status, { ok: false, error: rejection.error })
      return
    }
    request.resume()
    await refresh()
    sendJson(response, 200, payload())
  }

  const setup = async (request, response) => {
    const rejection = requestGuard(request, 'POST')
    if (rejection) {
      sendJson(response, rejection.status, { ok: false, error: rejection.error })
      return
    }
    let raw
    try {
      raw = await readBody(request, 4096)
    } catch {
      sendJson(response, 400, { ok: false, error: '请求过大' })
      return
    }
    let parsed
    try {
      parsed = JSON.parse(raw)
    } catch {
      sendJson(response, 400, { ok: false, error: '内容不是合法 JSON' })
      return
    }
    const credentials = normalizeSetup(parsed)
    if (!credentials) {
      sendJson(response, 400, { ok: false, error: 'AccessKey 格式不正确' })
      return
    }
    try {
      await saveCredentials(credentials)
    } catch {
      sendJson(response, 500, { ok: false, error: '保存失败，检查配置文件权限' })
      return
    }
    await refresh()
    sendJson(response, 200, payload())
  }

  ctx.effect(() =>
    ctx.webServer.register({ kind: 'exact', path: `${ROUTE_PREFIX}/overview`, handler: overview }),
  )
  ctx.effect(() =>
    ctx.webServer.register({ kind: 'exact', path: `${ROUTE_PREFIX}/setup`, handler: setup }),
  )
  ctx.effect(() =>
    ctx.webServer.register({ kind: 'exact', path: `${ROUTE_PREFIX}/refresh`, handler: manualRefresh }),
  )
  ctx.effect(() => {
    const kickoff = setTimeout(() => void refresh(), 3_000)
    const timer = setInterval(() => void refresh(), options.refreshMinutes * 60_000)
    return () => {
      clearTimeout(kickoff)
      clearInterval(timer)
    }
  })
}
