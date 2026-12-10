import { Types } from 'mongoose';
import { LeaveRequestModel, type LeaveRequestDocument, type LeaveStatus } from '../../models/LeaveRequest';
import { EmployeeModel } from '../../models/Employee';
import { employeeForUser } from '../employees/employees.service';
import { AttendanceModel } from '../../models/Attendance';
import { ApiError } from '../../middleware/error';
import { dayKey, daysBetween, eachDay } from '../../utils/dates';
import type { Page } from '../../utils/validate';

function toView(request: LeaveRequestDocument) {
  const employee = request.employee as unknown as
    | { _id?: unknown; name?: string; code?: string }
    | null;
  const decider = request.decidedBy as unknown as { _id?: unknown; name?: string } | null;
  return {
    id: request.id as string,
    employee: employee
      ? { id: String(employee._id), name: String(employee.name ?? ''), code: employee.code ?? '' }
      : null,
    type: request.type,
    from: request.from,
    to: request.to,
    days: request.days,
    reason: request.reason ?? '',
    status: request.status,
    decidedBy: decider ? { id: String(decider._id), name: String(decider.name ?? '') } : null,
    decidedAt: request.decidedAt ?? null,
    decisionNote: request.decisionNote ?? '',
    createdAt: request.createdAt,
  };
}

export interface ListLeavesQuery extends Page {
  employee: string | null;
  department: string | null;
  status: LeaveStatus | null;
  from: string | null;
  to: string | null;
}

export async function listLeaves(query: ListLeavesQuery) {
  const filter: Record<string, unknown> = {};
  if (query.employee) filter.employee = query.employee;
  if (query.status) filter.status = query.status;
  if (query.from) filter.to = { $gte: query.from };
  if (query.to) filter.from = { $lte: query.to };
  if (query.department) {
    const ids = await EmployeeModel.find({ department: query.department }).distinct('_id');
    filter.employee = { $in: ids };
  }

  const [items, total] = await Promise.all([
    LeaveRequestModel.find(filter)
      .populate('employee', 'name code')
      .populate('decidedBy', 'name')
      .sort({ createdAt: -1 })
      .skip(query.skip)
      .limit(query.limit),
    LeaveRequestModel.countDocuments(filter),
  ]);

  return { items: items.map(toView), total, page: query.page, limit: query.limit };
}

export interface LeaveInput {
  employee: string;
  type: 'annual' | 'sick' | 'unpaid';
  from: string;
  to: string;
  reason?: string;
}

export async function createLeave(input: LeaveInput) {
  const employee = await EmployeeModel.findById(input.employee);
  if (!employee) throw new ApiError(404, 'Employee not found');
  if (employee.status === 'terminated') {
    throw new ApiError(409, 'This employee is no longer with the company');
  }
  if (input.from > input.to) throw new ApiError(422, 'to: must be on or after the first day');

  // Two overlapping requests for the same person would double-count the days.
  const overlapping = await LeaveRequestModel.findOne({
    employee: employee._id,
    status: { $in: ['pending', 'approved'] },
    from: { $lte: input.to },
    to: { $gte: input.from },
  });
  if (overlapping) {
    throw new ApiError(
      409,
      `These dates overlap a ${overlapping.status} request (${overlapping.from} to ${overlapping.to})`,
    );
  }

  const request = await LeaveRequestModel.create({
    ...input,
    employee: employee._id,
    days: daysBetween(input.from, input.to),
  });
  await request.populate([
    { path: 'employee', select: 'name code' },
    { path: 'decidedBy', select: 'name' },
  ]);
  return toView(request);
}

export interface DecisionInput {
  status: 'approved' | 'rejected';
  note?: string;
}

/**
 * Approving a request also fills the attendance sheet for those days, so the
 * person is not counted absent while they are on approved leave. Days they
 * actually clocked in on are left alone: the clock wins over the paperwork.
 */
export async function decideLeave(id: string, input: DecisionInput, userId: string) {
  const request = await LeaveRequestModel.findById(id);
  if (!request) throw new ApiError(404, 'Leave request not found');
  if (request.status !== 'pending') {
    throw new ApiError(409, `This request was already ${request.status}`);
  }

  request.status = input.status;
  request.decidedBy = new Types.ObjectId(userId);
  request.decidedAt = new Date();
  request.decisionNote = input.note;
  await request.save();

  if (input.status === 'approved') {
    for (const day of eachDay(request.from, request.to)) {
      const existing = await AttendanceModel.findOne({ employee: request.employee, day });
      if (existing?.checkIn) continue;
      if (existing) {
        existing.status = 'leave';
        existing.note = `Leave: ${request.type}`;
        await existing.save();
      } else {
        await AttendanceModel.create({
          employee: request.employee,
          day,
          status: 'leave',
          note: `Leave: ${request.type}`,
          createdBy: userId,
        });
      }
    }
  }

  await request.populate([
    { path: 'employee', select: 'name code' },
    { path: 'decidedBy', select: 'name' },
  ]);
  return toView(request);
}

export async function cancelLeave(id: string): Promise<void> {
  const request = await LeaveRequestModel.findById(id);
  if (!request) throw new ApiError(404, 'Leave request not found');
  if (request.status === 'approved' && request.from <= dayKey()) {
    throw new ApiError(409, 'This leave has already started. An admin can record it as unpaid instead.');
  }
  await LeaveRequestModel.findByIdAndDelete(id);
}

export async function myLeaves(userId: string) {
  const employee = await employeeForUser(userId);
  const items = await LeaveRequestModel.find({ employee: employee._id })
    .populate('employee', 'name code')
    .populate('decidedBy', 'name')
    .sort({ createdAt: -1 })
    .limit(60);
  return {
    employee: { id: String(employee._id), name: employee.name, code: employee.code },
    items: items.map(toView),
  };
}

/** A person asking for their own leave. The decision still belongs to HR. */
export async function requestMyLeave(
  userId: string,
  input: { type: 'annual' | 'sick' | 'unpaid'; from: string; to: string; reason?: string },
) {
  const employee = await employeeForUser(userId);
  return createLeave({ employee: String(employee._id), ...input });
}
