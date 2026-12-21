"use client"

import { useEffect, useId, useMemo, useState } from "react"
import { SearchIcon, SlidersHorizontalIcon, XIcon } from "lucide-react"
import { ServiceCard, ServiceCardSkeleton } from "@/components/customer/service-card"
import { SERVICE_GROUP_LABEL } from "@/lib/config"
import { CLEANING_TYPE_LABEL, SERVICE_GROUPS } from "@/lib/service-taxonomy"
import { searchCustomerServices } from "@/lib/customer-service-search"
import type { Service } from "@/lib/types"

const controlClassName =
  "h-[50px] w-full min-w-0 rounded-[var(--ch-radius-input)] border-[1.5px] border-[var(--ch-input-border)] bg-white px-3.5 text-[15px] font-medium text-[var(--ch-ink)] transition-colors disabled:cursor-not-allowed disabled:bg-[var(--ch-surface-alt)] disabled:opacity-60"

export function ServiceCatalog({ services }: { services: Service[] }) {
  const id = useId()
  const [query, setQuery] = useState("")
  const [category, setCategory] = useState("")
  const [cleaningType, setCleaningType] = useState("")
  const [sort, setSort] = useState("")
  const [retry, setRetry] = useState(0)
  const activeServices = useMemo(() => services.filter((service) => service.status === "active"), [services])
  const searchKey = JSON.stringify([query, category, cleaningType])
  const [search, setSearch] = useState<{ key: string; items: Service[]; error?: string }>(() => ({
    key: searchKey,
    items: activeServices,
  }))

  useEffect(() => {
    let cancelled = false
    const controller = new AbortController()
    if (!query.trim() && !category && !cleaningType) {
      return
    }
    const timer = setTimeout(() => {
      void searchCustomerServices({ query, group: category, cleaningType }, controller.signal).then(
        (items) => {
          if (!cancelled) setSearch({ key: searchKey, items })
        },
        (error: unknown) => {
          if (!cancelled) {
            setSearch({
              key: searchKey,
              items: [],
              error: error instanceof Error ? error.message : "Chưa thể tìm dịch vụ. Vui lòng thử lại.",
            })
          }
        }
      )
    }, 250)
    return () => {
      cancelled = true
      clearTimeout(timer)
      controller.abort()
    }
  }, [query, category, cleaningType, searchKey, activeServices, retry])

  const unfiltered = !query.trim() && !category && !cleaningType
  const currentSearch = unfiltered ? { key: searchKey, items: activeServices, error: undefined } : search
  const searching = currentSearch.key !== searchKey
  const result = useMemo(() => {
    return [...currentSearch.items].sort((a, b) => (sort === "up" ? a.price - b.price : sort === "down" ? b.price - a.price : 0))
  }, [currentSearch.items, sort])
  const hasFilters = Boolean(query || category || cleaningType || sort)
  const resetFilters = () => {
    setQuery("")
    setCategory("")
    setCleaningType("")
    setSort("")
  }

  return (
    <section className="ch-b-container py-12 md:py-16" aria-labelledby={`${id}-heading`}>
      <header className="mb-10 max-w-3xl">
        <div className="ch-b-eyebrow">Dịch vụ CleanHome</div>
        <h1
          id={`${id}-heading`}
          className="m-0 mt-4 text-[34px] leading-[1.1] font-extrabold tracking-[-0.03em] text-balance sm:text-[44px] lg:text-[48px]"
          style={{ color: "var(--ch-ink)" }}
        >
          Ngôi nhà của bạn cần gì hôm nay?
        </h1>
        <p className="m-0 mt-4 max-w-2xl text-base leading-[1.65] sm:text-[17px]" style={{ color: "var(--ch-muted-b)" }}>
          Từ dọn dẹp thường ngày đến vệ sinh chuyên sâu, tìm dịch vụ phù hợp với nhu cầu và không gian sống. Xem phạm vi công việc và giá tham khảo trước khi đặt lịch.
        </p>
      </header>

      <div
        className="mb-8 rounded-[var(--ch-radius-card)] border p-5 sm:p-6"
        style={{ backgroundColor: "var(--ch-surface)", borderColor: "var(--ch-line)" }}
      >
        <form
          role="search"
          aria-label="Tìm và lọc dịch vụ"
          className="grid min-w-0 items-end gap-4 sm:grid-cols-2 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,.8fr)_auto]"
          onSubmit={(event) => {
            event.preventDefault()
            setSearch({ key: "", items: [] })
            setRetry((value) => value + 1)
          }}
        >
          <div className="min-w-0">
            <label htmlFor={`${id}-query`} className="mb-2 block text-[13px] font-bold" style={{ color: "var(--ch-ink)" }}>
              Tìm dịch vụ
            </label>
            <div className="relative">
              <SearchIcon
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2"
                style={{ color: "var(--ch-label)" }}
              />
              <input
                id={`${id}-query`}
                name="query"
                type="search"
                maxLength={120}
                placeholder="Tên hoặc nhu cầu dọn dẹp..."
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                className={`${controlClassName} pr-11 pl-11 placeholder:text-[var(--ch-label)] [&::-webkit-search-cancel-button]:appearance-none`}
                aria-controls={`${id}-results`}
                autoComplete="off"
              />
              {query && (
                <button
                  type="button"
                  aria-label="Xóa từ khóa tìm kiếm"
                  onClick={() => {
                    setQuery("")
                    document.getElementById(`${id}-query`)?.focus()
                  }}
                  className="absolute top-1/2 right-0.5 flex size-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg border-0 bg-transparent text-[var(--ch-label)] hover:text-[var(--ch-ink)]"
                >
                  <XIcon aria-hidden="true" className="size-4" />
                </button>
              )}
            </div>
          </div>

          <div className="min-w-0">
            <label htmlFor={`${id}-category`} className="mb-2 block text-[13px] font-bold" style={{ color: "var(--ch-ink)" }}>
              Nhóm dịch vụ
            </label>
            <select
              id={`${id}-category`}
              name="category"
              className={controlClassName}
              value={category}
              onChange={(event) => {
                setCategory(event.target.value)
                if (event.target.value && event.target.value !== "ve-sinh") setCleaningType("")
              }}
              aria-controls={`${id}-results`}
            >
              <option value="">Tất cả nhóm dịch vụ</option>
              {SERVICE_GROUPS.map((value) => (
                <option key={value} value={value}>
                  {SERVICE_GROUP_LABEL[value]}
                </option>
              ))}
            </select>
          </div>

          <div className="min-w-0">
            <label htmlFor={`${id}-cleaning-type`} className="mb-2 block text-[13px] font-bold" style={{ color: "var(--ch-ink)" }}>
              Loại vệ sinh
            </label>
            <select
              id={`${id}-cleaning-type`}
              className={controlClassName}
              value={cleaningType}
              onChange={(event) => setCleaningType(event.target.value)}
              disabled={Boolean(category && category !== "ve-sinh")}
              aria-controls={`${id}-results`}
            >
              <option value="">Tất cả loại vệ sinh</option>
              {Object.entries(CLEANING_TYPE_LABEL).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          <div className="min-w-0">
            <label htmlFor={`${id}-sort`} className="mb-2 block text-[13px] font-bold" style={{ color: "var(--ch-ink)" }}>
              Sắp xếp
            </label>
            <select
              id={`${id}-sort`}
              name="sort"
              className={controlClassName}
              value={sort}
              onChange={(event) => setSort(event.target.value)}
              disabled={!activeServices.length}
              aria-controls={`${id}-results`}
            >
              <option value="">Mặc định</option>
              <option value="up">Giá tăng dần</option>
              <option value="down">Giá giảm dần</option>
            </select>
          </div>

          <button type="submit" className="ch-b-btn-primary h-[50px] px-5 text-sm sm:col-span-2 xl:col-span-1">
            <span>Tìm kiếm</span>
            <SearchIcon aria-hidden="true" className="size-4" />
          </button>
        </form>
      </div>

      <div
        className="mb-6 flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b-[1.5px] pb-4"
        style={{ borderColor: "var(--ch-line)" }}
      >
        <p className="m-0 text-sm" style={{ color: "var(--ch-muted-b)" }} role="status" aria-live="polite" aria-atomic="true">
          {searching ? (
            "Đang tìm dịch vụ..."
          ) : currentSearch.error ? (
            "Chưa thể tải kết quả tìm kiếm"
          ) : result.length ? (
            <>
              Tìm thấy <strong className="font-bold text-[var(--ch-ink)]">{result.length}</strong> dịch vụ
              {hasFilters ? " phù hợp" : " đang cung cấp"}
            </>
          ) : (
            "Không có dịch vụ để hiển thị"
          )}
        </p>
        {hasFilters && (
          <button
            type="button"
            onClick={resetFilters}
            className="ch-b-nav-link inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg border-0 bg-transparent px-3 text-sm font-bold"
            style={{ color: "var(--ch-blue-hover)" }}
          >
            <XIcon aria-hidden="true" className="size-4" />
            <span>Xóa bộ lọc</span>
          </button>
        )}
      </div>

      <div id={`${id}-results`} aria-busy={searching}>
        {searching ? (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3" role="status" aria-label="Đang tải kết quả tìm kiếm">
            {[0, 1, 2].map((item) => <ServiceCardSkeleton key={item} />)}
          </div>
        ) : currentSearch.error ? (
          <div
            role="alert"
            className="rounded-[var(--ch-radius-card)] border-[1.5px] p-6"
            style={{ borderColor: "var(--ch-line)", backgroundColor: "var(--ch-surface-alt)" }}
          >
            <h2 className="m-0 text-xl font-bold" style={{ color: "var(--ch-ink)" }}>
              Chưa thể tìm dịch vụ
            </h2>
            <p className="my-4 text-sm leading-7" style={{ color: "var(--ch-muted-b)" }}>
              {currentSearch.error}
            </p>
            <button
              type="button"
              className="ch-b-btn-ghost h-12 px-5 text-sm"
              onClick={() => {
                setSearch({ key: "", items: [] })
                setRetry((value) => value + 1)
              }}
            >
              Thử lại
            </button>
          </div>
        ) : result.length > 0 ? (
          <div className="grid items-stretch gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {result.map((service) => (
              <ServiceCard key={service.id} service={service} showBooking headingLevel="h2" />
            ))}
          </div>
        ) : (
          <div
            className="flex flex-col items-center rounded-[var(--ch-radius-card)] border-[1.5px] border-dashed px-5 py-14 text-center sm:px-8"
            style={{ borderColor: "var(--ch-line-strong)", backgroundColor: "var(--ch-surface-alt)" }}
            aria-labelledby={`${id}-empty-heading`}
          >
            <span
              className="mb-5 flex size-14 items-center justify-center rounded-[var(--ch-radius-index)] text-white"
              style={{ backgroundColor: "var(--ch-ink)" }}
            >
              {activeServices.length ? (
                <SearchIcon aria-hidden="true" className="size-6" />
              ) : (
                <SlidersHorizontalIcon aria-hidden="true" className="size-6" />
              )}
            </span>
            <h2 id={`${id}-empty-heading`} className="m-0 text-xl leading-7 font-bold" style={{ color: "var(--ch-ink)" }}>
              {activeServices.length ? "Chưa tìm thấy dịch vụ phù hợp" : "Hiện chưa có dịch vụ đang cung cấp"}
            </h2>
            <p className="m-0 mt-3 max-w-md text-sm leading-6" style={{ color: "var(--ch-muted-b)" }}>
              {activeServices.length
                ? "Thử một từ khóa khác hoặc xóa bộ lọc để xem các dịch vụ đang có."
                : "Vui lòng quay lại sau để xem danh sách dịch vụ của CleanHome."}
            </p>
            {activeServices.length > 0 && (
              <button type="button" className="ch-b-btn-primary mt-6 h-12 px-6 text-[15px]" onClick={resetFilters}>
                Xem tất cả dịch vụ
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  )
}
