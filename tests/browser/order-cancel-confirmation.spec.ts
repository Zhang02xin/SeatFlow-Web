import { expect, test, type Page, type Request } from '@playwright/test'
import type { Order, OrderState } from '../../src/types'

const orderId = '98765'
const orderURL = '/orders/' + orderId
const detailPath = '/api/v1' + orderURL
const cancelPath = detailPath + '/cancel'
const expiresAt = new Date(Date.now() + 300_000).toISOString()
const cancelled: OrderState = {
  id: orderId, status: 'CANCELLED', expires_at: expiresAt,
  paid_at: null, closed_at: new Date().toISOString(),
}
const pending: Order = {
  ...cancelled, status: 'PENDING_PAYMENT', closed_at: null,
  seat_count: 1, total_minor: '28000', currency: 'CNY', created_at: new Date().toISOString(),
  event: { id: '201', title: '取消确认测试场次' },
  venue: { id: '301', name: '测试影厅', time_zone: 'Asia/Shanghai' },
  showtime: { id: '401', starts_at: '2030-01-01T14:00:00Z', ends_at: '2030-01-01T16:00:00Z' },
  items: [{ seat_id: '501', section_code: 'A', row_code: '1', seat_label: '1', unit_price_minor: '28000' }],
}

type CancelResponse = { status?: number; json: OrderState | { error: { code: string; message: string } } }

async function interceptOrder(
  page: Page,
  cancel: (attempt: number) => CancelResponse | Promise<CancelResponse>,
  detail: (attempt: number) => Order | Promise<Order> = () => pending,
) {
  const requests: Request[] = []
  await page.route('**/api/v1/**', async route => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    if (path === detailPath && request.method() === 'GET') {
      await route.fulfill({ json: await detail(requests.length) })
    } else if (path === cancelPath && request.method() === 'POST') {
      requests.push(request)
      await route.fulfill(await cancel(requests.length))
    } else {
      await route.abort()
      throw new Error('未预期的 API 请求 ' + request.method() + ' ' + path)
    }
  })
  await page.goto(orderURL)
  return {
    requests,
    trigger: page.getByRole('button', { name: '取消订单', exact: true }),
    dialog: page.getByRole('dialog', { name: '确认取消订单？' }),
    status: page.getByTestId('order-status'),
  }
}

test('关闭、返回及 Escape 不提交取消', async ({ page }) => {
  const { requests, trigger, dialog, status } = await interceptOrder(page, () => ({ json: cancelled }))

  await trigger.click()
  await expect(dialog).toBeVisible()
  await expect(dialog).toHaveAccessibleDescription('取消后将释放此订单预留的座位。')
  await expect(dialog.getByRole('button', { name: '返回' })).toBeFocused()
  expect(requests).toHaveLength(0)

  await dialog.getByRole('button', { name: '关闭' }).click()
  await expect(dialog).toBeHidden()
  await expect(trigger).toBeFocused()

  await trigger.click()
  await dialog.getByRole('button', { name: '返回' }).click()
  await expect(dialog).toBeHidden()

  await trigger.click()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(status).toHaveText('待支付')
  expect(requests).toHaveLength(0)
})

test('确认后仅提交一次，并立即展示取消响应中的状态', async ({ page }) => {
  const cancelResponse = Promise.withResolvers<void>()
  const detailResponse = Promise.withResolvers<void>()
  const { requests, trigger, dialog, status } = await interceptOrder(page, async () => {
    await cancelResponse.promise
    return { json: cancelled }
  }, async attempt => {
    if (!attempt) return pending
    await detailResponse.promise
    return { ...pending, ...cancelled }
  })

  try {
    await trigger.click()
    await expect(dialog).toBeVisible()
    expect(requests).toHaveLength(0)
    await dialog.getByRole('button', { name: '确认取消' }).click()
    await expect.poll(() => requests.length).toBe(1)
    expect(requests[0].postData()).toBeNull()
    expect(requests[0].headers()['x-dev-buyer-id']).toBe('501')

    await expect(dialog).toBeHidden()
    await expect(trigger).toBeDisabled()
    await trigger.dispatchEvent('click')
    await expect(dialog).toBeHidden()
    await expect(status).toHaveText('待支付')

    cancelResponse.resolve()
    await expect(status).toHaveText('已取消')
    await expect(trigger).toHaveCount(0)
    expect(requests).toHaveLength(1)
  } finally {
    cancelResponse.resolve()
    detailResponse.resolve()
  }
})

test('取消失败后显示错误，仍可取消时可以再次确认', async ({ page }) => {
  const { requests, trigger, dialog, status } = await interceptOrder(page, attempt => (
    attempt === 1
      ? { status: 503, json: { error: { code: 'ORDER_TRANSITION_RETRY', message: '请重试' } } }
      : { json: cancelled }
  ), attempt => attempt < 2 ? pending : { ...pending, ...cancelled })
  const issue = page.getByRole('alert')

  await trigger.click()
  await dialog.getByRole('button', { name: '确认取消' }).click()
  await expect(issue).toContainText('503 · ORDER_TRANSITION_RETRY')
  await expect(status).toHaveText('待支付')
  expect(requests).toHaveLength(1)

  await trigger.click()
  expect(requests).toHaveLength(1)
  await dialog.getByRole('button', { name: '确认取消' }).click()
  await expect(status).toHaveText('已取消')
  await expect(issue).toHaveCount(0)
  expect(requests).toHaveLength(2)
})

test('取消失败后刷新到终态时不再提供取消入口', async ({ page }) => {
  const { requests, trigger, dialog, status } = await interceptOrder(page, () => ({
    status: 409, json: { error: { code: 'ORDER_EXPIRED', message: '订单已到期' } },
  }), attempt => attempt ? { ...pending, ...cancelled, status: 'EXPIRED' } : pending)

  await trigger.click()
  await dialog.getByRole('button', { name: '确认取消' }).click()
  await expect(page.getByRole('alert')).toContainText('409 · ORDER_EXPIRED')
  await expect(status).toHaveText('已过期')
  await expect(trigger).toHaveCount(0)
  expect(requests).toHaveLength(1)
})
