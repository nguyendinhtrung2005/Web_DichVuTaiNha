"use client"

import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from "react"
import { CustomerImage as Image } from "./customer-image"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CalendarDaysIcon,
  CheckIcon,
  ClipboardListIcon,
  Clock3Icon,
  HouseIcon,
  LoaderCircleIcon,
  PencilIcon,
  RefreshCwIcon,
} from "lucide-react"
import { toast } from "sonner"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Skeleton } from "@/components/ui/skeleton"
import { useDataStatus } from "@/lib/store"
import { servicePhoto } from "./service-photography"
import { Field, useData } from "../../common"
import { HOUSE_TYPE_LABEL, TIME_SLOTS } from "@/lib/config"
import { formatCurrency } from "@/lib/format"
import { estimateDuration, estimatePrice } from "@/lib/mock-data"
import type { HouseType, Order, Service, User } from "@/lib/types"
import { CLEANING_TYPE_LABEL, cleaningTypeOf, serviceRequiresHouseDetails } from "@/lib/service-taxonomy"
import { saveBookingRequest, type BookingRequest } from "./booking-service"
import { openBookingDraft } from "./booking-draft"
import type { CheckoutMethod as PaymentMethod, PaymentFlow } from "@/lib/payment-ledger"
import { CheckoutPayment } from "./checkout-payment"
import { customerSnapshot, refreshCustomerService } from "@/lib/customer-api-store"
import { bookingDateTime, firstInvalidBookingStep, localDateValue, validateBookingStep, type BookingErrors, type BookingValues } from "./booking-validation"
import { bookingDraftRoute, bookingLoginHref, resolveBookingRoute } from "./booking-routing"

const STEPS = ["Dịch vụ", "Thông tin nhà ở", "Ngày giờ", "Kiểm tra yêu cầu"]
const controlClass =
  "min-h-[50px] w-full min-w-0 rounded-[var(--ch-radius-input)] border-[1.5px] border-[var(--ch-input-border)] bg-white px-3.5 py-2 text-[15px] font-medium text-[var(--ch-ink)] outline-none transition-colors disabled:cursor-not-allowed disabled:bg-[var(--ch-surface-alt)] disabled:opacity-60 aria-invalid:border-[var(--ch-status-danger-fg)]"

function BookingMessage({
  title,
  description,
  error = false,
  href = "/dich-vu",
  action = "Xem danh sách dịch vụ",
}: {
  title: string
  description: string
  error?: boolean
  href?: string
  action?: string
}) {
  return (
    <section className="ch-b-container py-12 md:py-16">
      <div
        className="rounded-[var(--ch-radius-card)] border-[1.5px] border-dashed px-5 py-12 text-center sm:px-8"
        style={{ borderColor: "var(--ch-line-strong)", backgroundColor: "var(--ch-surface-alt)" }}
        role={error ? "alert" : undefined}
      >
        <h1 className="m-0 text-2xl leading-tight font-extrabold sm:text-3xl" style={{ color: "var(--ch-ink)" }}>
          {title}
        </h1>
        <p className="mx-auto mt-4 max-w-lg text-sm leading-7" style={{ color: "var(--ch-muted-b)" }}>
          {description}
        </p>
        <div className="mt-6 flex flex-col items-center gap-3 sm:flex-row sm:justify-center">
          {error && (
            <button type="button" className="ch-b-btn-ghost h-12 px-5 text-[15px]" onClick={() => window.location.reload()}>
              <RefreshCwIcon aria-hidden="true" className="size-4" />
              <span>Tải lại trang</span>
            </button>
          )}
          <Link href={href} className="ch-b-btn-primary h-12 px-6 text-[15px]">
            <span>{action}</span>
            <ArrowRightIcon aria-hidden="true" className="size-4" strokeWidth={2.2} />
          </Link>
        </div>
      </div>
    </section>
  )
}

export function CustomerBooking({ id }: { id?: string }) {
  const { s, user } = useData()
  const dataStatus = useDataStatus()
  const params = useSearchParams()
  const rebookIds = params.getAll("rebook")
  const rebookId = rebookIds.length ? (rebookIds.length === 1 ? rebookIds[0] : "") : undefined
  if (!s && dataStatus.status === "unavailable") {
    return <BookingMessage title="Chưa thể tải thông tin đặt lịch" description="Chưa thể kết nối để lấy dịch vụ. Hãy thử tải lại sau ít phút; yêu cầu đặt lịch chưa được gửi." error />
  }
  if (!s) {
    return (
      <div className="ch-b-container py-12" role="status" aria-label="Đang tải đặt dịch vụ">
        <span className="sr-only">Đang tải thông tin đặt lịch.</span>
        <div aria-hidden="true" className="space-y-7">
          <Skeleton className="h-10 w-2/3" /><Skeleton className="h-5 w-3/4" /><Skeleton className="h-24 w-full" />
          <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
            <div className="space-y-6 rounded-2xl border border-[var(--ch-line)] bg-white p-6"><Skeleton className="h-7 w-1/2" />{[0, 1, 2].map((item) => <Skeleton key={item} className="h-14 w-full" />)}</div>
            <div className="space-y-5 rounded-2xl border border-[var(--ch-line)] bg-white p-6"><Skeleton className="aspect-[4/3] w-full" /><Skeleton className="h-7 w-2/3" /><Skeleton className="h-16 w-full" /></div>
          </div>
        </div>
      </div>
    )
  }
  if (!Array.isArray(s.services)) {
    return <BookingMessage title="Chưa thể tải dịch vụ" description="Vui lòng tải lại trang để thử lại." error />
  }
  if (!user) {
    return (
      <BookingMessage
        title="Đăng nhập để tiếp tục"
        description="Đăng nhập tài khoản khách hàng để lưu yêu cầu của bạn."
        href={bookingLoginHref(id, rebookId)}
        action="Đăng nhập"
      />
    )
  }
  const selection = resolveBookingRoute({
    serviceId: id,
    rebookId,
    services: s.services,
    orders: Array.isArray(s.orders) ? s.orders : [],
    customerId: user.id,
  })
  if (selection.invalidRebook) {
    return (
      <BookingMessage
        title="Không thể đặt lại đơn này"
        description="Đơn không khả dụng để đặt lại hoặc không khớp với dịch vụ trong đường dẫn. Vui lòng mở đơn của bạn và chọn đặt lại từ đó."
        href="/don-cua-toi"
        action="Xem đơn dịch vụ"
      />
    )
  }
  if (rebookId !== undefined && !selection.initialService) {
    return (
      <BookingMessage
        title="Dịch vụ đang tạm ngừng"
        description="Dịch vụ của đơn cũ hiện không còn khả dụng để đặt lại. Bạn có thể xem những dịch vụ đang cung cấp."
      />
    )
  }
  if (!s.services.some((service) => service.status === "active")) {
    return (
      <BookingMessage
        title="Hiện chưa có dịch vụ để đặt"
        description="Vui lòng quay lại sau để xem các dịch vụ đang cung cấp của CleanHome."
      />
    )
  }
  const draftRoute = bookingDraftRoute(id, rebookId)
  return (
    <BookingForm
      key={draftRoute}
      id={id}
      services={s.services}
      initialService={selection.initialService}
      previous={selection.previous}
      draftRoute={draftRoute}
      user={user}
    />
  )
}

