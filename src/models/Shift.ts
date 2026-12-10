import mongoose, { Schema, type HydratedDocument } from 'mongoose';

/** "09:00" and "17:00", in the place's own local time. */
export interface Shift {
  name: string;
  startTime: string;
  endTime: string;
  /** Minutes after startTime that still counts as on time. */
  graceMinutes: number;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const shiftSchema = new Schema<Shift>(
  {
    name: { type: String, required: true, trim: true, unique: true },
    startTime: { type: String, required: true, match: /^([01]\d|2[0-3]):[0-5]\d$/ },
    endTime: { type: String, required: true, match: /^([01]\d|2[0-3]):[0-5]\d$/ },
    graceMinutes: { type: Number, default: 10, min: 0, max: 120 },
    active: { type: Boolean, default: true, required: true },
  },
  { timestamps: true },
);

export type ShiftDocument = HydratedDocument<Shift>;

export const ShiftModel = mongoose.model<Shift>('Shift', shiftSchema);
