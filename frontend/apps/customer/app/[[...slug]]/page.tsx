import { notFound } from "next/navigation"
import { Portal } from "@/portal"
import { validAreaPath } from "@/components/shared/route-policy"

export default async function Page({ params }: { params: Promise<{ slug?: string[] }> }) {
  const { slug = [] } = await params
  if (!validAreaPath("customer", slug)) notFound()
  return <Portal role="customer" path={slug} />
}
