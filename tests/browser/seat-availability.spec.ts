import { expect, test } from '@playwright/test'
import type { SeatAvailability, SeatLayout } from '../../src/types'
import { available, firstShow, seat } from './helpers'

function layout(id = '2011', snapshot = '2026-12-27T12:00:00.123456Z'): SeatLayout {
  return {
    showtime_id: id, snapshot_at: snapshot, sale_open: true, currency: 'CNY',
    seats: ['1005', '1006'].map((seat_id, i) => ({
      seat_id, selectable: true, price_minor: '28000', section_code: 'A', row_code: '01',
      seat_label: String(i + 5), segment_no: 1, position_in_segment: i + 1,
    })),
  }
}
function light(value: SeatLayout): SeatAvailability {
  return { ...value, seats: value.seats.map(({ seat_id, selectable, price_minor }) => ({ seat_id, selectable, price_minor })) }
}

test('首屏请求布局，轮询仅合并同场次且足够新的快照', async ({ page }) => {
  const initial = layout()
  const response = light(initial)
  response.seats[0].selectable = false
  const queries: { include: string | null; cache: string | undefined }[] = []
  const replies = [
    { ...response, showtime_id: '2012' },
    { ...response, snapshot_at: '2026-12-27T12:00:00.12345Z' },
    {
      ...response, currency: 'USD', snapshot_at: '2026-12-27T12:00:00.123457Z',
      seats: [{ ...response.seats[1], price_minor: '1900' }, response.seats[0]],
    },
    {
      ...response, sale_open: false, snapshot_at: '2026-12-27T12:00:00.123458Z',
      seats: response.seats.map(seat => ({ ...seat, selectable: false })),
    },
  ]
  await page.clock.install()
  await page.route('**/seat-availability*', async route => {
    const include = new URL(route.request().url()).searchParams.get('include')
    queries.push({ include, cache: route.request().headers()['cache-control'] })
    await route.fulfill({ json: include ? initial : replies.shift() })
  })
  await page.goto(firstShow)
  await available(page, '1005')
  await seat(page, '1005').click()
  expect(queries).toEqual([{ include: 'layout', cache: 'no-store' }])
  const pollReply = () => page.waitForResponse(r => r.url().endsWith('/seat-availability'))
  for (let i = 0; i < 2; i++) {
    const reply = pollReply()
    await page.clock.runFor(7000)
    await reply
    await expect(page.getByRole('button', { name: '刷新座位' })).toBeEnabled()
    await expect(seat(page, '1005')).toBeEnabled()
    await expect(seat(page, '1005')).toHaveAttribute('aria-pressed', 'true')
  }
  const reply = pollReply()
  await page.clock.runFor(7000)
  await reply
  await expect(seat(page, '1005')).toBeDisabled()
  await expect(seat(page, '1006')).toHaveAttribute('title', /US\$19\.00/)
  await expect(page.getByRole('status')).toContainText('已移除不可选')
  const closed = pollReply()
  await page.clock.runFor(7000)
  await closed
  await expect(page.getByText('当前不可售')).toBeVisible()
  await expect(seat(page, '1006')).toBeDisabled()
  expect(queries.slice(1)).toEqual(Array.from({ length: 4 }, () => ({ include: null, cache: 'no-store' })))
})

