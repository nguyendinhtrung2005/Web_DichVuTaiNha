"use client"

import { Component, useEffect, type ReactNode } from "react"
import { refreshCustomerService } from "@/lib/customer-api-store"
import Link from "next/link"
import { ArrowLeftIcon, RefreshCwIcon, SearchXIcon } from "lucide-react"
import { ServiceCatalog } from "@/components/customer/service-catalog"
import { ServiceDetail } from "@/components/customer/service-detail"
import { ServiceCardSkeleton } from "@/components/customer/service-card"
import { Skeleton } from "@/components/ui/skeleton"
import { useDataStatus } from "@/lib/store"
import { useData } from "../../common"

function ServiceMessage({ error = false }: { error?: boolean }) {
  return (
    <section className="ch-b-container py-16 md:py-24" aria-labelledby="service-message-heading">
      <div
        className="flex flex-col items-center rounded-[var(--ch-radius-card)] border-[1.5px] border-dashed px-5 py-12 text-center sm:px-8"
        style={{ borderColor: "var(--ch-line-strong)", backgroundColor: "var(--ch-surface-alt)" }}
        role={error ? "alert" : undefined}
      >
        <span
          className="mb-5 flex size-14 items-center justify-center rounded-[var(--ch-radius-index)] text-white"
          style={{ backgroundColor: "var(--ch-ink)" }}
        >
          <SearchXIcon aria-hidden="true" className="size-6" />
        </span>
        <h1 id="service-message-heading" className="m-0 text-2xl leading-tight font-extrabold sm:text-3xl" style={{ color: "var(--ch-ink)" }}>
          {error ? "Chưa thể tải thông tin dịch vụ" : "Không tìm thấy dịch vụ"}
        </h1>
        <p className="m-0 mt-4 max-w-md text-sm leading-7" style={{ color: "var(--ch-muted-b)" }}>
          {error
            ? "Chưa thể kết nối để lấy thông tin dịch vụ. Vui lòng tải lại trang sau ít phút."
            : "Dịch vụ bạn đang tìm không có trong danh sách hiện tại. Hãy khám phá các dịch vụ khác của CleanHome."}
        </p>
        <div className="mt-7 flex w-full max-w-md flex-col gap-3 sm:w-auto sm:flex-row">
          {error && (
            <button type="button" onClick={() => window.location.reload()} className="ch-b-btn-primary h-12 px-5 text-[15px]">
              <RefreshCwIcon aria-hidden="true" className="size-4" />
              <span>Tải lại trang</span>
            </button>
          )}
          <Link
            href="/dich-vu"
            className={`${error ? "ch-b-btn-ghost" : "ch-b-btn-primary"} h-12 px-5 text-[15px]`}
          >
            <ArrowLeftIcon aria-hidden="true" className="size-4" />
            <span>Xem danh sách dịch vụ</span>
          </Link>
        </div>
      </div>
    </section>
  )
}

class ServiceErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? <ServiceMessage error /> : this.props.children
  }
}

function ServiceContent({ slug }: { slug?: string }) {
  const { s } = useData()
  const dataStatus = useDataStatus()
  useEffect(() => {
    if (slug) void refreshCustomerService(slug)
  }, [slug])
  if (!s && dataStatus.status === "unavailable") return <ServiceMessage error />
  if (!s) {
    return (
      <div className="ch-b-container space-y-8 py-12" role="status" aria-label="Đang tải dịch vụ">
        <Skeleton className="h-10 w-3/4 max-w-xl" />
        <Skeleton className="h-6 w-full max-w-2xl" />
        {slug ? (
          <div aria-hidden="true" className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
            <div className="space-y-4"><Skeleton className="aspect-[16/10] w-full" /><div className="grid grid-cols-3 gap-3">{[0, 1, 2].map((item) => <Skeleton key={item} className="aspect-[3/2] w-full" />)}</div></div>
            <Skeleton className="h-80 w-full rounded-2xl" />
          </div>
        ) : (
          <><Skeleton className="h-28 w-full" /><div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">{[0, 1, 2].map((item) => <ServiceCardSkeleton key={item} />)}</div></>
        )}
      </div>
    )
  }
  if (!Array.isArray(s.services)) return <ServiceMessage error />
  if (!slug) return <ServiceCatalog services={s.services} />
  const service = s.services.find((item) => item.slug === slug)
  return service ? <ServiceDetail service={service} relatedServices={s.services} /> : <ServiceMessage />
}

export function Services({ slug }: { slug?: string }) {
  return (
    <ServiceErrorBoundary key={slug || "catalog"}>
      <ServiceContent slug={slug} />
    </ServiceErrorBoundary>
  )
}
