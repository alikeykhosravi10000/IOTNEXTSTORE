
import {
    BadRequestException,
    Injectable,
} from '@nestjs/common';
import ExcelJS from 'exceljs';
import { PrismaService } from '../prisma/prisma.service.js';

type ExcelDataRow = Record<string, string>;

type ExcelIssue = {
    sheet: string;
    row: number;
    field: string;
    message: string;
};

type ParsedWorkbook = {
    products: ExcelDataRow[];
    variants: ExcelDataRow[];
    productAttributes: ExcelDataRow[];
    variantAttributes: ExcelDataRow[];
};

const SHEET_NAME = 'ورود محصولات';
const CLEAR = '__CLEAR__';
const MAX_FILE_SIZE = 10 * 1024 * 1024;
const MAX_ROWS = 10000;

@Injectable()
export class ProductExcelService {
    constructor(private readonly prisma: PrismaService) { }


    private text(value: unknown): string {
        if (value === null || value === undefined) {
            return '';
        }

        if (typeof value === 'string') {
            return value.trim();
        }

        if (
            typeof value === 'number' ||
            typeof value === 'boolean' ||
            typeof value === 'bigint'
        ) {
            return String(value).trim();
        }

        if (value instanceof Date) {
            return value.toISOString();
        }

        if (typeof value === 'object') {
            const item = value as {
                text?: unknown;
                result?: unknown;
                richText?: Array<{ text?: unknown }>;
                error?: unknown;
            };

            // Hyperlink و مقادیر دارای متن
            if (typeof item.text === 'string') {
                return item.text.trim();
            }

            // نتیجه فرمول اکسل
            if (item.result !== undefined) {
                return this.text(item.result);
            }

            // سلول‌های Rich Text
            if (Array.isArray(item.richText)) {
                return item.richText
                    .map((part) =>
                        typeof part.text === 'string' ? part.text : '',
                    )
                    .join('')
                    .trim();
            }

            // سلول‌های دارای خطای اکسل
            if (typeof item.error === 'string') {
                return item.error.trim();
            }
        }

        return '';
    }


    private bool(
        value: string,
        fallback?: boolean,
    ): boolean | undefined {
        if (!value) return fallback;

        const normalized = value.trim().toLowerCase();

        if (['true', '1', 'yes', 'بله'].includes(normalized)) {
            return true;
        }

        if (['false', '0', 'no', 'خیر'].includes(normalized)) {
            return false;
        }

        return undefined;
    }

    private number(value: string): number | undefined {
        if (!value || value === CLEAR) return undefined;

        const normalized = value
            .replaceAll(',', '')
            .replaceAll('٬', '')
            .replaceAll('٫', '.');

        const parsed = Number(normalized);

        return Number.isFinite(parsed) ? parsed : undefined;
    }

    private nullableText(value: string): string | null | undefined {
        if (!value) return undefined;
        if (value === CLEAR) return null;
        return value;
    }

    private parseHeader(header: string): string {
        const separatorIndex = header.lastIndexOf('|');

        if (separatorIndex >= 0) {
            return header.slice(separatorIndex + 1).trim();
        }

        return header.trim();
    }

    private async loadWorkbook(buffer: Buffer): Promise<ExcelJS.Workbook> {
        if (!buffer || buffer.length === 0) {
            throw new BadRequestException('فایل Excel ارسال نشده است.');
        }

        if (buffer.length > MAX_FILE_SIZE) {
            throw new BadRequestException(
                'حداکثر حجم فایل Excel برابر ۱۰ مگابایت است.',
            );
        }

        const workbook = new ExcelJS.Workbook();

        try {
            await workbook.xlsx.load(buffer as never);
        } catch {
            throw new BadRequestException(
                'فایل Excel معتبر نیست یا قابل خواندن نیست.',
            );
        }

        return workbook;
    }

    /**
     * خواندن شیت تک‌شیتی.
     * عنوان فارسی ستون‌ها برای کاربر است و بخش بعد از | کلید داخلی است.
     */
    private readSheet(
        workbook: ExcelJS.Workbook,
        name: string,
    ): ExcelDataRow[] {
        const sheet = workbook.getWorksheet(name);

        if (!sheet || sheet.rowCount < 2) {
            throw new BadRequestException(
                `شیت «${name}» در فایل پیدا نشد یا اطلاعاتی ندارد.`,
            );
        }

        const headers: string[] = [];

        sheet.getRow(1).eachCell((cell, column) => {
            headers[column] = this.parseHeader(this.text(cell.value));
        });

        const result: ExcelDataRow[] = [];

        for (
            let rowNumber = 2;
            rowNumber <= sheet.rowCount;
            rowNumber++
        ) {
            const row = sheet.getRow(rowNumber);
            const item: ExcelDataRow = {};
            let hasValue = false;

            for (
                let column = 1;
                column < headers.length;
                column++
            ) {
                const header = headers[column];

                if (!header) continue;

                const value = this.text(row.getCell(column).value);

                item[header] = value;

                if (value !== '') hasValue = true;
            }

            if (hasValue) {
                item.__row = String(rowNumber);
                result.push(item);
            }
        }

        return result;
    }

