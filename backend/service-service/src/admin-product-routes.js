import {catalogVersion} from "./catalog-write-contract.js";
import express from "express";
import { createAdminAuth } from "./admin-auth.js";
import { createProductRepository } from "./product-repository.js";
import {
  PRODUCT_STATUSES,
  ValidationError,
  nonnegativeInteger,
  positiveId,
  validateCategory,
  validateProduct,
} from "./product-validation.js";

function sendError(res, error) {
  if (error.code === 'PRODUCT_INVENTORY_DATA_INVALID') {
    return res.status(503).json({ error: { code: 'PRODUCT_INVENTORY_DATA_INVALID', message: 'Dữ liệu hàng giữ chỗ chưa hợp lệ. Cần đối chiếu tồn kho trước khi thay đổi.' } })
  }
  if (error.code === 'PRODUCT_CATALOG_OUTCOME_UNKNOWN') {
    return res.status(503).json({ error: { code: 'PRODUCT_CATALOG_OUTCOME_UNKNOWN', message: 'Chưa xác nhận được thao tác sản phẩm. Tải lại dữ liệu để đối chiếu trước khi thử lại.' } })
  }
  if(/^CATALOG_[A-Z0-9_]+$/.test(error.code??'')&&error.statusCode===503)return res.status(503).json({error:{code:error.code,message:'Chưa xác minh được điều kiện quản trị sản phẩm. Giữ mã thao tác để đối chiếu.'}})
  if (error.code === "ER_DUP_ENTRY") {
    return res.status(409).json({ error: { code: "DUPLICATE_CATEGORY", message: "Tên danh mục đã tồn tại." } })
  }
  if (error.code === "ER_ROW_IS_REFERENCED_2") {
    return res.status(409).json({ error: { code: "PRODUCT_HISTORY_IN_USE", message: "Không thể xóa dữ liệu đang được danh mục, sản phẩm hoặc lịch sử đơn mua sử dụng." } })
  }
  const status = Number.isInteger(error.statusCode) && error.statusCode >= 400 && error.statusCode < 500 ? error.statusCode : 500
  const code = error.code && status < 500 ? error.code : "INTERNAL_ERROR"
  const message = status < 500 ? error.message : "Không thể hoàn tất yêu cầu sản phẩm. Vui lòng thử lại sau."
  return res.status(status).json({ error: { code, message } })
}

function asyncRoute(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next)
}

