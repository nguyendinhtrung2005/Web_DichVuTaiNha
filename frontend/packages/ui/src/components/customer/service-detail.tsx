"use client"

import { useState } from "react"
import { CustomerImage as Image } from "./customer-image"
import Link from "next/link"
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  ChevronLeftIcon,
  CalendarDaysIcon,
  CheckIcon,
  ChevronRightIcon,
  ClipboardListIcon,
  HouseIcon,
  ListChecksIcon,
  MinusIcon,
  UserRoundIcon,
} from "lucide-react"
import { ServiceCard } from "@/components/customer/service-card"
import { formatCurrency } from "@/lib/format"
import type { Service } from "@/lib/types"
import { ProductSuggestions } from "@/components/customer/product-pages"
import { ServiceRatingSummary } from "./service-rating-summary"
import { serviceGallery } from "./service-photography"
import { CLEANING_TYPE_LABEL, cleaningTypeOf, serviceGroupOf, serviceGroupLabel, serviceRequiresHouseDetails } from "@/lib/service-taxonomy"

const PREPARATION = [
  {
    icon: UserRoundIcon,
    title: "Thông tin liên hệ",
    description: "Họ tên, số điện thoại và địa chỉ nơi thực hiện dịch vụ.",
  },
  {
    icon: HouseIcon,
    title: "Thông tin nhà ở",
    description: "Loại nhà, diện tích, số phòng, số tầng và thông tin về thú cưng nếu có.",
  },
  {
    icon: CalendarDaysIcon,
    title: "Lịch hẹn và ghi chú",
    description: "Ngày giờ bạn muốn đặt và những yêu cầu đặc biệt cần lưu ý.",
  },
]

