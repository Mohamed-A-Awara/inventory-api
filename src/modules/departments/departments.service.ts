import { DepartmentModel, type DepartmentDocument } from '../../models/Department';
import { EmployeeModel } from '../../models/Employee';
import { ApiError } from '../../middleware/error';
import { escapeRegex, type Page } from '../../utils/validate';

export interface ListQuery extends Page {
  search: string | null;
  active: boolean | null;
}

function toView(department: DepartmentDocument) {
  const manager = department.manager as unknown as
    | { _id?: unknown; name?: string; code?: string }
    | null;
  return {
    id: department.id as string,
    name: department.name,
    nameAr: department.nameAr ?? '',
    description: department.description ?? '',
    manager: manager
      ? { id: String(manager._id), name: String(manager.name ?? ''), code: manager.code ?? '' }
      : null,
    active: department.active,
    createdAt: department.createdAt,
  };
}

export async function listDepartments(query: ListQuery) {
  const filter: Record<string, unknown> = {};
  if (query.search) {
    const pattern = new RegExp(escapeRegex(query.search), 'i');
    filter.$or = [{ name: pattern }, { nameAr: pattern }];
  }
  if (query.active !== null) filter.active = query.active;

  const [items, total] = await Promise.all([
    DepartmentModel.find(filter)
      .populate('manager', 'name code')
      .sort({ name: 1 })
      .skip(query.skip)
      .limit(query.limit),
    DepartmentModel.countDocuments(filter),
  ]);

  return { items: items.map(toView), total, page: query.page, limit: query.limit };
}

export interface DepartmentInput {
  name: string;
  nameAr?: string;
  description?: string;
  manager?: string | null;
  active?: boolean;
}

export async function createDepartment(input: DepartmentInput) {
  const existing = await DepartmentModel.findOne({ name: input.name });
  if (existing) throw new ApiError(409, 'A department with that name already exists');
  if (input.manager) {
    const manager = await EmployeeModel.exists({ _id: input.manager });
    if (!manager) throw new ApiError(422, 'manager: no employee with that id');
  }
  const department = await DepartmentModel.create(input);
  await department.populate('manager', 'name code');
  return toView(department);
}

export async function updateDepartment(id: string, input: Partial<DepartmentInput>) {
  const department = await DepartmentModel.findById(id);
  if (!department) throw new ApiError(404, 'Department not found');

  if (input.name !== undefined) department.name = input.name;
  if (input.nameAr !== undefined) department.nameAr = input.nameAr;
  if (input.description !== undefined) department.description = input.description;
  if (input.active !== undefined) department.active = input.active;
  if (input.manager !== undefined) {
    if (input.manager) {
      const manager = await EmployeeModel.exists({ _id: input.manager });
      if (!manager) throw new ApiError(422, 'manager: no employee with that id');
    }
    department.manager = input.manager
      ? (input.manager as unknown as typeof department.manager)
      : null;
  }

  await department.save();
  await department.populate('manager', 'name code');
  return toView(department);
}

/** A department with people in it is never deleted, only deactivated. */
export async function deleteDepartment(id: string): Promise<void> {
  const employees = await EmployeeModel.countDocuments({ department: id });
  if (employees > 0) {
    throw new ApiError(409, `This department still has ${employees} employee(s). Move them first.`);
  }
  const deleted = await DepartmentModel.findByIdAndDelete(id);
  if (!deleted) throw new ApiError(404, 'Department not found');
}
