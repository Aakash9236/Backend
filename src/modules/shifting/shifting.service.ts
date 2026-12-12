import { prisma } from '../../config/db.config';
import { ConflictError, NotFoundError } from '../../common/errors';

export class ShiftingCatalogService {
  public async listInventoryCatalog() {
    const categories = await prisma.inventoryCategory.findMany({
      where: { isActive: true },
      orderBy: [{ displayOrder: 'asc' }, { categoryName: 'asc' }],
      include: {
        items: {
          where: { isActive: true },
          orderBy: { itemName: 'asc' },
        },
      },
    });

    return categories.map((c) => ({
      id: c.id.toString(),
      categoryName: c.categoryName,
      displayOrder: c.displayOrder,
      items: c.items.map((item) => ({
        id: item.id.toString(),
        itemName: item.itemName,
        estimatedVolumeCuft: Number(item.estimatedVolumeCuft),
        estimatedWeightKg: item.estimatedWeightKg ? Number(item.estimatedWeightKg) : null,
        requiresDismantling: item.requiresDismantling,
        fragile: item.fragile,
        basePackingCharge: Number(item.basePackingCharge),
      })),
    }));
  }

  public async createInventoryCategory(input: { categoryName: string; displayOrder: number }) {
    const existing = await prisma.inventoryCategory.findUnique({
      where: { categoryName: input.categoryName.trim() },
    });
    if (existing) {
      throw new ConflictError(`Inventory category '${input.categoryName}' already exists.`);
    }

    const created = await prisma.inventoryCategory.create({
      data: {
        categoryName: input.categoryName.trim(),
        displayOrder: input.displayOrder,
      },
    });

    return {
      id: created.id.toString(),
      categoryName: created.categoryName,
      displayOrder: created.displayOrder,
    };
  }

  public async createInventoryItem(input: {
    inventoryCategoryId: string | number;
    itemName: string;
    estimatedVolumeCuft: number;
    estimatedWeightKg?: number | null;
    requiresDismantling: boolean;
    fragile: boolean;
    basePackingCharge: number;
  }) {
    const catId = BigInt(input.inventoryCategoryId);
    const cat = await prisma.inventoryCategory.findUnique({ where: { id: catId } });
    if (!cat || !cat.isActive) {
      throw new NotFoundError('Inventory category not found or inactive.');
    }

    const created = await prisma.inventoryItem.create({
      data: {
        inventoryCategoryId: catId,
        itemName: input.itemName.trim(),
        estimatedVolumeCuft: input.estimatedVolumeCuft,
        estimatedWeightKg: input.estimatedWeightKg ?? null,
        requiresDismantling: input.requiresDismantling,
        fragile: input.fragile,
        basePackingCharge: input.basePackingCharge,
      },
    });

    return {
      id: created.id.toString(),
      inventoryCategoryId: created.inventoryCategoryId.toString(),
      itemName: created.itemName,
      estimatedVolumeCuft: Number(created.estimatedVolumeCuft),
      basePackingCharge: Number(created.basePackingCharge),
    };
  }

  public async listVehicleTypes() {
    const types = await prisma.vehicleType.findMany({
      where: { isActive: true },
      orderBy: { capacityKg: 'asc' },
    });

    return types.map((t) => ({
      id: t.id.toString(),
      serviceCategoryId: t.serviceCategoryId.toString(),
      typeCode: t.typeCode,
      typeName: t.typeName,
      capacityKg: Number(t.capacityKg),
      volumeCuft: t.volumeCuft ? Number(t.volumeCuft) : null,
      baseFare: Number(t.baseFare),
      perKmRate: Number(t.perKmRate),
      perMinuteRate: Number(t.perMinuteRate),
      iconUrl: t.iconUrl,
    }));
  }

  public async createVehicleType(input: {
    serviceCategoryId: string | number;
    typeCode: string;
    typeName: string;
    capacityKg: number;
    volumeCuft?: number | null;
    baseFare?: number;
    perKmRate?: number;
    perMinuteRate?: number;
    iconUrl?: string | null;
  }) {
    const code = input.typeCode.trim().toUpperCase();
    const existing = await prisma.vehicleType.findUnique({ where: { typeCode: code } });
    if (existing) {
      throw new ConflictError(`Vehicle type '${code}' already exists.`);
    }

    const created = await prisma.vehicleType.create({
      data: {
        serviceCategoryId: BigInt(input.serviceCategoryId),
        typeCode: code,
        typeName: input.typeName.trim(),
        capacityKg: input.capacityKg,
        volumeCuft: input.volumeCuft ?? null,
        baseFare: input.baseFare ?? 0,
        perKmRate: input.perKmRate ?? 0,
        perMinuteRate: input.perMinuteRate ?? 0,
        iconUrl: input.iconUrl ?? null,
      },
    });

    return {
      id: created.id.toString(),
      serviceCategoryId: created.serviceCategoryId.toString(),
      typeCode: created.typeCode,
      typeName: created.typeName,
      capacityKg: Number(created.capacityKg),
      volumeCuft: created.volumeCuft ? Number(created.volumeCuft) : null,
      baseFare: Number(created.baseFare),
      perKmRate: Number(created.perKmRate),
    };
  }
}

export const shiftingCatalogService = new ShiftingCatalogService();
