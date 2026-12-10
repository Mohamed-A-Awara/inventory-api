import { Types } from 'mongoose';
import { AttendanceModel, type AttendanceDocument, type AttendanceStatus } from '../../models/Attendance';
import { EmployeeModel } from '../../models/Employee';
import { employeeForUser } from '../employees/employees.service';
import { ShiftModel } from '../../models/Shift';
import { ApiError } from '../../middleware/error';
import { dayKey, minutesOfDate, minutesOfDay } from '../../utils/dates';
import type { Page } from '../../utils/validate';

function toView(record: AttendanceDocument) {
  const employee = record.employee as unknown as
    | { _id?: unknown; name?: string; code?: string }
    | null;
  const shift = record.shift as unknown as { _id?: unknown; name?: string } | null;
  return {
    id: record.id as string,
    employee: employee
      ? { id: String(employee._id), name: String(employee.name ?? ''), code: employee.code ?? '' }
      : null,
    day: record.day,
    shift: shift ? { id: String(shift._id), name: String(shift.name ?? '') } : null,
    checkIn: record.checkIn ?? null,
    checkOut: record.checkOut ?? null,
    status: record.status,
    lateMinutes: record.lateMinutes,
    workedMinutes: record.workedMinutes,
    note: record.note ?? '',
  };
}

export interface CheckInInput {
  employee: string;
  shift?: string | null;
  /** Optional backdated time, used when HR records a missed check-in. */
  at?: Date;
}

export async function checkIn(input: CheckInInput, userId: string) {
  const employee = await EmployeeModel.findById(input.employee);
  if (!employee) throw new ApiError(404, 'Employee not found');
  if (employee.status === 'terminated') {
    throw new ApiError(409, 'This employee is no longer with the company');
  }

  const at = input.at ?? new Date();
  const day = dayKey(at);

  let shift = null;
  if (input.shift) {
    shift = await ShiftModel.findById(input.shift);
    if (!shift) throw new ApiError(422, 'shift: no shift with that id');
  }

  const existing = await AttendanceModel.findOne({ employee: employee._id, day });
  if (existing?.checkIn) {
    throw new ApiError(409, 'This employee has already checked in today');
  }

  // Late is measured against the shift start plus its grace period. Without a
  // shift there is nothing to be late for, so the day simply counts as present.
  let status: AttendanceStatus = 'present';
  let lateMinutes = 0;
  if (shift) {
    const expected = minutesOfDay(shift.startTime) + shift.graceMinutes;
    lateMinutes = Math.max(0, minutesOfDate(at) - expected);
    if (lateMinutes > 0) status = 'late';
  }

  const record = existing ?? new AttendanceModel({ employee: employee._id, day });
  record.checkIn = at;
  record.status = status;
  record.lateMinutes = lateMinutes;
  record.shift = shift ? (shift._id as Types.ObjectId) : null;
  record.createdBy = new Types.ObjectId(userId);
  await record.save();
  await record.populate([
    { path: 'employee', select: 'name code' },
    { path: 'shift', select: 'name' },
  ]);
  return toView(record);
}

export async function checkOut(employeeId: string, at?: Date) {
  const day = dayKey(at ?? new Date());
  const record = await AttendanceModel.findOne({ employee: employeeId, day });
  if (!record?.checkIn) throw new ApiError(404, 'No check-in recorded for this employee today');
  if (record.checkOut) throw new ApiError(409, 'This employee has already checked out today');

  const out = at ?? new Date();
  if (out.getTime() < record.checkIn.getTime()) {
    throw new ApiError(422, 'Check-out cannot be earlier than check-in');
  }
  record.checkOut = out;
  record.workedMinutes = Math.round((out.getTime() - record.checkIn.getTime()) / 60_000);
  await record.save();
  await record.populate([
    { path: 'employee', select: 'name code' },
    { path: 'shift', select: 'name' },
  ]);
  return toView(record);
}

export interface MarkInput {
  employee: string;
  day: string;
  status: AttendanceStatus;
  note?: string;
}

/** Records a day nobody clocked: absent, on leave, or present without a clock. */
export async function markDay(input: MarkInput, userId: string) {
  const employee = await EmployeeModel.findById(input.employee);
  if (!employee) throw new ApiError(404, 'Employee not found');

  const existing = await AttendanceModel.findOne({ employee: employee._id, day: input.day });
  if (existing?.checkIn && input.status !== 'present') {
    throw new ApiError(
      409,
      'This employee checked in that day. Change the check-in record instead of overwriting it.',
    );
  }

  const record = existing ?? new AttendanceModel({ employee: employee._id, day: input.day });
  record.status = input.status;
  record.note = input.note;
  record.createdBy = new Types.ObjectId(userId);
  await record.save();
  await record.populate([
    { path: 'employee', select: 'name code' },
    { path: 'shift', select: 'name' },
  ]);
  return toView(record);
}