test('座位 ID 增删使整批失效，补拉失败后继续禁用，恢复后替换布局', async ({ page }) => {
  const initial = layout()
  const newer = layout('2011', '2026-12-27T12:00:01Z')
  newer.seats[0].seat_id = '1007'
  newer.seats[1].price_minor = '100'
  const calls: string[] = []
  let layouts = 0
  let failLayout!: () => void
  const failure = new Promise<void>(resolve => { failLayout = resolve })
  await page.clock.install()
  await page.route('**/seat-availability*', async route => {
    const full = new URL(route.request().url()).searchParams.has('include')
    calls.push((full ? 'layout' : 'light') + ':' + route.request().headers()['cache-control'])
    if (full && ++layouts === 2) {
      await failure
      return route.fulfill({ status: 503, json: { error: { code: 'DATABASE_UNAVAILABLE' } } })
    }
    await route.fulfill({ json: full ? (layouts <= 3 ? initial : newer) : light(newer) })
  })
  await page.goto(firstShow)
  await available(page, '1005')
  await seat(page, '1005').click()
  const refresh = page.getByRole('button', { name: '刷新座位' })
  await refresh.click()
  await expect.poll(() => calls.length).toBe(3)
  await expect(seat(page, '1005')).toBeDisabled()
  await expect(seat(page, '1006')).toHaveAttribute('title', /280\.00/)
  await expect(page.getByRole('button', { name: '确认选座' })).toBeDisabled()
  await page.clock.runFor(7000)
  expect(calls).toEqual(['layout:no-store', 'light:no-cache', 'layout:no-cache'])
  failLayout()
  await expect(page.getByRole('alert')).toContainText('座位布局刷新失败')
  const retry = page.waitForResponse(response => response.url().endsWith('/seat-availability?include=layout'))
  await page.clock.runFor(7000)
  await retry
  await expect(refresh).toBeEnabled()
  await expect(page.getByRole('alert')).toContainText('座位布局刷新失败')
  await expect(seat(page, '1005')).toBeDisabled()
  await refresh.click()
  await available(page, '1007')
  await expect(seat(page, '1005')).toHaveCount(0)
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(page.getByRole('status')).toContainText('已移除不可选')
  expect(calls.slice(3)).toEqual(['layout:no-cache', 'layout:no-cache'])
})

test('定时轮询发现布局变化后，手动刷新可在轻量接口故障时直接恢复布局', async ({ page }) => {
  const initial = layout()
  const newer = layout('2011', '2026-12-27T12:00:01Z')
  newer.seats[0].seat_id = '1007'
  const calls: { include: string | null; cache: string | undefined }[] = []
  let recoverLayout = false
  const unavailable = { status: 503, json: { error: { code: 'DATABASE_UNAVAILABLE' } } }
  await page.clock.install()
  await page.route('**/seat-availability*', async route => {
    const include = new URL(route.request().url()).searchParams.get('include')
    calls.push({ include, cache: route.request().headers()['cache-control'] })
    if (calls.length === 1) return route.fulfill({ json: initial })
    if (calls.length === 2 && include === null) return route.fulfill({ json: light(newer) })
    if (include === 'layout' && recoverLayout) return route.fulfill({ json: newer })
    return route.fulfill(unavailable)
  })
  await page.goto(firstShow)
  await available(page, '1005')
  await seat(page, '1005').click()
  const confirm = page.getByRole('button', { name: '确认选座' })
  await expect(confirm).toBeEnabled()

  await page.clock.runFor(7000)
  await expect(page.getByRole('alert')).toContainText('座位布局刷新失败')
  await expect(seat(page, '1005')).toBeVisible()
  await expect(seat(page, '1005')).toBeDisabled()
  await expect(seat(page, '1007')).toHaveCount(0)
  await expect(confirm).toBeDisabled()
  expect(calls).toEqual([
    { include: 'layout', cache: 'no-store' },
    { include: null, cache: 'no-store' },
    { include: 'layout', cache: 'no-cache' },
  ])

  recoverLayout = true
  const refresh = page.getByRole('button', { name: '刷新座位' })
  await refresh.click()
  await expect(refresh).toBeEnabled()
  expect(calls.slice(3)).toEqual([{ include: 'layout', cache: 'no-cache' }])
  await expect(seat(page, '1005')).toHaveCount(0)
  await available(page, '1007')
  await seat(page, '1007').click()
  await expect(confirm).toBeEnabled()
})

test('切场后丢弃前一个场次的在途响应', async ({ page }) => {
  let release!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  let started!: () => void
  const pending = new Promise<void>(resolve => { started = resolve })
  await page.route('**/seat-availability*', async route => {
    const id = new URL(route.request().url()).pathname.split('/').at(-2)!
    if (id === '2011') {
      started()
      await gate
    }
    const value = layout(id)
    if (id === '2011') value.seats[0].selectable = false
    await route.fulfill({ json: value }).catch(error => {
      if (id !== '2011') throw error
    })
  })
  try {
    await page.goto(firstShow)
    await pending
    await page.getByRole('link', { name: '返回影片' }).click()
    const event = page.getByRole('article').filter({ hasText: '星海来信' })
    await event.getByLabel('星海来信场次').selectOption('2012')
    await event.getByRole('link', { name: '查看座位' }).click()
    await available(page, '1005')
    release()
    await expect(page).toHaveURL(/2012\/seats$/)
    await available(page, '1005')
  } finally { release() }
})

