import { TransferModel, type TransferDocument, type TransferStatus } from '../../models/Transfer';
import { WarehouseModel } from '../../models/Warehouse';
import { ProductModel } from '../../models/Product';
import { ApiError } from '../../middleware/error';
import { recordMovement } from '../movements/movements.service';
import { escapeRegex, type Page } from '../../utils/validate';

interface Named {
  _id?: unknown;
  name?: string;
  code?: string;
  sku?: string;
}

function ref(value: unknown): { id: string; name: string; code: string } | null {
  if (!value || typeof value !== 'object') return null;
  const named = value as Named;
  return { id: String(named._id ?? ''), name: String(named.name ?? ''), code: named.code ?? '' };
}

function toView(transfer: TransferDocument) {
  const lines = transfer.lines.map((line) => {
    const product = line.product as unknown as Named | null;
    return {
      product: {
        id: String(product?._id ?? line.product),
        name: String(product?.name ?? ''),
        sku: product?.sku ?? '',
      },
      quantity: line.quantity,
    };
  });
  return {
    id: transfer.id as string,
    code: transfer.code,
    from: ref(transfer.from),
    to: ref(transfer.to),
    status: transfer.status,
    lines,
    totalUnits: lines.reduce((sum, line) => sum + line.quantity, 0),
    note: transfer.note ?? '',
    createdBy: ref(transfer.createdBy),
    sentBy: ref(transfer.sentBy),
    sentAt: transfer.sentAt ?? null,
    receivedBy: ref(transfer.receivedBy),
    receivedAt: transfer.receivedAt ?? null,
    cancelledAt: transfer.cancelledAt ?? null,
    createdAt: transfer.createdAt,
  };
}

const POPULATE = [
  { path: 'from', select: 'name code' },
  { path: 'to', select: 'name code' },
  { path: 'lines.product', select: 'name sku' },
  { path: 'createdBy', select: 'name' },
  { path: 'sentBy', select: 'name' },
  { path: 'receivedBy', select: 'name' },
];

async function load(id: string) {
  const transfer = await TransferModel.findById(id).populate(POPULATE);
  if (!transfer) throw new ApiError(404, 'Transfer not found');
  return transfer;
}

async function nextCode(): Promise<string> {
  const last = await TransferModel.findOne({ code: /^TRF-\d+$/ }).sort({ code: -1 }).select('code');
  const current = last ? Number(String(last.code).replace('TRF-', '')) : 0;
  return `TRF-${String(current + 1).padStart(4, '0')}`;
}

export interface TransferInput {
  from: string;
  to: string;
  lines: { product: string; quantity: number }[];
  note?: string;
}

export async function createTransfer(input: TransferInput, userId: string) {
  if (input.from === input.to) {
    throw new ApiError(422, 'to: a transfer needs two different warehouses');
  }
  const [from, to] = await Promise.all([
    WarehouseModel.findById(input.from),
    WarehouseModel.findById(input.to),
  ]);
  if (!from) throw new ApiError(422, 'from: no warehouse with that id');
  if (!to) throw new ApiError(422, 'to: no warehouse with that id');

  const seen = new Set<string>();
  for (const line of input.lines) {
    if (seen.has(line.product)) {
      throw new ApiError(422, 'lines: the same product appears twice');
    }
    seen.add(line.product);
    const product = await ProductModel.exists({ _id: line.product });
    if (!product) throw new ApiError(422, 'lines: no product with that id');
  }

  const transfer = await TransferModel.create({
    code: await nextCode(),
    from: from._id,
    to: to._id,
    lines: input.lines,
    note: input.note,
    createdBy: userId,
  });
  return toView(await load(String(transfer._id)));
}

/**
 * Sending takes the units out of the source warehouse: from that moment they are
 * on the road and on neither shelf. If any line cannot be taken out, the lines
 * already written are put back, so a refused transfer leaves no trace.
 */
