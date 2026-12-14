"use client"

import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  ArrowRightIcon,
  CheckIcon,
  ChevronRightIcon,
  PlusIcon,
  RefreshCwIcon,
  SearchIcon,
  XIcon,
} from "lucide-react"
import { ORDER_STATUS_LABEL } from "@/lib/config"
import { CUSTOMER_API_ENABLED } from "@/lib/env"
import { refreshCustomerData } from "@/lib/customer-api-store"
import { useAppState, useDataStatus } from "@/lib/store"
import { CustomerImage as Image } from "./customer-image"
import { ServiceCard, ServiceCardSkeleton } from "./service-card"
import { HOME_PHOTO } from "./service-photography"
import { customerBookingHref } from "@/components/customer/booking-routing"

function Reveal({ children, className = "" }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const [pending, setPending] = useState(false)

  useEffect(() => {
    const node = ref.current
    if (!node || typeof IntersectionObserver === "undefined") return
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
    const rect = node.getBoundingClientRect()
    if (rect.top <= window.innerHeight * 0.92) return
    setPending(true)
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setPending(false)
          observer.disconnect()
        }
      },
      { threshold: 0.12 }
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  return (
    <div ref={ref} className={`ch-b-reveal ${pending ? "ch-b-reveal-pending" : ""} ${className}`}>
      {children}
    </div>
  )
}

export function Hero() {
  const router = useRouter()
  const formId = useId()
  const state = useAppState()
  const dataStatus = useDataStatus()
  const activeServices = useMemo(
    () => Array.isArray(state?.services) ? state.services.filter((service) => service.status === "active") : [],
    [state?.services]
  )
  const [selectedServiceId, setSelectedServiceId] = useState("")
  const effectiveServiceId = activeServices.find((item) => item.id === selectedServiceId)?.id || activeServices[0]?.id || ""
  const handleQuickStart = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    router.push(customerBookingHref(effectiveServiceId || undefined))
  }

  return (
    <section aria-labelledby="home-heading" className="ch-hero">
      <div className="ch-b-container ch-hero-layout">
        <div className="min-w-0">
          <div className="ch-b-eyebrow">Chăm sóc nhà, chăm chút cuộc sống</div>
          <h1 id="home-heading">
            Nhà sạch hơn.<br /><span className="text-[var(--ch-blue)]">Thảnh thơi hơn.</span>
          </h1>
          <p className="m-0 mt-5 max-w-lg text-base leading-7 text-[var(--ch-muted-b)] lg:text-[17px] lg:leading-8">
            Để việc nhà cho CleanHome. Dành thêm thời gian cho gia đình, cho những điều bạn yêu và cho chính mình.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link href="/dat-dich-vu" className="ch-b-btn-primary h-[52px] px-6 text-[15px]">
              Đặt dịch vụ ngay <ArrowRightIcon aria-hidden="true" className="size-4" />
            </Link>
            <Link href="#dich-vu-noi-bat" className="ch-b-btn-ghost h-[52px] px-6 text-[15px]">Khám phá dịch vụ</Link>
          </div>
          <ul className="m-0 mt-6 flex list-none flex-wrap gap-x-5 gap-y-3 p-0 text-xs leading-5 text-[var(--ch-nav-text)] sm:text-sm">
            {["Giá rõ ràng", "Chủ động chọn lịch", "Dễ dàng theo dõi"].map((item) => (
              <li key={item} className="flex items-center gap-2"><CheckIcon aria-hidden="true" className="size-4 shrink-0 text-[var(--ch-blue)]" />{item}</li>
            ))}
          </ul>
          <form onSubmit={handleQuickStart} className="ch-quick-booking" aria-label="Chọn nhanh dịch vụ">
            <label htmlFor={`${formId}-service`} className="mb-2 block text-sm font-medium">Hôm nay, bạn cần giúp gì?</label>
            <div className="flex min-w-0 gap-2">
              <select id={`${formId}-service`} value={effectiveServiceId} onChange={(event) => setSelectedServiceId(event.target.value)} disabled={!activeServices.length}
                className="h-[50px] min-w-0 flex-1 rounded-xl border border-[var(--ch-input-border)] bg-white px-3 text-sm disabled:text-[var(--ch-muted-b)]">
                {!activeServices.length && <option value="">{dataStatus.status === "unavailable" ? "Chưa tải được dịch vụ" : state ? "Xem danh mục dịch vụ" : "Đang tải dịch vụ…"}</option>}
                {activeServices.map((service) => <option key={service.id} value={service.id}>{service.name}</option>)}
              </select>
              <button type="submit" className="ch-b-btn-primary h-[50px] shrink-0 px-4 text-sm" aria-label="Tiếp tục đặt dịch vụ đã chọn">
                <span className="hidden sm:inline">Tiếp tục</span><ArrowRightIcon aria-hidden="true" className="size-5" />
              </button>
            </div>
          </form>
        </div>
        <figure className="ch-hero-photo m-0">
          <Image src={HOME_PHOTO} alt="Phòng khách ngập ánh sáng tự nhiên, sofa êm và bàn gỗ cạnh cây xanh" fill preload sizes="(min-width: 1240px) 575px, (min-width: 768px) 48vw, 100vw" className="object-cover" />
          <figcaption className="ch-hero-caption">
            <p className="m-0 text-sm font-semibold">Một ngôi nhà sạch. Một ngày nhẹ tênh.</p>
            <p className="m-0 mt-1 text-xs leading-5 text-[var(--ch-muted-b)]">Bắt đầu từ những điều nhỏ nhất.</p>
          </figcaption>
        </figure>
      </div>
    </section>
  )
}

