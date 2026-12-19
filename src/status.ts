export interface SystemStatus {
  service_name: 'SeatFlow'
  server_time: string
  started_at: string
  uptime_seconds: number
}

function utcTime(value: unknown) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(value)) return false
  const date = new Date(value)
  return Number.isFinite(date.getTime()) && date.toISOString() === value.replace('Z', '.000Z')
}

export function isSystemStatus(value: unknown): value is SystemStatus {
  if (!value || typeof value !== 'object') return false
  const data = value as Partial<SystemStatus>
  return data.service_name === 'SeatFlow' && utcTime(data.server_time) && utcTime(data.started_at)
    && typeof data.uptime_seconds === 'number' && Number.isSafeInteger(data.uptime_seconds) && data.uptime_seconds >= 0
}

export function duration(seconds: number) {
  const days = Math.floor(seconds / 86400)
  const hours = Math.floor(seconds / 3600) % 24
  const minutes = Math.floor(seconds / 60) % 60
  return [days && days + ' 天', hours && hours + ' 小时', minutes && minutes + ' 分钟', seconds % 60 + ' 秒'].filter(Boolean).join(' ')
}
