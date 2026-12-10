import { WarehouseModel, type WarehouseDocument } from '../../models/Warehouse';
import { StockLevelModel } from '../../models/StockLevel';
import { ApiError } from '../../middleware/error';
import { escapeRegex, type Page } from '../../utils/validate';

export interface ListQuery extends Page {
  search: string | null;
  active: boolean | null;
}

function toView(warehouse: WarehouseDocument) {
  return {
    id: warehouse.id as string,
    name: warehouse.name,
    code: warehouse.code,
    address: warehouse.address ?? '',
    active: warehouse.active,
    createdAt: warehouse.createdAt,
  };
}

export async function listWarehouses(query: ListQuery) {
  const filter: Record<string, unknown> = {};
  if (query.search) {
    const pattern = new RegExp(escapeRegex(query.search), 'i');
    filter.$or = [{ name: pattern }, { code: pattern }];
  }
  if (query.active !== null) filter.active = query.active;

  const [items, total] = await Promise.all([
    WarehouseModel.find(filter).sort({ name: 1 }).skip(query.skip).limit(query.limit),
    WarehouseModel.countDocuments(filter),
  ]);

  return { items: items.map(toView), total, page: query.page, limit: query.limit };
}

export async function createWarehouse(input: {
  name: string;
  code: string;
  address?: string;
  active?: boolean;
}) {
  const existing = await WarehouseModel.findOne({
    $or: [{ code: input.code.toUpperCase() }, { name: input.name }],
  });
  if (existing) {
    throw new ApiError(409, 'A warehouse with that name or code already exists');
  }
  const warehouse = await WarehouseModel.create(input);
  return toView(warehouse);
}

export async function updateWarehouse(
  id: string,
  input: { name?: string; code?: string; address?: string; active?: boolean },
) {
  const warehouse = await WarehouseModel.findById(id);
  if (!warehouse) {
    throw new ApiError(404, 'Warehouse not found');
  }
  if (input.name !== undefined) warehouse.name = input.name;
  if (input.code !== undefined) warehouse.code = input.code;
  if (input.address !== undefined) warehouse.address = input.address;
  if (input.active !== undefined) warehouse.active = input.active;
  await warehouse.save();
  return toView(warehouse);
}

/** A warehouse that still holds stock cannot be deleted; empty it or deactivate it. */
export async function deleteWarehouse(id: string): Promise<void> {
  const stocked = await StockLevelModel.countDocuments({ warehouse: id, quantity: { $gt: 0 } });
  if (stocked > 0) {
    throw new ApiError(409, 'This warehouse still holds stock. Move it first.');
  }
  const deleted = await WarehouseModel.findByIdAndDelete(id);
  if (!deleted) {
    throw new ApiError(404, 'Warehouse not found');
  }
}
