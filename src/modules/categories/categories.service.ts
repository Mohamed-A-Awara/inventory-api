import { CategoryModel, type CategoryDocument } from '../../models/Category';
import { ProductModel } from '../../models/Product';
import { ApiError } from '../../middleware/error';
import { escapeRegex, type Page } from '../../utils/validate';

export interface ListQuery extends Page {
  search: string | null;
}

function toView(category: CategoryDocument) {
  return {
    id: category.id as string,
    name: category.name,
    nameAr: category.nameAr ?? '',
    description: category.description ?? '',
    createdAt: category.createdAt,
  };
}

export async function listCategories(query: ListQuery) {
  const filter: Record<string, unknown> = {};
  if (query.search) {
    const pattern = new RegExp(escapeRegex(query.search), 'i');
    filter.$or = [{ name: pattern }, { nameAr: pattern }];
  }

  const [items, total] = await Promise.all([
    CategoryModel.find(filter).sort({ name: 1 }).skip(query.skip).limit(query.limit),
    CategoryModel.countDocuments(filter),
  ]);

  return { items: items.map(toView), total, page: query.page, limit: query.limit };
}

export async function createCategory(input: {
  name: string;
  nameAr?: string;
  description?: string;
}) {
  const existing = await CategoryModel.findOne({ name: input.name });
  if (existing) {
    throw new ApiError(409, 'A category with that name already exists');
  }
  const category = await CategoryModel.create(input);
  return toView(category);
}

export async function updateCategory(
  id: string,
  input: { name?: string; nameAr?: string; description?: string },
) {
  const category = await CategoryModel.findById(id);
  if (!category) {
    throw new ApiError(404, 'Category not found');
  }
  if (input.name !== undefined) category.name = input.name;
  if (input.nameAr !== undefined) category.nameAr = input.nameAr;
  if (input.description !== undefined) category.description = input.description;
  await category.save();
  return toView(category);
}

/** A category still used by a product is history: it cannot simply vanish. */
export async function deleteCategory(id: string): Promise<void> {
  const used = await ProductModel.countDocuments({ category: id });
  if (used > 0) {
    throw new ApiError(409, `This category is used by ${used} product(s). Move them first.`);
  }
  const deleted = await CategoryModel.findByIdAndDelete(id);
  if (!deleted) {
    throw new ApiError(404, 'Category not found');
  }
}