function createAdminProductRouter({ pool, repository = createProductRepository(pool), authOptions, authenticate, writeEngine }) {
  const router = express.Router()
  const requireAdmin = authenticate ?? createAdminAuth({ pool, ...authOptions })

  router.use(express.json({ limit: "256kb" }))
  router.use(requireAdmin)
  const versioned=x=>writeEngine&&x?{...x,version:catalogVersion(x)}:x
  const write=async(req,action,target,input,legacy)=>{
    if(!writeEngine)return legacy()
    const allowed={ 'category.create':['name','description','isActive'],'category.update':['name','description','isActive'],'product.create':['categoryId','name','description','unit','price','status','inventory','images'],'product.update':['categoryId','name','description','unit','price','status','inventory','images'],'product.status':['status'],'product.inventory':['quantity','minStock']}[action]
    if(Object.keys(req.body??{}).some(k=>!allowed.includes(k)&&!['operationId','expectedVersion','actorUserId'].includes(k)))throw Object.assign(Error('INVALID_CATALOG_COMMAND'),{statusCode:400,code:'INVALID_CATALOG_COMMAND'})
    const actor=String(req.admin?.id??req.authenticatedUser?.id??'');if(req.body?.actorUserId!==actor)throw Object.assign(Error('CATALOG_SESSION_CHANGED'),{statusCode:409,code:'CATALOG_SESSION_CHANGED'});
    return writeEngine.execute(actor,action,target,input,{operationId:req.body?.operationId,expectedVersion:req.body?.expectedVersion})
  }
  router.get('/catalog-write-capabilities',asyncRoute(async(_req,res)=>res.json({data:writeEngine?await writeEngine.capabilities():{enabled:false,status:'PENDING_OWNER_DECISION'}})))
  router.get('/catalog-write-operations/:operationId',asyncRoute(async(req,res)=>{
    if(!writeEngine)return res.status(503).json({error:{code:'CATALOG_WRITE_POLICY_REQUIRED',message:'Hợp đồng thao tác sản phẩm chưa được kích hoạt.'}})
    res.json({data:await writeEngine.operation(String(req.admin?.id??req.authenticatedUser?.id??''),req.params.operationId)})
  }))

  router.get("/product-categories", asyncRoute(async (_req, res) => {
    res.json({ data: (await repository.listCategories()).map(versioned) })
  }))

  router.post("/product-categories", asyncRoute(async (req, res) => {
    const category = await write(req,'category.create',null,validateCategory(req.body),()=>repository.createCategory(validateCategory(req.body)))
    res.status(201).json({ data: category })
  }))

  router.put("/product-categories/:id", asyncRoute(async (req, res) => {
    const id = positiveId(req.params.id, "Mã danh mục")
    const category = await write(req,'category.update',id,validateCategory(req.body),()=>repository.updateCategory(id,validateCategory(req.body)))
    if (!category) return res.status(404).json({ error: { code: "CATEGORY_NOT_FOUND", message: "Danh mục không tồn tại." } })
    return res.json({ data: category })
  }))

  router.delete("/product-categories/:id", asyncRoute(async (req, res) => {
    const id = positiveId(req.params.id, "Mã danh mục")
    if(writeEngine)throw Object.assign(Error('CATALOG_PHYSICAL_DELETE_GUARDED'),{statusCode:409,code:'CATALOG_PHYSICAL_DELETE_GUARDED'})
    const deleted = await repository.deleteCategory(id)
    if (!deleted) return res.status(409).json({ error: { code: "CATEGORY_IN_USE", message: "Danh mục không tồn tại hoặc đang được sản phẩm sử dụng." } })
    return res.status(204).end()
  }))

  router.get("/products", asyncRoute(async (req, res) => {
    const search = typeof req.query.search === "string" ? req.query.search.trim() : ""
    if (search.length > 200) throw new ValidationError("Từ khóa tìm kiếm quá dài.")
    const categoryId = req.query.categoryId ? positiveId(req.query.categoryId, "Mã danh mục") : ""
    const status = req.query.status ? String(req.query.status) : ""
    if (status && !PRODUCT_STATUSES.has(status)) throw new ValidationError("Trạng thái sản phẩm không hợp lệ.")
    const page = req.query.page === undefined ? 1 : nonnegativeInteger(req.query.page, "Trang")
    const pageSize = req.query.pageSize === undefined ? 12 : nonnegativeInteger(req.query.pageSize, "Số dòng mỗi trang")
    if (page < 1 || page > 100000 || pageSize < 1 || pageSize > 50) throw new ValidationError("Thông tin phân trang không hợp lệ.")
    const result=await repository.listProducts({search,categoryId,status,page,pageSize});res.json({data:{...result,items:result.items.map(versioned)}})
  }))

  router.post("/products", asyncRoute(async (req, res) => {
    const product = await write(req,'product.create',null,validateProduct(req.body),()=>repository.saveProduct(validateProduct(req.body)))
    res.status(201).json({ data: product })
  }))

  router.get("/products/:id", asyncRoute(async (req, res) => {
    const id = positiveId(req.params.id, "Mã sản phẩm")
    const product = versioned(await repository.getProduct(id))
    if (!product) return res.status(404).json({ error: { code: "PRODUCT_NOT_FOUND", message: "Sản phẩm không tồn tại." } })
    return res.json({ data: product })
  }))

  router.put("/products/:id", asyncRoute(async (req, res) => {
    const id = positiveId(req.params.id, "Mã sản phẩm")
    const product = await write(req,'product.update',id,validateProduct(req.body),()=>repository.saveProduct(validateProduct(req.body),id))
    return res.json({ data: product })
  }))

  router.patch("/products/:id/status", asyncRoute(async (req, res) => {
    const id = positiveId(req.params.id, "Mã sản phẩm")
    const product = await write(req,'product.status',id,{status:req.body?.status},()=>repository.updateStatus(id,req.body?.status))
    return res.json({ data: product })
  }))

  router.patch("/products/:id/inventory", asyncRoute(async (req, res) => {
    const id = positiveId(req.params.id, "Mã sản phẩm")
    const inventory = {
      quantity: nonnegativeInteger(req.body?.quantity, "Tồn kho"),
      minStock: nonnegativeInteger(req.body?.minStock, "Mức tồn tối thiểu"),
    }
    const product = await write(req,'product.inventory',id,inventory,()=>repository.updateInventory(id,inventory))
    return res.json({ data: product })
  }))

  router.delete("/products/:id", asyncRoute(async (req, res) => {
    const id = positiveId(req.params.id, "Mã sản phẩm")
    if(writeEngine)throw Object.assign(Error('CATALOG_PHYSICAL_DELETE_GUARDED'),{statusCode:409,code:'CATALOG_PHYSICAL_DELETE_GUARDED'})
    await repository.deleteProduct(id)
    return res.status(204).end()
  }))

  router.use((error, _req, res, _next) => sendError(res, error))
  return router
}

export { createAdminProductRouter, sendError };