export function ServiceTicker() {
  const state = useAppState()
  const services = Array.isArray(state?.services) ? state.services.filter((service) => service.status === "active").slice(0, 6) : []
  if (!services.length) return null
  return (
    <nav aria-label="Khám phá nhanh dịch vụ" className="border-y border-[var(--ch-line)] bg-white">
      <div className="ch-b-container flex flex-wrap gap-3 py-6">
        {services.map((service) => <Link key={service.id} href={`/dich-vu/${service.slug}`} className="ch-category-link">{service.name}<ChevronRightIcon aria-hidden="true" className="size-4 shrink-0 text-[var(--ch-muted-b)]" /></Link>)}
      </div>
    </nav>
  )
}

const COMMITMENTS = [
  {
    num: "01",
    title: "Báo giá rõ ràng",
    desc: "Xem giá và phạm vi công việc trước khi gửi yêu cầu.",
  },
  {
    num: "02",
    title: "Theo dõi từng bước",
    desc: "Trạng thái đơn hiển thị theo dòng thời gian dễ hiểu.",
  },
  {
    num: "03",
    title: "Đánh giá minh bạch",
    desc: "Sau khi hoàn thành, bạn có thể gửi đánh giá cho đơn của mình.",
  },
  {
    num: "04",
    title: "Chủ động thay đổi",
    desc: "Gửi yêu cầu hủy ngay trong trang chi tiết đơn khi chưa thực hiện.",
  },
]

