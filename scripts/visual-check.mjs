#!/usr/bin/env node
/**
 * 可视化自检：用无头 Chrome 走一遍完整流程，把关键画面各截一张图存到 .data/shots/。
 * 顺手验证三件事：界面没有报错；谜题确实能用经典的三问解法破解；没有 WebGL 时平面模式照常可用。
 *
 *   npm run dev            # 先启动开发服务器（脚本依赖只在开发构建里存在的调试桥）
 *   npm run visual-check   # 默认账号 visual-check / visual-check-password，不存在则自动注册
 *                          # 主流程按中文界面走，末尾另截一组英文界面
 *
 *   npm run visual-check -- --user root --password …           换一个账号（管理员会多截后台页）
 *   npm run visual-check -- --base-url http://127.0.0.1:3000   指向别的实例
 *   npm run visual-check -- --chrome /path/to/chrome           浏览器不在常见位置时
 */
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import puppeteer from 'puppeteer-core'

const { user, password, baseUrl, chromePath } = readArgs()

const BASE_URL = (baseUrl ?? 'http://127.0.0.1:5173').replace(/\/$/, '')
const USERNAME = user ?? 'visual-check'
const PASSWORD = password ?? 'visual-check-password'
const OUT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..', '.data', 'shots')
/**
 * 无头 Chrome 多半只有软件渲染，帧率很低：界面过渡按真实时间走，但镜头的阻尼过渡要一帧一帧地逼近。
 * 所以等界面稳定很快，等镜头落定则要二三十秒。
 */
const UI_SETTLE_MS = Number(process.env.UI_SETTLE_MS ?? 2000)
const CAMERA_SETTLE_MS = Number(process.env.CAMERA_SETTLE_MS ?? 24000)

const CHROME_CANDIDATES = [
  chromePath,
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
]

const GODS = ['A', 'B', 'C']
const ROLES = ['True', 'False', 'Random']
/** 引理问法：不管 Ja 是什么意思、被问的神说不说谎，回答只取决于那句话的真假。 */
const ASK = (statement) => `如果我问你「${statement}」，你会回答 Ja 吗？`

const problems = []
const shots = []

main().catch((error) => {
  report()
  console.error(`\n可视化自检中断：${error.message}`)
  process.exit(1)
})

async function main() {
  const chrome = CHROME_CANDIDATES.find((candidate) => candidate && existsSync(candidate))
  if (!chrome) {
    throw new Error('找不到 Chrome / Chromium，请用 CHROME_PATH 指定可执行文件')
  }
  rmSync(OUT_DIR, { recursive: true, force: true })
  mkdirSync(OUT_DIR, { recursive: true })

  const browser = await launch(chrome, [
    // 无头环境里通常没有显卡：改用软件渲染，但照样把后期特效跑起来
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
  ])
  try {
    await desktopPass(browser)
  } finally {
    await browser.close()
  }

  const software = await launch(chrome, ['--disable-webgl', '--disable-webgl2'])
  try {
    await flatPass(software)
  } finally {
    await software.close()
  }

  report()
  if (problems.length > 0) {
    process.exitCode = 1
  }
}

function report() {
  console.log(`\n已输出 ${shots.length} 张截图到 ${OUT_DIR}`)
  if (problems.length === 0) {
    console.log('未发现界面报错。')
    return
  }
  console.error(`发现 ${problems.length} 个问题：`)
  for (const problem of problems) {
    console.error(`  - ${problem}`)
  }
}

/** 读取 `--user root --password …` 这类成对的参数。 */
function readArgs() {
  const argv = process.argv.slice(2)
  const take = (name) => {
    const index = argv.indexOf(name)
    return index === -1 ? undefined : argv.splice(index, 2)[1]
  }
  return {
    user: take('--user'),
    password: take('--password'),
    baseUrl: take('--base-url'),
    chromePath: take('--chrome'),
  }
}

function launch(chrome, args) {
  return puppeteer.launch({
    executablePath: chrome,
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', ...args],
  })
}

