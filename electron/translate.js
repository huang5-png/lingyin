const axios = require('axios')
const logger = require('./logger')

// 谷歌翻译免费接口（旧 gtx 客户端）
const GOOGLE_URL = 'https://translate.googleapis.com/translate_a/single'
// 谷歌 clients5 + dict-chrome-ex（Chrome 内置翻译同款接口，抗风控能力更强）
const GOOGLE_C5_URL = 'https://clients5.google.com/translate_a/t'
// 微软翻译 token 接口（官方免费令牌，若接口恢复则优先使用）
const MS_AUTH_URL = 'https://edge.microsoft.com/translate/auth'
const MS_TRANSLATE_URL = 'https://api.cognitive.microsofttranslator.com/translate'
// 必应网页翻译（先取翻译页里的 IG/令牌，再调 ttranslatev3；cn.bing.com 国内可直连）
const BING_TRANSLATOR_PAGES = ['https://cn.bing.com/translator', 'https://www.bing.com/translator']
// 百度翻译接口（免费网页版）
const BAIDU_URL = 'https://fanyi.baidu.com/transapi'
// MyMemory 公共翻译接口（匿名免费，最后兜底）
const MYMEMORY_URL = 'https://api.mymemory.translated.net/get'

// 单块最大字符数
const CHUNK_MAX_CHARS = 1600
// 并发请求数
const CONCURRENCY = 4
// 免费引擎单次请求超时（毫秒）：失败时尽快切换到下一个引擎，避免长时间无响应
const FREE_TIMEOUT = 8000

const TRANSLATOR_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

const ENGINE_LABELS = {
  googleC5: '谷歌 clients5',
  googleGtx: '谷歌 translate.googleapis',
  bing: '必应网页翻译',
  msJwt: '微软免费令牌',
  baidu: '百度网页翻译',
  myMemory: 'MyMemory',
  ai: 'AI 翻译',
}

// 目标语言 -> 必应/微软语言代码
const BING_LANG = {
  'zh-CN': 'zh-Hans',
  'zh-Hans': 'zh-Hans',
  'zh-TW': 'zh-Hant',
  'zh-Hant': 'zh-Hant',
  zh: 'zh-Hans',
  ja: 'ja',
  en: 'en',
  ko: 'ko',
}

let msToken = null
let msTokenExpire = 0
let bingSession = null
let bingSessionPromise = null

let getProxyConfig = null

// 取消翻译的控制器映射（仅 AI 引擎支持中断）
const abortControllers = new Map()

function setProxyHelper(getProxy) {
  getProxyConfig = getProxy
}

async function getAxiosConfig(timeout = 20000) {
  const config = {
    timeout,
    headers: {
      'User-Agent': TRANSLATOR_UA,
    },
  }
  if (getProxyConfig) {
    try {
      const proxy = await getProxyConfig()
      if (proxy && proxy.protocol !== 'socks5') {
        config.proxy = {
          host: proxy.host,
          port: proxy.port,
          protocol: proxy.protocol,
        }
      }
    } catch (_) {}
  }
  return config
}

// 取消指定翻译任务
function cancelTranslation(cancelId) {
  let cancelled = false
  // 支持前缀匹配：取消所有以该 cancelId 开头的请求
  for (const [id, controller] of abortControllers.entries()) {
    if (id === cancelId || id.startsWith(cancelId + '_')) {
      controller.abort()
      abortControllers.delete(id)
      cancelled = true
    }
  }
  return cancelled
}

// 创建取消令牌
function createAbortSignal(cancelId) {
  if (!cancelId) return null
  const controller = new AbortController()
  abortControllers.set(cancelId, controller)
  return controller.signal
}

// 清理取消令牌
function clearAbortSignal(cancelId) {
  if (cancelId && abortControllers.has(cancelId)) {
    abortControllers.delete(cancelId)
  }
}

// 把响应体解析为 JSON（遇到 text/html 风控页时直接识别失败）
function parseMaybeJson(data) {
  if (typeof data !== 'string') return data
  const s = data.trim()
  if (!s) throw new Error('响应为空')
  try {
    return JSON.parse(s)
  } catch (_) {
    throw new Error('响应不是有效 JSON: ' + s.slice(0, 100).replace(/\s+/g, ' '))
  }
}