function BookingForm({
  id,
  services,
  initialService,
  previous,
  draftRoute,
  user,
}: {
  id?: string
  services: Service[]
  initialService?: Service
  previous?: Order
  draftRoute: string
  user: User
}) {
  const router = useRouter()
  const [draftScope] = useState(() => openBookingDraft(user.id, draftRoute))
  const [restored] = useState(() => draftScope.read())
  const generatedId = useId()
  const active = services.filter((item) => item.status === "active")
  const requestedId = id
  const [values, setValues] = useState<BookingValues>(() => {
  const initial = restored?.values ?? {
    serviceId: initialService?.id || "",

    quantity: String(
      previous?.quantity ?? initialService?.defaultQuantity ?? ""
    ),

    name: previous?.contact.name || user.name || "",
    phone: previous?.contact.phone || user.phone || "",
    address: previous?.contact.address || user.address || "",

    region: previous?.contact.region ?? "",

    houseType:
      previous?.contact.houseType ||
      (initialService && cleaningTypeOf(initialService) === "phong-tro"
        ? "phong-tro"
        : "can-ho"),

    area: String(
      previous?.contact.area ??
        (initialService && serviceRequiresHouseDetails(initialService)
          ? cleaningTypeOf(initialService) === "phong-tro"
            ? 25
            : 60
          : "")
    ),

    rooms: String(
      previous?.contact.rooms ??
        (initialService && serviceRequiresHouseDetails(initialService)
          ? cleaningTypeOf(initialService) === "phong-tro"
            ? 1
            : 2
          : "")
    ),

    floors: String(
      previous?.contact.floors ??
        (initialService && serviceRequiresHouseDetails(initialService)
          ? 1
          : "")
    ),

    hasPets: previous?.contact.hasPets ?? false,

    date: "",
    time: "",

    specialRequest: previous?.specialRequest || "",
  };

  return {
    ...initial,
    region: initial.region ?? previous?.contact.region ?? "",
  };
});
  const [step, setStep] = useState(restored?.step ?? 0)
  const [errors, setErrors] = useState<BookingErrors>({})
  const [submitError, setSubmitError] = useState("")
  const [uncertainSubmission, setUncertainSubmission] = useState(restored?.uncertain ?? false)
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(
    restored?.attempt?.paymentMethod ?? restored?.paymentMethod ?? "cash"
  )
  const [paymentReady, setPaymentReady] = useState(false)
  const [paymentFlow, setPaymentFlow] = useState<PaymentFlow | undefined>(restored?.attempt?.paymentFlow)
  const paymentReadiness = useCallback((ready: boolean, flow?: PaymentFlow) => {
    setPaymentReady(ready)
    setPaymentFlow(flow)
  }, [])
  const [paymentPending, setPaymentPending] = useState(restored?.paymentPending ?? false)
  const [saving, setSaving] = useState(false)
  const [failedImage, setFailedImage] = useState<string | null>(null)
  const submitLock = useRef(false)
  const bookingAttempt = useRef<BookingRequest | null>(restored?.attempt ?? null)
  const finished = useRef(false)
  const mounted = useRef(false)
  const interacted = useRef(false)
  const formRef = useRef<HTMLFormElement>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const service = services.find((item) => item.id === values.serviceId)
  const currentService = service?.status === "active" ? service : undefined
  const requireHouseDetails = Boolean(currentService && serviceRequiresHouseDetails(currentService))
  const quantity = Number(values.quantity)
  const validQuantity = Boolean(
    currentService &&
      values.quantity.trim() &&
      Number.isFinite(quantity) &&
      quantity >= currentService.minQuantity &&
      quantity > 0 &&
      Number.isFinite(estimatePrice(currentService, quantity)) &&
      Number.isFinite(estimateDuration(currentService, quantity))
  )
  const scheduled = bookingDateTime(values.date, values.time)
  const image = currentService ? servicePhoto(currentService) : "/placeholder.svg"
  const unavailableSelection = requestedId && !initialService && !values.serviceId
  const fieldId = (name: keyof BookingValues) => `${generatedId}-${name}`

  useEffect(() => {
    if (interacted.current) headingRef.current?.focus()
  }, [step])
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  useEffect(() => {
    if (!finished.current) {
      draftScope.save({
        values,
        step,
        attempt: bookingAttempt.current,
        uncertain: uncertainSubmission,
        paymentMethod,
        paymentPending,
      })
    }
  }, [draftScope, values, step, uncertainSubmission, paymentMethod, paymentPending])

  const change = <K extends keyof BookingValues>(key: K, value: BookingValues[K]) => {
    setValues((old) => ({ ...old, [key]: value }))
    setErrors((old) => ({ ...old, [key]: undefined }))
    setSubmitError("")
    bookingAttempt.current = null
    setUncertainSubmission(false)
    setPaymentPending(false)
  }
  const goToStep = (next: number) => {
    interacted.current = true
    setStep(next)
    setSubmitError("")
  }
  const focusError = () =>
    requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus())
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (submitLock.current) return
    const retry = uncertainSubmission ? bookingAttempt.current : null
    if (step === 3 && !retry && !paymentReady) {
      setSubmitError("Chưa xác minh được phương thức thanh toán. Vui lòng thử tải lại.")
      return
    }
    if (!retry) {
      const found = validateBookingStep(step, values, currentService)
      if (Object.keys(found).length) {
        setErrors(found)
        if (step === 3) goToStep(firstInvalidBookingStep(found))
        focusError()
        return
      }
      if (step < 3) {
        setErrors({})
        goToStep(step + 1)
        return
      }
    }
    const time = bookingDateTime(values.date, values.time)
    if (!retry && (!currentService || !time)) return
    submitLock.current = true
    setSaving(true)
    setSubmitError("")
    let saved = false
    try {
      let request = retry ?? bookingAttempt.current
      if (!request) {
        if (!currentService || !time) return
        request = {
          requestKey: crypto.randomUUID(),
          serviceId: currentService.id,
          expectedUnitPrice: currentService.price,
          quantity: Number(values.quantity),
          contact: {
            name: values.name.trim(),
            phone: values.phone.trim(),
            address: values.address.trim(),

            ...(values.region.trim()
              ? { region: values.region.trim() }
              : {}),

            houseType: values.houseType,

            ...(values.area.trim()
              ? { area: Number(values.area) }
              : {}),

            ...(values.rooms.trim()
              ? { rooms: Number(values.rooms) }
              : {}),

            ...(values.floors.trim()
              ? { floors: Number(values.floors) }
              : {}),

            hasPets: values.hasPets,
          },
          scheduledAt: time.toISOString(),
          specialRequest: values.specialRequest.trim(),
          paymentMethod,
          paymentFlow,
        }
      }
      if (!request.paymentMethod) request = { ...request, paymentMethod }
      bookingAttempt.current = request
      // Persist the exact key/payload before sending, including if this form unmounts.
      draftScope.save({ values, step, attempt: request, uncertain: true, paymentMethod, paymentPending })
      const result = await saveBookingRequest(request)
      if (!result.ok) {
        const paymentStillPending = Boolean(result.paymentPending || paymentPending)
        const mustRetry = result.uncertain || paymentStillPending
        draftScope.save({
          values,
          step,
          attempt: mustRetry ? request : null,
          uncertain: mustRetry,
          paymentMethod,
          paymentPending: paymentStillPending,
        })
        if (!mounted.current || !draftScope.isCurrent()) return
        setSubmitError(result.error)
        setUncertainSubmission(mustRetry)
        setPaymentPending(paymentStillPending)
        if (!mustRetry) bookingAttempt.current = null
        if (result.code === "PRICE_CHANGED") {
          await refreshCustomerService(request.serviceId)
          if (mounted.current && draftScope.isCurrent()) {
            setStep(3)
            setSubmitError(
              "Đơn giá đã thay đổi. Hãy xem giá mới trong phần kiểm tra yêu cầu và bấm lưu lại nếu bạn đồng ý. Chưa tạo lịch mới."
            )
          }
        }
        return
      }
      saved = true
      finished.current = true
      draftScope.clear()
      const sessionOwner = customerSnapshot()?.session?.userId
      if (!draftScope.isCurrent() || (sessionOwner && sessionOwner !== user.id) || (!mounted.current && sessionOwner)) return
      bookingAttempt.current = null
      setUncertainSubmission(false)
      if (result.warning) toast.warning(result.warning)
      else toast.success("Đã gửi yêu cầu đặt dịch vụ và lưu phương thức thanh toán")
      if (result.checkoutUrl) window.location.assign(result.checkoutUrl)
      else router.push(`/don/${result.order.id}`)
    } catch {
      draftScope.save({
        values,
        step,
        attempt: bookingAttempt.current,
        uncertain: true,
        paymentMethod,
        paymentPending,
      })
      if (!mounted.current || !draftScope.isCurrent()) return
      setSubmitError("Chưa xác nhận được kết quả. Hãy gửi lại đúng yêu cầu này để hệ thống kiểm tra, tránh tạo đơn trùng.")
      setUncertainSubmission(true)
    } finally {
      if (!saved) {
        submitLock.current = false
        setSaving(false)
      }
    }
  }

  return (
    <section className="ch-b-container py-8 md:py-12" aria-labelledby="customer-booking-heading">
      <Link
        href="/dich-vu"
        className="mb-5 inline-flex min-h-11 items-center gap-2 rounded-md text-sm font-semibold no-underline hover:text-[var(--ch-blue-hover)]"
        style={{ color: "var(--ch-muted-b)" }}
      >
        <ArrowLeftIcon aria-hidden="true" className="size-4" />
        <span>Danh sách dịch vụ</span>
      </Link>

      <header className="mb-8 max-w-2xl">
        <div className="ch-b-eyebrow">Đặt dịch vụ CleanHome</div>
        <h1
          id="customer-booking-heading"
          className="m-0 mt-3.5 text-[32px] leading-[1.1] font-extrabold tracking-[-0.03em] sm:text-[42px]"
          style={{ color: "var(--ch-ink)" }}
        >
          Một lịch hẹn, nhẹ việc nhà
        </h1>
        <p className="m-0 mt-4 text-base leading-[1.65]" style={{ color: "var(--ch-muted-b)" }}>
          Chọn dịch vụ, điền thông tin và đề xuất thời gian phù hợp với bạn. Kiểm tra yêu cầu trước khi lưu.
        </p>
      </header>

      {restored && (
        <p
          role="status"
          className="mb-6 rounded-[var(--ch-radius-input)] border-[1.5px] p-4 text-sm leading-6"
          style={{
            backgroundColor: "var(--ch-tint-bg)",
            borderColor: "var(--ch-tint-border)",
            color: "var(--ch-ink)",
          }}
        >
          Đã khôi phục thông tin bạn đang nhập trong tab này. Thông tin không được giữ khi tải lại hoặc đóng tab.
        </p>
      )}
      {uncertainSubmission && (
        <p
          role="status"
          className="mb-6 rounded-[var(--ch-radius-input)] border-[1.5px] p-4 text-sm font-medium leading-6"
          style={{
            backgroundColor: "var(--ch-status-warning-bg)",
            borderColor: "#f59e0b",
            color: "var(--ch-status-warning-fg)",
          }}
        >
          {paymentPending
            ? "Lịch dịch vụ đã được tạo. Bước lưu phương thức thanh toán chưa được xác nhận; gửi lại đúng yêu cầu để tiếp tục trên lịch này, không tạo lịch mới."
            : "Yêu cầu trước chưa xác nhận được kết quả. Dùng nút “Gửi lại để xác nhận” để kiểm tra đúng yêu cầu đó, tránh tạo lịch trùng."}
        </p>
      )}

      <nav
        aria-label="Các bước đặt dịch vụ"
        className="mb-8 rounded-[var(--ch-radius-card)] border-[1.5px] p-2 sm:p-3"
        style={{ backgroundColor: "var(--ch-surface-alt)", borderColor: "var(--ch-line)" }}
      >
        <ol className="m-0 grid list-none grid-cols-4 gap-1 p-0 sm:gap-3">
          {STEPS.map((label, index) => {
            const isCurrent = index === step
            const isDone = index < step
            return (
              <li key={label} className="min-w-0">
                <button
                  type="button"
                  disabled={saving || uncertainSubmission || index > step}
                  onClick={() => goToStep(index)}
                  aria-current={isCurrent ? "step" : undefined}
                  className="flex min-h-20 w-full min-w-0 cursor-pointer flex-col items-center gap-2 rounded-[14px] border-[1.5px] px-1.5 py-3 text-center text-[11px] leading-4 font-bold transition-colors disabled:cursor-default sm:min-h-16 sm:flex-row sm:justify-center sm:gap-3 sm:px-3 sm:text-sm"
                  style={
                    isCurrent
                      ? {
                          backgroundColor: "var(--ch-surface)",
                          borderColor: "var(--ch-tint-border)",
                          color: "var(--ch-blue-hover)",
                        }
                      : isDone
                        ? {
                            backgroundColor: "transparent",
                            borderColor: "transparent",
                            color: "var(--ch-ink)",
                          }
                        : {
                            backgroundColor: "transparent",
                            borderColor: "transparent",
                            color: "var(--ch-label)",
                          }
                  }
                >
                  <span
                    className="flex size-8 shrink-0 items-center justify-center rounded-[10px] text-xs font-bold tabular-nums sm:text-sm"
                    style={
                      isCurrent
                        ? { backgroundColor: "var(--ch-blue)", color: "var(--ch-surface)" }
                        : isDone
                          ? { backgroundColor: "var(--ch-ink)", color: "var(--ch-surface)" }
                          : { backgroundColor: "var(--ch-line)", color: "var(--ch-label)" }
                    }
                  >
                    {isDone ? <CheckIcon aria-hidden="true" className="size-4" strokeWidth={2.4} /> : index + 1}
                  </span>
                  <span className="min-w-0 break-words">{label}</span>
                </button>
              </li>
            )
          })}
        </ol>
      </nav>

      <div className="grid min-w-0 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-8">
        <div
          className="min-w-0 rounded-[var(--ch-radius-card)] border-[1.5px] bg-[var(--ch-surface)] p-6 sm:p-8"
          style={{ borderColor: "var(--ch-line)" }}
        >
          <div className="mb-6 border-b-[1.5px] pb-5" style={{ borderColor: "var(--ch-line)" }}>
            <p className="m-0 text-[13px] font-bold tracking-[0.08em] uppercase" style={{ color: "var(--ch-blue-hover)" }}>
              Bước {step + 1} / 4
            </p>
            <h2
              ref={headingRef}
              tabIndex={-1}
              className="m-0 mt-1.5 scroll-mt-28 text-[22px] leading-7 font-extrabold outline-none sm:text-[26px]"
              style={{ color: "var(--ch-ink)" }}
            >
              {STEPS[step]}
            </h2>
          </div>

          <form ref={formRef} noValidate onSubmit={submit} className="space-y-6" aria-busy={saving}>
            <fieldset className="m-0 min-w-0 space-y-6 border-0 p-0" disabled={saving || uncertainSubmission}>
              <legend className="sr-only">{STEPS[step]}</legend>

              {step === 0 && (
                <>
                  {unavailableSelection && (
                    <div
                      className="rounded-[var(--ch-radius-input)] border-[1.5px] px-4 py-3 text-sm font-medium leading-6"
                      style={{
                        backgroundColor: "var(--ch-status-warning-bg)",
                        borderColor: "#f59e0b",
                        color: "var(--ch-status-warning-fg)",
                      }}
                      role="status"
                    >
                      Dịch vụ trong đường dẫn này không còn khả dụng. Vui lòng chọn một dịch vụ khác bên dưới.
                    </div>
                  )}
                  {service && !currentService && (
                    <p
                      role="alert"
                      className="rounded-[var(--ch-radius-input)] border-[1.5px] p-4 text-sm font-medium leading-6"
                      style={{
                        backgroundColor: "var(--ch-status-warning-bg)",
                        borderColor: "#f59e0b",
                        color: "var(--ch-status-warning-fg)",
                      }}
                    >
                      Dịch vụ đã tạm ngừng cung cấp. Vui lòng chọn dịch vụ khác.
                    </p>
                  )}
                  <Field label="Dịch vụ" error={errors.serviceId} hint="Xem lại phạm vi công việc trước khi chọn số lượng.">
                    <select
                      id={fieldId("serviceId")}
                      className={controlClass}
                      required
                      value={values.serviceId}
                      onChange={(event) => {
                        const next = active.find((item) => item.id === event.target.value)
                        change("serviceId", event.target.value)
                        change("quantity", String(next?.defaultQuantity ?? ""))
                      }}
                    >
                      <option value="" disabled>
                        Chọn dịch vụ
                      </option>
                      {active.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                  {currentService && (
                    <>
                      <div
                        className="rounded-[var(--ch-radius-input)] border-[1.5px] p-4 sm:p-5"
                        style={{ backgroundColor: "var(--ch-tint-bg)", borderColor: "var(--ch-tint-border)" }}
                      >
                        <h3 className="m-0 text-base leading-6 font-bold" style={{ color: "var(--ch-ink)" }}>
                          {currentService.name}
                        </h3>
                        <p className="m-0 mt-2 text-sm leading-6" style={{ color: "var(--ch-muted-b)" }}>
                          {currentService.shortDesc}
                        </p>
                        <Link
                          href={`/dich-vu/${currentService.slug}`}
                          className="mt-2 inline-flex min-h-11 items-center gap-2 rounded-md text-sm font-bold no-underline hover:underline"
                          style={{ color: "var(--ch-blue-hover)" }}
                        >
                          <span>Xem chi tiết dịch vụ</span>
                          <ArrowRightIcon aria-hidden="true" className="size-4" />
                        </Link>
                      </div>
                      <Field
                        label={`${currentService.quantityLabel} (${currentService.unit})`}
                        error={errors.quantity}
                        hint={`Tối thiểu ${currentService.minimumQuantityKnown === false ? "1" : currentService.minQuantity} ${currentService.unit}${
                          currentService.minimumQuantityKnown === false ? " (mức kỹ thuật; danh mục chưa cung cấp số tối thiểu)" : ""
                        }. ${
                          currentService.pricingModeKnown === false
                            ? "Giá cơ sở tham khảo"
                            : currentService.pricingMode === "fixed"
                              ? "Đơn giá cố định"
                              : "Đơn giá tham khảo"
                        } ${formatCurrency(currentService.price)} / ${currentService.unit}.`}
                      >
                        <Input
                          id={fieldId("quantity")}
                          className="min-h-[50px] rounded-[var(--ch-radius-input)]"
                          type="number"
                          inputMode="decimal"
                          step="0.01"
                          max={100000}
                          min={currentService.minQuantity}
                          required
                          value={values.quantity}
                          onChange={(event) => change("quantity", event.target.value)}
                        />
                      </Field>
                    </>
                  )}
                </>
              )}

              {step === 1 && (
                <>
                  <p className="m-0 text-sm leading-6" style={{ color: "var(--ch-muted-b)" }}>
                    {currentService && cleaningTypeOf(currentService)
                      ? CLEANING_TYPE_LABEL[cleaningTypeOf(currentService)!] + ": "
                      : ""}
                    {requireHouseDetails
                      ? "Cho biết diện tích, số phòng và số tầng để chuẩn bị công việc phù hợp."
                      : "Số lượng dịch vụ đã chọn ở bước trước. Diện tích, số phòng và số tầng là thông tin bổ sung không bắt buộc."}
                  </p>
                  <div className="grid min-w-0 gap-5 sm:grid-cols-2">
                    <Field label="Họ tên liên hệ" error={errors.name}>
                      <Input
                        id={fieldId("name")}
                        className="min-h-[50px] rounded-[var(--ch-radius-input)]"
                        required
                        autoComplete="name"
                        maxLength={100}
                        value={values.name}
                        onChange={(event) => change("name", event.target.value)}
                      />
                    </Field>
                    <Field label="Số điện thoại" error={errors.phone}>
                      <Input
                        id={fieldId("phone")}
                        className="min-h-[50px] rounded-[var(--ch-radius-input)]"
                        type="tel"
                        inputMode="tel"
                        autoComplete="tel"
                        maxLength={20}
                        required
                        value={values.phone}
                        onChange={(event) => change("phone", event.target.value)}
                      />
                    </Field>
                  </div>
                  <Field
                    label="Địa chỉ thực hiện"
                    error={errors.address}
                    hint="Ghi số nhà, đường, phường/xã và quận/huyện; thêm tên tòa nhà hoặc căn hộ nếu có."
                  >
                    <Textarea
                      id={fieldId("address")}
                      className="min-h-24 rounded-[var(--ch-radius-input)]"
                      required
                      autoComplete="street-address"
                      maxLength={300}
                      value={values.address}
                      onChange={(event) => change("address", event.target.value)}
                    />
                  </Field>
                  <Field label="Khu vực (quận/huyện)" error={errors.region} hint="Nhập riêng tên khu vực đã khai báo với chi nhánh để hệ thống tìm nơi phục vụ phù hợp; hệ thống không tự suy ra từ địa chỉ. Không bắt buộc."><Input id={fieldId("region")} className="min-h-12 rounded-xl" maxLength={180} value={values.region} onChange={(event) => change("region", event.target.value)} /></Field>
                  <Field label="Loại nhà" error={errors.houseType}>
                    <select
                      id={fieldId("houseType")}
                      className={controlClass}
                      required
                      value={values.houseType}
                      onChange={(event) => change("houseType", event.target.value as HouseType)}
                    >
                      {Object.entries(HOUSE_TYPE_LABEL).map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <div className="grid min-w-0 gap-5 sm:grid-cols-3">
                    {(
                      [
                        ["area", "Diện tích (m²)"],
                        ["rooms", "Số phòng"],
                        ["floors", "Số tầng"],
                      ] as const
                    ).map(([key, label]) => (
                      <Field key={key} label={label + (requireHouseDetails ? "" : " (không bắt buộc)")} error={errors[key]}>
                        <Input
                          id={fieldId(key)}
                          className="min-h-[50px] rounded-[var(--ch-radius-input)]"
                          type="number"
                          inputMode={key === "area" ? "decimal" : "numeric"}
                          min={key === "area" ? 0.01 : 1}
                          step={key === "area" ? "any" : 1}
                          required={requireHouseDetails}
                          value={values[key]}
                          onChange={(event) => change(key, event.target.value)}
                        />
                      </Field>
                    ))}
                  </div>
                  <label
                    htmlFor={fieldId("hasPets")}
                    className="flex min-h-12 cursor-pointer items-center gap-3 rounded-[var(--ch-radius-input)] border-[1.5px] px-4 py-3 text-sm font-semibold"
                    style={{ borderColor: "var(--ch-input-border)", color: "var(--ch-ink)" }}
                  >
                    <input
                      id={fieldId("hasPets")}
                      className="size-5 shrink-0 accent-[var(--ch-blue)]"
                      type="checkbox"
                      checked={values.hasPets}
                      onChange={(event) => change("hasPets", event.target.checked)}
                    />
                    <span>Nhà có thú cưng</span>
                  </label>
                </>
              )}

              {step === 2 && (
                <>
                  <div
                    className="rounded-[var(--ch-radius-input)] border-[1.5px] px-4 py-3.5 text-sm leading-6"
                    style={{
                      backgroundColor: "var(--ch-tint-bg)",
                      borderColor: "var(--ch-tint-border)",
                      color: "var(--ch-ink)",
                    }}
                  >
                    <CalendarDaysIcon aria-hidden="true" className="mb-2 size-5" style={{ color: "var(--ch-blue-hover)" }} />
                    Chọn ngày giờ bạn mong muốn. Đây là thời gian đề xuất, lịch hẹn cần được xác nhận.
                  </div>
                  <div className="grid min-w-0 gap-5 sm:grid-cols-2">
                    <Field label="Ngày mong muốn" error={errors.date}>
                      <Input
                        id={fieldId("date")}
                        className="min-h-[50px] max-w-full rounded-[var(--ch-radius-input)]"
                        type="date"
                        min={localDateValue()}
                        required
                        value={values.date}
                        onChange={(event) => {
                          change("date", event.target.value)
                          setErrors((old) => ({ ...old, time: undefined }))
                        }}
                      />
                    </Field>
                    <Field label="Giờ mong muốn" error={errors.time}>
                      <select
                        id={fieldId("time")}
                        className={controlClass}
                        required
                        value={values.time}
                        onChange={(event) => change("time", event.target.value)}
                      >
                        <option value="" disabled>
                          Chọn giờ
                        </option>
                        {TIME_SLOTS.map((time) => {
                          const date = bookingDateTime(values.date, time)
                          return (
                            <option key={time} value={time} disabled={Boolean(date && date.getTime() <= Date.now())}>
                              {time}
                            </option>
                          )
                        })}
                      </select>
                    </Field>
                  </div>
                  <Field
                    label="Ghi chú thêm"
                    error={errors.specialRequest}
                    hint={`${values.specialRequest.length} / 1.000 ký tự. Không bắt buộc.`}
                  >
                    <Textarea
                      id={fieldId("specialRequest")}
                      className="min-h-28 rounded-[var(--ch-radius-input)]"
                      placeholder="Ví dụ: vui lòng gọi trước khi đến, lưu ý khu vực cần làm sạch..."
                      maxLength={1000}
                      value={values.specialRequest}
                      onChange={(event) => change("specialRequest", event.target.value)}
                    />
                  </Field>
                  <div
                    className="rounded-[var(--ch-radius-input)] border-[1.5px] p-4 text-sm leading-6"
                    style={{
                      backgroundColor: "var(--ch-surface-alt)",
                      borderColor: "var(--ch-line)",
                      color: "var(--ch-muted-b)",
                    }}
                  >
                    <h3 className="m-0 mb-1.5 text-sm font-bold" style={{ color: "var(--ch-ink)" }}>
                      Trước khi thực hiện
                    </h3>
                    <p className="m-0">
                      Đảm bảo số điện thoại liên hệ và địa chỉ chính xác. Ghi rõ những khu vực cần ưu tiên hoặc lưu ý về việc ra vào tòa nhà.
                    </p>
                  </div>
                </>
              )}

              {step === 3 && (
                <>
                  <div className="space-y-4">
                    <ReviewBlock title="Dịch vụ và số lượng" onEdit={() => goToStep(0)}>
                      <p className="m-0 font-bold" style={{ color: "var(--ch-ink)" }}>
                        {currentService?.name}
                      </p>
                      <p className="m-0 mt-1.5 text-sm" style={{ color: "var(--ch-muted-b)" }}>
                        {values.quantity} {currentService?.unit} × {formatCurrency(currentService?.price || 0)} /{" "}
                        {currentService?.unit}
                      </p>
                    </ReviewBlock>
                    <ReviewBlock title="Thông tin thực hiện" onEdit={() => goToStep(1)}><p className="m-0 break-words font-medium text-foreground">{values.name} · {values.phone}</p><p className="m-0 mt-2 break-words text-sm leading-6 text-muted-foreground">{values.address}</p>{values.region.trim() && <p className="m-0 mt-2 text-sm text-muted-foreground">Khu vực: {values.region}</p>}<p className="m-0 mt-2 text-sm leading-6 text-muted-foreground">{[HOUSE_TYPE_LABEL[values.houseType], values.area ? values.area + " m²" : "", values.rooms ? values.rooms + " phòng" : "", values.floors ? values.floors + " tầng" : "", values.hasPets ? "Có thú cưng" : ""].filter(Boolean).join(" · ")}</p></ReviewBlock>
                    <ReviewBlock title="Thời gian đề xuất và ghi chú" onEdit={() => goToStep(2)}>
                      <p className="m-0 font-bold" style={{ color: "var(--ch-ink)" }}>
                        {scheduled
                          ? new Intl.DateTimeFormat("vi-VN", {
                              timeZone: "Asia/Ho_Chi_Minh",
                              dateStyle: "full",
                              timeStyle: "short",
                            }).format(scheduled)
                          : "Chưa chọn thời gian"}
                      </p>
                      <p className="m-0 mt-1.5 whitespace-pre-wrap break-words text-sm leading-6" style={{ color: "var(--ch-muted-b)" }}>
                        {values.specialRequest || "Không có ghi chú thêm."}
                      </p>
                    </ReviewBlock>
                  </div>
                  <section aria-label="Tổng chi phí trước khi gửi" className="rounded-[var(--ch-radius-input)] border border-[var(--ch-line)] bg-[var(--ch-surface-alt)] p-5 lg:hidden">
                    <p className="m-0 text-sm text-[var(--ch-muted-b)]">{currentService?.pricingMode === "fixed" && currentService.pricingModeKnown !== false ? "Tổng giá cố định" : "Tổng giá tham khảo"}</p>
                    <p className="m-0 mt-2 text-2xl font-bold tabular-nums">{currentService && validQuantity ? formatCurrency(estimatePrice(currentService, quantity)) : "—"}</p>
                    <p className="m-0 mt-2 text-xs leading-6 text-[var(--ch-muted-b)]">Kiểm tra số lượng và phạm vi công việc. Giá tham khảo cần được xác nhận trước khi thực hiện.</p>
                  </section>
                  <CheckoutPayment
                    value={paymentMethod}
                    onChange={setPaymentMethod}
                    onReady={paymentReadiness}
                    disabled={saving || uncertainSubmission}
                  />
                  <div
                    className="rounded-[var(--ch-radius-input)] border-[1.5px] px-4 py-4 text-sm leading-6"
                    style={{
                      backgroundColor: "var(--ch-tint-bg)",
                      borderColor: "var(--ch-tint-border)",
                      color: "var(--ch-ink)",
                    }}
                  >
                    <ClipboardListIcon aria-hidden="true" className="mb-2 size-5" style={{ color: "var(--ch-blue-hover)" }} />
                    Bấm lưu để gửi yêu cầu và ghi nhận phương thức thanh toán. Lịch hẹn cần được xác nhận; hệ thống chưa nhận tiền.
                  </div>
                </>
              )}
            </fieldset>

            {submitError && (
              <div
                role="alert"
                className="rounded-[var(--ch-radius-input)] border-[1.5px] px-4 py-3 text-sm font-medium leading-6"
                style={{
                  backgroundColor: "var(--ch-status-danger-bg)",
                  borderColor: "var(--ch-status-danger-fg)",
                  color: "var(--ch-status-danger-fg)",
                }}
              >
                {submitError}
              </div>
            )}

            <div
              className="flex flex-col gap-3 border-t-[1.5px] pt-6 sm:flex-row sm:justify-between"
              style={{ borderColor: "var(--ch-line)" }}
            >
              {step > 0 ? (
                <button
                  type="button"
                  disabled={saving || uncertainSubmission}
                  onClick={() => goToStep(step - 1)}
                  className="ch-b-btn-ghost h-[52px] w-full px-5 text-[15px] sm:w-auto"
                >
                  <ArrowLeftIcon aria-hidden="true" className="size-4" />
                  <span>Quay lại</span>
                </button>
              ) : (
                <Link href="/dich-vu" className="ch-b-btn-ghost h-[52px] w-full px-5 text-[15px] sm:w-auto">
                  Chọn từ danh sách
                </Link>
              )}

              <button
                type="submit"
                className="ch-b-btn-primary h-[52px] w-full px-6 text-[15px] sm:w-auto"
                disabled={saving || (step === 3 && !paymentReady && !uncertainSubmission)}
              >
                {saving ? (
                  <>
                    <LoaderCircleIcon aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none" />
                    <span>Đang lưu yêu cầu…</span>
                  </>
                ) : uncertainSubmission ? (
                  <>
                    <span>Gửi lại để xác nhận</span>
                    <RefreshCwIcon aria-hidden="true" className="size-4" />
                  </>
                ) : step === 3 ? (
                  <>
                    <span>Lưu yêu cầu</span>
                    <CheckIcon aria-hidden="true" className="size-4" strokeWidth={2.2} />
                  </>
                ) : (
                  <>
                    <span>Tiếp theo</span>
                    <ArrowRightIcon aria-hidden="true" className="size-4" strokeWidth={2.2} />
                  </>
                )}
              </button>
            </div>
          </form>
        </div>

        <aside aria-label="Tóm tắt yêu cầu" className="min-w-0 lg:sticky lg:top-24">
          <div
            className="ch-booking-summary rounded-[var(--ch-radius-panel)] p-6 sm:p-7"
            style={{ color: "var(--ch-ink)" }}
          >
            <div className="flex items-center justify-between gap-3">
              <h2 className="m-0 text-[20px] font-bold">Yêu cầu của bạn</h2>
              <span className="text-[13px] font-semibold" style={{ color: "var(--ch-muted-b)" }}>
                Bước {step + 1}/4
              </span>
            </div>

            <div className="mt-3.5 flex gap-1.5" aria-hidden="true">
              {STEPS.map((item, idx) => (
                <span
                  key={item}
                  className="h-1.5 flex-1 rounded-full"
                  style={{ backgroundColor: idx <= step ? "var(--ch-blue)" : "var(--ch-line)" }}
                />
              ))}
            </div>

            <div className="mt-6 space-y-5">
              {currentService ? (
                <>
                  <div
                    className="relative aspect-[4/3] overflow-hidden rounded-[var(--ch-radius-input)] border-[1.5px]"
                    style={{ borderColor: "var(--ch-line)" }}
                  >
                    <Image
                      src={failedImage === image ? "/placeholder.svg" : image}
                      alt={currentService.name}
                      fill
                      sizes="(min-width: 1024px) 288px, (min-width: 640px) calc(100vw - 96px), calc(100vw - 72px)"
                      className="object-cover"
                      onError={() => setFailedImage(image)}
                    />
                  </div>
                  <h3 className="m-0 text-[18px] leading-6 font-bold">{currentService.name}</h3>
                  <dl className="m-0 space-y-3 text-sm">
                    <SummaryRow
                      title="Số lượng"
                      value={validQuantity ? `${values.quantity} ${currentService.unit}` : "Chưa chọn hợp lệ"}
                    />
                    <SummaryRow
                      title="Đơn giá"
                      value={`${formatCurrency(currentService.price)} / ${currentService.unit}`}
                    />
                    {validQuantity && (
                      <SummaryRow title="Thời lượng dự kiến" value={`${estimateDuration(currentService, quantity)} phút`} />
                    )}
                    {scheduled && (
                      <SummaryRow
                        title="Thời gian đề xuất"
                        value={new Intl.DateTimeFormat("vi-VN", {
                          timeZone: "Asia/Ho_Chi_Minh",
                          dateStyle: "short",
                          timeStyle: "short",
                        }).format(scheduled)}
                      />
                    )}
                  </dl>
                  <div className="border-t-[1.5px] pt-5" style={{ borderColor: "var(--ch-line)" }}>
                    <p className="m-0 text-[13px] font-semibold" style={{ color: "var(--ch-muted-b)" }}>
                      {currentService.pricingModeKnown === false
                        ? "Tổng tham khảo, cần xác nhận"
                        : currentService.pricingMode === "fixed"
                          ? "Tổng giá cố định"
                          : "Tổng giá tham khảo"}
                    </p>
                    <p className="m-0 mt-1.5 break-words text-[28px] leading-9 font-extrabold tabular-nums">
                      {validQuantity ? formatCurrency(estimatePrice(currentService, quantity)) : "—"}
                    </p>
                    <p className="m-0 mt-2 text-xs leading-5" style={{ color: "var(--ch-muted-b)" }}>
                      {currentService.pricingModeKnown === false
                        ? "Giá cơ sở và cách tính chưa được cung cấp đầy đủ; CleanHome cần xác nhận giá cuối cùng."
                        : currentService.pricingMode === "fixed"
                          ? "Tính theo số lượng × đơn giá cố định."
                          : currentService.pricingMode === "survey"
                            ? "Giá cuối cùng cần khảo sát và được xác nhận trước khi thực hiện."
                            : "Tính theo số lượng × đơn giá tham khảo; giá cuối cùng cần được xác nhận."}
                    </p>
                  </div>
                </>
              ) : (
                <div
                  className="rounded-[var(--ch-radius-input)] border-[1.5px] p-5 text-sm leading-6"
                  style={{ borderColor: "var(--ch-line)", color: "var(--ch-muted-b)" }}
                >
                  <HouseIcon aria-hidden="true" className="mb-3 size-6" style={{ color: "var(--ch-blue)" }} />
                  Chọn một dịch vụ đang cung cấp để xem số lượng và giá dự kiến.
                </div>
              )}
              <p className="m-0 flex items-start gap-2 text-xs leading-5" style={{ color: "var(--ch-muted-b)" }}>
                <Clock3Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                <span>Ngày giờ là đề xuất của bạn, chưa phải lịch hẹn đã xác nhận.</span>
              </p>
            </div>
          </div>
        </aside>
      </div>
    </section>
  )
}

function SummaryRow({ title, value }: { title: string; value: string }) {
  return (
    <div className="flex min-w-0 items-start justify-between gap-4">
      <dt className="shrink-0" style={{ color: "var(--ch-muted-b)" }}>
        {title}
      </dt>
      <dd className="m-0 min-w-0 break-words text-right font-semibold text-[var(--ch-ink)]">{value}</dd>
    </div>
  )
}

function ReviewBlock({ title, children, onEdit }: { title: string; children: React.ReactNode; onEdit: () => void }) {
  return (
    <section
      className="min-w-0 rounded-[var(--ch-radius-input)] border-[1.5px] p-4 sm:p-5"
      style={{ borderColor: "var(--ch-line)" }}
    >
      <div className="mb-3 flex min-w-0 flex-wrap items-center justify-between gap-2">
        <h3 className="m-0 text-sm leading-6 font-bold" style={{ color: "var(--ch-ink)" }}>
          {title}
        </h3>
        <button
          type="button"
          onClick={onEdit}
          aria-label={`Sửa ${title.toLowerCase()}`}
          className="ch-b-nav-link inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg border-0 bg-transparent px-3 text-sm font-bold"
          style={{ color: "var(--ch-blue-hover)" }}
        >
          <PencilIcon aria-hidden="true" className="size-4" />
          <span>Sửa</span>
        </button>
      </div>
      {children}
    </section>
  )
}
