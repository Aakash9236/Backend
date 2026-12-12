import { prisma } from '../../config/db.config';
import { redisClient, isRedisAvailable } from '../../config/redis.config';
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
} from '../../common/errors';

const TAX_RATE = 0.18; // 18% GST

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export interface FareEstimateResult {
  bookingType: string;
  currency: string;
  baseFare: number;
  distanceFare: number;
  itemsFare: number;
  inventoryVolumeFare: number;
  laborCharge: number;
  floorCharge: number;
  packingCharge: number;
  waitingCharge: number;
  surgeCharge: number;
  discountAmount: number;
  taxesAndFees: number;
  totalFare: number;
  appliedCoupon: { id: string; couponCode: string; discountType: string } | null;
  itemBreakdowns: Array<{
    serviceId: string;
    serviceName: string;
    quantity: number;
    unitPrice: number;
    totalPrice: number;
  }>;
  inventoryBreakdowns: Array<{
    inventoryItemId: string;
    itemName: string;
    quantity: number;
    itemVolumeCuft: number;
    packingCharge: number;
  }>;
}

export class CatalogPricingService {
  public async listCategories() {
    const cacheKey = 'catalog:categories:active';
    if (isRedisAvailable && redisClient) {
      try {
        const cached = await redisClient.get(cacheKey);
        if (cached) return JSON.parse(cached);
      } catch {
        // Ignore cache error and fall back to PostgreSQL
      }
    }

    const cats = await prisma.serviceCategory.findMany({
      where: { isActive: true },
      orderBy: { categoryName: 'asc' },
    });

    const serialized = cats.map((c) => ({
      id: c.id.toString(),
      parentCategoryId: c.parentCategoryId ? c.parentCategoryId.toString() : null,
      categoryCode: c.categoryCode,
      categoryName: c.categoryName,
      description: c.description,
    }));

    if (isRedisAvailable && redisClient) {
      try {
        await redisClient.set(cacheKey, JSON.stringify(serialized), 'EX', 300);
      } catch {
        // Ignore cache failure
      }
    }

    return serialized;
  }

  public async createCategory(input: {
    parentCategoryId?: string | number | null;
    categoryCode: string;
    categoryName: string;
    description?: string | null;
  }) {
    const code = input.categoryCode.trim().toUpperCase();
    const existing = await prisma.serviceCategory.findUnique({ where: { categoryCode: code } });
    if (existing) {
      throw new ConflictError(`Service category '${code}' already exists.`);
    }

    const created = await prisma.serviceCategory.create({
      data: {
        parentCategoryId: input.parentCategoryId ? BigInt(input.parentCategoryId) : null,
        categoryCode: code,
        categoryName: input.categoryName.trim(),
        description: input.description ?? null,
      },
    });

    if (isRedisAvailable && redisClient) {
      await redisClient.del('catalog:categories:active').catch(() => {});
    }

    return {
      id: created.id.toString(),
      parentCategoryId: created.parentCategoryId ? created.parentCategoryId.toString() : null,
      categoryCode: created.categoryCode,
      categoryName: created.categoryName,
      description: created.description,
      isActive: created.isActive,
    };
  }

  public async listServices(filter?: { categoryId?: string; cityId?: string }) {
    const services = await prisma.service.findMany({
      where: {
        isActive: true,
        ...(filter?.categoryId ? { serviceCategoryId: BigInt(filter.categoryId) } : {}),
      },
      include: {
        category: { select: { id: true, categoryCode: true, categoryName: true } },
        rateCards: filter?.cityId
          ? { where: { cityId: BigInt(filter.cityId), isActive: true } }
          : { where: { isActive: true } },
      },
      orderBy: { serviceName: 'asc' },
    });

    return services.map((s) => ({
      id: s.id.toString(),
      serviceCategoryId: s.serviceCategoryId.toString(),
      category: {
        id: s.category.id.toString(),
        categoryCode: s.category.categoryCode,
        categoryName: s.category.categoryName,
      },
      serviceCode: s.serviceCode,
      serviceName: s.serviceName,
      description: s.description,
      durationMinutes: s.durationMinutes,
      rateCards: s.rateCards.map((rc) => ({
        id: rc.id.toString(),
        cityId: rc.cityId.toString(),
        visitingCharge: Number(rc.visitingCharge),
        baseServiceCharge: Number(rc.baseServiceCharge),
        hourlyCharge: rc.hourlyCharge ? Number(rc.hourlyCharge) : null,
        minimumCharge: Number(rc.minimumCharge),
      })),
    }));
  }