// 多行译文必须与原文行数严格一致，否则返回 null 交给调用方逐条重试
function splitTranslatedLines(texts, joined) {
  if (typeof joined !== 'string') return null
  const lines = joined.replace(/\r\n/g, '\n').split('\n')
  if (lines.length !== texts.length) return null
  return lines.map((line, i) => (line && line.trim() ? line : texts[i]))
}

function decodeEntities(text) {
  return String(text)
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
}

async function postForm(url, formObj, { timeout = FREE_TIMEOUT, headers = {} } = {}) {
  const config = await getAxiosConfig(timeout)
  config.headers['Content-Type'] = 'application/x-www-form-urlencoded'
  Object.assign(config.headers, headers)
  const body = formObj instanceof URLSearchParams ? formObj.toString() : new URLSearchParams(formObj).toString()
  return await axios.post(url, body, config)
}

// ==================== 谷歌 translate.googleapis (gtx) ====================

async function googleGtxSingle(text, targetLang) {
  const body = new URLSearchParams()
  body.append('client', 'gtx')
  body.append('sl', 'auto')
  body.append('tl', targetLang)
  body.append('dt', 't')
  body.append('q', text)
  const resp = await postForm(GOOGLE_URL, body)
  const data = parseMaybeJson(resp.data)
  if (!Array.isArray(data) || !Array.isArray(data[0])) throw new Error('谷歌翻译响应格式异常')
  const translated = data[0]
    .map((seg) => (Array.isArray(seg) && typeof seg[0] === 'string' ? seg[0] : ''))
    .join('')
  if (!translated.trim()) throw new Error('谷歌翻译返回空译文')
  return translated
}

async function googleGtxChunk(texts, targetLang) {
  if (texts.length === 1) return [await googleGtxSingle(texts[0], targetLang)]
  const resp = await postForm(GOOGLE_URL, {
    client: 'gtx',
    sl: 'auto',
    tl: targetLang,
    dt: 't',
    q: texts.join('\n'),
  })
  const data = parseMaybeJson(resp.data)
  if (!Array.isArray(data) || !Array.isArray(data[0])) throw new Error('谷歌翻译响应格式异常')
  const joined = data[0]
    .map((seg) => (Array.isArray(seg) && typeof seg[0] === 'string' ? seg[0] : ''))
    .join('')
  const lines = splitTranslatedLines(texts, joined)
  if (lines) return lines
  // 行数不一致：可能谷歌合并/拆分了句子，逐条翻译回退
  const out = []
  for (const text of texts) out.push(await googleGtxSingle(text, targetLang))
  return out
}

// ==================== 谷歌 clients5 dict-chrome-ex ====================

async function googleC5Single(text, targetLang) {
  const url = `${GOOGLE_C5_URL}?client=dict-chrome-ex&sl=auto&tl=${encodeURIComponent(targetLang)}`
  const resp = await postForm(url, { q: text })
  const data = parseMaybeJson(resp.data)
  if (!Array.isArray(data) || data.length === 0) throw new Error('谷歌 clients5 响应格式异常')
  // 形如 [["译文","ja"]]，多行时可能是 [["译1\n译2","ja"]] 或 [["译1","ja"],["译2","ja"]]
  const parts = data
    .filter((seg) => Array.isArray(seg) && typeof seg[0] === 'string')
    .map((seg) => seg[0])
  const out = parts.length === 1 ? parts[0] : parts.join('\n')
  if (!out || !out.trim()) throw new Error('谷歌 clients5 返回空译文')
  return out
}

async function googleC5Chunk(texts, targetLang) {
  if (texts.length === 1) return [await googleC5Single(texts[0], targetLang)]
  const url = `${GOOGLE_C5_URL}?client=dict-chrome-ex&sl=auto&tl=${encodeURIComponent(targetLang)}`
  const resp = await postForm(url, { q: texts.join('\n') })
  const data = parseMaybeJson(resp.data)
  if (!Array.isArray(data) || data.length === 0) throw new Error('谷歌 clients5 响应格式异常')
  const parts = data
    .filter((seg) => Array.isArray(seg) && typeof seg[0] === 'string')
    .map((seg) => seg[0])
  const lines = splitTranslatedLines(texts, parts.join('\n'))
  if (lines) return lines
  // 行数不一致：逐条翻译
  const out = []
  for (const text of texts) out.push(await googleC5Single(text, targetLang))
  return out
}

// ==================== 必应网页翻译（cn.bing.com / www.bing.com） ====================

