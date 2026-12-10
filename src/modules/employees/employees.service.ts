import { EmployeeModel, type EmployeeDocument } from '../../models/Employee';
import { DepartmentModel } from '../../models/Department';
import { AttendanceModel } from '../../models/Attendance';
import { CustodyModel } from '../../models/Custody';
import { ApiError } from '../../middleware/error';
import { escapeRegex, type Page } from '../../utils/validate';

export interface ListQuery extends Page {
  search: string | null;
  department: string | null;
  status: string | null;
}

function toView(employee: EmployeeDocument) {
  const department = employee.department as unknown as
    | { _id?: unknown; name?: string }
    | null;
  return {
    id: employee.id as string,
    code: employee.code,
    name: employee.name,
    nameAr: employee.nameAr ?? '',
    jobTitle: employee.jobTitle,
    department: department
      ? { id: String(department._id), name: String(department.name ?? '') }
      : null,
    phone: employee.phone ?? '',
    email: employee.email ?? '',
    hireDate: employee.hireDate,
    status: employee.status,
    hasLogin: Boolean(employee.user),
    notes: employee.notes ?? '',
    createdAt: employee.createdAt,
  };
}

export async function listEmployees(query: ListQuery) {
  const filter: Record<string, unknown> = {};
  if (query.search) {
    const pattern = new RegExp(escapeRegex(query.search), 'i');
    filter.$or = [{ name: pattern }, { nameAr: pattern }, { code: pattern }, { jobTitle: pattern }];
  }
  if (query.department) filter.department = query.department;
  if (query.status) filter.status = query.status;

  const [items, total] = await Promise.all([
    EmployeeModel.find(filter)
      .populate('department', 'name')
      .sort({ name: 1 })
      .skip(query.skip)
      .limit(query.limit),
    EmployeeModel.countDocuments(filter),
  ]);

  return { items: items.map(toView), total, page: query.page, limit: query.limit };
}

export async function getEmployee(id: string) {
  const employee = await EmployeeModel.findById(id).populate('department', 'name');
  if (!employee) throw new ApiError(404, 'Employee not found');
  return toView(employee);
}

export interface EmployeeInput {
  code?: string;
  name: string;
  nameAr?: string;
  jobTitle: string;
  department: string;
  phone?: string;
  email?: string;
  hireDate: Date | string;
  status?: 'active' | 'on_leave' | 'terminated';
  user?: string | null;
  notes?: string;
}

/** EMP-0001, EMP-0002 … derived from the highest number already in use. */
async function nextCode(): Promise<string> {
  const last = await EmployeeModel.findOne({ code: /^EMP-\d+$/ })
    .sort({ code: -1 })
    .select('code');
  const current = last ? Number(String(last.code).replace('EMP-', '')) : 0;
  return `EMP-${String(current + 1).padStart(4, '0')}`;
}

export async function createEmployee(input: EmployeeInput) {
  const department = await DepartmentModel.exists({ _id: input.department });
  if (!department) throw new ApiError(422, 'department: no department with that id');

  const code = (input.code ?? (await nextCode())).toUpperCase();
  const existing = await EmployeeModel.findOne({ code });
  if (existing) throw new ApiError(409, 'An employee with that code already exists');

  const employee = await EmployeeModel.create({ ...input, code });
  await employee.populate('department', 'name');
  return toView(employee);
}

export async function updateEmployee(id: string, input: Partial<EmployeeInput>) {
  const employee = await EmployeeModel.findById(id);
  if (!employee) throw new ApiError(404, 'Employee not found');

  if (input.department !== undefined) {
    const department = await DepartmentModel.exists({ _id: input.department });
    if (!department) throw new ApiError(422, 'department: no department with that id');
  }

  const fields: (keyof EmployeeInput)[] = [
    'code',
    'name',
    'nameAr',
    'jobTitle',
    'department',
    'phone',
    'email',
    'hireDate',
    'status',
    'user',
    'notes',
  ];
  for (const field of fields) {
    const value = input[field];
    if (value !== undefined) {
      (employee as unknown as Record<string, unknown>)[field] = value;
    }
  }
  await employee.save();
  await employee.populate('department', 'name');
  return toView(employee);
}

/**
 * Someone with attendance or custody history is part of the record, so they are
 * marked terminated rather than deleted.
 */
export async function deleteEmployee(id: string): Promise<void> {
  const [attendance, custody] = await Promise.all([
    AttendanceModel.countDocuments({ employee: id }),
    CustodyModel.countDocuments({ employee: id }),
  ]);
  if (attendance > 0 || custody > 0) {
    throw new ApiError(
      409,
      'This employee has attendance or custody history. Set the status to terminated instead.',
    );
  }
  const deleted = await EmployeeModel.findByIdAndDelete(id);
  if (!deleted) throw new ApiError(404, 'Employee not found');
}

/**
 * The employee record behind a login. Self-service needs this: the account has to
 * belong to a person in the employee file before it can clock them in.
 */
export async function employeeForUser(userId: string) {
  const employee = await EmployeeModel.findOne({ user: userId });
  if (!employee) {
    throw new ApiError(403, 'This account is not linked to an employee record');
  }
  return employee;
}

export async function linkUser(employeeId: string, userId: string | null) {
  const employee = await EmployeeModel.findById(employeeId);
  if (!employee) throw new ApiError(404, 'Employee not found');
  if (userId) {
    const other = await EmployeeModel.findOne({ user: userId, _id: { $ne: employeeId } });
    if (other) throw new ApiError(409, 'That login is already linked to another employee');
  }
  employee.user = userId ? (userId as unknown as typeof employee.user) : null;
  await employee.save();
  await employee.populate('department', 'name');
  return toView(employee);
}
