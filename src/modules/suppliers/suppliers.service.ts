import { SupplierModel, type SupplierDocument } from '../../models/Supplier';
import { ProductModel } from '../../models/Product';
import { PurchaseOrderModel } from '../../models/PurchaseOrder';
import { ApiError } from '../../middleware/error';
import { escapeRegex, type Page } from '../../utils/validate';

export interface ListQuery extends Page {
  search: string | null;
  active: boolean | null;
}

function toView(supplier: SupplierDocument) {
  return {
    id: supplier.id as string,
    name: supplier.name,
    contactName: supplier.contactName ?? '',
    phone: supplier.phone ?? '',
    email: supplier.email ?? '',
    address: supplier.address ?? '',
    notes: supplier.notes ?? '',
    active: supplier.active,
    createdAt: supplier.createdAt,
  };
}

export async function listSuppliers(query: ListQuery) {
  const filter: Record<string, unknown> = {};
  if (query.search) {
    const pattern = new RegExp(escapeRegex(query.search), 'i');
    filter.$or = [{ name: pattern }, { contactName: pattern }, { phone: pattern }];
  }
  if (query.active !== null) filter.active = query.active;

  const [items, total] = await Promise.all([
    SupplierModel.find(filter).sort({ name: 1 }).skip(query.skip).limit(query.limit),
    SupplierModel.countDocuments(filter),
  ]);

  return { items: items.map(toView), total, page: query.page, limit: query.limit };
}

export interface SupplierInput {
  name: string;
  contactName?: string;
  phone?: string;
  email?: string;
  address?: string;
  notes?: string;
  active?: boolean;
}

export async function createSupplier(input: SupplierInput) {
  const existing = await SupplierModel.findOne({ name: input.name });
  if (existing) {
    throw new ApiError(409, 'A supplier with that name already exists');
  }
  const supplier = await SupplierModel.create(input);
  return toView(supplier);
}

export async function updateSupplier(id: string, input: Partial<SupplierInput>) {
  const supplier = await SupplierModel.findById(id);
  if (!supplier) {
    throw new ApiError(404, 'Supplier not found');
  }
  if (input.name !== undefined) supplier.name = input.name;
  if (input.contactName !== undefined) supplier.contactName = input.contactName;
  if (input.phone !== undefined) supplier.phone = input.phone;
  if (input.email !== undefined) supplier.email = input.email;
  if (input.address !== undefined) supplier.address = input.address;
  if (input.notes !== undefined) supplier.notes = input.notes;
  if (input.active !== undefined) supplier.active = input.active;
  await supplier.save();
  return toView(supplier);
}

export async function deleteSupplier(id: string): Promise<void> {
  const [products, orders] = await Promise.all([
    ProductModel.countDocuments({ supplier: id }),
    PurchaseOrderModel.countDocuments({ supplier: id }),
  ]);
  if (products > 0 || orders > 0) {
    throw new ApiError(
      409,
      `This supplier is linked to ${products} product(s) and ${orders} purchase order(s). Deactivate it instead.`,
    );
  }
  const deleted = await SupplierModel.findByIdAndDelete(id);
  if (!deleted) {
    throw new ApiError(404, 'Supplier not found');
  }
}
