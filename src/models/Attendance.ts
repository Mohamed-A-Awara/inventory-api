import mongoose, { Schema, type HydratedDocument, type Types } from 'mongoose';

export const ATTENDANCE_STATUSES = ['present', 'late', 'absent', 'leave'] as const;
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];

/**
 * One row per employee per day. `day` is a plain yyyy-mm-dd string so the unique
 * index means "one record for this person on this date" without any timezone
 * arithmetic deciding whether a 23:50 check-out belongs to today or tomorrow.
 */
export interface Attendance {
  employee: Types.ObjectId;
  day: string;
  shift?: Types.ObjectId | null;
  checkIn?: Date | null;
  checkOut?: Date | null;
  status: AttendanceStatus;
  lateMinutes: number;
  workedMinutes: number;
  note?: string;
  createdBy?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const attendanceSchema = new Schema<Attendance>(
  {
    employee: { type: Schema.Types.ObjectId, ref: 'Employee', required: true },
    day: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    shift: { type: Schema.Types.ObjectId, ref: 'Shift', default: null },
    checkIn: { type: Date, default: null },
    checkOut: { type: Date, default: null },
    status: { type: String, enum: ATTENDANCE_STATUSES, default: 'present', required: true },
    lateMinutes: { type: Number, default: 0, min: 0 },
    workedMinutes: { type: Number, default: 0, min: 0 },
    note: { type: String, trim: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true },
);

attendanceSchema.index({ employee: 1, day: 1 }, { unique: true });
attendanceSchema.index({ day: -1 });

export type AttendanceDocument = HydratedDocument<Attendance>;

export const AttendanceModel = mongoose.model<Attendance>('Attendance', attendanceSchema);
