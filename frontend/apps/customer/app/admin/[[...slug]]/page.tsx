import { Portal } from "@/portal"
import { redirect, notFound } from "next/navigation"
import { validAreaPath } from "@/components/shared/route-policy"
import { IS_UNIFIED_APP, SITE_URLS } from "@/lib/env"

export default async function Page({ params }: { params: Promise<{ slug?: string[] }> }) {
  const { slug = [] } = await params
  if (!validAreaPath("admin", slug)) notFound()
  if (!IS_UNIFIED_APP) redirect(`${SITE_URLS.admin.replace(/\/$/, "")}/${slug.map(encodeURIComponent).join("/")}`)
  return <Portal role="admin" path={slug} />
}
