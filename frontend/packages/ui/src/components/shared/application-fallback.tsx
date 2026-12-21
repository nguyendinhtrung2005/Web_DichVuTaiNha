"use client"

import Link from "next/link"
import type { CSSProperties, ReactNode } from "react"

export type ApplicationErrorProps = { error: unknown; retry: () => void }

const actionStyle: CSSProperties = {
  minHeight: 44,
  padding: "12px 20px",
  borderRadius: 12,
  font: "inherit",
  fontWeight: 700,
  textDecoration: "none",
  cursor: "pointer",
}

function FallbackFrame({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main style={{ minHeight: "70vh", display: "grid", placeItems: "center", padding: "32px 20px", color: "var(--ch-ink, #162d43)", background: "var(--ch-surface, #f8fafc)", fontFamily: "inherit" }}>
      <section aria-labelledby="application-fallback-title" style={{ width: "100%", maxWidth: 560, padding: 28, border: "1px solid var(--ch-line, #dbe4ef)", borderRadius: 20, background: "var(--ch-white, #fff)" }}>
        <p style={{ color: "var(--ch-blue, #245ff2)", fontWeight: 800 }}>CleanHome</p>
        <h1 id="application-fallback-title" style={{ fontSize: 28, lineHeight: 1.3 }}>{title}</h1>
        {children}
      </section>
    </main>
  )
}

export function ApplicationError({ retry }: ApplicationErrorProps) {
  // Error values may include server details or even be non-Error objects.
  // Recovery must work without reading or displaying their properties.
  return (
    <FallbackFrame title="Chưa thể hiển thị trang">
      <p role="alert" style={{ lineHeight: 1.7 }}>Đã có lỗi xảy ra. Bạn có thể thử tải lại trang hoặc trở về trang chủ.</p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 12, marginTop: 24 }}>
        <button type="button" onClick={retry} style={{ ...actionStyle, border: 0, color: "#fff", background: "var(--ch-blue, #245ff2)" }}>Thử lại</button>
        <Link href="/" style={{ ...actionStyle, color: "inherit", border: "1px solid var(--ch-line, #dbe4ef)" }}>Về trang chủ</Link>
      </div>
    </FallbackFrame>
  )
}

export function ApplicationGlobalError(props: ApplicationErrorProps) {
  return <html lang="vi"><body style={{ margin: 0 }}><ApplicationError {...props} /></body></html>
}

export function ApplicationNotFound() {
  return (
    <FallbackFrame title="Không tìm thấy trang">
      <p style={{ lineHeight: 1.7 }}>Đường dẫn không tồn tại. Hãy kiểm tra lại địa chỉ hoặc tiếp tục từ trang chủ.</p>
      <Link href="/" style={{ ...actionStyle, display: "inline-block", marginTop: 20, color: "#fff", background: "var(--ch-blue, #245ff2)" }}>Về trang chủ</Link>
    </FallbackFrame>
  )
}