  public async createService(input: {
    serviceCategoryId: string | number;
    serviceCode: string;
    serviceName: string;
    description?: string | null;
    durationMinutes?: number;
    iconUrl?: string | null;
  }) {
    const categoryId = BigInt(input.serviceCategoryId);
    const cat = await prisma.serviceCategory.findUnique({ where: { id: categoryId } });
    if (!cat || !cat.isActive) {
      throw new NotFoundError('Service category not found or inactive.');
    }

    const code = input.serviceCode.trim().toUpperCase();
    const existing = await prisma.service.findUnique({ where: { serviceCode: code } });
    if (existing) {
      throw new ConflictError(`Service code '${code}' already exists.`);
    }

    const created = await prisma.service.create({
      data: {
        serviceCategoryId: categoryId,
        serviceCode: code,
        serviceName: input.serviceName.trim(),
        description: input.description ?? null,
        durationMinutes: input.durationMinutes ?? 60,
        iconUrl: input.iconUrl ?? null,
      },
    });

    return {
      id: created.id.toString(),
      serviceCategoryId: created.serviceCategoryId.toString(),
      serviceCode: created.serviceCode,
      serviceName: created.serviceName,
      durationMinutes: created.durationMinutes,
      isActive: created.isActive,
    };
  }

  public async upsertRateCard(
    serviceIdStr: string,
    input: {
      cityId: string | number;
      visitingCharge: number;
      baseServiceCharge: number;
      hourlyCharge?: number | null;
      minimumCharge: number;
      isActive?: boolean;
    }
  ) {
    const serviceId = BigInt(serviceIdStr);
    const cityId = BigInt(input.cityId);

    const [svc, city] = await Promise.all([
      prisma.service.findUnique({ where: { id: serviceId } }),
      prisma.city.findUnique({ where: { id: cityId } }),
    ]);
    if (!svc) throw new NotFoundError('Service not found.');
    if (!city || !city.isActive) throw new NotFoundError('Active city not found.');

    const saved = await prisma.serviceRateCard.upsert({
      where: {
        serviceId_cityId: { serviceId, cityId },
      },
      create: {
        serviceId,
        cityId,
        visitingCharge: input.visitingCharge,
        baseServiceCharge: input.baseServiceCharge,
        hourlyCharge: input.hourlyCharge ?? null,
        minimumCharge: input.minimumCharge,
        isActive: input.isActive ?? true,
      },
      update: {
        visitingCharge: input.visitingCharge,
        baseServiceCharge: input.baseServiceCharge,
        hourlyCharge: input.hourlyCharge ?? null,
        minimumCharge: input.minimumCharge,
        isActive: input.isActive ?? true,
      },
    });

    return {
      id: saved.id.toString(),
      serviceId: saved.serviceId.toString(),
      cityId: saved.cityId.toString(),
      visitingCharge: Number(saved.visitingCharge),
      baseServiceCharge: Number(saved.baseServiceCharge),
      hourlyCharge: saved.hourlyCharge ? Number(saved.hourlyCharge) : null,
      minimumCharge: Number(saved.minimumCharge),
      isActive: saved.isActive,
    };
  }

  public async createPricingRule(input: {
    cityId: string | number;
    serviceCategoryId: string | number;
    vehicleTypeId?: string | number | null;
    baseFare: number;
    baseDistanceKm: number;
    perKmRate: number;
    perMinuteWaitingRate: number;
    helperChargePerPerson: number;
    floorChargeWithoutElevator: number;
    volumeRatePerCuft: number;
    surgeMultiplier: number;
  }) {
    const cityId = BigInt(input.cityId);
    const serviceCategoryId = BigInt(input.serviceCategoryId);
    const vehicleTypeId = input.vehicleTypeId ? BigInt(input.vehicleTypeId) : null;

    const created = await prisma.pricingRule.create({
      data: {
        cityId,
        serviceCategoryId,
        vehicleTypeId,
        baseFare: input.baseFare,
        baseDistanceKm: input.baseDistanceKm,
        perKmRate: input.perKmRate,
        perMinuteWaitingRate: input.perMinuteWaitingRate,
        helperChargePerPerson: input.helperChargePerPerson,
        floorChargeWithoutElevator: input.floorChargeWithoutElevator,
        volumeRatePerCuft: input.volumeRatePerCuft,
        surgeMultiplier: input.surgeMultiplier,
      },
    });

    return {
      id: created.id.toString(),
      cityId: created.cityId.toString(),
      serviceCategoryId: created.serviceCategoryId.toString(),
      vehicleTypeId: created.vehicleTypeId ? created.vehicleTypeId.toString() : null,
      baseFare: Number(created.baseFare),
      baseDistanceKm: Number(created.baseDistanceKm),
      perKmRate: Number(created.perKmRate),
      helperChargePerPerson: Number(created.helperChargePerPerson),
      floorChargeWithoutElevator: Number(created.floorChargeWithoutElevator),
      volumeRatePerCuft: Number(created.volumeRatePerCuft),
      surgeMultiplier: Number(created.surgeMultiplier),
    };
  }