// ─── 桌面端：完整走一局 ──────────────────────────────────────────────────────

async function desktopPass(browser) {
  const page = await openPage(browser, 1440, 900, null, 'zh')
  try {
    await snap(page, '01-login', 1500)
    await signIn(page)
    const user = await waitFor(page, () => window.__threegods.auth.getState().user)
    if (user.mustChangePassword) {
      throw new Error('该账号首次登录需要先改密：请在浏览器里改完再跑')
    }
    await waitFor(page, () => window.__threegods.game.getState().phase === 'lobby')
    const token = await tokenOf(page)

    await snap(page, '02-rules', 1200)
    await dismissRules(page)
    await snap(page, '03-lobby', CAMERA_SETTLE_MS)

    await page.evaluate(() => {
      void window.__threegods.game.getState().start(3)
    })
    await snap(page, '04-intro', 1100)
    await waitFor(page, () => window.__threegods.game.getState().phase === 'deliberate')
    await snap(page, '05-deliberate', CAMERA_SETTLE_MS)

    // 第一问走完整的人工操作：走近神 B、敲入问题、发送
    await page.evaluate(() => {
      void window.__threegods.game.getState().focusGod('B')
    })
    const firstQuestion = 'A 是随机之神吗'
    await page.locator('input[maxlength="300"]').fill(ASK(firstQuestion))
    await snap(page, '06-compose', CAMERA_SETTLE_MS)
    await page.locator('form button[type="submit"]').click()
    await snap(page, '07-pondering', 900)

    // 即使 B 恰好是随机之神，这个结论依然成立：X 必定不是随机之神
    const first = await answerOf(page, 'B', firstQuestion)
    const x = first === 'ja' ? 'C' : 'A'

    await page.evaluate(() => {
      const word = document.querySelector('.answer-word')
      if (word) {
        word.style.animationPlayState = 'paused'
        word.style.opacity = '1'
        word.style.transform = 'translate(-50%, -50%)'
        word.style.filter = 'none'
      }
    })
    await snap(page, '08-answer', 0)
    await page.evaluate(() =>
      document.querySelector('.answer-word')?.style.removeProperty('animation-play-state'),
    )
    const second = await ask(page, x, 'B 是随机之神吗')
    const third = await ask(page, x, '你是谎言之神吗')
    const random = second === 'ja' ? 'B' : GODS.find((god) => god !== x && god !== 'B')
    const xRole = third === 'ja' ? 'False' : 'True'
    const rest = GODS.find((god) => god !== x && god !== random)
    const verdict = { [x]: xRole, [random]: 'Random', [rest]: xRole === 'True' ? 'False' : 'True' }

    await snap(page, '09-exhausted', CAMERA_SETTLE_MS)
    await page.evaluate(() => {
      void window.__threegods.game.getState().openVerdict()
    })
    for (const [god, role] of Object.entries(verdict)) {
      const index = GODS.indexOf(god) * ROLES.length + ROLES.indexOf(role)
      await (await page.$$('div[role="dialog"] button[aria-pressed]'))[index].click()
    }
    await snap(page, '10-verdict', UI_SETTLE_MS)
    await page.click('div[role="dialog"] .btn-primary')

    const game = await waitFor(
      page,
      () =>
        window.__threegods.game.getState().detail?.state === 'ready' &&
        window.__threegods.game.getState().detail.game,
    )
    if (game.status !== 'won') {
      throw new Error(`按经典解法走完三问却没有获胜（状态 ${game.status}），神谕可能出了差错`)
    }
    await snap(page, '11-reveal', CAMERA_SETTLE_MS)
    await (await page.$$('[role="tab"]'))[1].click()
    await snap(page, '12-transcript', 1500)

    await page.goto(`${BASE_URL}/history`)
    await waitFor(page, () => document.querySelectorAll('ol > li > button').length > 0)
    await snap(page, '13-history', UI_SETTLE_MS)
    await page.click('ol > li:first-child > button')
    await waitFor(page, () => !document.querySelector('.animate-spin'))
    await snap(page, '14-replay', CAMERA_SETTLE_MS)

    await page.goto(`${BASE_URL}/learn`)
    await snap(page, '15-learn', UI_SETTLE_MS)

    if (user.isAdmin) {
      await page.goto(`${BASE_URL}/admin`)
      await waitFor(page, () => document.querySelectorAll('table tbody tr').length > 0)
      await snap(page, '16-admin', UI_SETTLE_MS)
    }

    // 手机竖屏：构图与底部操作条都要能看
    const phone = await openPage(browser, 390, 800, token, 'zh')
    try {
      await waitFor(phone, () => window.__threegods.game.getState().phase === 'lobby')
      await snap(phone, '20-phone-lobby', CAMERA_SETTLE_MS)
      await phone.evaluate(() => {
        void window.__threegods.game.getState().start(3)
      })
      await waitFor(phone, () => window.__threegods.game.getState().phase === 'deliberate')
      await snap(phone, '21-phone-play', CAMERA_SETTLE_MS)
      await phone.evaluate(() => {
        void window.__threegods.game.getState().focusGod('A')
      })
      await snap(phone, '22-phone-compose', CAMERA_SETTLE_MS)
    } finally {
      await phone.close()
    }

    // 英文界面：确认另一套文案不会把排版撑坏
    const english = await openPage(browser, 1440, 900, token, 'en')
    try {
      await waitFor(english, () => window.__threegods.game.getState().phase === 'lobby')
      await snap(english, '30-english-lobby', UI_SETTLE_MS)
      await english.goto(`${BASE_URL}/learn`)
      await snap(english, '31-english-learn', UI_SETTLE_MS)
    } finally {
      await english.close()
    }
  } finally {
    await page.close()
  }
}

