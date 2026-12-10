import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { effectiveCost } from "@/lib/stock";
import { confirmCost, type ReportOrder } from "./report";

// What the read-only MCP server reads (app/api/mcp). Every query runs in a READ ONLY transaction, so Postgres itself
// refuses any write. The selects name each field: no customer name, phone, address, IP or user agent is ever read.

type Tx = Prisma.TransactionClient;

async function readOnly<T>(run: (tx: Tx) => Promise<T>) {
  return db.$transaction(
    async (tx) => {
      await tx.$executeRawUnsafe("SET TRANSACTION READ ONLY");
      return run(tx);
    },
    { timeout: 20_000 },
  );
}

export const loadProducts = () =>
  readOnly(async (tx) => {
    const products = await tx.product.findMany({
      orderBy: [{ category: { sortOrder: "asc" } }, { nameAr: "asc" }],
      select: {
        nameAr: true,
        nameEn: true,
        isActive: true,
        costPrice: true,
        category: { select: { nameAr: true } },
        variants: { orderBy: { sortOrder: "asc" }, select: { sku: true, colorAr: true, storage: true, price: true, stock: true, costPrice: true } },
      },
    });
    return products.map((p) => ({
      name: p.nameAr,
      nameEn: p.nameEn,
      category: p.category.nameAr,
      shown: p.isActive,
      stock: p.variants.reduce((s, v) => s + v.stock, 0),
      variants: p.variants.map((v) => ({
        sku: v.sku,
        variant: [v.colorAr, v.storage].filter(Boolean).join(" ") || null,
        salePrice: v.price,
        // The colour's own purchase price, else the product's; null = not typed in yet.
        purchasePrice: effectiveCost(v.costPrice, p.costPrice),
        stock: v.stock,
      })),
    }));
  });

const orderSelect = {
  number: true,
  createdAt: true,
  deliveredAt: true,
  returnedAt: true,
  status: true,
  source: true,
  channel: true,
  cityName: true,
  total: true,
  shippingFee: true,
  carrierFee: true,
  prepaidAt: true,
  handledAs: true,
  city: { select: { shippingFee: true } },
  handledBy: { select: { role: true, payPerConfirmed: true, payPerDelivered: true } },
  items: {
    orderBy: { id: "asc" },
    select: {
      nameAr: true,
      variantLabel: true,
      quantity: true,
      unitPrice: true,
      unitCost: true,
      variant: { select: { productId: true, costPrice: true, product: { select: { costPrice: true } } } },
    },
  },
} as const satisfies Prisma.OrderSelect;

/** Orders matching `where`, with only what the reports need. A line saved before its purchase price was typed counts at the price known now (finance page). */
const loadOrders = (where: Prisma.OrderWhereInput) =>
  readOnly(async (tx): Promise<ReportOrder[]> => {
    const rows = await tx.order.findMany({ where, orderBy: { createdAt: "asc" }, select: orderSelect });
    return rows.map((o) => ({
      number: o.number,
      createdAt: o.createdAt,
      deliveredAt: o.deliveredAt,
      returnedAt: o.returnedAt,
      status: o.status,
      source: o.source,
      channel: o.channel,
      city: o.cityName,
      total: o.total,
      shippingFee: o.shippingFee,
      carrierFee: o.carrierFee,
      cityFee: o.city.shippingFee,
      prepaid: o.prepaidAt !== null,
      confirmCost: confirmCost(o, o.handledBy),
      lines: o.items.map((i) => ({
        productId: i.variant?.productId ?? null,
        name: i.nameAr,
        variant: i.variantLabel,
        quantity: i.quantity,
        unitPrice: i.unitPrice,
        unitCost: i.unitCost ?? (i.variant ? effectiveCost(i.variant.costPrice, i.variant.product.costPrice) : null),
      })),
    }));
  });

/** Orders placed in [from, to). */
export const ordersPlaced = (from: Date, to: Date) => loadOrders({ createdAt: { gte: from, lt: to } });

/** Orders placed, delivered or returned in [from, to): everything a month or a product report counts. */
export const ordersTouched = (from: Date, to: Date) =>
  loadOrders({ OR: [{ createdAt: { gte: from, lt: to } }, { deliveredAt: { gte: from, lt: to } }, { returnedAt: { gte: from, lt: to } }] });