async function requestBingSession() {
  let lastError = null
  for (const pageUrl of BING_TRANSLATOR_PAGES) {
    try {
      const config = await getAxiosConfig(10000)
      config.headers['Accept'] = 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
      config.headers['Accept-Language'] = 'zh-CN,zh;q=0.9,en;q=0.8'
      const resp = await axios.get(pageUrl, config)
      const html = typeof resp.data === 'string' ? resp.data : ''
      if (!html) throw new Error('翻译页返回空内容')
      const helper = html.match(/params_AbusePreventionHelper\s*=\s*\[\s*(\d+)\s*,\s*"([^"]+)"\s*,\s*(\d+)\s*\]/)
      const igMatch = html.match(/\bIG:"([0-9A-Fa-f]+)"/)
      if (!helper || !igMatch) throw new Error('翻译页未包含令牌')
      const iidMatch = html.match(/\bIID:"([^"]+)"/) || html.match(/data-iid="([^"]+)"/)
      const ttl = Number(helper[3]) || 3600000
      const host = pageUrl.startsWith('https://cn.') ? 'https://cn.bing.com' : 'https://www.bing.com'
      const session = {
        key: helper[1],
        token: helper[2],
        ig: igMatch[1],
        iid: iidMatch ? iidMatch[1] : 'translator.5023.1',
        host,
        expiresAt: Date.now() + Math.max(60000, ttl * 0.8),
      }
      logger.info(`[翻译:bing] 已获取网页翻译令牌 (${host})`)
      return session
    } catch (e) {
      lastError = e
      logger.warn(`[翻译:bing] 获取令牌失败 (${pageUrl}):`, e?.message || e)
    }
  }
  throw lastError || new Error('无法获取必应翻译令牌')
}

async function fetchBingSession(force = false) {
  if (!force && bingSession && Date.now() < bingSession.expiresAt) return bingSession
  if (bingSessionPromise) {
    try {
      const pending = await bingSessionPromise
      if (!force && pending && Date.now() < pending.expiresAt) return pending
    } catch (_) {}
  }
  const p = requestBingSession().then(
    (session) => {
      bingSession = session
      if (bingSessionPromise === p) bingSessionPromise = null
      return session
    },
    (err) => {
      if (bingSessionPromise === p) bingSessionPromise = null
      throw err
    },
  )
  bingSessionPromise = p
  return p
}

async function bingPostOnce(text, targetLang, session) {
  const to = BING_LANG[targetLang] || targetLang || 'zh-Hans'
  const body = new URLSearchParams()
  body.append('fromLang', 'auto-detect')
  body.append('to', to)
  body.append('text', text)
  body.append('tryFetchingGenderDebiasedTranslations', 'true')
  body.append('key', session.key)
  body.append('token', session.token)
  const url = `${session.host}/ttranslatev3?isVertical=1&&IG=${session.ig}&IID=${encodeURIComponent(session.iid)}`
  const resp = await postForm(url, body, {
    headers: {
      'Referer': `${session.host}/translator`,
      'Origin': session.host,
    },
  })
  const data = parseMaybeJson(resp.data)
  if (
    Array.isArray(data) &&
    data[0] &&
    Array.isArray(data[0].translations) &&
    data[0].translations[0] &&
    typeof data[0].translations[0].text === 'string'
  ) {
    return data[0].translations[0].text
  }
  const code = data && typeof data === 'object' && !Array.isArray(data) ? data.statusCode : undefined
  const err = new Error(`必应翻译返回异常${code ? ` (${code})` : ''}: ${String(JSON.stringify(data)).slice(0, 120)}`)
  // 令牌过期/参数失效：清空会话，调用方刷新令牌后重试一次
  if (code === 400 || code === 401 || code === 403) {
    err.refreshBingSession = true
    bingSession = null
  }
  throw err
}

async function bingTranslate(text, targetLang) {
  const session = await fetchBingSession(false)
  try {
    return await bingPostOnce(text, targetLang, session)
  } catch (e) {
    if (!e.refreshBingSession) throw e
    const fresh = await fetchBingSession(true)
    return await bingPostOnce(text, targetLang, fresh)
  }
}

async function bingChunk(texts, targetLang) {
  if (texts.length === 1) return [await bingTranslate(texts[0], targetLang)]
  const joined = await bingTranslate(texts.join('\n'), targetLang)
  const lines = splitTranslatedLines(texts, joined)
  if (lines) return lines
  // 行数不一致：逐条翻译
  const out = []
  for (const text of texts) out.push(await bingTranslate(text, targetLang))
  return out
}

