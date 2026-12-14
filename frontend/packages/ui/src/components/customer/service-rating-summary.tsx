"use client"

import { useEffect, useState } from "react"
import { StarIcon } from "lucide-react"
import { getServiceReviewSummary, type ServiceReviewSummary } from "@/lib/customer-service-reviews"

export function ServiceRatingSummary({ serviceId }: { serviceId: string }) {
  const [retry, setRetry] = useState(0)
  const [result, setResult] = useState<{ id: string; data?: ServiceReviewSummary; error?: string }>({ id: "" })

  useEffect(() => {
    const controller = new AbortController()
    let cancelled = false
    void getServiceReviewSummary(serviceId, controller.signal).then(
      (data) => {
        if (!cancelled) setResult({ id: serviceId, data })
      },
      (error: unknown) => {
        if (!cancelled) setResult({ id: serviceId, error: error instanceof Error ? error.message : "Chưa thể tải điểm đánh giá." })
      }
    )
    return () => {
      cancelled = true
      controller.abort()
    }
  }, [serviceId, retry])

  const ready = result.id === serviceId
  return (
    <section
      className="rounded-[var(--ch-radius-card)] border-[1.5px] bg-[var(--ch-surface)] p-6"
      style={{ borderColor: "var(--ch-line)" }}
      aria-label="Điểm đánh giá chung"
    >
      <h2 className="m-0 mb-3 text-[20px] font-bold" style={{ color: "var(--ch-ink)" }}>
        Điểm đánh giá chung
      </h2>
      {!ready ? (
        <p role="status" className="m-0 text-sm" style={{ color: "var(--ch-muted-b)" }}>
          Đang tải đánh giá...
        </p>
      ) : result.error ? (
        <div role="alert">
          <p className="m-0 mb-3 text-sm leading-6" style={{ color: "var(--ch-muted-b)" }}>
            {result.error}
          </p>
          <button
            type="button"
            className="ch-b-btn-ghost h-11 px-4 text-sm"
            onClick={() => {
              setResult({ id: "" })
              setRetry((value) => value + 1)
            }}
          >
            Thử tải đánh giá
          </button>
        </div>
      ) : result.data?.count ? (
        <p className="m-0 flex items-center gap-2 text-[15px]">
          <StarIcon aria-hidden="true" className="size-5 fill-amber-400 text-amber-500" />
          <strong className="font-bold" style={{ color: "var(--ch-ink)" }}>
            {result.data.averageRating?.toLocaleString("vi-VN", { maximumFractionDigits: 2 })}/5
          </strong>
          <span style={{ color: "var(--ch-muted-b)" }}>
            từ {result.data.count} đánh giá của đơn đã hoàn thành
          </span>
        </p>
      ) : (
        <p className="m-0 text-sm" style={{ color: "var(--ch-muted-b)" }}>
          Chưa có đánh giá cho dịch vụ này.
        </p>
      )}
    </section>
  )
}
