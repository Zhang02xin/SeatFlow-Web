import { onMounted, onUnmounted, ref } from 'vue'
type ErrorFormatter = (error: unknown) => string

export function useCursorPage<T, C>(
  fetchPage: (cursor: C | null, signal: AbortSignal) => Promise<{ items: T[]; next: C | null }>,
  formatError: ErrorFormatter,
) {
  const controller = new AbortController()
  const items = ref<T[]>([])
  const cursor = ref<C | null>(null)
  const busy = ref(false)
  const error = ref('')
  const loaded = ref(false)
  async function load(append = false) {
    if (busy.value || controller.signal.aborted) return
    busy.value = true
    error.value = ''
    try {
      const page = await fetchPage(append ? cursor.value : null, controller.signal)
      if (controller.signal.aborted) return
      items.value = append ? [...items.value, ...page.items] as T[] : page.items
      cursor.value = page.next
      loaded.value = true
    } catch (failure) {
      if (!controller.signal.aborted) error.value = formatError(failure)
    } finally {
      busy.value = false
    }
  }
  onMounted(() => { void load() })
  onUnmounted(() => controller.abort())
  return { items, cursor, busy, error, loaded, signal: controller.signal, load }
}