  public async listPricingRules(cityIdStr?: string, categoryIdStr?: string) {
    const rules = await prisma.pricingRule.findMany({
      where: {
        isActive: true,
        ...(cityIdStr ? { cityId: BigInt(cityIdStr) } : {}),
        ...(categoryIdStr ? { serviceCategoryId: BigInt(categoryIdStr) } : {}),
      },
      orderBy: { createdAt: 'desc' },
    });

    return rules.map((r) => ({
      id: r.id.toString(),
      cityId: r.cityId.toString(),
      serviceCategoryId: r.serviceCategoryId.toString(),
      vehicleTypeId: r.vehicleTypeId ? r.vehicleTypeId.toString() : null,
      baseFare: Number(r.baseFare),
      baseDistanceKm: Number(r.baseDistanceKm),
      perKmRate: Number(r.perKmRate),
      helperChargePerPerson: Number(r.helperChargePerPerson),
      floorChargeWithoutElevator: Number(r.floorChargeWithoutElevator),
      volumeRatePerCuft: Number(r.volumeRatePerCuft),
      surgeMultiplier: Number(r.surgeMultiplier),
    }));
  }

  public async createCoupon(input: {
    couponCode: string;
    description?: string | null;
    discountType: 'PERCENTAGE' | 'FLAT';
    discountValue: number;
    maxDiscountAmount?: number | null;
    minBookingAmount: number;
    usageLimitTotal?: number | null;
    usageLimitPerUser: number;
    validFrom: string;
    validUntil: string;
  }) {
    const code = input.couponCode.trim().toUpperCase();
    const validFrom = new Date(input.validFrom);
    const validUntil = new Date(input.validUntil);
    if (validUntil <= validFrom) {
      throw new BadRequestError('Coupon validUntil must be later than validFrom.');
    }

    if (input.discountType === 'PERCENTAGE' && input.discountValue > 100) {
      throw new BadRequestError('Percentage discount cannot exceed 100.');
    }

    const existing = await prisma.coupon.findUnique({ where: { couponCode: code } });
    if (existing) {
      throw new ConflictError(`Coupon code '${code}' already exists.`);
    }

    const created = await prisma.coupon.create({
      data: {
        couponCode: code,
        description: input.description ?? null,
        discountType: input.discountType,
        discountValue: input.discountValue,
        maxDiscountAmount: input.maxDiscountAmount ?? null,
        minBookingAmount: input.minBookingAmount,
        usageLimitTotal: input.usageLimitTotal ?? null,
        usageLimitPerUser: input.usageLimitPerUser,
        validFrom,
        validUntil,
      },
    });

    return {
      id: created.id.toString(),
      couponCode: created.couponCode,
      discountType: created.discountType,
      discountValue: Number(created.discountValue),
      maxDiscountAmount: created.maxDiscountAmount ? Number(created.maxDiscountAmount) : null,
      minBookingAmount: Number(created.minBookingAmount),
      validFrom: created.validFrom.toISOString(),
      validUntil: created.validUntil.toISOString(),
      isActive: created.isActive,
    };
  }

