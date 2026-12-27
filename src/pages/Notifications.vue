<script setup lang="ts">
import { api, ApiError, errorText } from '../api'
import { useCursorPage } from '../composables/useCursorPage'
import { dateTime } from '../domain'
import { buyer } from '../identity'
import type { ID, NotificationPage } from '../types'

const owner = buyer.value
const page = useCursorPage<NotificationPage['items'][number], ID>(
  (cursor, signal) => api.notifications(owner, cursor, signal).then(result => ({ items: result.items, next: result.next_before_id })),
  failure => failure instanceof ApiError && failure.status === 404 ? '站内通知暂未启用。' : errorText(failure),
)
const { items, cursor: before, busy, error: issue, load } = page
const labels = { PAID: '支付成功', CANCELLED: '订单已取消', EXPIRED: '订单已超时关闭' }
</script>

<template>
  <main class="shell inner-page">
    <div class="page-heading">
      <h1>站内通知</h1>
      <button class="button outline" :disabled="busy" @click="load()">刷新</button>
    </div>
    <section class="panel" aria-label="订单通知">
      <p v-if="issue" class="notice error" role="alert">{{ issue }}</p>
      <p v-else-if="busy && !items.length" class="notice" role="status">正在加载通知…</p>
      <p v-else-if="!items.length" class="notice">暂无订单通知。</p>
      <ul v-if="items.length" class="notification-list">
        <li v-for="item in items" :key="item.event_id">
          <div>
            <strong>{{ labels[item.status] }}</strong>
            <time :datetime="item.occurred_at">{{ dateTime(item.occurred_at, Intl.DateTimeFormat().resolvedOptions().timeZone) }}</time>
          </div>
          <RouterLink :to="'/orders/' + item.order_id">查看订单</RouterLink>
        </li>
      </ul>
      <button v-if="before" class="button outline" :disabled="busy" @click="load(true)">加载更多</button>
    </section>
  </main>
</template>

<style scoped>
.notification-list { list-style: none; padding: 0; margin: 0; }
.notification-list li { display: flex; gap: 1rem; align-items: center; justify-content: space-between; border-bottom: 1px solid currentColor; padding: 1rem 0; }
.notification-list time { display: block; margin-top: 0.25rem; font-size: 0.875rem; }
</style>