// ─── 没有 WebGL 的设备：平面模式 ────────────────────────────────────────────

async function flatPass(browser) {
  const page = await openPage(browser, 1280, 800)
  try {
    await waitFor(page, () => window.__threegods.scene.getState().flat)
    await page.evaluate(() => localStorage.setItem('three-gods:locale', 'zh'))
    await signIn(page)
    await waitFor(page, () => window.__threegods.game.getState().phase === 'lobby')
    await dismissRules(page)
    await snap(page, '40-flat-lobby', UI_SETTLE_MS)
    await page.evaluate(() => {
      void window.__threegods.game.getState().start(3)
    })
    await waitFor(page, () => window.__threegods.game.getState().phase === 'deliberate')
    await snap(page, '41-flat-play', UI_SETTLE_MS)
  } finally {
    await page.close()
  }
}

// ─── 对局辅助 ──────────────────────────────────────────────────────────────

/** 发出一个问题并等神明回答（返回 Ja 或 Da；沉默或其他异常都视为失败）。
 *  页面里的动作一律"发出即返回"：软件渲染下页面很忙，交给 evaluate 去等的 Promise 可能在兑现前就被回收，
 *  调用会以 "Promise was collected" 失败。是否完成，一律用 waitFor 盯着状态来确认。 */
async function ask(page, god, statement) {
  await send(page, god, statement)
  return answerOf(page, god, statement)
}

function send(page, god, statement) {
  return page.evaluate(
    ([target, text]) => {
      const game = window.__threegods.game.getState()
      game.focusGod(target)
      void game.ask(text)
    },
    [god, ASK(statement)],
  )
}

/** 等当前这一问落定，取回答答词。 */
async function answerOf(page, god, statement) {
  await waitFor(page, () => window.__threegods.game.getState().phase !== 'awaiting')
  const move = await page.evaluate(() => window.__threegods.game.getState().game?.moves.at(-1))
  if (move?.god !== god || (move.answer !== 'ja' && move.answer !== 'da')) {
    throw new Error(
      `问 ${god}「${ASK(statement)}」得到的是 ${JSON.stringify(move?.answer)}，而不是 Ja / Da`,
    )
  }
  return move.answer
}

// ─── 浏览器辅助 ────────────────────────────────────────────────────────────