  public async validateAndComputeCoupon(
    couponCode: string,
    bookingAmount: number,
    customerId?: bigint
  ) {
    const code = couponCode.trim().toUpperCase();
    const coupon = await prisma.coupon.findUnique({ where: { couponCode: code } });

    if (!coupon || !coupon.isActive) {
      throw new NotFoundError(`Coupon '${code}' is invalid or inactive.`);
    }

    const now = new Date();
    if (now < coupon.validFrom || now > coupon.validUntil) {
      throw new BadRequestError(`Coupon '${code}' is expired or not yet active.`);
    }

    if (coupon.usageLimitTotal !== null && coupon.currentUsageCount >= coupon.usageLimitTotal) {
      throw new BadRequestError(`Coupon '${code}' has reached its maximum usage limit.`);
    }

    if (customerId !== undefined) {
      const userUses = await prisma.booking.count({
        where: {
          customerId,
          couponId: coupon.id,
          bookingStatus: { not: 'CANCELLED' },
        },
      });
      if (userUses >= coupon.usageLimitPerUser) {
        throw new BadRequestError(`You have already reached the usage limit for coupon '${code}'.`);
      }
    }

    if (bookingAmount < Number(coupon.minBookingAmount)) {
      throw new BadRequestError(
        `Minimum booking amount of ₹${Number(coupon.minBookingAmount)} required to apply coupon '${code}'.`
      );
    }

    let discountAmount = 0;
    if (coupon.discountType === 'PERCENTAGE') {
      discountAmount = (bookingAmount * Number(coupon.discountValue)) / 100;
      if (coupon.maxDiscountAmount !== null) {
        discountAmount = Math.min(discountAmount, Number(coupon.maxDiscountAmount));
      }
    } else {
      discountAmount = Number(coupon.discountValue);
    }

    discountAmount = round2(Math.min(discountAmount, bookingAmount));

    return {
      couponId: coupon.id,
      couponCode: coupon.couponCode,
      discountType: coupon.discountType,
      discountAmount,
      finalAmountBeforeTax: round2(Math.max(0, bookingAmount - discountAmount)),
    };
  }