    /**
     * تبدیل ردیف‌های یک شیت به ساختار داخلی موردنیاز Import.
     *
     * هر ردیف نماینده یک تنوع است.
     * اطلاعات محصول می‌تواند در چند ردیف تکرار شود.
     */
    private parseWorkbook(workbook: ExcelJS.Workbook): ParsedWorkbook {
        const rows = this.readSheet(workbook, SHEET_NAME);

        if (rows.length > MAX_ROWS) {
            throw new BadRequestException(
                `تعداد ردیف‌ها بیشتر از حد مجاز (${MAX_ROWS}) است.`,
            );
        }

        const products: ExcelDataRow[] = [];
        const variants: ExcelDataRow[] = [];
        const productAttributes: ExcelDataRow[] = [];
        const variantAttributes: ExcelDataRow[] = [];

        const productMap = new Map<string, ExcelDataRow>();
        const productAttributeMap = new Map<string, ExcelDataRow>();

        const requiredProductFields = [
            'productName',
            'slug',
            'isActive',
            'brandId',
            'categoryIds',
            'shortDescription',
            'description',
        ];

        for (const row of rows) {
            const productId = row.productId;
            const productRef = row.productRef;

            if (!productId && !productRef) {
                throw new BadRequestException({
                    message: 'شناسه محصول یا شناسه مرجع محصول وارد نشده است.',
                    errors: [
                        {
                            sheet: SHEET_NAME,
                            row: Number(row.__row),
                            field: 'productRef',
                            message:
                                'برای هر ردیف باید productId یا productRef مشخص باشد.',
                        },
                    ],
                });
            }

            const productKey = productId || productRef;

            const normalizedProduct: ExcelDataRow = {
                __row: row.__row,
                productId,
                productRef,
                name: row.productName,
                slug: row.slug,
                shortDescription: row.shortDescription,
                description: row.description,
                isActive: row.isActive,
                brandId: row.brandId,
                categoryIds: row.categoryIds,
            };

            const existingProduct = productMap.get(productKey);

            if (!existingProduct) {
                productMap.set(productKey, normalizedProduct);
                products.push(normalizedProduct);
            } else {
                // فیلدهای محصول در ردیف‌های تنوع باید یکسان باشند.
                for (const field of requiredProductFields) {
                    const currentValue =
                        field === 'productName'
                            ? row.productName
                            : row[field];

                    const previousValue =
                        field === 'productName'
                            ? existingProduct.name
                            : existingProduct[
                            field === 'productName' ? 'name' : field
                            ];

                    if (
                        currentValue !== undefined &&
                        currentValue !== previousValue
                    ) {
                        throw new BadRequestException({
                            message: 'اطلاعات تکرارشده محصول یکسان نیست.',
                            errors: [
                                {
                                    sheet: SHEET_NAME,
                                    row: Number(row.__row),
                                    field,
                                    message:
                                        'اطلاعات محصول در ردیف‌های مختلف تنوع باید یکسان باشد.',
                                },
                            ],
                        });
                    }
                }
            }

            const hasVariant =
                !!row.variantId ||
                !!row.variantRef ||
                !!row.sku ||
                !!row.variantName ||
                !!row.price;

            if (hasVariant) {
                variants.push({
                    __row: row.__row,
                    productId,
                    productRef,
                    variantId: row.variantId,
                    variantRef: row.variantRef,
                    sku: row.sku,
                    barcode: row.barcode,
                    name: row.variantName,
                    price: row.price,
                    compareAtPrice: row.compareAtPrice,
                    costPrice: row.costPrice,
                    currencyCode: row.currencyCode,
                    weightGrams: row.weightGrams,
                    isDefault: row.isDefault,
                    isActive: row.variantIsActive,
                });
            }

            for (const [key, value] of Object.entries(row)) {
                if (!key.startsWith('productAttribute:')) continue;
                if (!value) continue;

                const attributeCode = key.slice(
                    'productAttribute:'.length,
                );

                const attributeKey = `${productKey}:${attributeCode}`;

                const previous = productAttributeMap.get(attributeKey);

                if (previous && previous.value !== value) {
                    throw new BadRequestException({
                        message: 'مقدار ویژگی محصول در ردیف‌ها یکسان نیست.',
                        errors: [
                            {
                                sheet: SHEET_NAME,
                                row: Number(row.__row),
                                field: key,
                                message:
                                    'برای یک محصول، مقدار یک ویژگی باید در تمام ردیف‌ها یکسان باشد.',
                            },
                        ],
                    });
                }

                if (!previous) {
                    const attributeRow: ExcelDataRow = {
                        __row: row.__row,
                        productId,
                        productRef,
                        attributeCode,
                        value,
                    };

                    productAttributeMap.set(attributeKey, attributeRow);
                    productAttributes.push(attributeRow);
                }
            }

            for (const [key, value] of Object.entries(row)) {
                if (!key.startsWith('variantAttribute:')) continue;
                if (!value) continue;

                const attributeCode = key.slice(
                    'variantAttribute:'.length,
                );

                if (!hasVariant) continue;

                variantAttributes.push({
                    __row: row.__row,
                    productId,
                    productRef,
                    variantId: row.variantId,
                    variantRef: row.variantRef,
                    attributeCode,
                    value,
                });
            }
        }

        return {
            products,
            variants,
            productAttributes,
            variantAttributes,
        };
    }