export interface ListAttendanceQuery extends Page {
  employee: string | null;
  department: string | null;
  status: AttendanceStatus | null;
  from: string | null;
  to: string | null;
}

async function employeeFilter(department: string | null): Promise<Types.ObjectId[] | null> {
  if (!department) return null;
  const ids = await EmployeeModel.find({ department }).distinct('_id');
  return ids as Types.ObjectId[];
}

export async function listAttendance(query: ListAttendanceQuery) {
  const filter: Record<string, unknown> = {};
  if (query.employee) filter.employee = query.employee;
  if (query.status) filter.status = query.status;
  if (query.from || query.to) {
    const range: Record<string, string> = {};
    if (query.from) range.$gte = query.from;
    if (query.to) range.$lte = query.to;
    filter.day = range;
  }
  const ids = await employeeFilter(query.department);
  if (ids) filter.employee = { $in: ids };

  const [items, total] = await Promise.all([
    AttendanceModel.find(filter)
      .populate('employee', 'name code')
      .populate('shift', 'name')
      .sort({ day: -1, createdAt: -1 })
      .skip(query.skip)
      .limit(query.limit),
    AttendanceModel.countDocuments(filter),
  ]);

  return { items: items.map(toView), total, page: query.page, limit: query.limit };
}

export interface SummaryQuery {
  from: string;
  to: string;
  department: string | null;
}

export interface EmployeeSummary {
  employee: { id: string; name: string; code: string };
  present: number;
  late: number;
  absent: number;
  leave: number;
  lateMinutes: number;
  workedMinutes: number;
}

/** Per-employee totals for a date range: the sheet a manager reads at month end. */
export async function attendanceSummary(query: SummaryQuery): Promise<EmployeeSummary[]> {
  const match: Record<string, unknown> = { day: { $gte: query.from, $lte: query.to } };
  const ids = await employeeFilter(query.department);
  if (ids) match.employee = { $in: ids };

  const rows = await AttendanceModel.aggregate<{
    _id: Types.ObjectId;
    present: number;
    late: number;
    absent: number;
    leave: number;
    lateMinutes: number;
    workedMinutes: number;
  }>([
    { $match: match },
    {
      $group: {
        _id: '$employee',
        present: { $sum: { $cond: [{ $eq: ['$status', 'present'] }, 1, 0] } },
        late: { $sum: { $cond: [{ $eq: ['$status', 'late'] }, 1, 0] } },
        absent: { $sum: { $cond: [{ $eq: ['$status', 'absent'] }, 1, 0] } },
        leave: { $sum: { $cond: [{ $eq: ['$status', 'leave'] }, 1, 0] } },
        lateMinutes: { $sum: '$lateMinutes' },
        workedMinutes: { $sum: '$workedMinutes' },
      },
    },
    { $sort: { _id: 1 } },
  ]);

  const employees = await EmployeeModel.find({ _id: { $in: rows.map((row) => row._id) } }).select(
    'name code',
  );
  const byId = new Map(employees.map((employee) => [String(employee._id), employee]));

  return rows.map((row) => {
    const employee = byId.get(String(row._id));
    return {
      employee: {
        id: String(row._id),
        name: employee?.name ?? '',
        code: employee?.code ?? '',
      },
      present: row.present,
      late: row.late,
      absent: row.absent,
      leave: row.leave,
      lateMinutes: row.lateMinutes,
      workedMinutes: row.workedMinutes,
    };
  });
}

/** My own days: what a person sees about themselves, without seeing anyone else. */
export async function myAttendance(userId: string, from: string | null, to: string | null) {
  const employee = await employeeForUser(userId);
  const filter: Record<string, unknown> = { employee: employee._id };
  if (from || to) {
    const range: Record<string, string> = {};
    if (from) range.$gte = from;
    if (to) range.$lte = to;
    filter.day = range;
  }

  const rows = await AttendanceModel.find(filter)
    .populate('employee', 'name code')
    .populate('shift', 'name')
    .sort({ day: -1 })
    .limit(60);

  const totals = { present: 0, late: 0, absent: 0, leave: 0, workedMinutes: 0 };
  for (const row of rows) {
    totals[row.status] += 1;
    totals.workedMinutes += row.workedMinutes;
  }

  return {
    employee: { id: String(employee._id), name: employee.name, code: employee.code },
    today: dayKey(),
    items: rows.map(toView),
    totals,
  };
}

export async function myCheckIn(userId: string, shiftId?: string | null) {
  const employee = await employeeForUser(userId);
  return checkIn({ employee: String(employee._id), shift: shiftId ?? null }, userId);
}

export async function myCheckOut(userId: string) {
  const employee = await employeeForUser(userId);
  return checkOut(String(employee._id));
}
