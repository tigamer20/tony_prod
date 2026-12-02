import { Router } from "express";
import { z } from "zod";
import { requirePerm } from "../auth.js";
import { prisma } from "../db.js";
import { EQUIPMENT_CATEGORIES } from "../lib/equipment.js";
import { badRequest, notFound, param, parse } from "../lib/http.js";
import { emitAll } from "../realtime.js";

/** The team's equipment catalog: gear entered once, then added to projects with one click. */
export const equipmentRouter = Router();

const canEdit = requirePerm("productions.create", "productions.manage");

const shape = {
  name: z.string().trim().min(1, "Enter the name of the item.").max(120),
  category: z.enum(EQUIPMENT_CATEGORIES),
  quantity: z.number().int().min(1).max(999),
  source: z.string().trim().max(120).nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
};
const createSchema = z.object({ ...shape, category: shape.category.default("Other"), quantity: shape.quantity.default(1) });
// No defaults on edits, or a partial update would reset the fields it doesn't mention.
const patchSchema = z.object(shape).partial();

const select = { id: true, name: true, category: true, quantity: true, source: true, notes: true, _count: { select: { usedOn: true } } } as const;

function shape1<T extends { _count: { usedOn: number } }>(row: T) {
  const { _count, ...rest } = row;
  return { ...rest, usedOn: _count.usedOn };
}

equipmentRouter.get("/equipment-catalog", async (_req, res) => {
  const rows = await prisma.equipmentCatalogItem.findMany({ orderBy: [{ category: "asc" }, { name: "asc" }], select });
  res.json(rows.map(shape1));
});

equipmentRouter.post("/equipment-catalog", canEdit, async (req, res) => {
  const body = parse(createSchema, req.body);
  const dupe = await prisma.equipmentCatalogItem.findFirst({ where: { name: { equals: body.name, mode: "insensitive" } } });
  if (dupe) throw badRequest("That item is already in the catalog.");
  const row = await prisma.equipmentCatalogItem.create({ data: { ...body, source: body.source || null, notes: body.notes || null }, select });
  emitAll("equipment:changed", {});
  res.status(201).json(shape1(row));
});

equipmentRouter.patch("/equipment-catalog/:id", canEdit, async (req, res) => {
  const body = parse(patchSchema, req.body);
  const id = param(req, "id");
  if (body.name) {
    const dupe = await prisma.equipmentCatalogItem.findFirst({ where: { id: { not: id }, name: { equals: body.name, mode: "insensitive" } } });
    if (dupe) throw badRequest("That item is already in the catalog.");
  }
  const result = await prisma.equipmentCatalogItem.updateMany({
    where: { id },
    data: { ...body, ...(body.source !== undefined ? { source: body.source || null } : {}), ...(body.notes !== undefined ? { notes: body.notes || null } : {}) },
  });
  if (result.count === 0) throw notFound("Item not found.");
  emitAll("equipment:changed", {});
  res.json({ ok: true });
});

// Removing a catalog entry doesn't touch projects that already have the item: they keep their own copy.
equipmentRouter.delete("/equipment-catalog/:id", canEdit, async (req, res) => {
  await prisma.equipmentCatalogItem.deleteMany({ where: { id: param(req, "id") } });
  emitAll("equipment:changed", {});
  res.json({ ok: true });
});
