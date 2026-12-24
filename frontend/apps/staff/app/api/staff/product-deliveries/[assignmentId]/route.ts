import {handleProductDelivery} from "../../../../../lib/server/product-delivery-http.mjs"
export const runtime="nodejs"
export const dynamic="force-dynamic"
export function GET(request:Request){return handleProductDelivery(request)}
export function POST(request:Request){return handleProductDelivery(request)}
