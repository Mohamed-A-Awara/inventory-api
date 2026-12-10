import { ShiftModel, type ShiftDocument } from '../../models/Shift';
import { ApiError } from '../../middleware/error';
import type { Page } from '../../utils/validate';

function toView(shift: ShiftDocument) {
  return {
    id: shift.id as string,
    name: shift.name,
    startTime: shift.startTime,
    endTime: shift.endTime,
    graceMinutes: shift.graceMinutes,
    active: shift.active,
    createdAt: shift.createdAt,
  };
}

export async function listShifts(page: Page) {
  const [items, total] = await Promise.all([
    ShiftModel.find().sort({ startTime: 1 }).skip(page.skip).limit(page.limit),
    ShiftModel.countDocuments(),
  ]);
  return { items: items.map(toView), total, page: page.page, limit: page.limit };
}

export interface ShiftInput {
  name: string;
  startTime: string;
  endTime: string;
  graceMinutes?: number;
  active?: boolean;
}

export async function createShift(input: ShiftInput) {
  const existing = await ShiftModel.findOne({ name: input.name });
  if (existing) throw new ApiError(409, 'A shift with that name already exists');
  const shift = await ShiftModel.create(input);
  return toView(shift);
}

export async function updateShift(id: string, input: Partial<ShiftInput>) {
  const shift = await ShiftModel.findById(id);
  if (!shift) throw new ApiError(404, 'Shift not found');
  if (input.name !== undefined) shift.name = input.name;
  if (input.startTime !== undefined) shift.startTime = input.startTime;
  if (input.endTime !== undefined) shift.endTime = input.endTime;
  if (input.graceMinutes !== undefined) shift.graceMinutes = input.graceMinutes;
  if (input.active !== undefined) shift.active = input.active;
  await shift.save();
  return toView(shift);
}

export async function deleteShift(id: string): Promise<void> {
  const deleted = await ShiftModel.findByIdAndDelete(id);
  if (!deleted) throw new ApiError(404, 'Shift not found');
}