// ==================== 微软翻译免费令牌（保留，接口恢复时可用） ====================

async function getMsToken(force = false) {
  const now = Date.now()
  if (!force && msToken && now < msTokenExpire) return msToken

  const config = await getAxiosConfig(FREE_TIMEOUT)
  const resp = await axios.get(MS_AUTH_URL, config)
  const token = typeof resp.data === 'string' ? resp.data.trim() : ''
  if (!token || token.length < 20 || token.includes('<')) {
    throw new Error(`微软翻译鉴权接口不可用 (HTTP ${resp.status})`)
  }
  msToken = token
  msTokenExpire = now + 8 * 60 * 1000
  return msToken
}

async function msJwtChunk(texts, targetLang = 'zh-Hans') {
  const token = await getMsToken()
  const config = await getAxiosConfig(FREE_TIMEOUT)
  config.headers['Authorization'] = `Bearer ${token}`
  config.headers['Content-Type'] = 'application/json'
  const to = BING_LANG[targetLang] || 'zh-Hans'
  const url = `${MS_TRANSLATE_URL}?api-version=3.0&to=${encodeURIComponent(to)}`
  const body = JSON.stringify(texts.map((text) => ({ Text: text })))
  let resp
  try {
    resp = await axios.post(url, body, config)
  } catch (e) {
    if (e?.response?.status === 401) { msToken = null; msTokenExpire = 0 }
    throw e
  }
  const data = parseMaybeJson(resp.data)
  if (!Array.isArray(data)) throw new Error('微软翻译响应格式异常')
  return texts.map((text, i) => {
    const item = data[i]
    const translated = item && Array.isArray(item.translations) && item.translations[0] && item.translations[0].text
    return typeof translated === 'string' && translated.trim() ? translated : text
  })
}

// ==================== 百度翻译（保留，接口恢复时可用） ====================

function baiduTargetLang(targetLang = 'zh') {
  const lower = String(targetLang || 'zh').toLowerCase()
  if (lower.startsWith('zh-cn') || lower === 'zh' || lower === 'zh-hans') return 'zh'
  if (lower.startsWith('zh-tw') || lower.startsWith('zh-hk') || lower === 'zh-hant') return 'cht'
  return targetLang || 'zh'
}

async function baiduSingle(text, to) {
  const config = await getAxiosConfig(FREE_TIMEOUT)
  config.headers['Content-Type'] = 'application/x-www-form-urlencoded'
  const body = new URLSearchParams({ from: 'auto', to, query: text }).toString()
  const resp = await axios.post(BAIDU_URL, body, config)
  const data = parseMaybeJson(resp.data)
  if (!data || !Array.isArray(data.data) || data.data.length === 0) {
    const reason = data && (data.errmsg || data.error) ? (data.errmsg || data.error) : '无译文'
    throw new Error('百度翻译拒绝请求: ' + reason)
  }
  const out = data.data.map((item) => (item && item.dst) || '').join('')
  if (!out.trim()) throw new Error('百度翻译返回空译文')
  return out
}

async function baiduChunk(texts, targetLang) {
  const to = baiduTargetLang(targetLang)
  if (texts.length === 1) return [await baiduSingle(texts[0], to)]
  const config = await getAxiosConfig(FREE_TIMEOUT)
  config.headers['Content-Type'] = 'application/x-www-form-urlencoded'
  const body = new URLSearchParams({ from: 'auto', to, query: texts.join('\n') }).toString()
  const resp = await axios.post(BAIDU_URL, body, config)
  const data = parseMaybeJson(resp.data)
  if (!data || !Array.isArray(data.data) || data.data.length === 0) {
    const reason = data && (data.errmsg || data.error) ? (data.errmsg || data.error) : '无译文'
    throw new Error('百度翻译拒绝请求: ' + reason)
  }
  const joined = data.data.map((item) => (item && item.dst) || '').join('')
  const lines = splitTranslatedLines(texts, joined)
  if (lines) return lines
  const out = []
  for (const text of texts) out.push(await baiduSingle(text, to))
  return out
}

// ==================== MyMemory 公共接口（最后兜底） ====================

