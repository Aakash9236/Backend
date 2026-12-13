const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

async function main() {
  console.log('Seeding catalog services, rate cards, shifting inventory, pricing rules & promo coupon...');

  const cities = await prisma.city.findMany({ where: { isActive: true } });
  const categories = await prisma.serviceCategory.findMany({ where: { isActive: true } });
  const vehicleTypes = await prisma.vehicleType.findMany({ where: { isActive: true } });

  const catByCode = new Map(categories.map((c) => [c.categoryCode, c]));

  const homeServicesSeed = [
    {
      catCode: 'AC_REPAIR',
      serviceCode: 'SEED_AC_FOAM_WASH',
      serviceName: 'Split AC Deep Foam Cleaning',
      description: 'Indoor/outdoor unit jet wash, filter sanitization, and cooling pressure check.',
      durationMinutes: 60,
      visitingCharge: 99,
      baseServiceCharge: 549,
      minimumCharge: 549,
    },
    {
      catCode: 'AC_REPAIR',
      serviceCode: 'SEED_AC_GAS_REFILL',
      serviceName: 'AC Gas Refill & Leak Check',
      description: 'Nitrogen leak check and full refrigerant top-up for Split or Window AC.',
      durationMinutes: 90,
      visitingCharge: 149,
      baseServiceCharge: 1850,
      minimumCharge: 1850,
    },
    {
      catCode: 'ELECTRICIAN',
      serviceCode: 'SEED_ELEC_SWITCH_MCB',
      serviceName: 'Switchboard & MCB Inspection',
      description: 'MCB replacement, wiring fault trace, and appliance socket testing.',
      durationMinutes: 45,
      visitingCharge: 79,
      baseServiceCharge: 249,
      minimumCharge: 299,
    },
    {
      catCode: 'ELECTRICIAN',
      serviceCode: 'SEED_ELEC_CEILING_FAN',
      serviceName: 'Ceiling / Exhaust Fan Installation',
      description: 'Standard fan assembly, mounting, regulator wiring, and balance check.',
      durationMinutes: 45,
      visitingCharge: 79,
      baseServiceCharge: 299,
      minimumCharge: 299,
    },
    {
      catCode: 'PLUMBER',
      serviceCode: 'SEED_PLUMB_TAP_MIXER',
      serviceName: 'Tap, Angle Valve & Mixer Repair',
      description: 'Leakage stop, cartridge/spindle change, or new basin mixer installation.',
      durationMinutes: 45,
      visitingCharge: 79,
      baseServiceCharge: 249,
      minimumCharge: 249,
    },
    {
      catCode: 'PLUMBER',
      serviceCode: 'SEED_PLUMB_PIPE_LEAK',
      serviceName: 'Concealed Pipe & Drain Unblock',
      description: 'Kitchen sink trap cleaning and pressurized water line leak repair.',
      durationMinutes: 60,
      visitingCharge: 99,
      baseServiceCharge: 399,
      minimumCharge: 399,
    },
    {
      catCode: 'CARPENTER',
      serviceCode: 'SEED_CARP_FURN_ASSEMBLY',
      serviceName: 'Bed / Wardrobe Dismantle & Assemble',
      description: 'Modular furniture alignment, hinge replacement, and safe assembly.',
      durationMinutes: 90,
      visitingCharge: 99,
      baseServiceCharge: 649,
      minimumCharge: 649,
    },
    {
      catCode: 'CLEANING',
      serviceCode: 'SEED_CLEAN_2BHK_DEEP',
      serviceName: '2BHK Full Home Deep Cleaning',
      description: 'Floor scrubbing, kitchen degreasing, bathroom descaling, and glass wipe-down.',
      durationMinutes: 240,
      visitingCharge: 0,
      baseServiceCharge: 2499,
      minimumCharge: 2499,
    },
    {
      catCode: 'MOTOR_MECHANIC',
      serviceCode: 'SEED_MECH_INSPECTION',
      serviceName: 'Doorstep Vehicle Diagnostics',
      description: 'Battery check, starter relay inspection, and minor roadside mechanical fix.',
      durationMinutes: 60,
      visitingCharge: 149,
      baseServiceCharge: 499,
      minimumCharge: 499,
    },
  ];

  for (const s of homeServicesSeed) {
    const cat = catByCode.get(s.catCode) || categories[0];
    if (!cat) continue;

    const svc = await prisma.service.upsert({
      where: { serviceCode: s.serviceCode },
      create: {
        serviceCategoryId: cat.id,
        serviceCode: s.serviceCode,
        serviceName: s.serviceName,
        description: s.description,
        durationMinutes: s.durationMinutes,
        isActive: true,
      },
      update: {
        serviceName: s.serviceName,
        description: s.description,
        durationMinutes: s.durationMinutes,
        isActive: true,
      },
    });

    for (const city of cities) {
      await prisma.serviceRateCard.upsert({
        where: { serviceId_cityId: { serviceId: svc.id, cityId: city.id } },
        create: {
          serviceId: svc.id,
          cityId: city.id,
          visitingCharge: s.visitingCharge,
          baseServiceCharge: s.baseServiceCharge,
          minimumCharge: s.minimumCharge,
          isActive: true,
        },
        update: {
          visitingCharge: s.visitingCharge,
          baseServiceCharge: s.baseServiceCharge,
          minimumCharge: s.minimumCharge,
          isActive: true,
        },
      });
    }
  }

  // Shifting Inventory Categories & Items
  const inventoryData = [
    {
      categoryName: 'Bedroom Furniture',
      displayOrder: 1,
      items: [
        { itemName: 'Queen / King Bed (With Storage)', cuft: 55, weight: 85, dismantle: true, fragile: false, packing: 350 },
        { itemName: 'Single Bed & Mattress', cuft: 30, weight: 40, dismantle: true, fragile: false, packing: 200 },
        { itemName: '2-Door Wooden Wardrobe', cuft: 45, weight: 70, dismantle: true, fragile: false, packing: 300 },
      ],
    },
    {
      categoryName: 'Living Room & Dining',
      displayOrder: 2,
      items: [
        { itemName: '3-Seater Sofa', cuft: 42, weight: 55, dismantle: false, fragile: false, packing: 250 },
        { itemName: '4-Seater Dining Table + Chairs', cuft: 48, weight: 65, dismantle: true, fragile: true, packing: 400 },
        { itemName: 'LED TV (32" - 55")', cuft: 12, weight: 18, dismantle: true, fragile: true, packing: 300 },
      ],
    },
    {
      categoryName: 'Kitchen & Appliances',
      displayOrder: 3,
      items: [
        { itemName: 'Double Door Refrigerator', cuft: 38, weight: 75, dismantle: false, fragile: true, packing: 350 },
        { itemName: 'Front-Load Washing Machine', cuft: 24, weight: 65, dismantle: false, fragile: true, packing: 280 },
        { itemName: 'Packed Carton Box (Medium)', cuft: 6, weight: 15, dismantle: false, fragile: false, packing: 80 },
      ],
    },
  ];

  for (const catSpec of inventoryData) {
    const invCat = await prisma.inventoryCategory.upsert({
      where: { categoryName: catSpec.categoryName },
      create: {
        categoryName: catSpec.categoryName,
        displayOrder: catSpec.displayOrder,
        isActive: true,
      },
      update: { displayOrder: catSpec.displayOrder, isActive: true },
    });

    for (const item of catSpec.items) {
      const existingItem = await prisma.inventoryItem.findFirst({
        where: { inventoryCategoryId: invCat.id, itemName: item.itemName },
      });
      if (!existingItem) {
        await prisma.inventoryItem.create({
          data: {
            inventoryCategoryId: invCat.id,
            itemName: item.itemName,
            estimatedVolumeCuft: item.cuft,
            estimatedWeightKg: item.weight,
            requiresDismantling: item.dismantle,
            fragile: item.fragile,
            basePackingCharge: item.packing,
            isActive: true,
          },
        });
      }
    }
  }

  // Shifting / Vehicle Rental Pricing Rules for each active city + shifting category
  const shiftingCat = catByCode.get('SHIFTING') || catByCode.get('HOME_RELOCATION') || categories[0];
  if (shiftingCat) {
    for (const city of cities) {
      const targetVehicles = vehicleTypes.length > 0 ? vehicleTypes : [null];
      for (const vt of targetVehicles) {
        const existingRule = await prisma.pricingRule.findFirst({
          where: {
            cityId: city.id,
            serviceCategoryId: shiftingCat.id,
            vehicleTypeId: vt ? vt.id : null,
          },
        });
        if (!existingRule) {
          await prisma.pricingRule.create({
            data: {
              cityId: city.id,
              serviceCategoryId: shiftingCat.id,
              vehicleTypeId: vt ? vt.id : null,
              baseFare: vt ? vt.baseFare : 350,
              baseDistanceKm: 2,
              perKmRate: vt ? vt.perKmRate : 28,
              helperChargePerPerson: 350,
              floorChargeWithoutElevator: 150,
              volumeRatePerCuft: 6,
              surgeMultiplier: 1.0,
              isActive: true,
            },
          });
        }
      }
    }
  }

  // Promo Coupon WELCOME20
  await prisma.coupon.upsert({
    where: { couponCode: 'WELCOME20' },
    create: {
      couponCode: 'WELCOME20',
      description: '20% off (up to ₹500) on orders ₹300+',
      discountType: 'PERCENTAGE',
      discountValue: 20,
      maxDiscountAmount: 500,
      minBookingAmount: 300,
      usageLimitTotal: 10000,
      usageLimitPerUser: 5,
      validFrom: new Date(Date.now() - 86400000),
      validUntil: new Date(Date.now() + 365 * 86400000),
      isActive: true,
    },
    update: { isActive: true },
  });

  console.log('Catalog seed completed successfully.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
