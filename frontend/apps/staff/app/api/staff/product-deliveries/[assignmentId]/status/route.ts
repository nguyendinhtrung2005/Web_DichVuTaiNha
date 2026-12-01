import {handleProductDelivery} from "../../../../../../lib/server/product-delivery-http.mjs"
export const runtime="nodejs"
export const dynamic="force-dynamic"
export function PATCH(request:Request){return handleProductDelivery(request)}