function guessSourceLang(text) {
  if (/[\u3040-\u30ff]/.test(text)) return 'ja'
  if (/[\uac00-\ud7af]/.test(text)) return 'ko'
  if (/[\u4e00-\u9fff]/.test(text)) return 'zh-CN'
  return 'en'
}

function myMemoryTargetLang(targetLang = 'zh-CN') {
  const lower = String(targetLang || 'zh-CN').toLowerCase()
  if (lower.startsWith('zh-tw') || lower.startsWith('zh-hk')) return 'zh-TW'
  if (lower.startsWith('zh')) return 'zh-CN'
  return targetLang || 'zh-CN'
}

async function myMemoryRequest(text, langpair) {
  const url = `${MYMEMORY_URL}?q=${encodeURIComponent(text)}&langpair=${encodeURIComponent(langpair)}`
  const config = await getAxiosConfig(10000)
  config.headers['Accept'] = 'application/json'
  const resp = await axios.get(url, config)
  const data = parseMaybeJson(resp.data)
  if (!data || !data.responseData || typeof data.responseData.translatedText !== 'string') {
    throw new Error('MyMemory 响应格式异常')
  }
  if (data.quotaFinished) throw new Error('MyMemory 今日免费额度已用完')
  if (data.responseStatus && Number(data.responseStatus) !== 200) {
    throw new Error('MyMemory 返回错误: ' + (data.responseDetails || data.responseStatus))
  }
  const out = decodeEntities(data.responseData.translatedText)
  if (!out.trim() || /MYMEMORY WARNING/i.test(out)) throw new Error('MyMemory 返回空译文或额度受限')
  return out
}

async function myMemoryChunk(texts, targetLang) {
  const total = texts.reduce((n, t) => n + t.length, 0)
  // 匿名公共接口有每日额度限制：只在小批量兜底时使用
  if (texts.length > 20 || total > 2000) throw new Error('文本量超过 MyMemory 匿名额度，跳过')
  const joined = texts.join('\n')
  const src = guessSourceLang(joined)
  const dst = myMemoryTargetLang(targetLang)
  if (src === dst) throw new Error('源语言已是目标语言，跳过')
  const langpair = `${src}|${dst}`
  if (texts.length === 1) return [await myMemoryRequest(texts[0], langpair)]
  const translated = await myMemoryRequest(joined, langpair)
  const lines = splitTranslatedLines(texts, translated)
  if (lines) return lines
  if (texts.length > 8) throw new Error('MyMemory 返回行数不一致')
  // 混合语言时整块检测可能不准：逐条检测源语言再请求
  const out = []
  for (const text of texts) {
    const oneSrc = guessSourceLang(text)
    if (oneSrc === dst) { out.push(text); continue }
    out.push(await myMemoryRequest(text, `${oneSrc}|${dst}`))
  }
  return out
}

// ==================== AI 翻译（OpenAI 兼容 API） ====================