    /**
     * ساخت فایل Excel تک‌شیتی.
     */
    async createTemplate(): Promise<Buffer> {
        const [
            products,
            brands,
            categories,
            definitions,
        ] = await Promise.all([
            this.prisma.product.findMany({
                include: {
                    categories: true,
                    variants: {
                        orderBy: [
                            { isDefault: 'desc' },
                            { createdAt: 'asc' },
                        ],
                        include: {
                            attributeValues: {
                                include: {
                                    attribute: true,
                                },
                            },
                        },
                    },
                    attributeValues: {
                        include: {
                            attribute: true,
                        },
                    },
                },
                orderBy: {
                    createdAt: 'asc',
                },
            }),
            this.prisma.brand.findMany({
                where: { isActive: true },
                orderBy: { name: 'asc' },
                select: {
                    id: true,
                    name: true,
                },
            }),
            this.prisma.category.findMany({
                where: { isActive: true },
                orderBy: [
                    { sortOrder: 'asc' },
                    { name: 'asc' },
                ],
                select: {
                    id: true,
                    name: true,
                },
            }),
            this.prisma.attributeDefinition.findMany({
                orderBy: [
                    { sortOrder: 'asc' },
                    { name: 'asc' },
                ],
            }),
        ]);

        const workbook = new ExcelJS.Workbook();

        workbook.creator = 'IOTNEXTSTORE';
        workbook.title = 'قالب ورود و ویرایش محصولات';
        workbook.created = new Date();

        const sheet = workbook.addWorksheet(SHEET_NAME);

        const headers: string[] = [
            'شناسه مرجع محصول | productRef',
            'شناسه محصول (برای ویرایش) | productId',
            'نام محصول | productName',
            'آدرس محصول در سایت | slug',
            'توضیح کوتاه | shortDescription',
            'توضیحات کامل | description',
            'وضعیت محصول (TRUE/FALSE) | isActive',
            'شناسه برند | brandId',
            'شناسه دسته‌بندی‌ها با ; جدا شود | categoryIds',

            'شناسه مرجع تنوع | variantRef',
            'شناسه تنوع (برای ویرایش) | variantId',
            'کد SKU | sku',
            'بارکد | barcode',
            'نام تنوع (مثلاً رنگ یا سایز) | variantName',
            'قیمت فروش | price',
            'قیمت قبل از تخفیف | compareAtPrice',
            'قیمت خرید | costPrice',
            'واحد پول | currencyCode',
            'وزن به گرم | weightGrams',
            'تنوع پیش‌فرض (TRUE/FALSE) | isDefault',
            'وضعیت تنوع (TRUE/FALSE) | variantIsActive',
        ];

        for (const definition of definitions) {
            headers.push(
                `ویژگی محصول: ${definition.name} | productAttribute:${definition.code}`,
            );
        }

        for (const definition of definitions) {
            headers.push(
                `ویژگی تنوع: ${definition.name} | variantAttribute:${definition.code}`,
            );
        }

        sheet.columns = headers.map((header, index) => ({
            header,
            key: `column_${index + 1}`,
            width:
                index === 0 || index === 1 || index === 9 || index === 10
                    ? 38
                    : index < 9
                        ? 28
                        : 24,
        }));

        sheet.views = [
            {
                state: 'frozen',
                ySplit: 1,
                xSplit: 2,
                rightToLeft: true,
            },
        ];

        sheet.autoFilter = {
            from: { row: 1, column: 1 },
            to: { row: 1, column: headers.length },
        };

        const headerRow = sheet.getRow(1);

        headerRow.height = 58;
        headerRow.font = {
            bold: true,
            color: { argb: 'FFFFFFFF' },
            size: 10,
        };
        headerRow.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: 'FF164E63' },
        };
        headerRow.alignment = {
            vertical: 'middle',
            horizontal: 'center',
            wrapText: true,
        };

        const notes: Record<string, string> = {
            productRef:
                'برای محصول جدید یک کد یکتا مانند NEW-001 وارد کنید. برای محصول موجود شناسه محصول را در این ستون قرار دهید.',
            productId:
                'برای ویرایش محصول موجود این شناسه را تغییر ندهید. برای محصول جدید خالی بماند.',
            productName: 'نام محصول الزامی است.',
            slug: 'آدرس یکتای محصول در سایت. برای محصول جدید الزامی است.',
            shortDescription:
                `برای حفظ مقدار فعلی خالی بگذارید. برای پاک کردن مقدار ${CLEAR} وارد کنید.`,
            description:
                `برای حفظ مقدار فعلی خالی بگذارید. برای پاک کردن مقدار ${CLEAR} وارد کنید.`,
            isActive: 'مقدار مجاز TRUE یا FALSE است.',
            brandId:
                'شناسه برند را از فهرست شناسه‌های پایین همین توضیحات بردارید. برای پاک کردن برند مقدار __CLEAR__ وارد کنید.',
            categoryIds:
                'شناسه دسته‌بندی‌ها را با ; از هم جدا کنید. خالی بودن این ستون یعنی حذف اتصال دسته‌بندی‌ها.',
            variantRef:
                'برای تنوع جدید یک کد یکتا مانند NEW-V-001 وارد کنید.',
            variantId:
                'برای تنوع موجود این شناسه را تغییر ندهید. برای تنوع جدید خالی بماند.',
            sku: 'کد SKU باید یکتا باشد.',
            variantName: 'نام تنوع الزامی است.',
            price: 'قیمت فروش باید عدد معتبر و غیرمنفی باشد.',
            compareAtPrice:
                `برای حفظ مقدار فعلی خالی بگذارید. برای پاک کردن ${CLEAR} وارد کنید.`,
            costPrice:
                `برای حفظ مقدار فعلی خالی بگذارید. برای پاک کردن ${CLEAR} وارد کنید.`,
            barcode:
                `برای حفظ مقدار فعلی خالی بگذارید. برای پاک کردن ${CLEAR} وارد کنید.`,
            weightGrams:
                `برای حفظ مقدار فعلی خالی بگذارید. برای پاک کردن ${CLEAR} وارد کنید.`,
            isDefault:
                'برای هر محصولی که تنوع‌هایش در فایل قرار دارد دقیقاً یک ردیف باید TRUE باشد.',
            variantIsActive: 'مقدار مجاز TRUE یا FALSE است.',
        };

        for (let column = 1; column <= headers.length; column++) {
            const header = headers[column - 1];
            const key = this.parseHeader(header);

            let note = notes[key];

            if (!note && key.startsWith('productAttribute:')) {
                note =
                    'مقدار ویژگی محصول را وارد کنید. مقدار خالی یعنی تغییر ندادن ویژگی فعلی.';
            }

            if (!note && key.startsWith('variantAttribute:')) {
                note =
                    'مقدار ویژگی این تنوع را وارد کنید. مقدار خالی یعنی تغییر ندادن ویژگی فعلی.';
            }

            sheet.getRow(1).getCell(column).note =
                note || 'در صورت نیاز مقدار مناسب را وارد کنید.';
        }

        // راهنمای انتخاب برند و دسته‌بندی در Comment ستون‌ها
        const brandGuide = brands
            .map((item) => `${item.name}: ${item.id}`)
            .join('\n');

        const categoryGuide = categories
            .map((item) => `${item.name}: ${item.id}`)
            .join('\n');

        sheet.getRow(1).getCell(8).note =
            `${notes.brandId}\n\nفهرست برندهای فعال:\n${brandGuide || 'برندی ثبت نشده است.'}`;

        sheet.getRow(1).getCell(9).note =
            `${notes.categoryIds}\n\nفهرست دسته‌بندی‌های فعال:\n${categoryGuide || 'دسته‌بندی ثبت نشده است.'}`;

        const addRow = (
            product: (typeof products)[number],
            variant?: (typeof products)[number]['variants'][number],
        ) => {
            const values: Record<string, unknown> = {
                productRef: product.id,
                productId: product.id,
                productName: product.name,
                slug: product.slug,
                shortDescription: product.shortDescription ?? '',
                description: product.description ?? '',
                isActive: product.isActive,
                brandId: product.brandId ?? '',
                categoryIds: product.categories
                    .map((item) => item.categoryId)
                    .join(';'),

                variantRef: variant?.id ?? '',
                variantId: variant?.id ?? '',
                sku: variant?.sku ?? '',
                barcode: variant?.barcode ?? '',
                variantName: variant?.name ?? '',
                price: variant?.price?.toString() ?? '',
                compareAtPrice:
                    variant?.compareAtPrice?.toString() ?? '',
                costPrice: variant?.costPrice?.toString() ?? '',
                currencyCode: variant?.currencyCode ?? 'IRT',
                weightGrams: variant?.weightGrams ?? '',
                isDefault: variant?.isDefault ?? false,
                variantIsActive: variant?.isActive ?? true,
            };

            for (const definition of definitions) {
                const productValue = product.attributeValues.find(
                    (item) => item.attributeId === definition.id,
                );

                const variantValue = variant?.attributeValues.find(
                    (item) => item.attributeId === definition.id,
                );

                values[`productAttribute:${definition.code}`] =
                    productValue?.value ?? '';

                values[`variantAttribute:${definition.code}`] =
                    variantValue?.value ?? '';
            }

            sheet.addRow(
                headers.map((header) => {
                    const key = this.parseHeader(header);
                    return values[key] ?? '';
                }),
            );
        };

        for (const product of products) {
            if (product.variants.length === 0) {
                addRow(product);
                continue;
            }

            for (const variant of product.variants) {
                addRow(product, variant);
            }
        }

        // چند ردیف خالی برای ورود محصولات جدید
        for (let i = 0; i < 10; i++) {
            sheet.addRow(headers.map(() => ''));
        }

        sheet.eachRow((row, rowNumber) => {
            if (rowNumber === 1) return;

            row.height = 25;
            row.alignment = {
                vertical: 'middle',
                horizontal: 'right',
                wrapText: false,
            };

            if (rowNumber % 2 === 0) {
                row.eachCell((cell) => {
                    cell.fill = {
                        type: 'pattern',
                        pattern: 'solid',
                        fgColor: { argb: 'FFF1F5F9' },
                    };
                });
            }
        });

        const result = await workbook.xlsx.writeBuffer();

        return Buffer.from(result);
    }

    /**
     * اعتبارسنجی اطلاعات فایل پیش از ثبت.
     */
    private async validateData(
        data: ParsedWorkbook,
    ): Promise<ExcelIssue[]> {
        const issues: ExcelIssue[] = [];

        const addIssue = (
            row: ExcelDataRow,
            field: string,
            message: string,
        ) => {
            issues.push({
                sheet: SHEET_NAME,
                row: Number(row.__row ?? 0),
                field,
                message,
            });
        };

        const [
            dbProducts,
            dbVariants,
            dbBrands,
            dbCategories,
            dbAttributes,
        ] = await Promise.all([
            this.prisma.product.findMany({
                select: {
                    id: true,
                    slug: true,
                },
            }),
            this.prisma.productVariant.findMany({
                select: {
                    id: true,
                    productId: true,
                    sku: true,
                },
            }),
            this.prisma.brand.findMany({
                select: {
                    id: true,
                    isActive: true,
                },
            }),
            this.prisma.category.findMany({
                select: {
                    id: true,
                    isActive: true,
                },
            }),
            this.prisma.attributeDefinition.findMany({
                select: {
                    id: true,
                    code: true,
                },
            }),
        ]);

        const productMap = new Map(
            dbProducts.map((item) => [item.id, item]),
        );

        const variantMap = new Map(
            dbVariants.map((item) => [item.id, item]),
        );

        const brandMap = new Map(
            dbBrands.map((item) => [item.id, item]),
        );

        const categoryMap = new Map(
            dbCategories.map((item) => [item.id, item]),
        );

        const attributeMap = new Map(
            dbAttributes.map((item) => [item.id, item.code]),
        );

        const attributeCodeMap = new Map(
            dbAttributes.map((item) => [item.code, item.id]),
        );

        const productRefs = new Map<string, string>();
        const variantRefs = new Map<string, string>();

        const seenProductIds = new Set<string>();
        const seenVariantIds = new Set<string>();
        const seenProductRefs = new Set<string>();
        const seenVariantRefs = new Set<string>();
        const seenSlugs = new Set<string>();
        const seenSkus = new Set<string>();

        // محصولات
        for (const row of data.products) {
            const id = row.productId;
            const ref = row.productRef;

            if (!row.name) {
                addIssue(row, 'productName', 'نام محصول الزامی است.');
            }

            if (!row.slug) {
                addIssue(row, 'slug', 'آدرس محصول الزامی است.');
            }

            if (id) {
                if (!productMap.has(id)) {
                    addIssue(row, 'productId', 'محصول با این شناسه وجود ندارد.');
                }

                if (seenProductIds.has(id)) {
                    addIssue(row, 'productId', 'محصول تکراری در فایل وجود دارد.');
                }

                seenProductIds.add(id);
            }

            if (!id && !ref) {
                addIssue(
                    row,
                    'productRef',
                    'برای محصول جدید شناسه مرجع الزامی است.',
                );
            }

            if (ref) {
                if (seenProductRefs.has(ref)) {
                    addIssue(row, 'productRef', 'شناسه مرجع محصول تکراری است.');
                }

                seenProductRefs.add(ref);
                productRefs.set(ref, id || `NEW:${ref}`);
            }

            if (row.slug) {
                if (seenSlugs.has(row.slug)) {
                    addIssue(row, 'slug', 'آدرس محصول در فایل تکراری است.');
                }

                seenSlugs.add(row.slug);

                const duplicate = dbProducts.find(
                    (item) =>
                        item.slug === row.slug &&
                        item.id !== id,
                );

                if (duplicate) {
                    addIssue(
                        row,
                        'slug',
                        'این آدرس قبلاً برای محصول دیگری ثبت شده است.',
                    );
                }
            }

            if (
                row.isActive &&
                this.bool(row.isActive) === undefined
            ) {
                addIssue(
                    row,
                    'isActive',
                    'وضعیت محصول باید TRUE یا FALSE باشد.',
                );
            }

            if (row.brandId && row.brandId !== CLEAR) {
                const brand = brandMap.get(row.brandId);

                if (!brand || !brand.isActive) {
                    addIssue(
                        row,
                        'brandId',
                        'برند وجود ندارد یا غیرفعال است.',
                    );
                }
            }

            if (row.categoryIds) {
                const ids = row.categoryIds
                    .split(';')
                    .map((item) => item.trim())
                    .filter(Boolean);

                if (new Set(ids).size !== ids.length) {
                    addIssue(
                        row,
                        'categoryIds',
                        'شناسه دسته‌بندی تکراری وارد شده است.',
                    );
                }

                for (const categoryId of ids) {
                    const category = categoryMap.get(categoryId);

                    if (!category || !category.isActive) {
                        addIssue(
                            row,
                            'categoryIds',
                            `دسته‌بندی با شناسه ${categoryId} وجود ندارد یا غیرفعال است.`,
                        );
                    }
                }
            }
        }

        // تنوع‌ها
        const variantsByProduct = new Map<string, ExcelDataRow[]>();

        for (const row of data.variants) {
            const productId = row.productId;
            const productRef = row.productRef;
            const variantId = row.variantId;
            const variantRef = row.variantRef;

            let resolvedProductId = productId;

            if (productRef) {
                if (!productRefs.has(productRef)) {
                    addIssue(
                        row,
                        'productRef',
                        'شناسه مرجع محصول در فایل پیدا نشد.',
                    );
                } else {
                    const mapped = productRefs.get(productRef);

                    if (mapped && !mapped.startsWith('NEW:')) {
                        if (productId && productId !== mapped) {
                            addIssue(
                                row,
                                'productId',
                                'شناسه محصول با شناسه مرجع محصول مطابقت ندارد.',
                            );
                        }

                        resolvedProductId = mapped;
                    }
                }
            }

            if (!productId && !productRef) {
                addIssue(
                    row,
                    'productRef',
                    'اتصال تنوع به محصول الزامی است.',
                );
            }

            if (productId && !productMap.has(productId)) {
                addIssue(row, 'productId', 'محصول وجود ندارد.');
            }

            if (variantId) {
                const existing = variantMap.get(variantId);

                if (!existing) {
                    addIssue(row, 'variantId', 'تنوع با این شناسه وجود ندارد.');
                } else {
                    if (
                        resolvedProductId &&
                        existing.productId !== resolvedProductId
                    ) {
                        addIssue(
                            row,
                            'variantId',
                            'این تنوع متعلق به محصول انتخاب‌شده نیست.',
                        );
                    }
                }

                if (seenVariantIds.has(variantId)) {
                    addIssue(row, 'variantId', 'شناسه تنوع در فایل تکراری است.');
                }

                seenVariantIds.add(variantId);
            } else if (!variantRef) {
                addIssue(
                    row,
                    'variantRef',
                    'برای تنوع جدید شناسه مرجع الزامی است.',
                );
            }

            if (variantRef) {
                if (seenVariantRefs.has(variantRef)) {
                    addIssue(
                        row,
                        'variantRef',
                        'شناسه مرجع تنوع تکراری است.',
                    );
                }

                seenVariantRefs.add(variantRef);
                variantRefs.set(
                    variantRef,
                    variantId || `NEW:${variantRef}`,
                );
            }

            if (!row.sku) {
                addIssue(row, 'sku', 'SKU الزامی است.');
            }

            if (!row.name) {
                addIssue(row, 'variantName', 'نام تنوع الزامی است.');
            }

            const price = this.number(row.price);

            if (price === undefined || price < 0) {
                addIssue(
                    row,
                    'price',
                    'قیمت فروش باید عدد معتبر و غیرمنفی باشد.',
                );
            }

            for (const field of [
                'compareAtPrice',
                'costPrice',
                'weightGrams',
            ]) {
                const value = row[field];

                if (
                    value &&
                    value !== CLEAR &&
                    this.number(value) === undefined
                ) {
                    addIssue(
                        row,
                        field,
                        'مقدار این فیلد باید عدد معتبر باشد.',
                    );
                } else if (
                    value &&
                    value !== CLEAR &&
                    this.number(value)! < 0
                ) {
                    addIssue(
                        row,
                        field,
                        'مقدار این فیلد نمی‌تواند منفی باشد.',
                    );
                }
            }

            if (
                row.isDefault &&
                this.bool(row.isDefault) === undefined
            ) {
                addIssue(
                    row,
                    'isDefault',
                    'وضعیت تنوع پیش‌فرض باید TRUE یا FALSE باشد.',
                );
            }

            if (
                row.isActive &&
                this.bool(row.isActive) === undefined
            ) {
                addIssue(
                    row,
                    'variantIsActive',
                    'وضعیت تنوع باید TRUE یا FALSE باشد.',
                );
            }

            if (row.sku) {
                if (seenSkus.has(row.sku)) {
                    addIssue(row, 'sku', 'SKU در فایل تکراری است.');
                }

                seenSkus.add(row.sku);

                const duplicate = dbVariants.find(
                    (item) =>
                        item.sku === row.sku &&
                        item.id !== variantId,
                );

                if (duplicate) {
                    addIssue(
                        row,
                        'sku',
                        'این SKU قبلاً برای تنوع دیگری ثبت شده است.',
                    );
                }
            }

            const groupKey =
                productId ||
                (productRef ? `REF:${productRef}` : '');

            if (groupKey) {
                const group = variantsByProduct.get(groupKey) ?? [];
                group.push(row);
                variantsByProduct.set(groupKey, group);
            }
        }

        // برای هر محصولی که تنوع‌هایش در فایل آمده، یک پیش‌فرض لازم است.
        for (const rows of variantsByProduct.values()) {
            const defaults = rows.filter(
                (row) => this.bool(row.isDefault) === true,
            );

            if (defaults.length !== 1) {
                addIssue(
                    rows[0],
                    'isDefault',
                    'برای هر محصول باید دقیقاً یک تنوع پیش‌فرض TRUE باشد.',
                );
            }
        }

        // ویژگی‌ها
        const resolveAttribute = (
            row: ExcelDataRow,
            fieldName: string,
        ): string | undefined => {
            const id = row.attributeId;
            const code = row.attributeCode;

            if (!id && !code) {
                addIssue(
                    row,
                    fieldName,
                    'تعریف ویژگی مشخص نشده است.',
                );
                return undefined;
            }

            let resolvedId: string | undefined;

            if (id) {
                if (!attributeMap.has(id)) {
                    addIssue(
                        row,
                        'attributeId',
                        'تعریف ویژگی با این شناسه وجود ندارد.',
                    );
                } else {
                    resolvedId = id;
                }
            }

            if (code) {
                const codeId = attributeCodeMap.get(code);

                if (!codeId) {
                    addIssue(
                        row,
                        'attributeCode',
                        'کد ویژگی وجود ندارد.',
                    );
                } else if (resolvedId && resolvedId !== codeId) {
                    addIssue(
                        row,
                        'attributeCode',
                        'شناسه و کد ویژگی به دو ویژگی متفاوت اشاره می‌کنند.',
                    );
                } else {
                    resolvedId = codeId;
                }
            }

            if (!row.value) {
                addIssue(row, 'value', 'مقدار ویژگی الزامی است.');
            }

            return resolvedId;
        };

        const seenProductAttributes = new Set<string>();
        const seenVariantAttributes = new Set<string>();

        for (const row of data.productAttributes) {
            if (
                !row.productId &&
                !row.productRef
            ) {
                addIssue(
                    row,
                    'productRef',
                    'محصول ویژگی مشخص نشده است.',
                );
            } else if (
                row.productId &&
                !productMap.has(row.productId)
            ) {
                addIssue(
                    row,
                    'productId',
                    'محصول ویژگی وجود ندارد.',
                );
            } else if (
                row.productRef &&
                !productRefs.has(row.productRef)
            ) {
                addIssue(
                    row,
                    'productRef',
                    'شناسه مرجع محصول پیدا نشد.',
                );
            }

            const attributeId = resolveAttribute(row, 'attributeCode');

            if (attributeId) {
                const key = `${row.productId || row.productRef}:${attributeId}`;

                if (seenProductAttributes.has(key)) {
                    addIssue(
                        row,
                        'attributeCode',
                        'این ویژگی برای محصول بیش از یک بار وارد شده است.',
                    );
                }

                seenProductAttributes.add(key);
            }
        }

        for (const row of data.variantAttributes) {
            if (!row.variantId && !row.variantRef) {
                addIssue(
                    row,
                    'variantRef',
                    'تنوع مربوط به ویژگی مشخص نشده است.',
                );
            } else if (
                row.variantId &&
                !variantMap.has(row.variantId) &&
                !data.variants.some(
                    (item) => item.variantId === row.variantId,
                )
            ) {
                addIssue(
                    row,
                    'variantId',
                    'تنوع مربوط به ویژگی وجود ندارد.',
                );
            } else if (
                row.variantRef &&
                !variantRefs.has(row.variantRef)
            ) {
                addIssue(
                    row,
                    'variantRef',
                    'شناسه مرجع تنوع پیدا نشد.',
                );
            }

            const attributeId = resolveAttribute(row, 'attributeCode');

            if (attributeId) {
                const key = `${row.variantId || row.variantRef}:${attributeId}`;

                if (seenVariantAttributes.has(key)) {
                    addIssue(
                        row,
                        'attributeCode',
                        'این ویژگی برای تنوع بیش از یک بار وارد شده است.',
                    );
                }

                seenVariantAttributes.add(key);
            }
        }

        // محصول جدید باید حداقل یک تنوع داشته باشد.
        for (const product of data.products) {
            if (product.productId) continue;

            const related = data.variants.filter(
                (variant) =>
                    variant.productRef === product.productRef,
            );

            if (related.length === 0) {
                addIssue(
                    product,
                    'productRef',
                    'محصول جدید باید حداقل یک تنوع داشته باشد.',
                );
            }
        }

        return issues;
    }

    private async resolveAttributeId(
        tx: Parameters<
            Parameters<PrismaService['$transaction']>[0]
        >[0],
        row: ExcelDataRow,
    ): Promise<string | undefined> {
        if (row.attributeId) return row.attributeId;

        if (!row.attributeCode) return undefined;

        const attribute = await tx.attributeDefinition.findUnique({
            where: { code: row.attributeCode },
            select: { id: true },
        });

        return attribute?.id;
    }

    async preview(buffer: Buffer) {
        const workbook = await this.loadWorkbook(buffer);
        const data = this.parseWorkbook(workbook);
        const issues = await this.validateData(data);

        return {
            valid: issues.length === 0,
            summary: {
                products: data.products.length,
                newProducts: data.products.filter(
                    (item) => !item.productId,
                ).length,
                updatedProducts: data.products.filter(
                    (item) => !!item.productId,
                ).length,
                variants: data.variants.length,
                newVariants: data.variants.filter(
                    (item) => !item.variantId,
                ).length,
                updatedVariants: data.variants.filter(
                    (item) => !!item.variantId,
                ).length,
                productAttributes: data.productAttributes.length,
                variantAttributes: data.variantAttributes.length,
            },
            errors: issues,
            message:
                issues.length > 0
                    ? 'فایل دارای خطاست؛ ابتدا خطاها را برطرف کنید.'
                    : 'فایل معتبر است و آماده ثبت نهایی است.',
        };
    }

    async commit(buffer: Buffer) {
        const workbook = await this.loadWorkbook(buffer);
        const data = this.parseWorkbook(workbook);
        const issues = await this.validateData(data);

        if (issues.length > 0) {
            throw new BadRequestException({
                message: 'فایل دارای خطاست و ثبت انجام نشد.',
                errors: issues,
            });
        }

        return this.prisma.$transaction(async (tx) => {
            const productIdsByRef = new Map<string, string>();
            const variantIdsByRef = new Map<string, string>();

            // مرحله اول: ایجاد یا ویرایش محصولات
            for (const row of data.products) {
                const productData: Record<string, unknown> = {
                    ...(row.name ? { name: row.name } : {}),
                    ...(row.slug ? { slug: row.slug } : {}),
                    ...(row.shortDescription
                        ? {
                            shortDescription:
                                this.nullableText(row.shortDescription),
                        }
                        : {}),
                    ...(row.description
                        ? {
                            description:
                                this.nullableText(row.description),
                        }
                        : {}),
                    ...(row.isActive
                        ? {
                            isActive: this.bool(row.isActive),
                        }
                        : {}),
                    ...(row.brandId === CLEAR
                        ? { brandId: null }
                        : row.brandId
                            ? { brandId: row.brandId }
                            : {}),
                };

                let productId: string;

                if (row.productId) {
                    await tx.product.update({
                        where: { id: row.productId },
                        data: productData as never,
                    });

                    productId = row.productId;
                } else {
                    const created = await tx.product.create({
                        data: {
                            name: row.name,
                            slug: row.slug,
                            shortDescription:
                                this.nullableText(row.shortDescription) ?? null,
                            description:
                                this.nullableText(row.description) ?? null,
                            isActive: this.bool(row.isActive, true),
                            brandId:
                                row.brandId && row.brandId !== CLEAR
                                    ? row.brandId
                                    : null,
                        },
                        select: { id: true },
                    });

                    productId = created.id;
                }

                // خالی بودن categoryIds یعنی حذف اتصال دسته‌بندی‌ها.
                const categoryIds = row.categoryIds
                    ? row.categoryIds
                        .split(';')
                        .map((item) => item.trim())
                        .filter(Boolean)
                    : [];

                await tx.productCategory.deleteMany({
                    where: { productId },
                });

                if (categoryIds.length > 0) {
                    await tx.productCategory.createMany({
                        data: categoryIds.map((categoryId) => ({
                            productId,
                            categoryId,
                        })),
                    });
                }

                if (row.productRef) {
                    productIdsByRef.set(row.productRef, productId);
                }
            }

            // مرحله دوم: ایجاد یا ویرایش تنوع‌ها
            const defaultVariantByProduct = new Map<string, string>();

            for (const row of data.variants) {
                const productId =
                    (row.productRef
                        ? productIdsByRef.get(row.productRef)
                        : undefined) ||
                    row.productId;

                if (!productId) {
                    throw new BadRequestException(
                        `محصول مربوط به تنوع ${row.sku} مشخص نیست.`,
                    );
                }

                const variantData: Record<string, unknown> = {
                    ...(row.sku ? { sku: row.sku } : {}),
                    ...(row.barcode
                        ? {
                            barcode: this.nullableText(row.barcode),
                        }
                        : {}),
                    ...(row.name ? { name: row.name } : {}),
                    ...(row.price
                        ? { price: row.price }
                        : {}),
                    ...(row.compareAtPrice
                        ? {
                            compareAtPrice:
                                this.nullableText(row.compareAtPrice),
                        }
                        : {}),
                    ...(row.costPrice
                        ? {
                            costPrice:
                                this.nullableText(row.costPrice),
                        }
                        : {}),
                    ...(row.currencyCode
                        ? { currencyCode: row.currencyCode }
                        : {}),
                    ...(row.weightGrams
                        ? {
                            weightGrams:
                                row.weightGrams === CLEAR
                                    ? null
                                    : this.number(row.weightGrams),
                        }
                        : {}),
                    ...(row.isActive
                        ? {
                            isActive: this.bool(row.isActive),
                        }
                        : {}),
                };

                let variantId: string;

                if (row.variantId) {
                    await tx.productVariant.update({
                        where: { id: row.variantId },
                        data: variantData as never,
                    });

                    variantId = row.variantId;
                } else {
                    const created = await tx.productVariant.create({
                        data: {
                            productId,
                            sku: row.sku,
                            barcode:
                                this.nullableText(row.barcode) ?? null,
                            name: row.name,
                            price: row.price,
                            compareAtPrice:
                                this.nullableText(row.compareAtPrice) ?? null,
                            costPrice:
                                this.nullableText(row.costPrice) ?? null,
                            currencyCode: row.currencyCode || 'IRT',
                            weightGrams:
                                this.number(row.weightGrams) ?? null,
                            isActive: this.bool(row.isActive, true),
                            isDefault: false,
                        },
                        select: { id: true },
                    });

                    variantId = created.id;
                }

                if (row.variantRef) {
                    variantIdsByRef.set(row.variantRef, variantId);
                }

                if (this.bool(row.isDefault) === true) {
                    defaultVariantByProduct.set(productId, variantId);
                }
            }

            // مرحله سوم: تنظیم تنوع پیش‌فرض
            for (const [productId, variantId] of defaultVariantByProduct) {
                await tx.productVariant.updateMany({
                    where: { productId },
                    data: { isDefault: false },
                });

                await tx.productVariant.update({
                    where: { id: variantId },
                    data: { isDefault: true },
                });
            }

            // مرحله چهارم: ویژگی‌های محصول
            for (const row of data.productAttributes) {
                const productId =
                    (row.productRef
                        ? productIdsByRef.get(row.productRef)
                        : undefined) ||
                    row.productId;

                if (!productId) continue;

                const attributeId = await this.resolveAttributeId(
                    tx,
                    row,
                );

                if (!attributeId) continue;

                await tx.productAttributeValue.upsert({
                    where: {
                        productId_attributeId: {
                            productId,
                            attributeId,
                        },
                    },
                    create: {
                        productId,
                        attributeId,
                        value: row.value,
                    },
                    update: {
                        value: row.value,
                    },
                });
            }

            // مرحله پنجم: ویژگی‌های تنوع
            for (const row of data.variantAttributes) {
                const variantId =
                    (row.variantRef
                        ? variantIdsByRef.get(row.variantRef)
                        : undefined) ||
                    row.variantId;

                if (!variantId) continue;

                const attributeId = await this.resolveAttributeId(
                    tx,
                    row,
                );

                if (!attributeId) continue;

                await tx.variantAttributeValue.upsert({
                    where: {
                        variantId_attributeId: {
                            variantId,
                            attributeId,
                        },
                    },
                    create: {
                        variantId,
                        attributeId,
                        value: row.value,
                    },
                    update: {
                        value: row.value,
                    },
                });
            }

            return {
                success: true,
                productsProcessed: data.products.length,
                variantsProcessed: data.variants.length,
                productAttributesProcessed:
                    data.productAttributes.length,
                variantAttributesProcessed:
                    data.variantAttributes.length,
                message: 'اطلاعات Excel با موفقیت ثبت شد.',
            };
        });
    }
}