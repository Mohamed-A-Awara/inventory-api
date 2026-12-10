import mongoose, { Schema, type HydratedDocument, type Types } from 'mongoose';

export const LEAVE_TYPES = ['annual', 'sick', 'unpaid'] as const;
export type LeaveType = (typeof LEAVE_TYPES)[number];

export const LEAVE_STATUSES = ['pending', 'approved', 'rejected'] as const;
export type LeaveStatus = (typeof LEAVE_STATUSES)[number];

export interface LeaveRequest {
  employee: Types.ObjectId;
  type: LeaveType;
  /** Inclusive first and last day, as yyyy-mm-dd. */
  from: string;
  to: string;
  days: number;
  reason?: string;
  status: LeaveStatus;
  decidedBy?: Types.ObjectId | null;
  decidedAt?: Date | null;
  decisionNote?: string;
  createdAt: Date;
  updatedAt: Date;
}

const leaveRequestSchema = new Schema<LeaveRequest>(
  {
    employee: { type: Schema.Types.ObjectId, ref: 'Employee', required: true },
    type: { type: String, enum: LEAVE_TYPES, required: true },
    from: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    to: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    days: { type: Number, required: true, min: 1 },
    reason: { type: String, trim: true },
    status: { type: String, enum: LEAVE_STATUSES, default: 'pending', required: true },
    decidedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    decidedAt: { type: Date, default: null },
    decisionNote: { type: String, trim: true },
  },
  { timestamps: true },
);

leaveRequestSchema.index({ employee: 1, from: -1 });
leaveRequestSchema.index({ status: 1, createdAt: -1 });

export type LeaveRequestDocument = HydratedDocument<LeaveRequest>;

export const LeaveRequestModel = mongoose.model<LeaveRequest>('LeaveRequest', leaveRequestSchema);