test('带前导零的场次链接接受后端规范化的场次 ID', async ({ page }) => {
  const includes: (string | null)[] = []
  const initial = layout()
  const updated = light(layout('2011', '2026-12-27T12:00:01Z'))
  updated.seats[0].selectable = false
  await page.route('**/seat-availability*', async route => {
    const include = new URL(route.request().url()).searchParams.get('include')
    includes.push(include)
    await route.fulfill({ json: include ? initial : updated })
  })
  await page.goto('/showtimes/02011/seats')
  await available(page, '1005')
  await page.getByRole('button', { name: '刷新座位' }).click()
  await expect(seat(page, '1005')).toBeDisabled()
  expect(includes).toEqual(['layout', null])
})

test('补拉卸载仍在搜索的推荐组件后可以继续选座和建单', async ({ page }) => {
  const initial = layout()
  const empty = { ...layout('2011', '2026-12-27T12:00:01Z'), seats: [] }
  const recovered = layout('2011', '2026-12-27T12:00:02Z')
  let snapshot = initial
  let release!: () => void
  const waiting = new Promise<void>(resolve => { release = resolve })
  let started!: () => void
  const requestStarted = new Promise<void>(resolve => { started = resolve })
  await page.route('**/seat-availability*', async route => {
    const include = new URL(route.request().url()).searchParams.get('include')
    await route.fulfill({ json: include ? snapshot : light(snapshot) })
  })
  await page.route('**/recommendations?*', async route => {
    started()
    await waiting
    await route.fulfill({ json: { showtime_id: '2011', snapshot_at: initial.snapshot_at, currency: 'CNY', items: [] } })
  })
  try {
    await page.goto(firstShow)
    await page.getByText('智能选座', { exact: true }).click()
    await page.getByRole('button', { name: '获取推荐' }).click()
    await requestStarted
    await expect(seat(page, '1005')).toBeDisabled()
    const refresh = page.getByRole('button', { name: '刷新座位' })
    snapshot = empty
    await refresh.click()
    await expect(page.getByText('该场次暂无座位库存。')).toBeVisible()
    snapshot = recovered
    await refresh.click()
    await available(page, '1005')
    await seat(page, '1005').click()
    await expect(page.getByRole('button', { name: '确认选座' })).toBeEnabled()
  } finally { release() }
})

test('真实建单回执丢失后重试同一组座位、请求键和推荐报价', async ({ page }) => {
  await page.goto('/showtimes/2022/seats')
  await page.getByText('智能选座', { exact: true }).click()
  await page.getByRole('button', { name: '获取推荐' }).click()
  await expect(page.locator('.seat.SELECTED')).toHaveCount(2)
  let orderId = ''
  let firstKey = ''
  let firstQuote = ''
  let firstBody = ''
  const orders = '**/api/v1/orders'
  await page.route(orders, async route => {
    const request = route.request()
    firstKey = request.headers()['idempotency-key']
    firstQuote = request.headers()['x-seatflow-quote']
    firstBody = request.postData()!
    const response = await route.fetch()
    expect(response.status()).toBe(201)
    orderId = (await response.json()).id
    await route.abort()
  })
  await page.getByRole('button', { name: '确认选座' }).click()
  await expect(page.getByTestId('pending-intent')).toBeVisible()
  expect(firstQuote).toMatch(/^CNY:[1-9]\d*$/)
  await page.unroute(orders)
  await page.reload()
  await expect(page.getByTestId('pending-intent')).toBeVisible()
  const replied = page.waitForResponse(response => response.url().endsWith('/api/v1/orders') && response.request().method() === 'POST')
  await page.getByRole('button', { name: '重试原请求' }).click()
  const response = await replied
  expect(response.status()).toBe(200)
  expect(response.request().headers()['idempotency-key']).toBe(firstKey)
  expect(response.request().headers()['x-seatflow-quote']).toBe(firstQuote)
  expect(response.request().postData()).toBe(firstBody)
  await expect(page).toHaveURL(new RegExp('/orders/' + orderId + '$'))
})
