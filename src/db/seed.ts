import { count, eq } from 'drizzle-orm';
import { closeDatabaseConnection, db } from './index';
import {
  categories,
  customers,
  DEFAULT_ROLE_PERMISSION_MATRIX,
  DEFAULT_ROLE_PERMISSIONS,
  type EmployeeRole,
  employees,
  items,
  itemUnits,
  PERMISSION_MODULES,
  products,
  receivingLines,
  receivings,
  rolePermissions,
  saleLines,
  sales,
  storeSettings,
  suppliers,
  users,
} from './schema';

export async function seed() {
  console.log('Seeding POS database...');

  const adminPasswordHash = await Bun.password.hash('Admin123!', {
    algorithm: 'bcrypt',
    cost: 10,
  });
  const staffPasswordHash = await Bun.password.hash('Staff123!', {
    algorithm: 'bcrypt',
    cost: 10,
  });

  // 1. Default Store Settings
  await db
    .insert(storeSettings)
    .values({
      id: 'default',
      storeName: 'POS System',
      storeSubtitle: 'SMALL Operation',
      locale: 'km',
      khmerFont: 'kantumruy-pro',
      englishFont: 'google-sans',
      khrRate: 4100,
    })
    .onConflictDoNothing({ target: storeSettings.id });

  // 1b. Default Dynamic Role Permissions (CRUD matrix per role & module)
  const rolePermissionSeeds = (
    Object.keys(DEFAULT_ROLE_PERMISSION_MATRIX) as EmployeeRole[]
  ).flatMap((role) =>
    PERMISSION_MODULES.map((module) => ({
      role,
      module,
      ...DEFAULT_ROLE_PERMISSION_MATRIX[role][module],
    })),
  );

  await db
    .insert(rolePermissions)
    .values(rolePermissionSeeds)
    .onConflictDoNothing({ target: [rolePermissions.role, rolePermissions.module] });

  // 2. Employees (Auth + RBAC)
  await db
    .insert(employees)
    .values([
      {
        id: '00000000-0000-4000-8000-000000000001',
        name: 'System Admin',
        username: 'admin',
        email: 'admin@pos.local',
        phoneNumber: '012 888 001',
        passwordHash: adminPasswordHash,
        role: 'admin',
        location: 'Phnom Penh',
        active: true,
        permissions: DEFAULT_ROLE_PERMISSIONS.admin,
      },
      {
        id: '00000000-0000-4000-8000-000000000002',
        name: 'សុខ ដារ៉ា (Sok Dara)',
        username: 'sokdara',
        email: 'manager@pos.local',
        phoneNumber: '012 888 002',
        passwordHash: staffPasswordHash,
        role: 'manager',
        location: 'Phnom Penh',
        active: true,
        permissions: DEFAULT_ROLE_PERMISSIONS.manager,
      },
      {
        id: '00000000-0000-4000-8000-000000000003',
        name: 'ចាន់ ស្រីពៅ (Chan Sreypov)',
        username: 'sreypov',
        email: 'cashier@pos.local',
        phoneNumber: '015 777 003',
        passwordHash: staffPasswordHash,
        role: 'cashier',
        location: 'Siem Reap',
        active: true,
        permissions: DEFAULT_ROLE_PERMISSIONS.cashier,
      },
      {
        id: '00000000-0000-4000-8000-000000000004',
        name: 'លី វិសាល (Ly Visal)',
        username: 'visal',
        email: 'inventory@pos.local',
        phoneNumber: '096 555 004',
        passwordHash: staffPasswordHash,
        role: 'inventory',
        location: 'Battambang',
        active: true,
        permissions: DEFAULT_ROLE_PERMISSIONS.inventory,
      },
    ])
    .onConflictDoNothing({ target: employees.username });

  // Keep legacy users table seeded for backward compatibility
  await db
    .insert(users)
    .values([
      {
        name: 'System Admin',
        email: 'admin@pos.local',
        passwordHash: adminPasswordHash,
        role: 'ADMIN',
      },
    ])
    .onConflictDoNothing({ target: users.email });

  // 3. Categories
  await db
    .insert(categories)
    .values([
      { name: 'skincare', description: 'Skincare & facial care products' },
      { name: 'Beverages', description: 'Coffee, tea, and cold drinks' },
      { name: 'បញ្ចុះតម្លៃ', description: 'Promotional & discounted items' },
      { name: 'Bakery', description: 'Fresh pastries and bread' },
      { name: 'Snacks', description: 'Packaged snacks and light bites' },
      { name: 'Gift Kits', description: 'Bundled item kits and gift sets' },
    ])
    .onConflictDoNothing({ target: categories.name });

  // 4. Items (Khmer & English, with nullable quantity & isKit examples)
  await db
    .insert(items)
    .values([
      {
        name: 'សេរ៉ូមវីតាមីន C (Vitamin C Serum 30ml)',
        upc: '885100000001',
        categoryFullPath: 'skincare',
        costPrice: '12.50',
        sellingPrice: '22.00',
        quantity: 45,
        isKit: false,
      },
      {
        name: 'ឡេការពារកម្តៅថ្ងៃ SPF50+ (Sunscreen UV)',
        upc: '885100000002',
        categoryFullPath: 'skincare',
        costPrice: '9.00',
        sellingPrice: '16.50',
        quantity: 60,
        isKit: false,
      },
      {
        name: 'Iced Americano',
        upc: '885100000003',
        categoryFullPath: 'Beverages',
        costPrice: '0.90',
        sellingPrice: '3.50',
        quantity: null, // Not set (made to order)
        isKit: false,
      },
      {
        name: 'កាហ្វេទឹកដោះគោទឹកកក (Iced Milk Coffee)',
        upc: '885100000004',
        categoryFullPath: 'Beverages',
        costPrice: '1.10',
        sellingPrice: '3.75',
        quantity: null,
        isKit: false,
      },
      {
        name: 'Matcha Latte',
        upc: '885100000005',
        categoryFullPath: 'Beverages',
        costPrice: '1.40',
        sellingPrice: '4.75',
        quantity: 80,
        isKit: false,
      },
      {
        name: 'ឈុតថែរក្សាស្បែកពិសេស (Skincare Starter Kit)',
        upc: '885100000006',
        categoryFullPath: 'Gift Kits',
        costPrice: '28.00',
        sellingPrice: '48.00',
        quantity: 18,
        isKit: true,
      },
      {
        name: 'Coffee & Croissant Morning Combo',
        upc: '885100000007',
        categoryFullPath: 'បញ្ចុះតម្លៃ',
        costPrice: '2.20',
        sellingPrice: '5.50',
        quantity: 30,
        isKit: true,
      },
      {
        name: 'Butter Croissant',
        upc: '885100000008',
        categoryFullPath: 'Bakery',
        costPrice: '1.10',
        sellingPrice: '3.25',
        quantity: 40,
        isKit: false,
      },
      {
        name: 'ម៉ាសបិទមុខកូឡាជែន (Collagen Sheet Mask 5pcs)',
        upc: '885100000009',
        categoryFullPath: 'បញ្ចុះតម្លៃ',
        costPrice: '4.50',
        sellingPrice: '8.90',
        quantity: 120,
        isKit: false,
      },
      {
        name: 'Deluxe Spa Gift Box',
        upc: '885100000010',
        categoryFullPath: 'Gift Kits',
        costPrice: '35.00',
        sellingPrice: '65.00',
        quantity: 12,
        isKit: true,
      },
      {
        name: 'ប្រេងឆាធម្មជាតិ 1L (Cooking Oil 1L)',
        upc: '885100000011',
        categoryFullPath: 'Groceries',
        baseUnit: 'bottle',
        costPrice: '2.00',
        sellingPrice: '2.50',
        quantity: 36,
        lowStockThreshold: 12,
        isKit: false,
      },
    ])
    .onConflictDoNothing({ target: items.upc });

  // 4b. Seed base & dynamic packaging units for all items
  const seededItems = await db.select().from(items);
  if (seededItems.length > 0) {
    await db
      .insert(itemUnits)
      .values(
        seededItems.map((it) => ({
          itemId: it.id,
          unitName: it.baseUnit,
          conversionFactor: 1,
          barcode: it.upc,
          costPrice: it.costPrice,
          sellingPrice: it.sellingPrice,
          isBaseUnit: true,
          isDefaultSale: true,
          isDefaultReceive: it.upc !== '885100000011',
        })),
      )
      .onConflictDoNothing({ target: [itemUnits.itemId, itemUnits.unitName] });

    const cookingOil = seededItems.find((it) => it.upc === '885100000011');
    if (cookingOil) {
      await db
        .insert(itemUnits)
        .values([
          {
            itemId: cookingOil.id,
            unitName: 'pack',
            conversionFactor: 6,
            barcode: '8851000000116',
            costPrice: '11.40',
            sellingPrice: '14.50',
            isBaseUnit: false,
            isDefaultSale: false,
            isDefaultReceive: false,
          },
          {
            itemId: cookingOil.id,
            unitName: 'box',
            conversionFactor: 12,
            barcode: '8851000000112',
            costPrice: '22.00',
            sellingPrice: '28.00',
            isBaseUnit: false,
            isDefaultSale: false,
            isDefaultReceive: true,
          },
        ])
        .onConflictDoNothing({ target: [itemUnits.itemId, itemUnits.unitName] });
    }
  }

  // Keep legacy products seeded
  const [beveragesCat] = await db
    .select()
    .from(categories)
    .where(eq(categories.name, 'Beverages'));
  await db
    .insert(products)
    .values([
      {
        categoryId: beveragesCat?.id ?? null,
        name: 'Iced Americano',
        sku: 'BEV-001',
        barcode: '885000000001',
        description: 'Double shot espresso over ice',
        price: '3.50',
        cost: '0.90',
        stockQuantity: 100,
        lowStockThreshold: 15,
      },
    ])
    .onConflictDoNothing({ target: products.sku });

  // 5. Customers (Khmer & English)
  const [{ total: existingCustomersCount }] = await db.select({ total: count() }).from(customers);
  if (existingCustomersCount === 0) {
    await db.insert(customers).values([
      {
        name: 'សុខ សំណាង (Sok Samnang)',
        phoneNumber: '012 345 678',
        phone: '012 345 678',
        address1: 'St. 271, Toul Tom Poung, Chamkarmon',
        address: 'St. 271, Toul Tom Poung, Chamkarmon',
        location: 'Phnom Penh',
      },
      {
        name: 'កែវ ម៉ាលី (Keo Maly)',
        phoneNumber: '015 678 901',
        phone: '015 678 901',
        address1: 'Pub Street Area, Svay Dangkum',
        address: 'Pub Street Area, Svay Dangkum',
        location: 'Siem Reap',
      },
      {
        name: 'David Chen',
        phoneNumber: '077 223 344',
        phone: '077 223 344',
        address1: 'BKK1, Street 51',
        address: 'BKK1, Street 51',
        location: 'Phnom Penh',
      },
      {
        name: 'ពេជ្រ វណ្ណា (Pech Vanna)',
        phoneNumber: '096 445 566',
        phone: '096 445 566',
        address1: 'Street 3, Svay Por',
        address: 'Street 3, Svay Por',
        location: 'Battambang',
      },
      {
        name: 'Sophia Nguyen',
        phoneNumber: '089 112 233',
        phone: '089 112 233',
        address1: 'Ochheuteal Beach Blvd',
        address: 'Ochheuteal Beach Blvd',
        location: 'Sihanoukville',
      },
    ]);
  }

  // 6. Suppliers (Khmer & English)
  const [{ total: existingSuppliersCount }] = await db.select({ total: count() }).from(suppliers);
  if (existingSuppliersCount === 0) {
    await db.insert(suppliers).values([
      {
        companyName: 'ក្រុមហ៊ុន អង្គរ ប៊ីយូធី (Angkor Beauty Supply)',
        contactName: 'ហេង សុផល',
        email: 'orders@angkorbeauty.kh',
        phoneNumber: '023 880 111',
        accountNumber: 'SUP-1001',
        location: 'Phnom Penh',
        address: 'Russian Blvd, Sen Sok, Phnom Penh',
        balance: '450.00',
      },
      {
        companyName: 'Mekong Coffee Roasters Co., Ltd.',
        contactName: 'Vicheka Meas',
        email: 'supply@mekongcoffee.kh',
        phoneNumber: '023 880 222',
        accountNumber: 'SUP-1002',
        location: 'Phnom Penh',
        address: 'Street 2004, Por Senchey',
        balance: '180.00',
      },
      {
        companyName: 'Bangkok Glow Cosmetics Trading',
        contactName: 'Somchai K.',
        email: 'export@bangkokglow.th',
        phoneNumber: '+66 2 555 0199',
        accountNumber: 'SUP-1003',
        location: 'Thailand',
        address: 'Sukhumvit Rd, Bangkok',
        balance: '1250.00',
      },
      {
        companyName: 'Saigon Fresh Packaging VN',
        contactName: 'Minh Tran',
        email: 'sales@saigonpack.vn',
        phoneNumber: '+84 28 3822 9900',
        accountNumber: 'SUP-1004',
        location: 'Vietnam',
        address: 'District 7, Ho Chi Minh City',
        balance: '0.00',
      },
    ]);
  }

  // 7. Sample Sales (only if empty so seed stays idempotent)
  const [{ total: existingSalesCount }] = await db.select({ total: count() }).from(sales);
  if (existingSalesCount === 0) {
    const [adminEmp] = await db.select().from(employees).where(eq(employees.username, 'admin'));
    const allCustomers = await db.select().from(customers);
    const allItems = await db.select().from(items);

    if (adminEmp && allItems.length >= 4) {
      const now = new Date();
      const year = now.getFullYear();
      const sampleDefs = [
        { daysAgo: 5, method: 'cash' as const, customerIdx: 0, itemIndices: [0, 2] },
        { daysAgo: 4, method: 'khqr' as const, customerIdx: 1, itemIndices: [1, 4] },
        { daysAgo: 3, method: 'card' as const, customerIdx: 2, itemIndices: [5] },
        { daysAgo: 2, method: 'khqr' as const, customerIdx: null, itemIndices: [3, 6, 7] },
        { daysAgo: 1, method: 'cash' as const, customerIdx: 3, itemIndices: [0, 8] },
        { daysAgo: 0, method: 'khqr' as const, customerIdx: 4, itemIndices: [9, 2] },
      ];

      let seq = 1;
      for (const def of sampleDefs) {
        const createdAt = new Date(now.getTime() - def.daysAgo * 24 * 60 * 60 * 1000);
        const chosenItems = def.itemIndices
          .map((idx) => allItems[idx])
          .filter((i): i is NonNullable<typeof i> => Boolean(i));

        let subtotal = 0;
        const preparedLines = chosenItems.map((it) => {
          const qty = 2;
          const unitPrice = Number(it.sellingPrice);
          const unitCost = Number(it.costPrice);
          const lineTotal = Math.round(unitPrice * qty * 100) / 100;
          const lineProfit = Math.round((unitPrice - unitCost) * qty * 100) / 100;
          subtotal = Math.round((subtotal + lineTotal) * 100) / 100;
          return {
            itemId: it.id,
            itemName: it.name,
            unitName: it.baseUnit,
            conversionFactor: 1,
            unitPrice: unitPrice.toFixed(2),
            unitCost: unitCost.toFixed(2),
            quantity: qty,
            baseQuantity: qty,
            lineTotal: lineTotal.toFixed(2),
            lineProfit: lineProfit.toFixed(2),
          };
        });

        const total = subtotal;
        const khrRate = 4100;
        const totalKhr = Math.round(total * khrRate);
        const invoiceNo = `INV-${year}-${String(seq++).padStart(4, '0')}`;
        const customerId =
          def.customerIdx !== null ? (allCustomers[def.customerIdx]?.id ?? null) : null;

        const [createdSale] = await db
          .insert(sales)
          .values({
            invoiceNo,
            customerId,
            employeeId: adminEmp.id,
            paymentMethod: def.method,
            subtotal: subtotal.toFixed(2),
            discountPercent: '0.00',
            discountAmount: '0.00',
            total: total.toFixed(2),
            khrRate,
            totalKhr,
            paid: total.toFixed(2),
            change: '0.00',
            status: 'completed',
            createdAt,
          })
          .returning();

        await db.insert(saleLines).values(
          preparedLines.map((l) => ({
            saleId: createdSale.id,
            ...l,
          })),
        );
      }
    }
  }

  // 8. Sample Receivings (only if empty)
  const [{ total: existingRecCount }] = await db.select({ total: count() }).from(receivings);
  if (existingRecCount === 0) {
    const [adminEmp] = await db.select().from(employees).where(eq(employees.username, 'admin'));
    const allSuppliers = await db.select().from(suppliers);
    const allItems = await db.select().from(items);

    if (adminEmp && allSuppliers.length > 0 && allItems.length >= 2) {
      const year = new Date().getFullYear();
      const firstSupplier = allSuppliers[0];
      const itemA = allItems[0];
      const itemB = allItems[1];
      const lineATotal = Number(itemA.costPrice) * 20;
      const lineBTotal = Number(itemB.costPrice) * 15;
      const totalCost = Math.round((lineATotal + lineBTotal) * 100) / 100;

      const [rec] = await db
        .insert(receivings)
        .values({
          poNumber: `PO-${year}-0001`,
          mode: 'receive',
          supplierId: firstSupplier.id,
          employeeId: adminEmp.id,
          location: firstSupplier.location,
          paymentType: 'bank',
          notes: 'Initial skincare stock replenishment',
          totalUnits: 35,
          totalCost: totalCost.toFixed(2),
        })
        .returning();

      await db.insert(receivingLines).values([
        {
          receivingId: rec.id,
          itemId: itemA.id,
          itemName: itemA.name,
          unitName: itemA.baseUnit,
          conversionFactor: 1,
          upc: itemA.upc,
          unitCost: itemA.costPrice,
          quantity: 20,
          baseQuantity: 20,
          lineTotal: lineATotal.toFixed(2),
        },
        {
          receivingId: rec.id,
          itemId: itemB.id,
          itemName: itemB.name,
          unitName: itemB.baseUnit,
          conversionFactor: 1,
          upc: itemB.upc,
          unitCost: itemB.costPrice,
          quantity: 15,
          baseQuantity: 15,
          lineTotal: lineBTotal.toFixed(2),
        },
      ]);
    }
  }

  console.log('Seed completed successfully.');
}

if (import.meta.main) {
  seed()
    .catch((err) => {
      console.error('Seed failed:', err);
      process.exitCode = 1;
    })
    .finally(async () => {
      await closeDatabaseConnection();
    });
}
