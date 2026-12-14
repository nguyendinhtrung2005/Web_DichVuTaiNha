"use client"

import { useId, useLayoutEffect, useRef, useState, type FormEvent } from "react"
import { CustomerImage as Image } from "./customer-image"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowLeftIcon, ArrowRightIcon, CalendarDaysIcon, ClipboardListIcon, InfoIcon, LoaderCircleIcon, SparklesIcon } from "lucide-react"
import { toast } from "sonner"
import { Input } from "@/components/ui/input"
import { PasswordField } from "@/components/shared/password-field"
import { Field } from "../../common"
import { loginCustomer, registerCustomer } from "./account-service"
import { validateLogin, validateRegistration, type AccountErrors, type RegistrationValues } from "./account-validation"
import { HOME_PHOTO } from "./service-photography"
import { IS_UNIFIED_APP } from "@/lib/env"
import { safeReturnTo } from "@/components/shared/route-policy"
import { customerSnapshot, isCustomerSessionCurrent } from "@/lib/customer-api-store"

export function CustomerAuth({
  register,
  returnTo,
  switchHref,
}: {
  register: boolean
  returnTo: string
  switchHref: string
}) {
  const router = useRouter()
  const generatedId = useId()
  const [values, setValues] = useState<RegistrationValues>({
    identifier: "",
    name: "",
    email: "",
    phone: "",
    password: "",
    confirm: "",
  })
  const [errors, setErrors] = useState<AccountErrors<RegistrationValues>>({})
  const [submitError, setSubmitError] = useState("")
  const [busy, setBusy] = useState(false)
  const [failedImage, setFailedImage] = useState(false)
  const submitting = useRef(false)
  const formRef = useRef<HTMLFormElement>(null)
  const errorRef = useRef<HTMLDivElement>(null)
  const focusIntent = useRef<"invalid" | "error" | null>(null)
  const fieldId = (name: keyof RegistrationValues) => `${generatedId}-${name}`
  const returningToBooking = returnTo.startsWith("/dat-dich-vu/")

  useLayoutEffect(() => {
    const target = focusIntent.current
    if (!target) return
    const frame = requestAnimationFrame(() => {
      const element =
        target === "error"
          ? errorRef.current
          : formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')
      if (element?.isConnected) {
        focusIntent.current = null
        element.focus()
      }
    })
    return () => cancelAnimationFrame(frame)
  }, [errors, submitError, busy])

  const change = (name: keyof RegistrationValues, value: string) => {
    setValues((current) => ({ ...current, [name]: value }))
    setErrors((current) => ({
      ...current,
      [name]: undefined,
      ...(name === "password" ? { confirm: undefined } : {}),
    }))
    setSubmitError("")
  }

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (submitting.current) return
    const found = register ? validateRegistration(values) : validateLogin(values)
    focusIntent.current = Object.keys(found).length ? "invalid" : null
    setErrors(found)
    setSubmitError("")
    if (Object.keys(found).length) return
    submitting.current = true
    setBusy(true)
    let completed = false
    try {
      const result = register
        ? await registerCustomer({
            name: values.name,
            email: values.email,
            phone: values.phone,
            password: values.password,
          })
        : await loginCustomer(values.identifier, values.password)
      if (!result.ok) {
        focusIntent.current = "error"
        setSubmitError(result.error)
        return
      }
      if (result.warning) toast.warning(result.warning)
      else toast.success(register ? "Đã tạo tài khoản" : "Đăng nhập thành công")
      if (!isCustomerSessionCurrent(result.scope)) {
        if (!customerSnapshot()?.session) router.replace("/dang-nhap?next=" + encodeURIComponent(returnTo))
        else setSubmitError("Phiên đã thay đổi. Vui lòng sử dụng tài khoản hiện tại hoặc đăng nhập lại.")
        return
      }
      completed = true
      router.replace(IS_UNIFIED_APP ? safeReturnTo(result.user.role, returnTo) : returnTo)
    } catch {
      focusIntent.current = "error"
      setSubmitError(
        register
          ? "Chưa thể tạo tài khoản. Thông tin bạn nhập vẫn được giữ lại để thử lại."
          : "Chưa thể đăng nhập. Vui lòng thử lại."
      )
    } finally {
      if (!completed) {
        submitting.current = false
        setBusy(false)
      }
    }
  }

  return (
    <section className="ch-b-container pt-6 pb-12 md:pt-8 md:pb-16" aria-labelledby="customer-auth-heading">
      <Link
        href="/"
        className="mb-5 inline-flex min-h-11 items-center gap-2 rounded-md text-sm font-semibold no-underline hover:text-[var(--ch-blue-hover)]"
        style={{ color: "var(--ch-muted-b)" }}
      >
        <ArrowLeftIcon aria-hidden="true" className="size-4" />
        <span>Về trang chủ</span>
      </Link>

      <div
        className="mx-auto grid min-w-0 max-w-2xl overflow-hidden rounded-[var(--ch-radius-panel)] border-[1.5px] bg-[var(--ch-surface)] lg:max-w-none lg:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)]"
        style={{ borderColor: "var(--ch-line)", boxShadow: "var(--ch-shadow-light)" }}
      >
        <aside
          aria-label="Không gian sống cùng CleanHome"
          className="ch-photo-panel hidden min-w-0 flex-col justify-between gap-8 p-8 lg:flex xl:p-10"
        >
          <div className="space-y-6">
            <Link
              href="/"
              className="inline-flex min-h-11 items-center gap-2.5 rounded-[var(--ch-radius-btn-sm)] text-[20px] font-extrabold text-white no-underline"
            >
              <span
                className="flex size-9 shrink-0 items-center justify-center rounded-[var(--ch-radius-btn-sm)] text-white"
                style={{ backgroundColor: "var(--ch-blue)" }}
              >
                <SparklesIcon aria-hidden="true" className="size-5" strokeWidth={2} />
              </span>
              <span>CleanHome</span>
            </Link>

            <div>
              <div className="ch-b-eyebrow">Chăm sóc không gian sống</div>
              <p className="m-0 mt-4 text-[32px] leading-[1.15] font-extrabold tracking-[-0.025em] xl:text-[38px]">
                Nhẹ việc nhà,
                <br />
                thêm thời gian cho bạn.
              </p>
              <p className="m-0 mt-4 max-w-sm text-[15px] leading-[1.65]" style={{ color: "var(--ch-muted-b)" }}>
                Khám phá dịch vụ phù hợp, chọn thời gian mong muốn và xem lại những yêu cầu của bạn ở một nơi.
              </p>
            </div>

            <ul className="m-0 grid list-none gap-3 p-0 text-sm font-semibold" style={{ color: "var(--ch-muted-b)" }}>
              <li className="flex items-center gap-2.5">
                <CalendarDaysIcon aria-hidden="true" className="size-4 shrink-0" style={{ color: "var(--ch-blue)" }} />
                <span className="text-[var(--ch-ink)]">Chọn lịch theo nhu cầu</span>
              </li>
              <li className="flex items-center gap-2.5">
                <ClipboardListIcon aria-hidden="true" className="size-4 shrink-0" style={{ color: "var(--ch-blue)" }} />
                <span className="text-[var(--ch-ink)]">Xem lại đơn và lịch sử dịch vụ</span>
              </li>
            </ul>
          </div>

          <div
            className="relative aspect-[16/10] overflow-hidden rounded-[var(--ch-radius-input)] border-[1.5px]"
            style={{ borderColor: "var(--ch-line)" }}
          >
            <Image
              src={failedImage ? "/placeholder.svg" : HOME_PHOTO}
              alt="Không gian phòng khách sáng tự nhiên, gọn gàng và ấm cúng"
              fill
              sizes="(min-width: 1152px) 440px, (min-width: 1024px) 38vw, 1px"
              className="object-cover object-[60%_center]"
              onError={() => setFailedImage(true)}
            />
          </div>
        </aside>

        <div className="min-w-0 p-6 sm:p-8 lg:p-10">
          <header className="mb-7">
            <div className="ch-b-eyebrow">
              {IS_UNIFIED_APP && !register ? "Tài khoản CleanHome" : "Tài khoản khách hàng"}
            </div>
            <h1
              id="customer-auth-heading"
              className="m-0 mt-3.5 text-[30px] leading-[1.12] font-extrabold tracking-[-0.025em] text-balance sm:text-[38px]"
              style={{ color: "var(--ch-ink)" }}
            >
              {register ? "Tạo tài khoản CleanHome" : "Chào mừng bạn trở lại"}
            </h1>
            <p className="m-0 mt-4 text-sm leading-7 sm:text-[15px]" style={{ color: "var(--ch-muted-b)" }}>
              {returningToBooking
                ? register
                  ? "Tạo tài khoản để tiếp tục với dịch vụ bạn đã chọn."
                  : "Đăng nhập để tiếp tục với dịch vụ bạn đã chọn."
                : register
                  ? "Lưu thông tin liên hệ để đặt dịch vụ và xem lại yêu cầu thuận tiện hơn."
                  : IS_UNIFIED_APP
                    ? "Đăng nhập để mở khu vực phù hợp với tài khoản của bạn."
                    : "Đăng nhập để xem đơn dịch vụ, lịch sử và thông tin của bạn."}
            </p>
          </header>

          <form ref={formRef} noValidate onSubmit={submit} aria-busy={busy} className="flex flex-col gap-5">
            <fieldset disabled={busy} className="m-0 min-w-0 space-y-5 border-0 p-0">
              <legend className="sr-only">{register ? "Thông tin tạo tài khoản" : "Thông tin đăng nhập"}</legend>
              {register && (
                <div className="grid min-w-0 gap-5 sm:grid-cols-2">
                  <Field label="Họ và tên" error={errors.name}>
                    <Input
                      id={fieldId("name")}
                      name="name"
                      autoComplete="name"
                      required
                      maxLength={100}
                      className="min-h-[50px] rounded-[var(--ch-radius-input)]"
                      value={values.name}
                      onChange={(event) => change("name", event.target.value)}
                    />
                  </Field>
                  <Field label="Số điện thoại" error={errors.phone}>
                    <Input
                      id={fieldId("phone")}
                      name="phone"
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel"
                      required
                      maxLength={20}
                      className="min-h-[50px] rounded-[var(--ch-radius-input)]"
                      value={values.phone}
                      onChange={(event) => change("phone", event.target.value)}
                    />
                  </Field>
                </div>
              )}
              {register ? (
                <Field label="Email (không bắt buộc)" error={errors.email} hint="Có thể dùng email này để đăng nhập.">
                  <Input
                    id={fieldId("email")}
                    name="email"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    maxLength={254}
                    className="min-h-[50px] rounded-[var(--ch-radius-input)]"
                    placeholder="Email của bạn"
                    value={values.email}
                    onChange={(event) => change("email", event.target.value)}
                  />
                </Field>
              ) : (
                <Field label="Số điện thoại hoặc email" error={errors.identifier}>
                  <Input
                    id={fieldId("identifier")}
                    name="identifier"
                    type="text"
                    autoComplete="username"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    required
                    maxLength={254}
                    className="min-h-[50px] rounded-[var(--ch-radius-input)]"
                    placeholder="Số điện thoại hoặc email của bạn"
                    value={values.identifier}
                    onChange={(event) => change("identifier", event.target.value)}
                  />
                </Field>
              )}
              <Field label="Mật khẩu" error={errors.password} hint={register ? "Ít nhất 8 ký tự." : undefined}>
                <PasswordField
                  id={fieldId("password")}
                  name="password"
                  autoComplete={register ? "new-password" : "current-password"}
                  required
                  minLength={register ? 8 : undefined}
                  disabled={busy}
                  value={values.password}
                  onChange={(event) => change("password", event.target.value)}
                />
              </Field>
              {register && (
                <Field label="Nhập lại mật khẩu" error={errors.confirm}>
                  <PasswordField
                    id={fieldId("confirm")}
                    name="confirm"
                    autoComplete="new-password"
                    toggleLabel="mật khẩu xác nhận"
                    required
                    disabled={busy}
                    value={values.confirm}
                    onChange={(event) => change("confirm", event.target.value)}
                  />
                </Field>
              )}
            </fieldset>

            {submitError && (
              <div
                ref={errorRef}
                tabIndex={-1}
                role="alert"
                className="rounded-[var(--ch-radius-input)] border-[1.5px] px-4 py-3 text-sm font-medium leading-6 outline-none"
                style={{
                  backgroundColor: "var(--ch-status-danger-bg)",
                  borderColor: "var(--ch-status-danger-fg)",
                  color: "var(--ch-status-danger-fg)",
                }}
              >
                {submitError}
              </div>
            )}

            <button type="submit" disabled={busy} className="ch-b-btn-primary h-[52px] w-full px-5 text-base">
              {busy ? (
                <>
                  <LoaderCircleIcon aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none" />
                  <span>{register ? "Đang tạo tài khoản…" : "Đang đăng nhập…"}</span>
                </>
              ) : (
                <>
                  <span>{register ? "Tạo tài khoản" : "Đăng nhập"}</span>
                  <ArrowRightIcon aria-hidden="true" className="size-4" strokeWidth={2.2} />
                </>
              )}
            </button>
            <p className="sr-only" role="status" aria-live="polite">
              {busy ? (register ? "Đang tạo tài khoản" : "Đang đăng nhập") : ""}
            </p>
          </form>

          <p className="m-0 mt-6 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-sm" style={{ color: "var(--ch-muted-b)" }}>
            <span>{register ? "Đã có tài khoản?" : "Chưa có tài khoản?"}</span>
            <Link
              href={switchHref}
              aria-disabled={busy || undefined}
              tabIndex={busy ? -1 : undefined}
              onClick={(event) => {
                if (busy) event.preventDefault()
              }}
              className={`inline-flex min-h-11 items-center rounded-md font-bold underline-offset-4 hover:underline ${
                busy ? "pointer-events-none opacity-60" : ""
              }`}
              style={{ color: "var(--ch-blue-hover)" }}
            >
              {register ? "Đăng nhập" : "Đăng ký"}
            </Link>
          </p>

          <div
            className="mt-5 flex min-w-0 items-start gap-2.5 rounded-[var(--ch-radius-input)] border-[1.5px] px-4 py-3"
            style={{ backgroundColor: "var(--ch-surface-alt)", borderColor: "var(--ch-line)" }}
          >
            <InfoIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" style={{ color: "var(--ch-label)" }} />
            <p className="m-0 min-w-0 text-xs leading-6" style={{ color: "var(--ch-muted-b)" }}>
              Thông tin của bạn được bảo vệ. Chỉ đăng nhập trên thiết bị mà bạn tin tưởng.
            </p>
          </div>
        </div>
      </div>
    </section>
  )
}
