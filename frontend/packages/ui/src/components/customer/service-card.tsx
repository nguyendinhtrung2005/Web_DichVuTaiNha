"use client"

import { useState } from "react"
import { CustomerImage as Image } from "./customer-image"
import Link from "next/link"
import { ArrowRightIcon } from "lucide-react"
import { CLEANING_TYPE_LABEL, cleaningTypeOf, serviceGroupLabel } from "@/lib/service-taxonomy"
import { formatCurrency } from "@/lib/format"
import type { Service } from "@/lib/types"
import { servicePhoto } from "./service-photography"
import { Skeleton } from "@/components/ui/skeleton"

export function ServiceCard({
  service,
  showBooking = false,
  headingLevel = "h3",
}: {
  service: Service
  showBooking?: boolean
  headingLevel?: "h2" | "h3"
}) {
  const [failedImage, setFailedImage] = useState<string | null>(null)
  const image = servicePhoto(service)
  const Heading = headingLevel
  const cleaningType = cleaningTypeOf(service)

  return (
    <article
      className="ch-service-card group flex h-full min-w-0 flex-col overflow-hidden rounded-[var(--ch-radius-card)] border border-[var(--ch-line)] bg-[var(--ch-surface)]"
    >
      <Link href={`/dich-vu/${service.slug}`} aria-label={`Xem ${service.name}`} className="relative block aspect-[3/2] overflow-hidden" style={{ backgroundColor: "var(--ch-surface-alt)" }}>
        <Image
          src={failedImage === image ? "/placeholder.svg" : image}
          alt={service.name}
          fill
          sizes="(min-width: 1280px) 360px, (min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
          className="object-cover"
          onError={() => setFailedImage(image)}
        />
      </Link>

      <div className="flex flex-1 flex-col p-5">
        <div className="space-y-1.5 pb-5">
          <p className="m-0 text-xs leading-5 font-medium text-[var(--ch-muted-b)]">
            {serviceGroupLabel(service)}{cleaningType ? ` · ${CLEANING_TYPE_LABEL[cleaningType]}` : ""}
          </p>
          <Heading
            className={`m-0 text-[20px] leading-[1.3] font-bold tracking-[-0.01em] ${showBooking ? "min-h-[3.25rem]" : ""}`}
            style={{ color: "var(--ch-ink)" }}
          >
            <Link href={`/dich-vu/${service.slug}`} className="rounded-md text-inherit no-underline hover:text-[var(--ch-blue-hover)]">{service.name}</Link>
          </Heading>
          <p className="m-0 line-clamp-2 min-h-12 text-sm leading-6" style={{ color: "var(--ch-muted-b)" }}>
            {service.shortDesc}
          </p>
        </div>

        <div className="mt-auto border-t pt-4" style={{ borderColor: "var(--ch-line)" }}>
          <p className="m-0 text-[13px] font-semibold" style={{ color: "var(--ch-label)" }}>
            {service.pricingModeKnown === false
              ? "Giá tham khảo, cần xác nhận"
              : service.pricingMode === "fixed"
                ? "Giá cố định"
                : service.pricingMode === "survey"
                  ? "Giá tham khảo, cần khảo sát"
                  : "Giá tham khảo từ"}
          </p>
          <p className="m-0 mt-1 text-[22px] font-bold tabular-nums" style={{ color: "var(--ch-ink)" }}>
            {formatCurrency(service.price)}
            <span className="text-sm font-medium" style={{ color: "var(--ch-muted-b)" }}>
              {" "}
              / {service.unit}
            </span>
          </p>
          <p className="m-0 mt-2 text-xs leading-5 text-[var(--ch-muted-b)]">
            {service.minimumQuantityKnown === false
              ? "Mức đặt tối thiểu cần được xác nhận"
              : `Đặt tối thiểu ${service.minQuantity} ${service.unit}`}
          </p>

          <div className="mt-4 flex flex-col gap-2.5">
            <Link
              href={`/dich-vu/${service.slug}`}
              aria-label={`Xem chi tiết ${service.name}`}
              className="ch-b-btn-ghost h-12 w-full justify-between px-4 text-sm"
            >
              <span>Xem chi tiết</span>
              <ArrowRightIcon aria-hidden="true" className="size-4" strokeWidth={2.2} />
            </Link>
            {showBooking && (
              <Link
                href={`/dat-dich-vu/${service.id}`}
                aria-label={`Đặt dịch vụ ${service.name}`}
                className="ch-b-btn-primary h-12 w-full justify-between px-4 text-sm"
              >
                <span>Đặt dịch vụ</span>
                <ArrowRightIcon aria-hidden="true" className="size-4" strokeWidth={2.2} />
              </Link>
            )}
          </div>
        </div>
      </div>
    </article>
  )
}

export function ServiceCardSkeleton() {
  return (
    <div aria-hidden="true" className="overflow-hidden rounded-[var(--ch-radius-card)] border border-[var(--ch-line)] bg-white">
      <Skeleton className="aspect-[3/2] w-full rounded-none" />
      <div className="space-y-4 p-5">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-6 w-3/4" />
        <Skeleton className="h-12 w-full" />
        <div className="space-y-3 border-t border-[var(--ch-line)] pt-4">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-7 w-40 max-w-full" />
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-12 w-full" />
        </div>
      </div>
    </div>
  )
}