function WorkList({
  title,
  items,
  excluded = false,
}: {
  title: string
  items: string[]
  excluded?: boolean
}) {
  const visibleItems = items.filter((item) => item.trim())
  if (!visibleItems.length) return null
  const Icon = excluded ? MinusIcon : CheckIcon

  return (
    <section
      className="h-full min-w-0 rounded-[var(--ch-radius-card)] border-[1.5px] bg-[var(--ch-surface)] p-6"
      style={{ borderColor: "var(--ch-line)" }}
    >
      <h2 className="m-0 mb-5 text-[20px] leading-7 font-bold" style={{ color: "var(--ch-ink)" }}>
        {title}
      </h2>
      <ul className="m-0 grid list-none gap-4 p-0">
        {visibleItems.map((item, index) => (
          <li key={`${index}-${item}`} className="flex min-w-0 items-start gap-3">
            <span
              className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full"
              style={
                excluded
                  ? { backgroundColor: "var(--ch-status-neutral-bg)", color: "var(--ch-status-neutral-fg)" }
                  : { backgroundColor: "var(--ch-tint-bg)", color: "var(--ch-blue-hover)" }
              }
            >
              <Icon aria-hidden="true" className="size-3.5" strokeWidth={2.2} />
            </span>
            <span className="min-w-0 break-words text-[15px] leading-6" style={{ color: "var(--ch-muted-b)" }}>
              {item}
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}

export function ServiceDetail({
  service,
  relatedServices,
}: {
  service: Service
  relatedServices: Service[]
}) {
  const [failedImage, setFailedImage] = useState<string | null>(null)
  const gallery = serviceGallery(service)
  const [selectedPhoto, setSelectedPhoto] = useState(0)
  const photo = gallery[selectedPhoto] ?? gallery[0]
  const image = photo.src
  const related = relatedServices
    .filter((item) => item.id !== service.id && serviceGroupOf(item) === serviceGroupOf(service) && item.status === "active")
    .slice(0, 3)
  const description = service.description.split(/\n+/).map((paragraph) => paragraph.trim()).filter(Boolean)
  const isActive = service.status === "active"
  const hasScope = service.scope.some((item) => item.trim())
  const hasIncluded = service.included.some((item) => item.trim())
  const hasExcluded = service.excluded.some((item) => item.trim())
  const priceTitle =
    service.pricingModeKnown === false
      ? "Giá tham khảo, cần xác nhận"
      : service.pricingMode === "fixed"
        ? "Giá cố định"
        : service.pricingMode === "survey"
          ? "Giá tham khảo, cần khảo sát"
          : "Giá tham khảo"
  const priceNote =
    service.pricingModeKnown === false
      ? "Mức giá này cần được CleanHome xác nhận cùng phạm vi công việc trước khi thực hiện."
      : service.pricingMode === "fixed"
        ? "Tổng giá được tính theo số lượng bạn chọn."
        : service.pricingMode === "survey"
          ? "Giá cuối cùng cần khảo sát và được xác nhận trước khi thực hiện."
          : "Giá cuối cùng có thể cần xác nhận sau khi CleanHome khảo sát; số tiền trên chỉ là mức tham khảo."

  return (
    <div className="ch-b-container pt-6 pb-16 md:pt-8 md:pb-24">
      <nav aria-label="Đường dẫn trang" className="mb-8 text-sm md:mb-10" style={{ color: "var(--ch-muted-b)" }}>
        <ol className="m-0 flex list-none flex-wrap items-center gap-x-2 gap-y-1 p-0">
          <li>
            <Link href="/" className="inline-flex min-h-11 items-center rounded-md font-semibold no-underline hover:text-[var(--ch-blue-hover)]" style={{ color: "var(--ch-muted-b)" }}>
              Trang chủ
            </Link>
          </li>
          <li aria-hidden="true">
            <ChevronRightIcon className="size-3.5" />
          </li>
          <li>
            <Link href="/dich-vu" className="inline-flex min-h-11 items-center rounded-md font-semibold no-underline hover:text-[var(--ch-blue-hover)]" style={{ color: "var(--ch-muted-b)" }}>
              Dịch vụ
            </Link>
          </li>
          <li aria-hidden="true">
            <ChevronRightIcon className="size-3.5" />
          </li>
          <li aria-current="page" className="min-w-0 break-words font-bold" style={{ color: "var(--ch-ink)" }}>
            {service.name}
          </li>
        </ol>
      </nav>

      <header className="mb-8 max-w-3xl md:mb-10">
        <span
          className="mb-4 inline-flex items-center rounded-[var(--ch-radius-pill)] border-[1.5px] px-3.5 py-1.5 text-[13px] font-bold"
          style={{
            backgroundColor: "var(--ch-tint-bg)",
            borderColor: "var(--ch-tint-border)",
            color: "var(--ch-blue-hover)",
          }}
        >
          {serviceGroupLabel(service)}
        </span>
        {service.categoryName && service.categoryName !== service.groupName && (
          <p className="m-0 mb-2 text-sm font-semibold" style={{ color: "var(--ch-label)" }}>
            Danh mục: {service.categoryName}
          </p>
        )}
        {cleaningTypeOf(service) && (
          <p className="m-0 mb-2 text-sm font-bold" style={{ color: "var(--ch-blue-hover)" }}>
            {CLEANING_TYPE_LABEL[cleaningTypeOf(service)!]}
          </p>
        )}
        <h1
          className="m-0 break-words text-[34px] leading-[1.1] font-extrabold tracking-[-0.03em] md:text-[44px]"
          style={{ color: "var(--ch-ink)" }}
        >
          {service.name}
        </h1>
        <p className="m-0 mt-4 text-base leading-[1.65] md:text-[18px]" style={{ color: "var(--ch-muted-b)" }}>
          {service.shortDesc}
        </p>

        <div
          className="mt-6 flex flex-col items-start gap-4 rounded-[var(--ch-radius-card)] border-[1.5px] p-5 lg:hidden"
          style={{ borderColor: "var(--ch-line)", backgroundColor: "var(--ch-surface-alt)" }}
        >
          <p className="m-0 text-sm" style={{ color: "var(--ch-muted-b)" }}>
            {priceTitle}:{" "}
            <span className="text-lg font-extrabold tabular-nums" style={{ color: "var(--ch-blue-hover)" }}>
              {formatCurrency(service.price)}
            </span>{" "}
            / {service.unit}
          </p>
          <p className="m-0 text-sm leading-6" style={{ color: "var(--ch-muted-b)" }}>
            {priceNote}
          </p>
          {isActive ? (
            <Link href={`/dat-dich-vu/${service.id}`} className="ch-b-btn-primary h-[52px] w-full px-6 text-base sm:w-auto">
              <span>Đặt dịch vụ ngay</span>
              <ArrowRightIcon aria-hidden="true" className="size-5" strokeWidth={2.2} />
            </Link>
          ) : (
            <p role="status" className="m-0 text-sm font-semibold" style={{ color: "var(--ch-muted-b)" }}>
              Dịch vụ đang tạm ngừng cung cấp.
            </p>
          )}
        </div>
      </header>

      <div className="grid min-w-0 items-start gap-8 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-10">
        <div className="min-w-0 space-y-8 md:space-y-10">
          <section aria-label={`Bộ ảnh ${service.name}`} className="min-w-0">
            <div
              className="relative aspect-[16/10] overflow-hidden rounded-[var(--ch-radius-card)] border-[1.5px]"
              style={{ borderColor: "var(--ch-line)", backgroundColor: "var(--ch-surface-alt)" }}
            >
              <Image
                src={failedImage === image ? "/placeholder.svg" : image}
                alt={photo.alt}
                fill
                preload
                sizes="(min-width: 1152px) 744px, (min-width: 1024px) calc(100vw - 408px), (min-width: 640px) calc(100vw - 48px), calc(100vw - 32px)"
                className="object-cover"
                onError={() => setFailedImage(image)}
              />
            </div>
            <div className="mt-3 flex items-center justify-between gap-3">
              <p className="m-0 text-xs leading-5 text-[var(--ch-muted-b)]" role="status" aria-live="polite">
                {selectedPhoto + 1}/{gallery.length} · {photo.caption}
              </p>
              <div className="flex shrink-0 gap-2">
                <button type="button" className="ch-gallery-control" aria-label="Xem ảnh trước" onClick={() => setSelectedPhoto((value) => (value - 1 + gallery.length) % gallery.length)}><ChevronLeftIcon aria-hidden="true" className="size-4" /></button>
                <button type="button" className="ch-gallery-control" aria-label="Xem ảnh tiếp theo" onClick={() => setSelectedPhoto((value) => (value + 1) % gallery.length)}><ChevronRightIcon aria-hidden="true" className="size-4" /></button>
              </div>
            </div>
            <div className="mt-3 grid grid-cols-3 gap-3">
              {gallery.map((item, index) => (
                <button key={item.src} type="button" aria-label={`Xem ảnh ${index + 1}: ${item.caption}`} aria-pressed={index === selectedPhoto} onClick={() => setSelectedPhoto(index)}
                  className="relative aspect-[3/2] min-h-11 min-w-0 cursor-pointer overflow-hidden rounded-xl border-2 bg-[var(--ch-surface-alt)]"
                  style={{ borderColor: index === selectedPhoto ? "var(--ch-blue)" : "transparent" }}>
                  <Image src={failedImage === item.src ? "/placeholder.svg" : item.src} alt="" fill sizes="(min-width: 1024px) 220px, 30vw" className="object-cover" onError={() => setFailedImage(item.src)} />
                </button>
              ))}
            </div>
          </section>

          {description.length > 0 && (
            <section
              aria-labelledby="service-introduction-heading"
              className="border-t-[1.5px] pt-8"
              style={{ borderColor: "var(--ch-line)" }}
            >
              <h2
                id="service-introduction-heading"
                className="m-0 mb-4 text-[22px] leading-7 font-bold md:text-[26px]"
                style={{ color: "var(--ch-ink)" }}
              >
                Về dịch vụ này
              </h2>
              <div className="space-y-4">
                {description.map((paragraph, index) => (
                  <p key={`${index}-${paragraph}`} className="m-0 break-words text-base leading-[1.7]" style={{ color: "var(--ch-muted-b)" }}>
                    {paragraph}
                  </p>
                ))}
              </div>
            </section>
          )}

          {hasScope ? (
            <section
              aria-labelledby="service-scope-heading"
              className="rounded-[var(--ch-radius-card)] border-[1.5px] p-6 sm:p-7"
              style={{ backgroundColor: "var(--ch-tint-bg)", borderColor: "var(--ch-tint-border)" }}
            >
              <div className="mb-5 flex items-center gap-3">
                <ListChecksIcon aria-hidden="true" className="size-5 shrink-0" style={{ color: "var(--ch-blue-hover)" }} />
                <h2 id="service-scope-heading" className="m-0 text-[21px] leading-7 font-bold" style={{ color: "var(--ch-ink)" }}>
                  Phạm vi công việc
                </h2>
              </div>
              <ul className="m-0 grid list-none gap-4 p-0">
                {service.scope
                  .filter((item) => item.trim())
                  .map((item, index) => (
                    <li
                      key={`${index}-${item}`}
                      className="flex min-w-0 items-start gap-3 text-[15px] leading-6 sm:text-base sm:leading-7"
                      style={{ color: "var(--ch-ink)" }}
                    >
                      <CheckIcon aria-hidden="true" className="mt-1 size-4 shrink-0 text-[var(--ch-blue)]" strokeWidth={2.2} />
                      <span className="min-w-0 break-words">{item}</span>
                    </li>
                  ))}
              </ul>
            </section>
          ) : (
            <p
              className="m-0 rounded-[var(--ch-radius-input)] border-[1.5px] border-dashed p-4 text-sm"
              style={{ borderColor: "var(--ch-line-strong)", color: "var(--ch-muted-b)" }}
            >
              Phạm vi công việc đang được cập nhật trong danh mục dịch vụ.
            </p>
          )}

          {(hasIncluded || hasExcluded) && (
            <div className={`grid min-w-0 gap-5 ${hasIncluded && hasExcluded ? "sm:grid-cols-2" : ""}`}>
              <WorkList title="Đã bao gồm" items={service.included} />
              <WorkList title="Chưa bao gồm" items={service.excluded} excluded />
            </div>
          )}
          {!hasIncluded && !hasExcluded && (
            <p
              className="m-0 rounded-[var(--ch-radius-input)] border-[1.5px] border-dashed p-4 text-sm"
              style={{ borderColor: "var(--ch-line-strong)", color: "var(--ch-muted-b)" }}
            >
              Thông tin bao gồm và không bao gồm chưa được cung cấp cho dịch vụ này.
            </p>
          )}
          <ServiceRatingSummary serviceId={service.id} />
        </div>

        <aside aria-label="Giá và đặt dịch vụ" className="min-w-0 space-y-6 lg:sticky lg:top-24">
          <div
            className="ch-booking-summary rounded-[var(--ch-radius-panel)] p-6 sm:p-7"
            style={{ color: "var(--ch-ink)" }}
          >
            <h2 className="m-0 text-[13px] font-bold tracking-[0.08em] uppercase" style={{ color: "var(--ch-blue-hover)" }}>
              {priceTitle}
            </h2>
            <p className="m-0 mt-3 flex flex-wrap items-baseline gap-x-2 gap-y-1">
              <span className="text-[34px] leading-none font-extrabold tracking-[-0.02em] tabular-nums">
                {formatCurrency(service.price)}
              </span>
              <span className="text-sm font-medium" style={{ color: "var(--ch-muted-b)" }}>
                / {service.unit}
              </span>
            </p>

            <div
              className="mt-5 rounded-[var(--ch-radius-input)] border-[1.5px] px-4 py-3 text-sm leading-6"
              style={{ borderColor: "var(--ch-line)", color: "var(--ch-muted-b)" }}
            >
              {service.minimumQuantityKnown === false ? (
                <>
                  Danh mục chưa cung cấp số lượng tối thiểu; hệ thống hiện yêu cầu ít nhất{" "}
                  <span className="font-bold text-[var(--ch-ink)]">1 {service.unit}</span> để gửi yêu cầu.
                </>
              ) : (
                <>
                  Đặt tối thiểu <span className="font-bold text-[var(--ch-ink)]">{service.minQuantity} {service.unit}</span>.
                </>
              )}
            </div>

            <p className="m-0 mt-4 text-sm leading-6" style={{ color: "var(--ch-muted-b)" }}>
              {priceNote}
            </p>

            <div className="mt-6 border-t-[1.5px] pt-5" style={{ borderColor: "var(--ch-line)" }}>
              {isActive ? (
                <Link href={`/dat-dich-vu/${service.id}`} className="ch-b-btn-primary h-[54px] w-full px-5 text-base">
                  <span>Đặt dịch vụ ngay</span>
                  <ArrowRightIcon aria-hidden="true" className="size-5" strokeWidth={2.2} />
                </Link>
              ) : (
                <div className="space-y-3">
                  <button type="button" disabled className="ch-b-btn-primary h-[54px] w-full px-5 text-base">
                    Đặt dịch vụ ngay
                  </button>
                  <p role="status" className="m-0 text-sm leading-6" style={{ color: "var(--ch-muted-b)" }}>
                    Dịch vụ đang tạm ngừng cung cấp.
                  </p>
                </div>
              )}
            </div>
          </div>

          <section
            aria-labelledby="service-preparation-heading"
            className="rounded-[var(--ch-radius-card)] border-[1.5px] bg-[var(--ch-surface)] p-6"
            style={{ borderColor: "var(--ch-line)" }}
          >
            <div className="mb-5 flex items-start gap-3">
              <span
                className="flex size-9 shrink-0 items-center justify-center rounded-[10px]"
                style={{ backgroundColor: "var(--ch-tint-bg)", color: "var(--ch-blue-hover)" }}
              >
                <ClipboardListIcon aria-hidden="true" className="size-5" />
              </span>
              <h2 id="service-preparation-heading" className="m-0 text-[18px] leading-6 font-bold" style={{ color: "var(--ch-ink)" }}>
                Chuẩn bị trước khi đặt
              </h2>
            </div>
            <ul className="m-0 grid list-none gap-5 p-0">
              {PREPARATION.map(({ icon: Icon, title, description: text }) => (
                <li key={title} className="flex min-w-0 items-start gap-3">
                  <Icon aria-hidden="true" className="mt-1 size-4 shrink-0" style={{ color: "var(--ch-label)" }} />
                  <div className="min-w-0">
                    <h3 className="m-0 text-sm leading-6 font-bold" style={{ color: "var(--ch-ink)" }}>
                      {title}
                    </h3>
                    <p className="m-0 mt-1 text-sm leading-6" style={{ color: "var(--ch-muted-b)" }}>
                      {title === "Thông tin nhà ở" && !serviceRequiresHouseDetails(service)
                        ? "Loại địa điểm thực hiện. Diện tích, số phòng và số tầng là thông tin bổ sung không bắt buộc."
                        : text}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>

      {related.length > 0 && (
        <section
          aria-labelledby="related-services-heading"
          className="mt-16 border-t-[1.5px] pt-12 md:mt-20 md:pt-16"
          style={{ borderColor: "var(--ch-line)" }}
        >
          <div className="mb-8 flex flex-col items-start gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div className="min-w-0">
              <div className="ch-b-eyebrow">Cùng nhóm dịch vụ</div>
              <h2
                id="related-services-heading"
                className="m-0 mt-3 text-[28px] leading-tight font-extrabold md:text-[32px]"
                style={{ color: "var(--ch-ink)" }}
              >
                Dịch vụ liên quan
              </h2>
              <p className="m-0 mt-2 text-sm leading-6" style={{ color: "var(--ch-muted-b)" }}>
                Khám phá thêm trong nhóm {serviceGroupLabel(service).toLowerCase()}.
              </p>
            </div>
            <Link href="/dich-vu" className="ch-b-btn-ghost h-12 px-5 text-[15px]">
              <span>Xem tất cả dịch vụ</span>
              <ArrowRightIcon aria-hidden="true" className="size-4" strokeWidth={2.2} />
            </Link>
          </div>
          <div className="grid min-w-0 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {related.map((item) => (
              <ServiceCard key={item.id} service={item} />
            ))}
          </div>
        </section>
      )}

      <ProductSuggestions serviceId={service.id} />

      <div className="mt-10">
        <Link href="/dich-vu" className="ch-b-btn-ghost h-12 px-5 text-[15px]">
          <ArrowLeftIcon aria-hidden="true" className="size-4" strokeWidth={2.2} />
          <span>Trở về danh sách dịch vụ</span>
        </Link>
      </div>
    </div>
  )
}