async function openPage(browser, width, height, token, locale) {
  const page = await browser.newPage()
  await page.setViewport({ width, height, deviceScaleFactor: 1 })
  page.on('pageerror', (error) => problems.push(`未捕获异常：${error.message}`))
  page.on('response', (response) => {
    if (response.status() >= 400) {
      problems.push(
        `接口返回 ${response.status()}：${response.request().method()} ${new URL(response.url()).pathname}`,
      )
    }
  })
  page.on('console', (message) => {
    const text = message.text()
    // 资源加载失败已由上面的 response 监听记录，这里不重复
    if (message.type() === 'error' && !text.startsWith('Failed to load resource')) {
      problems.push(`控制台报错：${text.split('\n')[0]}`)
    }
  })
  page.on('requestfailed', (request) => {
    if (request.failure()?.errorText !== 'net::ERR_ABORTED') {
      problems.push(`请求失败：${request.url()}`)
    }
  })

  // auto 画质会识别出软件渲染并关掉后期；这里强制高清，截到的才是有显卡的玩家看到的画面
  const url = `${BASE_URL}/?quality=high`
  await page.goto(url)
  await page.evaluate(
    ([session, language]) => {
      if (session) {
        localStorage.setItem('three-gods:session', JSON.stringify({ token: session }))
      }
      if (language) {
        localStorage.setItem('three-gods:locale', language)
      }
    },
    [token ?? null, locale ?? null],
  )
  await page.goto(url)
  await waitFor(page, () => Boolean(window.__threegods), 30000)
  return page
}

/** 登录；没有这个账号就注册一个。结果写到页面的全局变量里，再轮询取回（原因同 fire）。 */
async function signIn(page) {
  await page.evaluate(
    (credentials) => {
      window.__signIn = 'pending'
      void (async () => {
        const post = (path) =>
          fetch(`/api/auth/${path}`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(credentials),
          }).then(async (response) => ({ ok: response.ok, body: await response.json() }))
        let result = await post('login')
        if (!result.ok && result.body.code === 'invalid_credentials') {
          result = await post('register')
        }
        if (result.ok) {
          localStorage.setItem('three-gods:session', JSON.stringify({ token: result.body.token }))
        }
        window.__signIn = result.ok ? 'ok' : (result.body.code ?? 'unknown')
      })().catch(() => {
        window.__signIn = 'network error'
      })
    },
    { username: USERNAME, password: PASSWORD },
  )
  const outcome = await waitFor(page, () => window.__signIn !== 'pending' && window.__signIn)
  if (outcome !== 'ok') {
    throw new Error(`账号 ${USERNAME} 登录失败（${outcome}），且无法自动注册`)
  }
  await page.goto(`${BASE_URL}/?quality=high`)
}

const tokenOf = (page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('three-gods:session')).token)

/** 第一次进神殿会自动弹出法则；截图后收起来。 */
async function dismissRules(page) {
  await page.evaluate(() => {
    const ui = window.__threegods.ui
    ui.getState().markRulesSeen()
    ui.getState().closePanel()
  })
}

async function snap(page, name, delay) {
  if (delay > 0) {
    await sleep(delay)
  }
  // 无头合成器偶尔会抓到尚未呈现新帧的 WebGL 画布（整幅黑，但 HUD 正常）。
  // 连拍两张，保留体积更大的那张——黑帧的 PNG 会明显更小。
  const first = await page.screenshot()
  await sleep(500)
  const second = await page.screenshot()
  writeFileSync(resolve(OUT_DIR, `${name}.png`), second.length > first.length ? second : first)
  shots.push(name)
  console.log(`  ✓ ${name}`)
}

async function waitFor(page, predicate, timeout = 30000) {
  try {
    return await (await page.waitForFunction(predicate, { timeout, polling: 150 })).jsonValue()
  } catch {
    throw new Error(`等待超时：${String(predicate).replace(/\s+/g, ' ').slice(0, 90)}…`)
  }
}

const sleep = (ms) => new Promise((resolve_) => setTimeout(resolve_, ms))