export function BenefitsSection() {
  return (
    <section id="cam-ket" aria-labelledby="benefits-heading" className="ch-home-section bg-white">
      <div className="ch-b-container">
        <div className="max-w-2xl">
          <div className="ch-b-eyebrow">An tâm từ lúc đặt lịch</div>
          <h2 id="benefits-heading" className="ch-section-heading">Việc nhà nhẹ đi, sự an tâm ở lại.</h2>
          <p className="m-0 mt-4 text-base leading-7 text-[var(--ch-muted-b)]">Từ xem giá đến theo dõi tiến độ, mọi thông tin cần thiết luôn ở trong tầm tay.</p>
        </div>
        <div className="mt-10 grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          {COMMITMENTS.map((item) => (
            <div key={item.num} className="ch-step-card">
              <span className="text-sm font-medium text-[var(--ch-blue)]" aria-hidden="true">{item.num}</span>
              <h3 className="m-0 mt-4 text-lg font-semibold">{item.title}</h3>
              <p className="m-0 mt-3 text-sm leading-7 text-[var(--ch-muted-b)]">{item.desc}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

export function FeaturedServices() {
  const searchId = useId()
  const state = useAppState()
  const [query, setQuery] = useState("")
  const [retrying, setRetrying] = useState(false)

  const dataStatus = useDataStatus()
  const servicesLoaded = Boolean(state) || dataStatus.status === "unavailable"
  const servicesInvalid = dataStatus.status === "unavailable" || Boolean(state && !Array.isArray(state.services))
  const activeServices = useMemo(
    () => (Array.isArray(state?.services) ? state.services.filter((service) => service.status === "active") : []),
    [state?.services]
  )

  const filteredServices = useMemo(() => {
    const normalized = query.trim().toLowerCase()
    const list = normalized
      ? activeServices.filter(
          (service) =>
            service.name.toLowerCase().includes(normalized) ||
            service.shortDesc.toLowerCase().includes(normalized)
        )
      : activeServices
    return list.slice(0, 6)
  }, [activeServices, query])

  const handleRetry = async () => {
    if (!CUSTOMER_API_ENABLED) {
      window.location.reload()
      return
    }
    setRetrying(true)
    try {
      await refreshCustomerData(true)
    } finally {
      setRetrying(false)
    }
  }

  return (
    <section
      id="dich-vu-noi-bat"
      aria-labelledby="featured-heading"
      className="ch-home-section scroll-mt-24 bg-[var(--ch-surface-alt)]"
    >
      <Reveal className="ch-b-container">
        <div className="mb-10 flex flex-wrap items-end justify-between gap-6">
          <div className="min-w-0 flex-1 basis-[460px]">
            <div className="ch-b-eyebrow">Dành cho ngôi nhà của bạn</div>
            <h2
              id="featured-heading"
              className="m-0 mt-3.5 text-[32px] leading-[1.12] font-extrabold tracking-[-0.025em] sm:text-[40px] lg:text-[44px]"
              style={{ color: "var(--ch-ink)" }}
            >
              Một chút chăm sóc, khác biệt mỗi ngày
            </h2>
            <p className="m-0 mt-3 text-base leading-[1.6]" style={{ color: "var(--ch-muted-b)" }}>
              Tìm sự giúp đỡ phù hợp, từ dọn dẹp thường ngày đến chăm sóc từng góc nhỏ.
            </p>
          </div>

          <div className="relative w-full max-w-[340px] flex-1 basis-[280px]">
            <label htmlFor={searchId} className="sr-only">
              Tìm dịch vụ
            </label>
            <SearchIcon
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2"
              style={{ color: "var(--ch-label)" }}
            />
            <input
              id={searchId}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Tìm dịch vụ"
              className="h-[50px] w-full rounded-[var(--ch-radius-input)] border-[1.5px] bg-white pr-11 pl-11.5 text-[15px] font-medium text-[var(--ch-ink)] placeholder:text-[var(--ch-label)] [&::-webkit-search-cancel-button]:appearance-none"
              style={{ borderColor: "var(--ch-input-border)" }}
            />
            {query && (
              <button
                type="button"
                aria-label="Xóa từ khóa tìm dịch vụ"
                onClick={() => setQuery("")}
                className="absolute top-1/2 right-0.5 flex size-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg border-0 bg-transparent text-[var(--ch-label)] hover:text-[var(--ch-ink)]"
              >
                <XIcon aria-hidden="true" className="size-4" />
              </button>
            )}
          </div>
        </div>

        {!servicesLoaded ? (
          <div role="status" aria-live="polite">
            <span className="sr-only">Đang tải danh sách dịch vụ.</span>
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">{[0, 1, 2].map((item) => <ServiceCardSkeleton key={item} />)}</div>
          </div>
        ) : servicesInvalid ? (
          <div
            role="alert"
            className="rounded-[var(--ch-radius-card)] border-[1.5px] p-8 text-center"
            style={{ borderColor: "var(--ch-line)", backgroundColor: "var(--ch-surface-alt)" }}
          >
            <p className="m-0 text-base font-semibold" style={{ color: "var(--ch-ink)" }}>
              Chưa thể tải danh sách dịch vụ
            </p>
            <p className="m-0 mt-2 text-sm" style={{ color: "var(--ch-muted-b)" }}>
              Chưa thể kết nối để lấy danh mục. Vui lòng thử lại sau ít phút.
            </p>
            <button
              type="button"
              disabled={retrying}
              onClick={() => void handleRetry()}
              className="ch-b-btn-ghost mt-5 h-12 px-5 text-sm"
            >
              <RefreshCwIcon aria-hidden="true" className="size-4" />
              <span>{retrying ? "Đang thử lại..." : "Thử lại"}</span>
            </button>
          </div>
        ) : filteredServices.length ? (
          <div className="grid items-stretch gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {filteredServices.map((service) => <ServiceCard key={service.id} service={service} />)}
          </div>
        ) : (
          <div
            className="rounded-[var(--ch-radius-card)] border-[1.5px] border-dashed px-6 py-12 text-center"
            style={{ borderColor: "var(--ch-line-strong)", backgroundColor: "var(--ch-surface-alt)" }}
          >
            <p className="m-0 text-base font-semibold" style={{ color: "var(--ch-ink)" }}>
              {activeServices.length ? "Không tìm thấy dịch vụ khớp từ khóa" : "Chưa có dịch vụ khả dụng"}
            </p>
            <p className="m-0 mt-2 text-sm" style={{ color: "var(--ch-muted-b)" }}>
              {activeServices.length
                ? "Thử từ khóa khác hoặc mở toàn bộ danh mục dịch vụ."
                : "Danh mục dịch vụ đang được cập nhật."}
            </p>
            {query ? (
              <button type="button" onClick={() => setQuery("")} className="ch-b-btn-ghost mt-5 h-12 px-5 text-sm">
                Xóa bộ lọc tìm kiếm
              </button>
            ) : null}
          </div>
        )}

        <div className="mt-8 flex justify-end">
          <Link href="/dich-vu" className="ch-b-btn-ghost h-[52px] px-6 text-base">
            <span>Xem tất cả dịch vụ</span>
            <ArrowRightIcon aria-hidden="true" className="size-4" strokeWidth={2.2} />
          </Link>
        </div>
      </Reveal>
    </section>
  )
}

const STEPS = [
  {
    title: "Chọn dịch vụ",
    desc: "Xem danh mục, so sánh phạm vi công việc và đơn giá trước khi đặt.",
  },
  {
    title: "Nhập thông tin nhà ở",
    desc: "Địa chỉ, loại nhà, diện tích và các ghi chú cần lưu ý.",
  },
  {
    title: "Chọn ngày giờ",
    desc: "Chọn khung giờ phù hợp với lịch sinh hoạt của gia đình.",
  },
  {
    title: "Kiểm tra và gửi yêu cầu",
    desc: "Xem lại đơn, gửi yêu cầu và theo dõi trạng thái xử lý.",
  },
]

const TRACKER_MILESTONES = [
  { label: ORDER_STATUS_LABEL.pending, detail: "Yêu cầu đã được ghi nhận và đang chờ điều phối viên kiểm tra." },
  { label: ORDER_STATUS_LABEL.confirmed, detail: "Lịch hẹn đã được xác nhận theo khung giờ phù hợp." },
  { label: "Đã phân công nhân viên", detail: "Nhân viên phụ trách được gán cho đơn dịch vụ của bạn." },
  { label: ORDER_STATUS_LABEL.in_progress, detail: "Công việc đang được thực hiện tại địa chỉ đã đặt." },
  { label: `${ORDER_STATUS_LABEL.completed} và đánh giá`, detail: "Đơn hoàn tất; bạn có thể gửi đánh giá chất lượng." },
]

export function ProcessSection() {
  const [activeMilestone, setActiveMilestone] = useState(0)
  const stepHeight = 64
  const markerTop = activeMilestone * stepHeight
  const fillHeight = activeMilestone * stepHeight + 32

  return (
    <section
      id="quy-trinh"
      aria-labelledby="process-heading"
      className="scroll-mt-24 py-20"
      style={{ backgroundColor: "var(--ch-surface-alt)" }}
    >
      <Reveal className="ch-b-container grid items-start gap-12 lg:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)] lg:gap-14">
        <div className="min-w-0">
          <div className="ch-b-eyebrow">Quy trình đặt lịch</div>
          <h2
            id="process-heading"
            className="m-0 mt-3.5 text-[32px] leading-[1.12] font-extrabold tracking-[-0.025em] sm:text-[40px] lg:text-[44px]"
            style={{ color: "var(--ch-ink)" }}
          >
            Đặt lịch dễ dàng, từng bước rõ ràng
          </h2>
          <ol className="m-0 mt-9 flex list-none flex-col p-0">
            {STEPS.map((step, index) => {
              const isLast = index === STEPS.length - 1
              return (
                <li
                  key={step.title}
                  className={`flex gap-5 border-t-[1.5px] py-5.5 ${isLast ? "border-b-[1.5px]" : ""}`}
                  style={{ borderColor: "var(--ch-line-strong)" }}
                >
                  <span
                    className="flex size-11 shrink-0 items-center justify-center rounded-[var(--ch-radius-index)] text-[17px] font-bold text-white tabular-nums"
                    style={{ backgroundColor: isLast ? "var(--ch-blue)" : "var(--ch-ink)" }}
                  >
                    {index + 1}
                  </span>
                  <div>
                    <h3 className="m-0 text-[20px] font-bold" style={{ color: "var(--ch-ink)" }}>
                      {step.title}
                    </h3>
                    <p className="m-0 mt-1.5 text-base leading-[1.55]" style={{ color: "var(--ch-muted-b)" }}>
                      {step.desc}
                    </p>
                  </div>
                </li>
              )
            })}
          </ol>
        </div>

        <div className="mx-auto w-full max-w-[480px] min-w-0">
          <div
            className="rounded-[var(--ch-radius-card)] border-[1.5px] bg-[var(--ch-surface)] p-6 sm:p-7"
            style={{ borderColor: "var(--ch-line)", boxShadow: "var(--ch-shadow-light)" }}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div
                  className="text-[13px] font-bold tracking-[0.08em] uppercase"
                  style={{ color: "var(--ch-label)" }}
                >
                  Tìm hiểu trạng thái đơn
                </div>
                <div className="mt-1 text-[20px] font-bold" style={{ color: "var(--ch-ink)" }}>
                  Các mốc trong một lịch hẹn
                </div>
              </div>
              <span
                className="rounded-[var(--ch-radius-pill)] border px-3 py-1.5 text-[13px] font-bold"
                style={{
                  backgroundColor: "var(--ch-tint-bg)",
                  borderColor: "var(--ch-tint-border)",
                  color: "var(--ch-blue-hover)",
                }}
              >
                Bước {activeMilestone + 1}/{TRACKER_MILESTONES.length}
              </span>
            </div>

            <div className="relative mt-6" style={{ height: `${TRACKER_MILESTONES.length * stepHeight}px` }}>
              <div
                aria-hidden="true"
                className="absolute top-0 bottom-0 left-[14px] w-1 rounded"
                style={{ backgroundColor: "var(--ch-line)" }}
              />
              <div
                aria-hidden="true"
                className="absolute top-0 left-[14px] w-1 rounded transition-[height] duration-200"
                style={{
                  height: `${fillHeight}px`,
                  backgroundColor: "var(--ch-blue)",
                  transitionTimingFunction: "var(--ch-ease)",
                }}
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute right-0 left-[38px] h-16 rounded-[14px] border-[1.5px] transition-[top] duration-200"
                style={{
                  top: `${markerTop}px`,
                  backgroundColor: "var(--ch-tint-bg)",
                  borderColor: "var(--ch-tint-border)",
                  transitionTimingFunction: "var(--ch-ease)",
                }}
              />
              <ol className="relative m-0 list-none p-0">
                {TRACKER_MILESTONES.map((milestone, index) => {
                  const selected = index === activeMilestone
                  return (
                    <li key={milestone.label} className="h-16">
                      <button
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setActiveMilestone(index)}
                        className="relative flex h-full w-full cursor-pointer items-center rounded-[14px] border-0 bg-transparent pl-[52px] pr-4 text-left text-base font-semibold transition-colors"
                        style={{ color: selected ? "var(--ch-blue-hover)" : "var(--ch-ink)" }}
                      >
                        <span
                          aria-hidden="true"
                          className="absolute left-[10px] size-3 rounded-full border-2"
                          style={{
                            backgroundColor: index <= activeMilestone ? "var(--ch-blue)" : "var(--ch-surface)",
                            borderColor: index <= activeMilestone ? "var(--ch-blue)" : "var(--ch-input-border)",
                          }}
                        />
                        <span>{milestone.label}</span>
                      </button>
                    </li>
                  )
                })}
              </ol>
            </div>

            <p
              aria-live="polite"
              className="m-0 mt-4 border-t-[1.5px] pt-4 text-sm leading-[1.6]"
              style={{ borderColor: "var(--ch-line)", color: "var(--ch-muted-b)" }}
            >
              Minh họa quy trình: {TRACKER_MILESTONES[activeMilestone].detail}
            </p>
          </div>
        </div>
      </Reveal>
    </section>
  )
}

const FAQS = [
  {
    question: "Tôi nên chọn dịch vụ nào cho nhà của mình?",
    answer:
      "Dọn nhà theo giờ phù hợp với công việc thường ngày. Tổng vệ sinh hoặc vệ sinh sau xây dựng dành cho nhu cầu làm sạch nhiều khu vực. Bạn cũng có thể chọn riêng dịch vụ sofa, nệm hoặc máy lạnh. Hãy xem phạm vi trên trang chi tiết trước khi đặt.",
  },
  {
    question: "Giá trên website được tính như thế nào?",
    answer:
      "Mỗi dịch vụ có giá tham khảo theo giờ, diện tích hoặc số lượng. Khi chọn khối lượng công việc, bạn sẽ thấy giá dự kiến trong bước đặt lịch.",
  },
  {
    question: "Tôi cần cung cấp thông tin gì khi đặt lịch?",
    answer:
      "Bạn cần thông tin liên hệ, địa chỉ thực hiện, loại nhà và ngày giờ mong muốn. Các thông tin về diện tích, số phòng, số tầng, thú cưng và yêu cầu riêng giúp mô tả rõ công việc cần làm.",
  },
  {
    question: "Tôi xem lại hoặc đặt lại dịch vụ ở đâu?",
    answer:
      "Sau khi đăng nhập, mở Lịch dịch vụ để xem lịch hẹn, trạng thái và chi tiết yêu cầu. Các dịch vụ đã hoàn thành xuất hiện trong Lịch sử. Tại chi tiết dịch vụ đã hoàn thành, bạn có thể chọn Đặt lại và kiểm tra thông tin cho lịch hẹn mới.",
  },
]

export function FaqSection() {
  return (
    <section
      id="cau-hoi-thuong-gap"
      aria-labelledby="faq-heading"
      className="scroll-mt-24 border-b-[1.5px] bg-[var(--ch-surface)] py-20"
      style={{ borderColor: "var(--ch-line)" }}
    >
      <Reveal className="ch-b-container grid gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:gap-14">
        <div>
          <div className="ch-b-eyebrow">Trước khi đặt dịch vụ</div>
          <h2
            id="faq-heading"
            className="m-0 mt-3.5 text-[32px] leading-[1.12] font-extrabold tracking-[-0.025em] sm:text-[40px]"
            style={{ color: "var(--ch-ink)" }}
          >
            Bạn có thể muốn biết
          </h2>
          <p className="m-0 mt-4 max-w-sm text-base leading-[1.6]" style={{ color: "var(--ch-muted-b)" }}>
            Một vài thông tin hữu ích để chọn dịch vụ và chuẩn bị lịch hẹn phù hợp.
          </p>
        </div>

        <div className="border-b-[1.5px]" style={{ borderColor: "var(--ch-line)" }}>
          {FAQS.map((faq) => (
            <details
              key={faq.question}
              name="cleanhome-faq"
              className="group border-t-[1.5px]"
              style={{ borderColor: "var(--ch-line)" }}
            >
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-5 text-base leading-[1.5] font-bold text-[var(--ch-ink)] transition-colors hover:text-[var(--ch-blue-hover)] sm:text-[18px] [&::-webkit-details-marker]:hidden">
                <span>{faq.question}</span>
                <PlusIcon
                  aria-hidden="true"
                  className="size-5 shrink-0 text-[var(--ch-blue)] transition-transform duration-200 group-open:rotate-45"
                />
              </summary>
              <p className="m-0 pb-5 text-base leading-[1.6]" style={{ color: "var(--ch-muted-b)" }}>
                {faq.answer}
              </p>
            </details>
          ))}
        </div>
      </Reveal>
    </section>
  )
}

export function CtaSection() {
  return (
    <section aria-labelledby="cta-heading" className="bg-[var(--ch-surface)] py-20 lg:py-24">
      <Reveal className="ch-b-container flex flex-wrap items-center justify-between gap-8">
        <h2
          id="cta-heading"
          className="m-0 flex-1 basis-[520px] text-[36px] leading-[1.08] font-extrabold tracking-[-0.035em] sm:text-[48px] lg:text-[56px]"
          style={{ color: "var(--ch-ink)" }}
        >
          Thêm thời gian cho những điều bạn yêu.
        </h2>
        <Link
          href="/dat-dich-vu"
          className="ch-b-btn-primary h-[64px] flex-none rounded-[var(--ch-radius-btn-lg)] px-9 text-[18px]"
        >
          <span>Đặt dịch vụ</span>
          <ArrowRightIcon aria-hidden="true" className="size-[22px]" strokeWidth={2.2} />
        </Link>
      </Reveal>
    </section>
  )
}
