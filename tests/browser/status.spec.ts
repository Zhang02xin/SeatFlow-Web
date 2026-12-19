import { expect, test } from '@playwright/test'
import { available, firstShow, seat } from './helpers'

const path = '/api/v1/system/status'
const snapshot = { service_name: 'SeatFlow', started_at: '2026-01-01T00:00:00Z', server_time: '2026-01-02T01:01:01Z', uptime_seconds: 90061 }

test('真实状态请求按需发送，不携带买家，不影响选座', async ({ page }) => {
  let count = 0
  page.on('request', request => { if (request.url().endsWith(path)) count++ })
  await page.goto(firstShow)
  await page.getByRole('button', { name: /^B 区/ }).click()
  await available(page, '1049')
  await seat(page, '1049').click()
  expect(count).toBe(0)
  const trigger = page.getByRole('button', { name: '系统状态' })
  const dialog = page.getByRole('dialog', { name: '系统状态' })
  const response = page.waitForResponse(r => r.url().endsWith(path))
  await trigger.click()
  const result = await response
  expect(result.status()).toBe(200)
  expect(result.headers()['cache-control']).toBe('no-store')
  expect(result.request().headers()['x-dev-buyer-id']).toBeUndefined()
  await expect(dialog).toContainText('SeatFlow')
  await dialog.getByText('刷新').click()
  await expect(dialog.getByText('刷新')).toBeEnabled()
  expect(count).toBe(2)
  await page.keyboard.press('Escape')
  await expect(trigger).toBeFocused()
  await expect(seat(page, '1049')).toHaveAttribute('aria-pressed', 'true')
  await expect(page).toHaveURL(firstShow)
})

test('窄屏刷新失败保留旧值，可从网络、服务、格式异常恢复', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  let count = 0
  await page.route(path, route => {
    switch (++count) {
      case 1: return route.abort()
      case 3: return route.fulfill({ status: 503, body: 'internal detail' })
      case 4: return route.fulfill({ json: { ...snapshot, uptime_seconds: -1 } })
      case 5: return route.fulfill({ body: '<html>' })
      default: return route.fulfill({ json: snapshot })
    }
  })
  await page.goto('/')
  await page.getByText('系统状态', { exact: true }).first().click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('网络连接中断')
  await dialog.getByRole('button', { name: '重试' }).click()
  await expect(dialog).toContainText('1 天 1 小时 1 分钟 1 秒')
  await expect(dialog).toContainText(new Intl.DateTimeFormat('zh-CN', { timeStyle: 'medium', hour12: false }).format(new Date(snapshot.server_time)))
  expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
  await dialog.getByText('刷新', { exact: true }).click()
  for (const message of ['服务暂时不可用', '格式异常', '格式异常']) {
    await expect(dialog.getByRole('alert')).toContainText(message)
    await expect(dialog).toContainText('仍显示上次')
    await expect(dialog).toContainText('SeatFlow')
    await dialog.getByText('重试', { exact: true }).click()
  }
  await expect(dialog.getByText('刷新', { exact: true })).toBeEnabled()
  await expect(dialog.getByRole('alert')).toHaveCount(0)
})

test('加载中禁止刷新，关闭取消，重新打开超时可重试', async ({ page }) => {
  let count = 0
  await page.route(path, route => {
    if (++count > 2) return route.fulfill({ json: snapshot })
  })
  await page.goto('/')
  const trigger = page.getByRole('button', { name: '系统状态' })
  const dialog = page.getByRole('dialog')
  await trigger.click()
  await expect(dialog.getByRole('button', { name: /加载中/ })).toBeDisabled()
  await expect.poll(() => count).toBe(1)
  const cancelled = page.waitForEvent('requestfailed', req => req.url().endsWith(path), { timeout: 3000 })
  await dialog.getByLabel('关闭').click()
  await cancelled
  await expect(trigger).toBeFocused()
  await trigger.click()
  await expect(dialog).toContainText('请求超时', { timeout: 12000 })
  await dialog.getByRole('button', { name: '重试' }).click()
  await expect(dialog).toContainText('SeatFlow')
  expect(count).toBe(3)
})