async function aiTranslate(text, targetLang = 'zh-CN', aiConfig) {
  if (!aiConfig || !aiConfig.apiKey || !aiConfig.baseUrl) {
    throw new Error('AI 翻译配置不完整')
  }

  const baseConfig = await getAxiosConfig(60000)
  const config = {
    timeout: 60000,
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${aiConfig.apiKey}`,
    },
  }
  // 只有明确开启时才使用代理
  if (aiConfig.useProxy && baseConfig.proxy) {
    config.proxy = baseConfig.proxy
  }

  const baseUrl = String(aiConfig.baseUrl).trim().replace(/[/,]+$/, '')
  // 智能检测：如果用户填的 URL 已经包含 /chat/completions，就不重复拼接
  const url = /\/chat\/completions\/?$/.test(baseUrl)
    ? baseUrl
    : `${baseUrl}/chat/completions`

  const targetLangName = targetLang === 'zh-CN' || targetLang === 'zh-Hans' ? '简体中文' :
                        targetLang === 'zh' ? '中文' :
                        targetLang === 'ja' ? '日语' :
                        targetLang === 'en' ? '英语' : targetLang

  const systemPrompt = `翻译为${targetLangName}。只输出译文，不加解释。`

  const body = {
    model: aiConfig.model || 'gpt-3.5-turbo',
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: text },
    ],
    temperature: 0.2,
  }

  try {
    const resp = await axios.post(url, body, config)
    if (resp.data && resp.data.choices && resp.data.choices[0] && resp.data.choices[0].message) {
      return resp.data.choices[0].message.content.trim()
    }
    return text
  } catch (e) {
    if (e.code === 'ERR_CANCELED') {
      const err = new Error('cancelled')
      err.name = 'CancelError'
      throw err
    }
    let errorMsg = e.message
    if (e.response) {
      const data = e.response.data
      if (data?.error?.message) {
        errorMsg = data.error.message
      } else if (typeof data === 'string') {
        errorMsg = data
      }
    }
    logger.error('[翻译:ai] 失败:', errorMsg)
    const err = new Error(errorMsg)
    err.name = 'TranslateError'
    err.status = e.response?.status
    throw err
  }
}

// AI 批量翻译
async function aiTranslateBatch(texts, targetLang = 'zh-CN', aiConfig, cancelId) {
  if (texts.length === 0) return []

  const validTexts = texts.filter(t => t && t.trim())
  if (validTexts.length === 0) return texts

  const baseConfig = await getAxiosConfig(120000)
  const config = {
    timeout: 120000,
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${aiConfig.apiKey}`,
    },
  }
  // 只有明确开启时才使用代理
  if (aiConfig.useProxy && baseConfig.proxy) {
    config.proxy = baseConfig.proxy
  }

  if (cancelId) {
    const signal = createAbortSignal(cancelId)
    if (signal) {
      config.signal = signal
    }
  }

  try {
    const baseUrl = String(aiConfig.baseUrl).trim().replace(/[/,]+$/, '')
    const url = /\/chat\/completions\/?$/.test(baseUrl)
      ? baseUrl
      : `${baseUrl}/chat/completions`

    logger.info(`[翻译:ai] 请求地址: ${url}, 模型: ${aiConfig.model}, 文本数: ${validTexts.length}`)
    logger.info(`[翻译:ai] 代理配置: ${config.proxy ? `${config.proxy.protocol}://${config.proxy.host}:${config.proxy.port}` : '无'}`)

    const targetLangName = targetLang === 'zh-CN' || targetLang === 'zh-Hans' ? '简体中文' :
                          targetLang === 'zh' ? '中文' :
                          targetLang === 'ja' ? '日语' :
                          targetLang === 'en' ? '英语' : targetLang

    const numberedText = validTexts.map((text, i) => `${i + 1}. ${text}`).join('\n')

    const systemPrompt = `翻译为${targetLangName}。保留行号格式：数字+点+空格+译文。只输出译文，不加解释。`

    const body = {
      model: aiConfig.model || 'gpt-3.5-turbo',
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: numberedText },
      ],
      temperature: 0.2,
    }

    logger.info(`[翻译:ai] 请求体大小: ${JSON.stringify(body).length} bytes`)

    const resp = await axios.post(url, body, config)

    if (resp.data && resp.data.choices && resp.data.choices[0] && resp.data.choices[0].message) {
      const translatedText = resp.data.choices[0].message.content.trim()
      const lines = translatedText.split('\n').map(l => l.trim()).filter(l => l)

      const results = [...texts]
      const translatedMap = new Map()

      for (const line of lines) {
        const match = line.match(/^(\d+)[.、\s]+(.+)$/)
        if (match) {
          const idx = parseInt(match[1], 10) - 1
          const translated = match[2].trim()
          if (idx >= 0 && idx < validTexts.length && translated) {
            translatedMap.set(validTexts[idx], translated)
          }
        }
      }

      let validIdx = 0
      for (let i = 0; i < texts.length; i++) {
        if (!texts[i] || !texts[i].trim()) continue

        if (translatedMap.has(texts[i])) {
          results[i] = translatedMap.get(texts[i])
        } else if (validIdx < lines.length) {
          const line = lines[validIdx].replace(/^\d+[.、\s]+/, '').trim()
          if (line) {
            results[i] = line
          }
          validIdx++
        }
      }

      clearAbortSignal(cancelId)
      return results
    }

    clearAbortSignal(cancelId)
    return texts
  } catch (e) {
    clearAbortSignal(cancelId)
    if (e.code === 'ERR_CANCELED' || e.name === 'CancelError') {
      const err = new Error('cancelled')
      err.name = 'CancelError'
      throw err
    }
    let errorMsg = e.message
    if (e.response) {
      const status = e.response.status
      const data = e.response.data
      logger.error(`[翻译:ai] 错误响应 ${status}:`, JSON.stringify(data))
      if (data?.error?.message) {
        errorMsg = data.error.message
      } else if (typeof data === 'string') {
        errorMsg = data
      }
    }
    logger.error('[翻译:ai] 批量翻译失败:', errorMsg)
    const err = new Error(errorMsg)
    err.name = 'TranslateError'
    err.status = e.response?.status
    throw err
  }
}