  public async estimateFare(input: {
    bookingType: 'HOME_SERVICE' | 'HOME_SHIFTING' | 'OFFICE_SHIFTING' | 'VEHICLE_RENTAL';
    cityId: bigint | string | number;
    serviceCategoryId: bigint | string | number;
    vehicleTypeId?: bigint | string | number | null;
    distanceKm?: number;
    items?: Array<{ serviceId: string | number; quantity: number }>;
    inventoryItems?: Array<{
      inventoryItemId: string | number;
      quantity: number;
      needsPacking?: boolean;
    }>;
    helpersCount?: number;
    pickupFloor?: number;
    pickupHasElevator?: boolean;
    dropFloor?: number;
    dropHasElevator?: boolean;
    couponCode?: string | null;
    customerId?: bigint;
  }): Promise<FareEstimateResult> {
    const cityId = BigInt(input.cityId);
    const categoryId = BigInt(input.serviceCategoryId);
    const vehicleTypeId = input.vehicleTypeId ? BigInt(input.vehicleTypeId) : null;

    let baseFare = 0;
    let distanceFare = 0;
    let itemsFare = 0;
    let inventoryVolumeFare = 0;
    let laborCharge = 0;
    let floorCharge = 0;
    let packingCharge = 0;
    let surgeCharge = 0;

    const itemBreakdowns: FareEstimateResult['itemBreakdowns'] = [];
    const inventoryBreakdowns: FareEstimateResult['inventoryBreakdowns'] = [];

    if (input.bookingType === 'HOME_SERVICE') {
      if (!input.items || input.items.length === 0) {
        throw new BadRequestError('At least one service item is required for HOME_SERVICE estimate.');
      }

      let maxVisitingCharge = 0;
      for (const item of input.items) {
        const svcId = BigInt(item.serviceId);
        const svc = await prisma.service.findUnique({
          where: { id: svcId },
          include: {
            rateCards: { where: { cityId, isActive: true } },
          },
        });
        if (!svc || !svc.isActive) {
          throw new NotFoundError(`Service ID ${svcId.toString()} not found or inactive.`);
        }
        const rateCard = svc.rateCards[0];
        if (!rateCard) {
          throw new BadRequestError(
            `Service '${svc.serviceName}' is not available in city ID ${cityId.toString()}.`
          );
        }

        const unitPrice = Number(rateCard.baseServiceCharge);
        const totalLine = round2(Math.max(Number(rateCard.minimumCharge), unitPrice * item.quantity));
        itemsFare = round2(itemsFare + totalLine);
        maxVisitingCharge = Math.max(maxVisitingCharge, Number(rateCard.visitingCharge));

        itemBreakdowns.push({
          serviceId: svc.id.toString(),
          serviceName: svc.serviceName,
          quantity: item.quantity,
          unitPrice,
          totalPrice: totalLine,
        });
      }
      baseFare = round2(maxVisitingCharge);
    } else {
      // Shifting or Vehicle Rental
      const rule =
        (vehicleTypeId
          ? await prisma.pricingRule.findFirst({
              where: { cityId, serviceCategoryId: categoryId, vehicleTypeId, isActive: true },
              orderBy: { updatedAt: 'desc' },
            })
          : null) ||
        (await prisma.pricingRule.findFirst({
          where: { cityId, serviceCategoryId: categoryId, vehicleTypeId: null, isActive: true },
          orderBy: { updatedAt: 'desc' },
        }));

      if (!rule) {
        throw new NotFoundError(
          `No active pricing rule configured for city ${cityId.toString()} and category ${categoryId.toString()}.`
        );
      }

      baseFare = Number(rule.baseFare);
      const extraDistance = Math.max(0, (input.distanceKm || 0) - Number(rule.baseDistanceKm));
      distanceFare = round2(extraDistance * Number(rule.perKmRate));

      if (input.inventoryItems && input.inventoryItems.length > 0) {
        for (const invReq of input.inventoryItems) {
          const invId = BigInt(invReq.inventoryItemId);
          const invItem = await prisma.inventoryItem.findUnique({ where: { id: invId } });
          if (!invItem || !invItem.isActive) {
            throw new NotFoundError(`Inventory item ID ${invId.toString()} not found or inactive.`);
          }
          const vol = round2(Number(invItem.estimatedVolumeCuft) * invReq.quantity);
          const linePack =
            invReq.needsPacking !== false
              ? round2(Number(invItem.basePackingCharge) * invReq.quantity)
              : 0;
          inventoryVolumeFare = round2(
            inventoryVolumeFare + vol * Number(rule.volumeRatePerCuft)
          );
          packingCharge = round2(packingCharge + linePack);

          inventoryBreakdowns.push({
            inventoryItemId: invItem.id.toString(),
            itemName: invItem.itemName,
            quantity: invReq.quantity,
            itemVolumeCuft: vol,
            packingCharge: linePack,
          });
        }
      }

      laborCharge = round2((input.helpersCount || 0) * Number(rule.helperChargePerPerson));
      const chargeableFloors =
        (input.pickupHasElevator ? 0 : input.pickupFloor || 0) +
        (input.dropHasElevator ? 0 : input.dropFloor || 0);
      floorCharge = round2(chargeableFloors * Number(rule.floorChargeWithoutElevator));

      const preSurge = baseFare + distanceFare + inventoryVolumeFare + laborCharge + floorCharge + packingCharge;
      const surgeMult = Number(rule.surgeMultiplier);
      if (surgeMult > 1) {
        surgeCharge = round2(preSurge * (surgeMult - 1));
      }
    }

    const subtotal = round2(
      baseFare +
        distanceFare +
        itemsFare +
        inventoryVolumeFare +
        laborCharge +
        floorCharge +
        packingCharge +
        surgeCharge
    );

    let discountAmount = 0;
    let appliedCoupon: FareEstimateResult['appliedCoupon'] = null;
    if (input.couponCode) {
      const cResult = await this.validateAndComputeCoupon(
        input.couponCode,
        subtotal,
        input.customerId
      );
      discountAmount = cResult.discountAmount;
      appliedCoupon = {
        id: cResult.couponId.toString(),
        couponCode: cResult.couponCode,
        discountType: cResult.discountType,
      };
    }

    const taxableSubtotal = Math.max(0, round2(subtotal - discountAmount));
    const taxesAndFees = round2(taxableSubtotal * TAX_RATE);
    const totalFare = round2(taxableSubtotal + taxesAndFees);

    return {
      bookingType: input.bookingType,
      currency: 'INR',
      baseFare,
      distanceFare,
      itemsFare,
      inventoryVolumeFare,
      laborCharge,
      floorCharge,
      packingCharge,
      waitingCharge: 0,
      surgeCharge,
      discountAmount,
      taxesAndFees,
      totalFare,
      appliedCoupon,
      itemBreakdowns,
      inventoryBreakdowns,
    };
  }
}

export const catalogPricingService = new CatalogPricingService();