export async function sendTransfer(id: string, userId: string) {
  const transfer = await TransferModel.findById(id);
  if (!transfer) throw new ApiError(404, 'Transfer not found');
  if (transfer.status !== 'draft') {
    throw new ApiError(409, `This transfer is already ${transfer.status}`);
  }

  const written: { product: string; quantity: number }[] = [];
  try {
    for (const line of transfer.lines) {
      await recordMovement(
        {
          type: 'out',
          cause: 'transfer',
          product: String(line.product),
          warehouse: String(transfer.from),
          quantity: line.quantity,
          reason: `Transfer ${transfer.code} sent`,
          reference: transfer.code,
        },
        userId,
      );
      written.push({ product: String(line.product), quantity: line.quantity });
    }
  } catch (error) {
    for (const line of written) {
      await recordMovement(
        {
          type: 'in',
          cause: 'transfer',
          product: line.product,
          warehouse: String(transfer.from),
          quantity: line.quantity,
          reason: `Transfer ${transfer.code} could not be sent`,
          reference: transfer.code,
        },
        userId,
      );
    }
    throw error;
  }

  transfer.status = 'sent';
  transfer.sentBy = userId as unknown as typeof transfer.sentBy;
  transfer.sentAt = new Date();
  await transfer.save();
  return toView(await load(id));
}

export async function receiveTransfer(id: string, userId: string) {
  const transfer = await TransferModel.findById(id);
  if (!transfer) throw new ApiError(404, 'Transfer not found');
  if (transfer.status !== 'sent') {
    throw new ApiError(409, 'Only a transfer that was sent can be received');
  }

  const written: { product: string; quantity: number }[] = [];
  try {
    for (const line of transfer.lines) {
      await recordMovement(
        {
          type: 'in',
          cause: 'transfer',
          product: String(line.product),
          warehouse: String(transfer.to),
          quantity: line.quantity,
          reason: `Transfer ${transfer.code} received`,
          reference: transfer.code,
        },
        userId,
      );
      written.push({ product: String(line.product), quantity: line.quantity });
    }
  } catch (error) {
    for (const line of written) {
      await recordMovement(
        {
          type: 'out',
          cause: 'transfer',
          product: line.product,
          warehouse: String(transfer.to),
          quantity: line.quantity,
          reason: `Transfer ${transfer.code} could not be received`,
          reference: transfer.code,
        },
        userId,
      );
    }
    throw error;
  }

  transfer.status = 'received';
  transfer.receivedBy = userId as unknown as typeof transfer.receivedBy;
  transfer.receivedAt = new Date();
  await transfer.save();
  return toView(await load(id));
}

/** Cancelling a sent transfer puts the units back where they came from. */
export async function cancelTransfer(id: string, userId: string) {
  const transfer = await TransferModel.findById(id);
  if (!transfer) throw new ApiError(404, 'Transfer not found');
  if (transfer.status === 'received') {
    throw new ApiError(409, 'This transfer was already received');
  }
  if (transfer.status === 'cancelled') {
    throw new ApiError(409, 'This transfer is already cancelled');
  }

  if (transfer.status === 'sent') {
    for (const line of transfer.lines) {
      await recordMovement(
        {
          type: 'in',
          cause: 'transfer',
          product: String(line.product),
          warehouse: String(transfer.from),
          quantity: line.quantity,
          reason: `Transfer ${transfer.code} cancelled`,
          reference: transfer.code,
        },
        userId,
      );
    }
  }

  transfer.status = 'cancelled';
  transfer.cancelledAt = new Date();
  await transfer.save();
  return toView(await load(id));
}

export interface ListTransfersQuery extends Page {
  status: TransferStatus | null;
  from: string | null;
  to: string | null;
  search: string | null;
}

export async function listTransfers(query: ListTransfersQuery) {
  const filter: Record<string, unknown> = {};
  if (query.status) filter.status = query.status;
  if (query.from) filter.from = query.from;
  if (query.to) filter.to = query.to;
  if (query.search) filter.code = new RegExp(escapeRegex(query.search), 'i');

  const [items, total] = await Promise.all([
    TransferModel.find(filter)
      .populate(POPULATE)
      .sort({ createdAt: -1 })
      .skip(query.skip)
      .limit(query.limit),
    TransferModel.countDocuments(filter),
  ]);
  return { items: items.map(toView), total, page: query.page, limit: query.limit };
}

export async function getTransfer(id: string) {
  return toView(await load(id));
}