// ==================== 引擎调度：分块 + 并发 + 失败回退 ====================

const CHUNK_ENGINES = {
  googleC5: googleC5Chunk,
  googleGtx: googleGtxChunk,
  bing: bingChunk,
  msJwt: msJwtChunk,
  baidu: baiduChunk,
  myMemory: myMemoryChunk,
}

// 每个引擎的尝试顺序：首选引擎 → 其它可用引擎 → MyMemory 最后兜底
function engineOrderFor(engine) {
  switch (engine) {
    case 'microsoft':
      return ['bing', 'msJwt', 'googleC5', 'googleGtx', 'myMemory']
    case 'baidu':
      return ['baidu', 'bing', 'googleC5', 'googleGtx', 'myMemory']
    case 'google':
    default:
      // clients5 失败/超时后优先换用必应（不同提供商、国内可直连），gtx 作为再下一层
      return ['googleC5', 'bing', 'googleGtx', 'myMemory']
  }
}

function chunkTextList(texts, maxChars) {
  const chunks = []
  let current = []
  let len = 0
  for (const text of texts) {
    const L = text.length
    if (L >= maxChars) {
      if (current.length > 0) { chunks.push(current); current = []; len = 0 }
      chunks.push([text])
      continue
    }
    if (len + L + 1 > maxChars && current.length > 0) {
      chunks.push(current); current = []; len = 0
    }
    current.push(text)
    len += L + 1
  }
  if (current.length > 0) chunks.push(current)
  return chunks
}

// 引擎健康状态：某个引擎出现网络/超时/风控/额度等传输层失败后，冷却一段时间内直接跳过，
// 避免每一个分块都重新等待一次失败超时。内容级问题（译文与原文相同、行数不一致）不触发冷却。
const ENGINE_COOLDOWN_MS = 3 * 60 * 1000
// 前一个引擎超过该宽限期仍未返回时，并行启动下一个引擎（hedged request），谁先给出有效译文用谁
const HEDGE_DELAY_MS = 3500
const engineHealth = new Map() // name -> { downUntil, lastError }

function isEngineDown(name) {
  const h = engineHealth.get(name)
  return !!(h && h.downUntil > Date.now())
}
function markEngineDown(name, err) {
  engineHealth.set(name, {
    downUntil: Date.now() + ENGINE_COOLDOWN_MS,
    lastError: String(err?.message || err).slice(0, 200),
  })
}
function markEngineUp(name) {
  if (engineHealth.has(name)) engineHealth.delete(name)
}

async function translateChunkWithFallback(texts, targetLang, preferredOrder) {
  let order = preferredOrder.filter((name) => !isEngineDown(name))
  if (order.length === 0) order = preferredOrder.slice()
  const primaryEngine = preferredOrder[0]

  return new Promise((resolve) => {
    let settled = false
    let identicalResult = null
    let pending = 0
    let started = 0
    let exhausted = 0
    const timers = []
    const finish = (result) => {
      if (settled) return
      settled = true
      timers.forEach(clearTimeout)
      resolve(result)
    }
    const maybeFinish = () => {
      if (settled) return
      if (pending === 0 && started >= order.length && exhausted >= started) {
        finish(identicalResult || texts)
      }
    }
    const launch = () => {
      if (settled || started >= order.length) return
      const name = order[started++]
      const fn = CHUNK_ENGINES[name]
      if (!fn) { exhausted++; queueMicrotask(launch); maybeFinish(); return }
      pending++
      Promise.resolve()
        .then(() => fn(texts, targetLang))
        .then((out) => {
          pending--
          const valid = Array.isArray(out) && out.length === texts.length &&
            out.every((t) => typeof t === 'string' && t.trim().length > 0)
          if (valid && out.some((t, i) => t !== texts[i])) {
            markEngineUp(name)
            if (settled) return
            if (name !== primaryEngine) {
              logger.info(`[翻译] 已回退到 ${ENGINE_LABELS[name] || name} 并翻译成功（${texts.length} 条）`)
            }
            finish(out)
            return
          }
          if (settled) return
          if (valid) {
            // 返回与原文完全一致：可能源文本已是目标语言，也可能被引擎拒绝；继续尝试下一个
            if (!identicalResult) identicalResult = out
            logger.warn(`[翻译:${name}] 返回与原文相同，尝试下一个引擎`)
          } else {
            logger.warn(`[翻译:${name}] 返回结果无效（行数或内容不匹配），尝试下一个引擎`)
          }
          exhausted++
          launch()
          maybeFinish()
        }, (err) => {
          pending--
          // 即使本次已由其它引擎胜出，也记录故障以冷却该引擎，后续分块不再重复等待
          markEngineDown(name, err)
          logger.warn(`[翻译:${name}] 失败: ${err?.message || err}`)
          if (settled) return
          exhausted++
          launch()
          maybeFinish()
        })
      // 给当前引擎一个宽限期；超过宽限期仍未返回则并行启动下一个引擎
      if (started < order.length) {
        timers.push(setTimeout(() => { if (!settled && pending > 0) launch() }, HEDGE_DELAY_MS))
      }
    }
    launch()
  })
}

