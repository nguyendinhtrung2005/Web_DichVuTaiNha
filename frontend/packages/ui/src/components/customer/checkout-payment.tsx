"use client"

import { useEffect, useId, useState } from "react"
import { getPaymentCapabilities, paymentError, type CheckoutMethod, type PaymentCapabilities, type PaymentFlow } from "@/lib/payment-ledger"

export function CheckoutPayment({
  value,
  onChange,
  disabled = false,
  onReady,
}: {
  value: CheckoutMethod
  onChange: (method: CheckoutMethod) => void
  disabled?: boolean
  onReady?: (ready: boolean, flow?: PaymentFlow) => void
}) {
  const id = useId()
  const [cap, setCap] = useState<PaymentCapabilities | null>(null)
  const [error, setError] = useState("")
  const [reload, setReload] = useState(0)

  const [previousReload, setPreviousReload] = useState(reload)
  if (previousReload !== reload) { setPreviousReload(reload); setError(""); setCap(null) }
  useEffect(() => {
    const controller = new AbortController()
    onReady?.(false)
    getPaymentCapabilities(false, controller.signal)
      .then((v) => {
        if (controller.signal.aborted) return
        setCap(v)
        onReady?.(!v.enabled || v.schemaReady, v.enabled ? "ledger_v2" : undefined)
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(paymentError(e))
      })
    return () => controller.abort()
  }, [reload, onReady])

  const allowed = (method: CheckoutMethod) => !!cap && (cap.enabled ? cap.methods[method].enabled : method !== "vnpay")

  return (
    <section
      className="space-y-3 rounded-[var(--ch-radius-input)] border-[1.5px] p-5"
      style={{ backgroundColor: "var(--ch-surface-alt)", borderColor: "var(--ch-line)" }}
      aria-label="Thanh toán khi đặt đơn"
    >
      <label htmlFor={id} className="block text-sm font-bold" style={{ color: "var(--ch-ink)" }}>
        Phương thức thanh toán
      </label>
      <select
        id={id}
        className="h-[50px] w-full rounded-[var(--ch-radius-input)] border-[1.5px] bg-white px-3.5 text-[15px] font-medium text-[var(--ch-ink)] disabled:cursor-not-allowed disabled:opacity-60"
        style={{ borderColor: "var(--ch-input-border)" }}
        value={value}
        disabled={disabled || !cap || !!error}
        onChange={(e) => onChange(e.target.value as CheckoutMethod)}
      >
        <option value="cash" disabled={!allowed("cash")}>
          Tiền mặt
        </option>
        <option value="transfer" disabled={!allowed("transfer")}>
          Chuyển khoản{cap?.enabled && !allowed("transfer") ? " — chưa cấu hình" : ""}
        </option>
        <option value="vnpay" disabled={!allowed("vnpay")}>
          VNPay Sandbox{!allowed("vnpay") ? " — chưa cấu hình" : ""}
        </option>
      </select>

      {!cap && !error && (
        <p role="status" className="m-0 text-sm" style={{ color: "var(--ch-muted-b)" }}>
          Đang kiểm tra thanh toán…
        </p>
      )}
      {error && (
        <p role="alert" className="m-0 text-sm font-medium" style={{ color: "var(--ch-status-danger-fg)" }}>
          {error}{" "}
          <button
            type="button"
            className="cursor-pointer border-0 bg-transparent font-bold underline"
            style={{ color: "var(--ch-blue-hover)" }}
            onClick={() => setReload((x) => x + 1)}
          >
            Thử lại
          </button>
        </p>
      )}
      {cap && (
        <p className="m-0 text-sm leading-6" style={{ color: "var(--ch-muted-b)" }}>
          {cap.enabled
            ? cap.schemaReady
              ? value === "cash"
                ? "Chưa thanh toán. Chỉ quản trị viên xác nhận sau khi nhận tiền."
                : value === "transfer"
                  ? "Chuyển đúng số tiền và nội dung được cung cấp sau khi tạo đơn; quản trị viên kiểm tra khoản thực nhận."
                  : "Tạo đơn trước khi chuyển sang VNPay Sandbox. Kết quả được xác minh tại máy chủ."
              : "Thanh toán chưa sẵn sàng; chưa thể gửi đơn với phương thức mới."
            : "Thanh toán mô phỏng; chưa chuyển hoặc xác nhận nhận tiền thật."}
        </p>
      )}
      {cap?.enabled && (
        <p className="m-0 text-xs font-semibold" style={{ color: "var(--ch-status-warning-fg)" }}>
          Môi trường QA / Sandbox, không phải doanh thu production.
        </p>
      )}
    </section>
  )
}
