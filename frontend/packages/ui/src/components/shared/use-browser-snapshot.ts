"use client"

import { useMemo, useSyncExternalStore } from "react"

const subscribe = (notify: () => void) => {
  window.addEventListener("storage", notify)
  return () => window.removeEventListener("storage", notify)
}
const serverSnapshot = () => ""

/** Read browser storage after hydration. The serialized snapshot stays stable between changes. */
export function useBrowserSnapshot<T>(read: () => T) {
  const snapshot = useSyncExternalStore(subscribe, () => {
    try { return JSON.stringify({ value: read() }) }
    catch { return JSON.stringify({ error: "Chưa đọc được dữ liệu lưu trên trình duyệt. Hãy kiểm tra trước khi tiếp tục." }) }
  }, serverSnapshot)
  return useMemo(() => snapshot
    ? { ready: true, value: null as T | null, error: "", ...JSON.parse(snapshot) as { value?: T; error?: string } }
    : { ready: false, value: null as T | null, error: "" }, [snapshot])
}