// 翻译单条文本
async function translateText(text, targetLang = 'zh-CN', engine = 'google', extraOptions = {}) {
  if (!text || !text.trim()) return text

  if (engine === 'ai') {
    const aiConfig = extraOptions.aiConfig || {}
    try {
      return await aiTranslate(text, targetLang, aiConfig)
    } catch (e) {
      if (e.message === 'cancelled' || e.name === 'CancelError') throw e
      logger.error('[翻译:ai] 失败:', e.message)
      throw e
    }
  }

  const lang = targetLang || 'zh-CN'
  const order = engineOrderFor(engine)
  try {
    const [out] = await translateChunkWithFallback([text], lang, order)
    const result = typeof out === 'string' && out.trim() ? out : text
    if (result === text) logger.warn(`[翻译] 引擎=${engine} 单条翻译未产生译文，原文: ${String(text).slice(0, 60)}`)
    return result
  } catch (e) {
    logger.error('[翻译] 单条翻译失败:', e?.message || e)
    return text
  }
}

// 批量翻译：去重 → 按字符数分块 → 并发 → 每块独立回退到可用引擎
async function translateBatch(texts, targetLang = 'zh-CN', engine = 'google', extraOptions = {}) {
  if (!Array.isArray(texts) || texts.length === 0) return texts

  if (engine === 'ai') {
    const aiConfig = extraOptions.aiConfig || {}
    return await aiTranslateBatch(texts, targetLang, aiConfig, extraOptions.cancelId)
  }

  const lang = targetLang || 'zh-CN'
  const order = engineOrderFor(engine)
  const validTexts = texts.filter((t) => t && t.trim())
  if (validTexts.length === 0) return texts

  // 去重，减少重复请求
  const uniqueTexts = [...new Set(validTexts)]
  const chunks = chunkTextList(uniqueTexts, CHUNK_MAX_CHARS)
  const ranges = []
  let offset = 0
  for (const chunk of chunks) {
    ranges.push({ chunk, start: offset })
    offset += chunk.length
  }
  const translatedUnique = new Array(uniqueTexts.length).fill(null)

  let cursor = 0
  const workerCount = Math.min(CONCURRENCY, ranges.length)
  const workers = Array.from({ length: workerCount }, async () => {
    while (true) {
      const index = cursor++
      if (index >= ranges.length) return
      const { chunk, start } = ranges[index]
      const out = await translateChunkWithFallback(chunk, lang, order)
      for (let j = 0; j < chunk.length; j++) {
        translatedUnique[start + j] = (typeof out[j] === 'string' && out[j].trim()) ? out[j] : chunk[j]
      }
    }
  })
  await Promise.all(workers)

  const translateMap = new Map()
  uniqueTexts.forEach((text, i) => translateMap.set(text, translatedUnique[i] || text))

  const changed = uniqueTexts.filter((t, i) => translatedUnique[i] && translatedUnique[i] !== t).length
  logger.info(`[翻译] 批量完成: 引擎=${engine} 文本=${texts.length} 去重后=${uniqueTexts.length} 分块=${chunks.length} 成功=${changed}`)

  return texts.map((text) => (text && text.trim() ? (translateMap.get(text) || text) : text))
}

module.exports = {
  setProxyHelper,
  translateText,
  translateBatch,
  cancelTranslation,
}
