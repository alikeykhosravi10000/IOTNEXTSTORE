
"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
  type ChangeEvent,
} from "react";
import Link from "next/link";
import { useParams } from "next/navigation";

type Brand = {
  id: string;
  name: string;
};

type Category = {
  id: string;
  name: string;
  parentId: string | null;
  isActive?: boolean;
};

type ProductCategory = {
  category: Category;
};

type Variant = {
  id: string;
  sku: string;
  barcode?: string | null;
  name: string;
  price: string | number;
  compareAtPrice?: string | number | null;
  costPrice?: string | number | null;
  currencyCode?: string;
  weightGrams?: number | null;
  isActive: boolean;
  isDefault: boolean;
};

type VariantFormState = {
  sku: string;
  barcode: string;
  name: string;
  price: string;
  compareAtPrice: string;
  costPrice: string;
  currencyCode: string;
  weightGrams: string;
};

const emptyVariantForm: VariantFormState = {
  sku: "",
  barcode: "",
  name: "",
  price: "",
  compareAtPrice: "",
  costPrice: "",
  currencyCode: "IRT",
  weightGrams: "",
};

type ProductImage = {
  id: string;
  productId: string;
  url: string;
  alt?: string | null;
  variantId?: string | null;
  sortOrder: number;
};

type AttributeDefinition = {
  id: string;
  code: string;
  name: string;
  dataType: "TEXT" | "NUMBER" | "BOOLEAN" | "DATE";
  unit?: string | null;
  isFilterable: boolean;
  isActive: boolean;
  sortOrder: number;
};

type AttributeValue = {
  id?: string;
  attributeId: string;
  value: string;
  attribute?: AttributeDefinition;
};

type AttributeDefinitionForm = {
  code: string;
  name: string;
  dataType: AttributeDefinition["dataType"];
  unit: string;
  isFilterable: boolean;
  sortOrder: string;
};

const emptyAttributeDefinitionForm: AttributeDefinitionForm = {
  code: "",
  name: "",
  dataType: "TEXT",
  unit: "",
  isFilterable: false,
  sortOrder: "0",
};

type Product = {
  id: string;
  name: string;
  slug: string;
  brand: Brand | null;
  categories: ProductCategory[];
  variants: Variant[];
  shortDescription?: string | null;
  description?: string | null;
  isActive: boolean;
};

type OptionsResponse = {
  brands: Brand[];
  categories: Category[];
};

type FormState = {
  name: string;
  slug: string;
  brandId: string;
  categoryIds: string[];
  shortDescription: string;
  description: string;
  sku: string;
  barcode: string;
  variantName: string;
  price: string;
  compareAtPrice: string;
  costPrice: string;
  currencyCode: string;
  weightGrams: string;
  isActive: boolean;
  variantIsActive: boolean;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

function toText(value: unknown): string {
  return value === null || value === undefined ? "" : String(value);
}

function toNumberText(value: unknown): string {
  if (value === null || value === undefined || value === "") return "";
  return String(value);
}

function getErrorMessage(data: unknown, fallback: string): string {
  if (!isRecord(data)) return fallback;

  const message = data.message;

  if (typeof message === "string") return message;

  if (Array.isArray(message)) {
    return message
      .filter((item): item is string => typeof item === "string")
      .join("، ");
  }

  return fallback;
}

const initialForm: FormState = {
  name: "",
  slug: "",
  brandId: "",
  categoryIds: [],
  shortDescription: "",
  description: "",
  sku: "",
  barcode: "",
  variantName: "",
  price: "",
  compareAtPrice: "",
  costPrice: "",
  currencyCode: "IRT",
  weightGrams: "",
  isActive: true,
  variantIsActive: true,
};

const inputClass =
  "w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-sm text-slate-100 outline-none transition placeholder:text-slate-500 focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/10";

const labelClass = "mb-2 block text-sm font-medium text-slate-300";

const sectionClass =
  "space-y-5 rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-lg shadow-black/10 sm:p-6";

export default function EditProductPage() {
  const params = useParams<{ id: string }>();
  const productId = params.id;

  const [form, setForm] = useState<FormState>(initialForm);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [initialCategoryIds, setInitialCategoryIds] = useState<string[]>([]);
  const [product, setProduct] = useState<Product | null>(null);
  const [images, setImages] = useState<ProductImage[]>([]);
  const [uploadVariantId, setUploadVariantId] = useState("");
  const [uploadAlt, setUploadAlt] = useState("");
  const [uploadingImages, setUploadingImages] = useState(false);
  const [imageBusyId, setImageBusyId] = useState("");
  const [imageError, setImageError] = useState("");
  const [imageSuccess, setImageSuccess] = useState("");

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [changingStatus, setChangingStatus] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [variantForm, setVariantForm] = useState<VariantFormState>(emptyVariantForm);
  const [editingVariantId, setEditingVariantId] = useState("");
  const [savingVariant, setSavingVariant] = useState(false);
  const [variantBusyId, setVariantBusyId] = useState("");
  const [variantError, setVariantError] = useState("");
  const [variantSuccess, setVariantSuccess] = useState("");

  const [attributeDefinitions, setAttributeDefinitions] = useState<AttributeDefinition[]>([]);
  const [productAttributeValues, setProductAttributeValues] = useState<Record<string, string>>({});
  const [variantAttributeValues, setVariantAttributeValues] = useState<Record<string, Record<string, string>>>({});
  const [attributeDefinitionForm, setAttributeDefinitionForm] = useState<AttributeDefinitionForm>(emptyAttributeDefinitionForm);
  const [editingAttributeId, setEditingAttributeId] = useState("");
  const [loadingAttributes, setLoadingAttributes] = useState(true);
  const [savingAttributes, setSavingAttributes] = useState(false);
  const [savingAttributeDefinition, setSavingAttributeDefinition] = useState(false);
  const [attributeError, setAttributeError] = useState("");
  const [attributeSuccess, setAttributeSuccess] = useState("");

  const fetchAttributeData = useCallback(async (variants: Variant[]) => {
    try {
      const [definitionsResponse, productValuesResponse] = await Promise.all([
        fetch("/api/admin/products/attributes", {
          method: "GET",
          credentials: "same-origin",
          cache: "no-store",
        }),
        fetch(`/api/admin/products/${encodeURIComponent(productId)}/attributes`, {
          method: "GET",
          credentials: "same-origin",
          cache: "no-store",
        }),
      ]);

      const definitionsData: unknown = await definitionsResponse.json().catch(() => []);
      const productValuesData: unknown = await productValuesResponse.json().catch(() => []);

      if (!definitionsResponse.ok) {
        throw new Error(getErrorMessage(definitionsData, "دریافت تعریف ویژگی‌ها ناموفق بود."));
      }
      if (!productValuesResponse.ok) {
        throw new Error(getErrorMessage(productValuesData, "دریافت ویژگی‌های محصول ناموفق بود."));
      }

      const definitions = asArray<AttributeDefinition>(definitionsData);
      const productValues = asArray<AttributeValue>(productValuesData);
      const nextProductValues: Record<string, string> = {};

      for (const item of productValues) {
        if (item.attributeId) nextProductValues[item.attributeId] = toText(item.value);
      }

      const variantEntries = await Promise.all(
        variants.map(async (variant) => {
          const response = await fetch(
            `/api/admin/products/${encodeURIComponent(productId)}/variants/${encodeURIComponent(variant.id)}/attributes`,
            {
              method: "GET",
              credentials: "same-origin",
              cache: "no-store",
            },
          );
          const data: unknown = await response.json().catch(() => []);
          if (!response.ok) {
            throw new Error(getErrorMessage(data, `دریافت ویژگی‌های تنوع «${variant.name}» ناموفق بود.`));
          }
          const values: Record<string, string> = {};
          for (const item of asArray<AttributeValue>(data)) {
            if (item.attributeId) values[item.attributeId] = toText(item.value);
          }
          return [variant.id, values] as const;
        }),
      );

      return {
        definitions,
        productValues: nextProductValues,
        variantValues: Object.fromEntries(variantEntries) as Record<string, Record<string, string>>,
        error: "",
      };
    } catch (err) {
      return {
        definitions: [] as AttributeDefinition[],
        productValues: {} as Record<string, string>,
        variantValues: {} as Record<string, Record<string, string>>,
        error: err instanceof Error ? err.message : "خطا در دریافت ویژگی‌ها.",
      };
    }
  }, [productId]);

  const fetchData = useCallback(async () => {
    const [productResponse, optionsResponse, imagesResponse] = await Promise.all([
      fetch(`/api/admin/products/${encodeURIComponent(productId)}`, {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
      }),
      fetch("/api/admin/products/options", {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
      }),
      fetch(`/api/admin/products/${encodeURIComponent(productId)}/images`, {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
      }),
    ]);

    const productData: unknown = await productResponse.json().catch(() => ({}));
    const optionsData: unknown = await optionsResponse.json().catch(() => ({}));
    const imagesData: unknown = await imagesResponse.json().catch(() => []);

    if (!productResponse.ok) {
      throw new Error(getErrorMessage(productData, "دریافت اطلاعات محصول ناموفق بود."));
    }
    if (!optionsResponse.ok) {
      throw new Error(getErrorMessage(optionsData, "دریافت فهرست برندها و دسته‌بندی‌ها ناموفق بود."));
    }
    if (!imagesResponse.ok) {
      throw new Error(getErrorMessage(imagesData, "دریافت تصاویر محصول ناموفق بود."));
    }
    if (!isRecord(productData) || !isRecord(optionsData)) {
      throw new Error("ساختار اطلاعات دریافتی معتبر نیست.");
    }

    const loadedProduct = productData as unknown as Product;
    const options = optionsData as unknown as OptionsResponse;
    const loadedVariants = asArray<Variant>(loadedProduct.variants);
    const defaultVariant =
      loadedVariants.find((item) => item.isDefault) ?? loadedVariants[0];

    if (!defaultVariant) {
      throw new Error("برای این محصول تنوع پیش‌فرض پیدا نشد.");
    }

    const linkedCategories = asArray<ProductCategory>(loadedProduct.categories)
      .map((item) => item.category)
      .filter((item): item is Category => Boolean(item));
    const categoryIds = linkedCategories.map((item) => item.id);

    const nextForm: FormState = {
      name: toText(loadedProduct.name),
      slug: toText(loadedProduct.slug),
      brandId: loadedProduct.brand?.id ?? "",
      categoryIds,
      shortDescription: toText(loadedProduct.shortDescription),
      description: toText(loadedProduct.description),
      sku: toText(defaultVariant.sku),
      barcode: toText(defaultVariant.barcode),
      variantName: toText(defaultVariant.name),
      price: toNumberText(defaultVariant.price),
      compareAtPrice: toNumberText(defaultVariant.compareAtPrice),
      costPrice: toNumberText(defaultVariant.costPrice),
      currencyCode: toText(defaultVariant.currencyCode) || "IRT",
      weightGrams: toNumberText(defaultVariant.weightGrams),
      isActive: Boolean(loadedProduct.isActive),
      variantIsActive: Boolean(defaultVariant.isActive),
    };

    const attributeData = await fetchAttributeData(loadedVariants);

    return {
      product: loadedProduct,
      images: asArray<ProductImage>(imagesData),
      brands: asArray<Brand>(options.brands),
      categories: asArray<Category>(options.categories),
      categoryIds,
      form: nextForm,
      attributeData,
    };
  }, [productId, fetchAttributeData]);

  type LoadedProductData = Awaited<ReturnType<typeof fetchData>>;

  const applyLoadedData = useCallback((data: LoadedProductData) => {
    setProduct(data.product);
    setImages(data.images);
    setBrands(data.brands);
    setCategories(data.categories);
    setInitialCategoryIds(data.categoryIds);
    setForm(data.form);
    setLoadingAttributes(false);
    setAttributeError(data.attributeData.error);

    if (!data.attributeData.error) {
      setAttributeDefinitions(data.attributeData.definitions);
      setProductAttributeValues(data.attributeData.productValues);
      setVariantAttributeValues(data.attributeData.variantValues);
    }
  }, []);

  const loadData = useCallback(async () => {
    setLoadingAttributes(true);

    try {
      const data = await fetchData();
      applyLoadedData(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "خطا در دریافت اطلاعات محصول",
      );
    } finally {
      setLoading(false);
      setLoadingAttributes(false);
    }
  }, [fetchData, applyLoadedData]);

  useEffect(() => {
    let active = true;

    async function initialize() {
      try {
        const data = await fetchData();
        if (active) {
          applyLoadedData(data);
        }
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error ? err.message : "خطا در دریافت اطلاعات محصول",
          );
        }
      } finally {
        if (active) {
          setLoading(false);
          setLoadingAttributes(false);
        }
      }
    }

    void initialize();

    return () => {
      active = false;
    };
  }, [fetchData, applyLoadedData]);

  const allCategories = useMemo(() => {
    const result = [...categories];

    if (product) {
      for (const item of product.categories ?? []) {
        const category = item.category;

        if (
          category &&
          !result.some((existing) => existing.id === category.id)
        ) {
          result.push(category);
        }
      }
    }

    return result.sort((a, b) => a.name.localeCompare(b.name, "fa"));
  }, [categories, product]);

  function imageSource(url: string): string {
    if (/^https?:\/\//i.test(url)) return url;
    return `http://localhost:3001${url.startsWith("/") ? url : `/${url}`}`;
  }

  async function refreshImages() {
    const response = await fetch(
      `/api/admin/products/${encodeURIComponent(productId)}/images`,
      {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
      },
    );

    const data: unknown = await response.json().catch(() => []);

    if (!response.ok) {
      throw new Error(getErrorMessage(data, "دریافت تصاویر محصول ناموفق بود."));
    }

    setImages(asArray<ProductImage>(data));
  }

  async function uploadImages(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";

    if (files.length === 0 || uploadingImages) return;

    setImageError("");
    setImageSuccess("");

    const allowedTypes = ["image/jpeg", "image/png", "image/webp", "image/gif"];
    const invalidFile = files.find(
      (file) => !allowedTypes.includes(file.type) || file.size > 8 * 1024 * 1024,
    );

    if (invalidFile) {
      setImageError(
        "فرمت مجاز JPG، PNG، WebP و GIF است و حجم هر تصویر نباید بیشتر از ۸ مگابایت باشد.",
      );
      return;
    }

    setUploadingImages(true);
    let uploadedCount = 0;

    try {
      for (const file of files) {
        const formData = new FormData();
        formData.append("file", file);

        if (uploadVariantId) {
          formData.append("variantId", uploadVariantId);
        }

        if (uploadAlt.trim()) {
          formData.append("alt", uploadAlt.trim());
        }

        const response = await fetch(
          `/api/admin/products/${encodeURIComponent(productId)}/images/upload`,
          {
            method: "POST",
            credentials: "same-origin",
            body: formData,
          },
        );

        const data: unknown = await response.json().catch(() => ({}));

        if (!response.ok) {
          throw new Error(
            getErrorMessage(data, `آپلود تصویر «${file.name}» ناموفق بود.`),
          );
        }

        uploadedCount += 1;
      }

      await refreshImages();
      setUploadAlt("");
      setImageSuccess(`${uploadedCount} تصویر با موفقیت بارگذاری شد.`);
    } catch (err) {
      setImageError(
        err instanceof Error ? err.message : "خطا در بارگذاری تصاویر.",
      );

      if (uploadedCount > 0) {
        await refreshImages().catch(() => undefined);
        setImageSuccess(`${uploadedCount} تصویر از فایل‌های انتخابی بارگذاری شد.`);
      }
    } finally {
      setUploadingImages(false);
    }
  }

  async function deleteImage(image: ProductImage) {
    const confirmed = window.confirm("این تصویر از محصول حذف شود؟");
    if (!confirmed || imageBusyId) return;

    setImageError("");
    setImageSuccess("");
    setImageBusyId(image.id);

    try {
      const response = await fetch(
        `/api/admin/products/${encodeURIComponent(productId)}/images/${encodeURIComponent(image.id)}`,
        {
          method: "DELETE",
          credentials: "same-origin",
        },
      );

      const data: unknown = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(getErrorMessage(data, "حذف تصویر ناموفق بود."));
      }

      setImages((current) => current.filter((item) => item.id !== image.id));
      setImageSuccess("تصویر با موفقیت حذف شد.");
    } catch (err) {
      setImageError(err instanceof Error ? err.message : "خطا در حذف تصویر.");
    } finally {
      setImageBusyId("");
    }
  }

  async function reorderImage(imageIndex: number, direction: -1 | 1) {
    const targetIndex = imageIndex + direction;

    if (
      targetIndex < 0 ||
      targetIndex >= images.length ||
      imageBusyId
    ) {
      return;
    }

    const reordered = [...images];
    [reordered[imageIndex], reordered[targetIndex]] = [
      reordered[targetIndex],
      reordered[imageIndex],
    ];

    setImageError("");
    setImageSuccess("");
    setImageBusyId("reorder");

    try {
      const response = await fetch(
        `/api/admin/products/${encodeURIComponent(productId)}/images/reorder`,
        {
          method: "PATCH",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            imageIds: reordered.map((image) => image.id),
          }),
        },
      );

      const data: unknown = await response.json().catch(() => []);

      if (!response.ok) {
        throw new Error(getErrorMessage(data, "تغییر ترتیب تصاویر ناموفق بود."));
      }

      setImages(asArray<ProductImage>(data));
      setImageSuccess("ترتیب تصاویر ذخیره شد.");
    } catch (err) {
      setImageError(err instanceof Error ? err.message : "خطا در تغییر ترتیب تصاویر.");
    } finally {
      setImageBusyId("");
    }
  }

  async function updateImageDetails(
    image: ProductImage,
    changes: { alt?: string; variantId?: string | null },
  ) {
    setImageError("");
    setImageSuccess("");
    setImageBusyId(image.id);

    try {
      const response = await fetch(
        `/api/admin/products/${encodeURIComponent(productId)}/images/${encodeURIComponent(image.id)}`,
        {
          method: "PATCH",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(changes),
        },
      );

      const data: unknown = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(getErrorMessage(data, "ذخیره مشخصات تصویر ناموفق بود."));
      }

      const updated = data as ProductImage;
      setImages((current) =>
        current.map((item) => (item.id === image.id ? updated : item)),
      );
      setImageSuccess("مشخصات تصویر ذخیره شد.");
    } catch (err) {
      setImageError(err instanceof Error ? err.message : "خطا در ذخیره مشخصات تصویر.");
      await refreshImages().catch(() => undefined);
    } finally {
      setImageBusyId("");
    }
  }

  function updateField<K extends keyof FormState>(
    key: K,
    value: FormState[K],
  ) {
    setForm((current) => ({
      ...current,
      [key]: value,
    }));
  }

  function toggleCategory(categoryId: string) {
    setForm((current) => {
      const exists = current.categoryIds.includes(categoryId);

      return {
        ...current,
        categoryIds: exists
          ? current.categoryIds.filter((id) => id !== categoryId)
          : [...current.categoryIds, categoryId],
      };
    });
  }

  function optionalNumber(value: string): number | null {
    if (!value.trim()) return null;
    return Number(value);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setError("");
    setSuccess("");

    if (!form.name.trim()) {
      setError("نام محصول الزامی است.");
      return;
    }

    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(form.slug.trim())) {
      setError("اسلاگ باید انگلیسی و با حروف کوچک و خط تیره باشد.");
      return;
    }

    if (!form.sku.trim()) {
      setError("کد محصول (SKU) الزامی است.");
      return;
    }

    if (!form.variantName.trim()) {
      setError("نام تنوع محصول الزامی است.");
      return;
    }

    const price = Number(form.price);

    if (!form.price.trim() || !Number.isFinite(price) || price < 0) {
      setError("قیمت فروش معتبر وارد کن.");
      return;
    }

    const compareAtPrice = optionalNumber(form.compareAtPrice);
    const costPrice = optionalNumber(form.costPrice);
    const weightGrams = optionalNumber(form.weightGrams);

    if (
      (compareAtPrice !== null &&
        (!Number.isFinite(compareAtPrice) || compareAtPrice < 0)) ||
      (costPrice !== null &&
        (!Number.isFinite(costPrice) || costPrice < 0)) ||
      (weightGrams !== null &&
        (!Number.isInteger(weightGrams) || weightGrams < 0))
    ) {
      setError("قیمت قبل از تخفیف، قیمت خرید یا وزن معتبر نیست.");
      return;
    }

    if (
      !/^[A-Z]{3}$/.test(form.currencyCode)
    ) {
      setError("واحد پول معتبر نیست.");
      return;
    }

    const categoriesChanged =
      [...form.categoryIds].sort().join("|") !==
      [...initialCategoryIds].sort().join("|");

    const payload: Record<string, unknown> = {
      name: form.name.trim(),
      slug: form.slug.trim(),
      brandId: form.brandId || null,
      shortDescription: form.shortDescription.trim() || null,
      description: form.description.trim() || null,
      isActive: form.isActive,
      variant: {
        sku: form.sku.trim(),
        barcode: form.barcode.trim() || null,
        name: form.variantName.trim(),
        price,
        compareAtPrice,
        costPrice,
        currencyCode: form.currencyCode,
        weightGrams,
        isActive: form.variantIsActive,
      },
    };

    if (categoriesChanged) {
      payload.categoryIds = form.categoryIds;
    }

    setSaving(true);

    try {
      const response = await fetch(
        `/api/admin/products/${encodeURIComponent(productId)}`,
        {
          method: "PATCH",
          credentials: "same-origin",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
        },
      );

      const data: unknown = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(
          getErrorMessage(data, "ذخیره تغییرات محصول ناموفق بود."),
        );
      }

      await loadData();
      setSuccess("تغییرات محصول با موفقیت ذخیره شد.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "خطا در ذخیره تغییرات محصول",
      );
    } finally {
      setSaving(false);
    }
  }

  function setVariantField<K extends keyof VariantFormState>(
    key: K,
    value: VariantFormState[K],
  ) {
    setVariantForm((current) => ({ ...current, [key]: value }));
  }

  function startCreateVariant() {
    setEditingVariantId("");
    setVariantForm(emptyVariantForm);
    setVariantError("");
    setVariantSuccess("");
  }

  function startEditVariant(variant: Variant) {
    setEditingVariantId(variant.id);
    setVariantForm({
      sku: toText(variant.sku),
      barcode: toText(variant.barcode),
      name: toText(variant.name),
      price: toNumberText(variant.price),
      compareAtPrice: toNumberText(variant.compareAtPrice),
      costPrice: toNumberText(variant.costPrice),
      currencyCode: toText(variant.currencyCode) || "IRT",
      weightGrams: toNumberText(variant.weightGrams),
    });
    setVariantError("");
    setVariantSuccess("");
  }

  async function saveVariant(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savingVariant) return;

    setVariantError("");
    setVariantSuccess("");

    const price = Number(variantForm.price);
    const compareAtPrice = optionalNumber(variantForm.compareAtPrice);
    const costPrice = optionalNumber(variantForm.costPrice);
    const weightGrams = optionalNumber(variantForm.weightGrams);

    if (!variantForm.sku.trim() || !variantForm.name.trim()) {
      setVariantError("SKU و نام تنوع الزامی هستند.");
      return;
    }
    if (!variantForm.price.trim() || !Number.isFinite(price) || price < 0) {
      setVariantError("قیمت فروش معتبر وارد کن.");
      return;
    }
    if (
      (compareAtPrice !== null && (!Number.isFinite(compareAtPrice) || compareAtPrice < 0)) ||
      (costPrice !== null && (!Number.isFinite(costPrice) || costPrice < 0)) ||
      (weightGrams !== null && (!Number.isInteger(weightGrams) || weightGrams < 0))
    ) {
      setVariantError("قیمت‌ها یا وزن واردشده معتبر نیستند.");
      return;
    }
    if (!/^[A-Z]{3}$/.test(variantForm.currencyCode)) {
      setVariantError("واحد پول باید کد سه‌حرفی انگلیسی باشد.");
      return;
    }

    const payload = {
      sku: variantForm.sku.trim(),
      barcode: variantForm.barcode.trim() || null,
      name: variantForm.name.trim(),
      price,
      compareAtPrice,
      costPrice,
      currencyCode: variantForm.currencyCode,
      weightGrams,
    };

    setSavingVariant(true);
    try {
      const isEditing = Boolean(editingVariantId);
      const endpoint = isEditing
        ? `/api/admin/products/${encodeURIComponent(productId)}/variants/${encodeURIComponent(editingVariantId)}`
        : `/api/admin/products/${encodeURIComponent(productId)}/variants`;
      const response = await fetch(endpoint, {
        method: isEditing ? "PATCH" : "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data: unknown = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(getErrorMessage(data, isEditing ? "ویرایش تنوع ناموفق بود." : "افزودن تنوع ناموفق بود."));
      }

      await loadData();
      setEditingVariantId("");
      setVariantForm(emptyVariantForm);
      setVariantSuccess(isEditing ? "تنوع با موفقیت ویرایش شد." : "تنوع جدید با موفقیت اضافه شد.");
    } catch (err) {
      setVariantError(err instanceof Error ? err.message : "خطا در ذخیره تنوع.");
    } finally {
      setSavingVariant(false);
    }
  }

  async function toggleVariantStatus(variant: Variant) {
    if (variantBusyId) return;
    const nextStatus = !variant.isActive;
    const confirmed = window.confirm(
      nextStatus ? `تنوع «${variant.name}» فعال شود؟` : `تنوع «${variant.name}» غیرفعال شود؟`,
    );
    if (!confirmed) return;

    setVariantError("");
    setVariantSuccess("");
    setVariantBusyId(variant.id);
    try {
      const response = await fetch(
        `/api/admin/products/${encodeURIComponent(productId)}/variants/${encodeURIComponent(variant.id)}/status`,
        {
          method: "PATCH",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ isActive: nextStatus }),
        },
      );
      const data: unknown = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(getErrorMessage(data, "تغییر وضعیت تنوع ناموفق بود."));
      }
      await loadData();
      setVariantSuccess(nextStatus ? "تنوع فعال شد." : "تنوع غیرفعال شد.");
    } catch (err) {
      setVariantError(err instanceof Error ? err.message : "خطا در تغییر وضعیت تنوع.");
    } finally {
      setVariantBusyId("");
    }
  }

  function setProductAttributeValue(attributeId: string, value: string) {
    setProductAttributeValues((current) => ({ ...current, [attributeId]: value }));
  }

  function setVariantAttributeValue(variantId: string, attributeId: string, value: string) {
    setVariantAttributeValues((current) => ({
      ...current,
      [variantId]: { ...(current[variantId] ?? {}), [attributeId]: value },
    }));
  }

  function startEditAttributeDefinition(attribute: AttributeDefinition) {
    setEditingAttributeId(attribute.id);
    setAttributeDefinitionForm({
      code: attribute.code,
      name: attribute.name,
      dataType: attribute.dataType,
      unit: attribute.unit ?? "",
      isFilterable: Boolean(attribute.isFilterable),
      sortOrder: String(attribute.sortOrder ?? 0),
    });
    setAttributeError("");
    setAttributeSuccess("");
  }

  function resetAttributeDefinitionForm() {
    setEditingAttributeId("");
    setAttributeDefinitionForm(emptyAttributeDefinitionForm);
  }

  async function saveAttributeDefinition(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savingAttributeDefinition) return;

    setAttributeError("");
    setAttributeSuccess("");

    const sortOrder = Number(attributeDefinitionForm.sortOrder);
    if (!/^[a-zA-Z][a-zA-Z0-9_]*$/.test(attributeDefinitionForm.code.trim())) {
      setAttributeError("کد ویژگی باید با حرف انگلیسی شروع شود و فقط شامل حروف، اعداد و زیرخط باشد.");
      return;
    }
    if (!attributeDefinitionForm.name.trim()) {
      setAttributeError("نام ویژگی الزامی است.");
      return;
    }
    if (!Number.isInteger(sortOrder) || sortOrder < 0) {
      setAttributeError("ترتیب نمایش باید عدد صحیح و نامنفی باشد.");
      return;
    }

    const wasEditing = Boolean(editingAttributeId);
    const payload = {
      code: attributeDefinitionForm.code.trim(),
      name: attributeDefinitionForm.name.trim(),
      dataType: attributeDefinitionForm.dataType,
      unit: attributeDefinitionForm.unit.trim() || null,
      isFilterable: attributeDefinitionForm.isFilterable,
      sortOrder,
      ...(editingAttributeId ? {} : { isActive: true }),
    };

    setSavingAttributeDefinition(true);
    try {
      const response = await fetch(
        editingAttributeId
          ? `/api/admin/products/attributes/${encodeURIComponent(editingAttributeId)}`
          : "/api/admin/products/attributes",
        {
          method: editingAttributeId ? "PATCH" : "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      );
      const data: unknown = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(getErrorMessage(data, "ذخیره تعریف ویژگی ناموفق بود."));
      }

      const definitionsResponse = await fetch("/api/admin/products/attributes", {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
      });
      const definitionsData: unknown = await definitionsResponse.json().catch(() => []);
      if (!definitionsResponse.ok) {
        throw new Error(getErrorMessage(definitionsData, "بازیابی فهرست ویژگی‌ها ناموفق بود."));
      }
      setAttributeDefinitions(asArray<AttributeDefinition>(definitionsData));
      resetAttributeDefinitionForm();
      setAttributeSuccess(wasEditing ? "ویژگی با موفقیت ویرایش شد." : "ویژگی جدید ایجاد شد.");
    } catch (err) {
      setAttributeError(err instanceof Error ? err.message : "خطا در ذخیره تعریف ویژگی.");
    } finally {
      setSavingAttributeDefinition(false);
    }
  }

  async function toggleAttributeDefinitionStatus(attribute: AttributeDefinition) {
    if (savingAttributeDefinition) return;
    const nextStatus = !attribute.isActive;
    const confirmed = window.confirm(
      nextStatus ? `ویژگی «${attribute.name}» فعال شود؟` : `ویژگی «${attribute.name}» غیرفعال شود؟`,
    );
    if (!confirmed) return;

    setAttributeError("");
    setAttributeSuccess("");
    setSavingAttributeDefinition(true);
    try {
      const response = await fetch(
        `/api/admin/products/attributes/${encodeURIComponent(attribute.id)}`,
        {
          method: "PATCH",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ isActive: nextStatus }),
        },
      );
      const data: unknown = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(getErrorMessage(data, "تغییر وضعیت ویژگی ناموفق بود."));
      }
      setAttributeDefinitions((current) =>
        current.map((item) => item.id === attribute.id ? { ...item, isActive: nextStatus } : item),
      );
      setAttributeSuccess(nextStatus ? "ویژگی فعال شد." : "ویژگی غیرفعال شد.");
    } catch (err) {
      setAttributeError(err instanceof Error ? err.message : "خطا در تغییر وضعیت ویژگی.");
    } finally {
      setSavingAttributeDefinition(false);
    }
  }

  async function saveProductAttributes() {
    if (savingAttributes) return;
    setAttributeError("");
    setAttributeSuccess("");
    setSavingAttributes(true);
    try {
      const attributes = Object.entries(productAttributeValues)
        .filter(([, value]) => value.trim() !== "")
        .map(([attributeId, value]) => ({ attributeId, value }));
      const response = await fetch(
        `/api/admin/products/${encodeURIComponent(productId)}/attributes`,
        {
          method: "PUT",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ attributes }),
        },
      );
      const data: unknown = await response.json().catch(() => []);
      if (!response.ok) {
        throw new Error(getErrorMessage(data, "ذخیره ویژگی‌های محصول ناموفق بود."));
      }
      const nextValues: Record<string, string> = {};
      for (const item of asArray<AttributeValue>(data)) {
        if (item.attributeId) nextValues[item.attributeId] = toText(item.value);
      }
      setProductAttributeValues(nextValues);
      setAttributeSuccess("ویژگی‌های محصول ذخیره شد.");
    } catch (err) {
      setAttributeError(err instanceof Error ? err.message : "خطا در ذخیره ویژگی‌های محصول.");
    } finally {
      setSavingAttributes(false);
    }
  }

  async function saveVariantAttributes(variant: Variant) {
    if (savingAttributes) return;
    setAttributeError("");
    setAttributeSuccess("");
    setSavingAttributes(true);
    try {
      const values = variantAttributeValues[variant.id] ?? {};
      const attributes = Object.entries(values)
        .filter(([, value]) => value.trim() !== "")
        .map(([attributeId, value]) => ({ attributeId, value }));
      const response = await fetch(
        `/api/admin/products/${encodeURIComponent(productId)}/variants/${encodeURIComponent(variant.id)}/attributes`,
        {
          method: "PUT",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ attributes }),
        },
      );
      const data: unknown = await response.json().catch(() => []);
      if (!response.ok) {
        throw new Error(getErrorMessage(data, `ذخیره ویژگی‌های تنوع «${variant.name}» ناموفق بود.`));
      }
      const nextValues: Record<string, string> = {};
      for (const item of asArray<AttributeValue>(data)) {
        if (item.attributeId) nextValues[item.attributeId] = toText(item.value);
      }
      setVariantAttributeValues((current) => ({ ...current, [variant.id]: nextValues }));
      setAttributeSuccess(`ویژگی‌های تنوع «${variant.name}» ذخیره شد.`);
    } catch (err) {
      setAttributeError(err instanceof Error ? err.message : "خطا در ذخیره ویژگی‌های تنوع.");
    } finally {
      setSavingAttributes(false);
    }
  }

  function renderAttributeInput(
    attribute: AttributeDefinition,
    value: string,
    onChange: (value: string) => void,
  ) {
    if (attribute.dataType === "BOOLEAN") {
      return (
        <select value={value} onChange={(event) => onChange(event.target.value)} className={inputClass}>
          <option value="" className="bg-slate-900">انتخاب نشده</option>
          <option value="true" className="bg-slate-900">بله</option>
          <option value="false" className="bg-slate-900">خیر</option>
        </select>
      );
    }
    if (attribute.dataType === "NUMBER") {
      return (
        <input
          type="number"
          step="any"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className={inputClass}
          placeholder={attribute.unit ? `مقدار (${attribute.unit})` : "مقدار عددی"}
        />
      );
    }
    if (attribute.dataType === "DATE") {
      return (
        <input type="date" value={value} onChange={(event) => onChange(event.target.value)} className={inputClass} />
      );
    }
    return (
      <input
        type="text"
        maxLength={1000}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={inputClass}
        placeholder="مقدار ویژگی"
      />
    );
  }

  async function toggleProductStatus() {
    if (!product || changingStatus) return;

    const confirmed = window.confirm(
      form.isActive
        ? "آیا محصول غیرفعال شود؟"
        : "آیا محصول فعال و منتشر شود؟",
    );

    if (!confirmed) return;

    setError("");
    setSuccess("");
    setChangingStatus(true);

    try {
      const response = await fetch(
        `/api/admin/products/${encodeURIComponent(productId)}/status`,
        {
          method: "PATCH",
          credentials: "same-origin",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            isActive: !form.isActive,
          }),
        },
      );

      const data: unknown = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(
          getErrorMessage(data, "تغییر وضعیت محصول ناموفق بود."),
        );
      }

      await loadData();
      setSuccess("وضعیت انتشار محصول با موفقیت تغییر کرد.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "خطا در تغییر وضعیت محصول",
      );
    } finally {
      setChangingStatus(false);
    }
  }

  if (loading) {
    return (
      <main
        dir="rtl"
        className="min-h-screen bg-slate-950 p-4 text-slate-100 sm:p-6"
      >
        <div className="mx-auto max-w-7xl">
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-8 text-center">
            <div className="mx-auto mb-4 h-9 w-9 animate-spin rounded-full border-2 border-slate-700 border-t-cyan-400" />
            <p className="text-sm text-slate-300">
              در حال دریافت اطلاعات محصول...
            </p>
          </div>
        </div>
      </main>
    );
  }

  if (!product) {
    return (
      <main
        dir="rtl"
        className="min-h-screen bg-slate-950 p-4 text-slate-100 sm:p-6"
      >
        <div className="mx-auto max-w-7xl space-y-5">
          <div className="rounded-2xl border border-red-500/30 bg-red-500/10 p-5 text-red-300">
            {error || "محصول پیدا نشد."}
          </div>

          <Link
            href="/admin/products"
            className="inline-flex rounded-xl border border-slate-700 px-5 py-3 text-sm text-slate-200 transition hover:bg-slate-800"
          >
            بازگشت به فهرست محصولات
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main
      dir="rtl"
      className="min-h-screen bg-slate-950 p-4 text-slate-100 sm:p-6"
    >
      <div className="mx-auto max-w-7xl space-y-6">
        <header className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-lg shadow-black/10 sm:flex-row sm:items-center sm:p-6">
          <div>
            <div className="mb-2 flex items-center gap-2 text-xs text-slate-400">
              <Link
                href="/admin"
                className="transition hover:text-cyan-400"
              >
                داشبورد
              </Link>
              <span>/</span>
              <Link
                href="/admin/products"
                className="transition hover:text-cyan-400"
              >
                محصولات
              </Link>
              <span>/</span>
              <span className="text-slate-300">ویرایش محصول</span>
            </div>

            <h1 className="text-2xl font-bold text-white sm:text-3xl">
              ویرایش محصول
            </h1>

            <p className="mt-2 text-sm text-slate-400">
              مدیریت اطلاعات، دسته‌بندی، کد، قیمت و وضعیت انتشار محصول
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Link
              href="/admin/products"
              className="rounded-xl border border-slate-700 px-4 py-2.5 text-sm text-slate-200 transition hover:border-slate-500 hover:bg-slate-800"
            >
              بازگشت به محصولات
            </Link>

            <button
              type="button"
              onClick={toggleProductStatus}
              disabled={changingStatus}
              className={`rounded-xl px-4 py-2.5 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${
                form.isActive
                  ? "bg-red-500/15 text-red-300 hover:bg-red-500/25"
                  : "bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
              }`}
            >
              {changingStatus
                ? "در حال تغییر..."
                : form.isActive
                  ? "غیرفعال‌کردن محصول"
                  : "فعال‌کردن محصول"}
            </button>
          </div>
        </header>

        <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-lg shadow-black/10">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div className="min-w-0">
              <h2 className="truncate text-lg font-bold text-white">
                {product.name}
              </h2>
              <p className="mt-2 break-all text-xs text-slate-500">
                شناسه محصول: {product.id}
              </p>
              <p className="mt-1 text-xs text-slate-400">
                کد فعلی: <span dir="ltr">{form.sku}</span>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`rounded-full px-3 py-1.5 text-xs font-medium ${
                  form.isActive
                    ? "bg-emerald-500/15 text-emerald-300"
                    : "bg-slate-700 text-slate-300"
                }`}
              >
                {form.isActive ? "محصول فعال و منتشرشده" : "محصول غیرفعال"}
              </span>

              <span
                className={`rounded-full px-3 py-1.5 text-xs font-medium ${
                  form.variantIsActive
                    ? "bg-cyan-500/15 text-cyan-300"
                    : "bg-slate-700 text-slate-300"
                }`}
              >
                {form.variantIsActive ? "تنوع فعال" : "تنوع غیرفعال"}
              </span>
            </div>
          </div>
        </section>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-3 rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300"
          >
            <span className="text-lg">!</span>
            <p>{error}</p>
          </div>
        )}

        {success && (
          <div
            role="status"
            className="flex items-start gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-300"
          >
            <span className="text-lg">✓</span>
            <p>{success}</p>
          </div>
        )}

        <section className={sectionClass}>
          <div className="border-b border-slate-800 pb-4">
            <h2 className="text-lg font-bold text-white">مدیریت تصاویر محصول</h2>
            <p className="mt-1 text-sm text-slate-400">
              بارگذاری چند تصویر، تعیین تنوع مرتبط، ویرایش متن جایگزین، حذف و مرتب‌سازی تصاویر
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <label>
              <span className={labelClass}>اتصال تصاویر جدید به تنوع</span>
              <select
                value={uploadVariantId}
                onChange={(event) => setUploadVariantId(event.target.value)}
                className={inputClass}
              >
                <option value="" className="bg-slate-900">تصویر عمومی محصول</option>
                {product.variants.map((variant) => (
                  <option key={variant.id} value={variant.id} className="bg-slate-900">
                    {variant.name} — {variant.sku}
                  </option>
                ))}
              </select>
            </label>

            <label>
              <span className={labelClass}>متن جایگزین تصاویر جدید (Alt)</span>
              <input
                value={uploadAlt}
                onChange={(event) => setUploadAlt(event.target.value)}
                maxLength={500}
                className={inputClass}
                placeholder="توضیح کوتاه تصویر"
              />
            </label>
          </div>

          <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-700 bg-slate-950 px-5 py-8 text-center transition hover:border-cyan-500/60 hover:bg-slate-950/70">
            <span className="mb-2 text-3xl text-cyan-400">＋</span>
            <span className="text-sm font-semibold text-slate-100">
              {uploadingImages ? "در حال بارگذاری تصاویر..." : "انتخاب و بارگذاری تصاویر"}
            </span>
            <span className="mt-2 text-xs text-slate-500">
              JPG، PNG، WebP یا GIF — حداکثر ۸ مگابایت برای هر تصویر
            </span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              multiple
              disabled={uploadingImages}
              onChange={uploadImages}
              className="sr-only"
            />
          </label>

          {imageError && (
            <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">
              {imageError}
            </p>
          )}

          {imageSuccess && (
            <p role="status" className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-300">
              {imageSuccess}
            </p>
          )}

          {images.length === 0 ? (
            <div className="rounded-xl border border-slate-800 bg-slate-950 p-6 text-center text-sm text-slate-400">
              هنوز تصویری برای این محصول ثبت نشده است.
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {images.map((image, index) => (
                <article key={image.id} className="overflow-hidden rounded-2xl border border-slate-700 bg-slate-950">
                  <div className="relative flex aspect-square items-center justify-center bg-slate-900">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={imageSource(image.url)}
                      alt={image.alt || product.name}
                      className="h-full w-full object-contain"
                    />
                    <span className="absolute right-3 top-3 rounded-full bg-slate-950/90 px-3 py-1 text-xs text-slate-200">
                      تصویر {index + 1}
                    </span>
                  </div>

                  <div className="space-y-3 p-4">
                    <label className="block">
                      <span className="mb-1 block text-xs text-slate-400">متن جایگزین</span>
                      <input
                        key={`${image.id}-${image.alt ?? ""}`}
                        defaultValue={image.alt ?? ""}
                        maxLength={500}
                        className={inputClass}
                        placeholder="توضیح تصویر"
                        onBlur={(event) => {
                          const value = event.target.value.trim();
                          if (value !== (image.alt ?? "")) {
                            void updateImageDetails(image, { alt: value });
                          }
                        }}
                      />
                    </label>

                    <label className="block">
                      <span className="mb-1 block text-xs text-slate-400">تنوع مرتبط</span>
                      <select
                        value={image.variantId ?? ""}
                        disabled={imageBusyId === image.id}
                        onChange={(event) => {
                          void updateImageDetails(image, {
                            variantId: event.target.value || null,
                          });
                        }}
                        className={inputClass}
                      >
                        <option value="" className="bg-slate-900">تصویر عمومی محصول</option>
                        {product.variants.map((variant) => (
                          <option key={variant.id} value={variant.id} className="bg-slate-900">
                            {variant.name} — {variant.sku}
                          </option>
                        ))}
                      </select>
                    </label>

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => void reorderImage(index, -1)}
                        disabled={index === 0 || Boolean(imageBusyId)}
                        className="flex-1 rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-200 transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        ↑ جابه‌جایی به بالا
                      </button>
                      <button
                        type="button"
                        onClick={() => void reorderImage(index, 1)}
                        disabled={index === images.length - 1 || Boolean(imageBusyId)}
                        className="flex-1 rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-200 transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        ↓ جابه‌جایی به پایین
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => void deleteImage(image)}
                      disabled={Boolean(imageBusyId)}
                      className="w-full rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs font-medium text-red-300 transition hover:bg-red-500/20 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {imageBusyId === image.id ? "در حال انجام..." : "حذف تصویر"}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        <section className={sectionClass}>
          <div className="flex flex-col justify-between gap-3 border-b border-slate-800 pb-4 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-lg font-bold text-white">مدیریت همه تنوع‌های محصول</h2>
              <p className="mt-1 text-sm text-slate-400">
                هر تنوع SKU، بارکد، قیمت و وضعیت مستقل دارد. حذف دائمی در نظر گرفته نشده است.
              </p>
            </div>
            <button
              type="button"
              onClick={startCreateVariant}
              className="rounded-xl bg-cyan-500 px-4 py-2.5 text-sm font-bold text-slate-950 transition hover:bg-cyan-400"
            >
              افزودن تنوع جدید
            </button>
          </div>

          {variantError && (
            <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">
              {variantError}
            </p>
          )}
          {variantSuccess && (
            <p role="status" className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-300">
              {variantSuccess}
            </p>
          )}

          <div className="grid gap-3 md:grid-cols-2">
            {product.variants.map((variant) => (
              <article key={variant.id} className="rounded-xl border border-slate-700 bg-slate-950 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="font-semibold text-white">{variant.name}</h3>
                    <p className="mt-1 break-all text-xs text-slate-400" dir="ltr">SKU: {variant.sku}</p>
                    <p className="mt-2 text-sm text-slate-300">
                      قیمت: {Number(variant.price).toLocaleString("fa-IR")} {variant.currencyCode || "IRT"}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {variant.isDefault && (
                      <span className="rounded-full bg-cyan-500/15 px-3 py-1 text-xs text-cyan-300">پیش‌فرض</span>
                    )}
                    <span className={`rounded-full px-3 py-1 text-xs ${variant.isActive ? "bg-emerald-500/15 text-emerald-300" : "bg-slate-700 text-slate-300"}`}>
                      {variant.isActive ? "فعال" : "غیرفعال"}
                    </span>
                  </div>
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => startEditVariant(variant)}
                    className="rounded-lg border border-cyan-500/30 px-3 py-2 text-xs text-cyan-300 transition hover:bg-cyan-500/10"
                  >
                    ویرایش تنوع
                  </button>
                  <button
                    type="button"
                    onClick={() => void toggleVariantStatus(variant)}
                    disabled={Boolean(variantBusyId)}
                    className="rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-200 transition hover:bg-slate-800 disabled:opacity-40"
                  >
                    {variantBusyId === variant.id ? "در حال تغییر..." : variant.isActive ? "غیرفعال‌کردن" : "فعال‌کردن"}
                  </button>
                </div>
              </article>
            ))}
          </div>

          <form onSubmit={saveVariant} className="space-y-4 rounded-2xl border border-slate-700 bg-slate-950 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-bold text-white">
                {editingVariantId ? "ویرایش تنوع انتخاب‌شده" : "افزودن تنوع جدید"}
              </h3>
              {editingVariantId && (
                <button type="button" onClick={startCreateVariant} className="text-xs text-slate-400 hover:text-white">
                  لغو ویرایش
                </button>
              )}
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <label>
                <span className={labelClass}>SKU *</span>
                <input required maxLength={100} dir="ltr" value={variantForm.sku} onChange={(e) => setVariantField("sku", e.target.value)} className={`${inputClass} text-left`} />
              </label>
              <label>
                <span className={labelClass}>نام تنوع *</span>
                <input required maxLength={200} value={variantForm.name} onChange={(e) => setVariantField("name", e.target.value)} className={inputClass} />
              </label>
              <label>
                <span className={labelClass}>بارکد</span>
                <input maxLength={100} dir="ltr" value={variantForm.barcode} onChange={(e) => setVariantField("barcode", e.target.value)} className={`${inputClass} text-left`} />
              </label>
              <label>
                <span className={labelClass}>قیمت فروش *</span>
                <input required type="number" min="0" step="0.0001" value={variantForm.price} onChange={(e) => setVariantField("price", e.target.value)} className={inputClass} />
              </label>
              <label>
                <span className={labelClass}>قیمت قبل از تخفیف</span>
                <input type="number" min="0" step="0.0001" value={variantForm.compareAtPrice} onChange={(e) => setVariantField("compareAtPrice", e.target.value)} className={inputClass} />
              </label>
              <label>
                <span className={labelClass}>قیمت خرید</span>
                <input type="number" min="0" step="0.0001" value={variantForm.costPrice} onChange={(e) => setVariantField("costPrice", e.target.value)} className={inputClass} />
              </label>
              <label>
                <span className={labelClass}>واحد پول</span>
                <select value={variantForm.currencyCode} onChange={(e) => setVariantField("currencyCode", e.target.value)} className={inputClass}>
                  <option value="IRT" className="bg-slate-900">تومان (IRT)</option>
                  <option value="IRR" className="bg-slate-900">ریال (IRR)</option>
                  <option value="USD" className="bg-slate-900">دلار (USD)</option>
                  <option value="EUR" className="bg-slate-900">یورو (EUR)</option>
                </select>
              </label>
              <label>
                <span className={labelClass}>وزن به گرم</span>
                <input type="number" min="0" step="1" value={variantForm.weightGrams} onChange={(e) => setVariantField("weightGrams", e.target.value)} className={inputClass} />
              </label>
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <button type="submit" disabled={savingVariant} className="rounded-xl bg-cyan-500 px-5 py-3 text-sm font-bold text-slate-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-50">
                {savingVariant ? "در حال ذخیره..." : editingVariantId ? "ذخیره ویرایش تنوع" : "ثبت تنوع جدید"}
              </button>
            </div>
          </form>
        </section>

        <section className={sectionClass}>
          <div className="border-b border-slate-800 pb-4">
            <h2 className="text-lg font-bold text-white">تعریف ویژگی‌های محصولات</h2>
            <p className="mt-1 text-sm text-slate-400">
              ویژگی‌های عمومی مانند رنگ، جنس، ظرفیت و ابعاد را تعریف کن و در صورت نیاز برای فیلتر محصولات فعال کن.
            </p>
          </div>

          {attributeError && (
            <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">{attributeError}</p>
          )}
          {attributeSuccess && (
            <p role="status" className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-300">{attributeSuccess}</p>
          )}

          <form onSubmit={saveAttributeDefinition} className="space-y-4 rounded-xl border border-slate-700 bg-slate-950 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-semibold text-white">{editingAttributeId ? "ویرایش تعریف ویژگی" : "ایجاد ویژگی جدید"}</h3>
              {editingAttributeId && (
                <button type="button" onClick={resetAttributeDefinitionForm} className="text-xs text-slate-400 hover:text-white">لغو ویرایش</button>
              )}
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <label>
                <span className={labelClass}>کد انگلیسی *</span>
                <input required maxLength={100} dir="ltr" value={attributeDefinitionForm.code} onChange={(event) => setAttributeDefinitionForm((current) => ({ ...current, code: event.target.value }))} className={`${inputClass} text-left`} placeholder="color" />
              </label>
              <label>
                <span className={labelClass}>عنوان ویژگی *</span>
                <input required maxLength={150} value={attributeDefinitionForm.name} onChange={(event) => setAttributeDefinitionForm((current) => ({ ...current, name: event.target.value }))} className={inputClass} placeholder="رنگ" />
              </label>
              <label>
                <span className={labelClass}>نوع داده</span>
                <select value={attributeDefinitionForm.dataType} onChange={(event) => setAttributeDefinitionForm((current) => ({ ...current, dataType: event.target.value as AttributeDefinition["dataType"] }))} className={inputClass}>
                  <option value="TEXT" className="bg-slate-900">متن</option>
                  <option value="NUMBER" className="bg-slate-900">عدد</option>
                  <option value="BOOLEAN" className="bg-slate-900">بله / خیر</option>
                  <option value="DATE" className="bg-slate-900">تاریخ</option>
                </select>
              </label>
              <label>
                <span className={labelClass}>واحد (اختیاری)</span>
                <input maxLength={50} value={attributeDefinitionForm.unit} onChange={(event) => setAttributeDefinitionForm((current) => ({ ...current, unit: event.target.value }))} className={inputClass} placeholder="مثلاً سانتی‌متر" />
              </label>
              <label>
                <span className={labelClass}>ترتیب نمایش</span>
                <input type="number" min="0" step="1" value={attributeDefinitionForm.sortOrder} onChange={(event) => setAttributeDefinitionForm((current) => ({ ...current, sortOrder: event.target.value }))} className={inputClass} />
              </label>
              <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-slate-700 bg-slate-900 p-4">
                <input type="checkbox" checked={attributeDefinitionForm.isFilterable} onChange={(event) => setAttributeDefinitionForm((current) => ({ ...current, isFilterable: event.target.checked }))} className="h-4 w-4 accent-cyan-400" />
                <span className="text-sm text-slate-200">قابل استفاده در فیلتر محصولات</span>
              </label>
            </div>
            <div className="flex justify-end">
              <button type="submit" disabled={savingAttributeDefinition} className="rounded-xl bg-cyan-500 px-5 py-3 text-sm font-bold text-slate-950 disabled:opacity-50">
                {savingAttributeDefinition ? "در حال ذخیره..." : editingAttributeId ? "ذخیره ویرایش ویژگی" : "ایجاد ویژگی"}
              </button>
            </div>
          </form>

          {attributeDefinitions.length === 0 ? (
            <p className="rounded-xl border border-slate-800 bg-slate-950 p-5 text-center text-sm text-slate-400">
              هنوز ویژگی‌ای تعریف نشده است.
            </p>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {attributeDefinitions.map((attribute) => (
                <article key={attribute.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-700 bg-slate-950 p-4">
                  <div className="min-w-0">
                    <h3 className="font-semibold text-white">{attribute.name}</h3>
                    <p className="mt-1 text-xs text-slate-400" dir="ltr">{attribute.code} · {attribute.dataType}{attribute.unit ? ` · ${attribute.unit}` : ""}</p>
                    <div className="mt-2 flex flex-wrap gap-2 text-xs">
                      <span className={attribute.isActive ? "text-emerald-300" : "text-slate-500"}>{attribute.isActive ? "فعال" : "غیرفعال"}</span>
                      {attribute.isFilterable && <span className="text-cyan-300">قابل فیلتر</span>}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => startEditAttributeDefinition(attribute)} className="rounded-lg border border-cyan-500/30 px-3 py-2 text-xs text-cyan-300">ویرایش</button>
                    <button type="button" disabled={savingAttributeDefinition} onClick={() => void toggleAttributeDefinitionStatus(attribute)} className="rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-200 disabled:opacity-40">{attribute.isActive ? "غیرفعال‌کردن" : "فعال‌کردن"}</button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        <section className={sectionClass}>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
            <div>
              <h2 className="text-lg font-bold text-white">ویژگی‌های اختصاصی محصول</h2>
              <p className="mt-1 text-sm text-slate-400">این مقادیر برای کل محصول هستند و با ویژگی‌های اختصاصی هر تنوع تفاوت دارند.</p>
            </div>
            <button type="button" onClick={() => void saveProductAttributes()} disabled={savingAttributes || loadingAttributes} className="rounded-xl bg-cyan-500 px-5 py-3 text-sm font-bold text-slate-950 disabled:opacity-50">
              {savingAttributes ? "در حال ذخیره..." : "ذخیره ویژگی‌های محصول"}
            </button>
          </div>
          {loadingAttributes ? (
            <p className="text-sm text-slate-400">در حال دریافت ویژگی‌ها...</p>
          ) : attributeDefinitions.filter((item) => item.isActive).length === 0 ? (
            <p className="rounded-xl border border-slate-800 bg-slate-950 p-5 text-center text-sm text-slate-400">برای ثبت ویژگی، ابتدا یک تعریف فعال ایجاد کن.</p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {attributeDefinitions.filter((item) => item.isActive).map((attribute) => (
                <label key={attribute.id}>
                  <span className={labelClass}>{attribute.name}{attribute.unit ? ` (${attribute.unit})` : ""}</span>
                  {renderAttributeInput(attribute, productAttributeValues[attribute.id] ?? "", (value) => setProductAttributeValue(attribute.id, value))}
                </label>
              ))}
            </div>
          )}
        </section>

        <section className={sectionClass}>
          <div className="border-b border-slate-800 pb-4">
            <h2 className="text-lg font-bold text-white">ویژگی‌های اختصاصی تنوع‌ها</h2>
            <p className="mt-1 text-sm text-slate-400">برای هر تنوع می‌توان مقادیر متفاوتی مانند رنگ یا سایز ثبت کرد.</p>
          </div>
          {loadingAttributes ? (
            <p className="text-sm text-slate-400">در حال دریافت ویژگی‌های تنوع‌ها...</p>
          ) : attributeDefinitions.filter((item) => item.isActive).length === 0 ? (
            <p className="text-sm text-slate-400">ابتدا ویژگی‌های موردنیاز را در بخش بالا تعریف و فعال کن.</p>
          ) : (
            <div className="space-y-4">
              {product.variants.map((variant) => (
                <article key={variant.id} className="space-y-4 rounded-xl border border-slate-700 bg-slate-950 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="font-semibold text-white">{variant.name}</h3>
                      <p className="mt-1 text-xs text-slate-400" dir="ltr">SKU: {variant.sku}</p>
                    </div>
                    <button type="button" onClick={() => void saveVariantAttributes(variant)} disabled={savingAttributes} className="rounded-lg border border-cyan-500/40 px-4 py-2 text-xs font-semibold text-cyan-300 disabled:opacity-50">
                      {savingAttributes ? "در حال ذخیره..." : "ذخیره ویژگی‌های این تنوع"}
                    </button>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {attributeDefinitions.filter((item) => item.isActive).map((attribute) => (
                      <label key={attribute.id}>
                        <span className={labelClass}>{attribute.name}{attribute.unit ? ` (${attribute.unit})` : ""}</span>
                        {renderAttributeInput(attribute, variantAttributeValues[variant.id]?.[attribute.id] ?? "", (value) => setVariantAttributeValue(variant.id, attribute.id, value))}
                      </label>
                    ))}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        <form onSubmit={handleSubmit} className="space-y-6">
          <section className={sectionClass}>
            <div className="border-b border-slate-800 pb-4">
              <h2 className="text-lg font-bold text-white">
                اطلاعات اصلی محصول
              </h2>
              <p className="mt-1 text-sm text-slate-400">
                نام، نشانی اینترنتی، برند و توضیحات محصول
              </p>
            </div>

            <div className="grid gap-5 md:grid-cols-2">
              <label>
                <span className={labelClass}>نام محصول *</span>
                <input
                  required
                  maxLength={250}
                  value={form.name}
                  onChange={(e) => updateField("name", e.target.value)}
                  className={inputClass}
                  placeholder="نام محصول را وارد کن"
                />
              </label>

              <label>
                <span className={labelClass}>اسلاگ انگلیسی *</span>
                <input
                  required
                  maxLength={280}
                  dir="ltr"
                  value={form.slug}
                  onChange={(e) => updateField("slug", e.target.value)}
                  className={`${inputClass} text-left`}
                  placeholder="product-name"
                />
              </label>

              <label>
                <span className={labelClass}>برند</span>
                <select
                  value={form.brandId}
                  onChange={(e) => updateField("brandId", e.target.value)}
                  className={inputClass}
                >
                  <option value="" className="bg-slate-900">
                    بدون برند
                  </option>

                  {brands.map((brand) => (
                    <option
                      key={brand.id}
                      value={brand.id}
                      className="bg-slate-900"
                    >
                      {brand.name}
                    </option>
                  ))}

                  {product.brand &&
                    !brands.some((item) => item.id === product.brand?.id) && (
                      <option
                        value={product.brand.id}
                        className="bg-slate-900"
                      >
                        {product.brand.name} (برند فعلی)
                      </option>
                    )}
                </select>
              </label>

              <label>
                <span className={labelClass}>توضیح کوتاه</span>
                <input
                  maxLength={500}
                  value={form.shortDescription}
                  onChange={(e) =>
                    updateField("shortDescription", e.target.value)
                  }
                  className={inputClass}
                  placeholder="توضیح کوتاه محصول"
                />
              </label>
            </div>

            <label className="block">
              <span className={labelClass}>توضیحات کامل</span>
              <textarea
                rows={6}
                value={form.description}
                onChange={(e) => updateField("description", e.target.value)}
                className={inputClass}
                placeholder="توضیحات کامل محصول را وارد کن..."
              />
            </label>
          </section>

          <section className={sectionClass}>
            <div className="border-b border-slate-800 pb-4">
              <h2 className="text-lg font-bold text-white">دسته‌بندی‌ها</h2>
              <p className="mt-1 text-sm text-slate-400">
                می‌توانی چند دسته‌بندی برای محصول انتخاب کنی.
              </p>
            </div>

            {allCategories.length === 0 ? (
              <p className="rounded-xl border border-slate-800 bg-slate-950 p-4 text-sm text-slate-400">
                دسته‌بندی فعالی ثبت نشده است.
              </p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {allCategories.map((category) => (
                  <label
                    key={category.id}
                    className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3 transition ${
                      form.categoryIds.includes(category.id)
                        ? "border-cyan-500/50 bg-cyan-500/10"
                        : "border-slate-700 bg-slate-950 hover:border-slate-500"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={form.categoryIds.includes(category.id)}
                      onChange={() => toggleCategory(category.id)}
                      className="h-4 w-4 accent-cyan-400"
                    />

                    <span className="flex-1 text-sm text-slate-200">
                      {category.name}
                    </span>

                    {category.isActive === false && (
                      <span className="text-xs text-orange-300">
                        غیرفعال
                      </span>
                    )}
                  </label>
                ))}
              </div>
            )}

            <p className="text-xs text-slate-500">
              تعداد دسته‌بندی انتخاب‌شده: {form.categoryIds.length}
            </p>
          </section>

          <section className={sectionClass}>
            <div className="border-b border-slate-800 pb-4">
              <h2 className="text-lg font-bold text-white">
                کد و تنوع پیش‌فرض
              </h2>
              <p className="mt-1 text-sm text-slate-400">
                کد محصول را دستی وارد کن. این بخش تنوع پیش‌فرض را ویرایش می‌کند.
              </p>
            </div>

            <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
              <label>
                <span className={labelClass}>کد محصول / SKU *</span>
                <input
                  required
                  maxLength={100}
                  dir="ltr"
                  value={form.sku}
                  onChange={(e) => updateField("sku", e.target.value)}
                  className={`${inputClass} text-left`}
                  placeholder="مثلاً IOT-1001"
                />
              </label>

              <label>
                <span className={labelClass}>بارکد</span>
                <input
                  maxLength={100}
                  dir="ltr"
                  value={form.barcode}
                  onChange={(e) => updateField("barcode", e.target.value)}
                  className={`${inputClass} text-left`}
                  placeholder="Barcode"
                />
              </label>

              <label>
                <span className={labelClass}>نام تنوع *</span>
                <input
                  required
                  maxLength={200}
                  value={form.variantName}
                  onChange={(e) => updateField("variantName", e.target.value)}
                  className={inputClass}
                  placeholder="مثلاً نسخه اصلی"
                />
              </label>
            </div>
          </section>

          <section className={sectionClass}>
            <div className="border-b border-slate-800 pb-4">
              <h2 className="text-lg font-bold text-white">قیمت‌گذاری</h2>
              <p className="mt-1 text-sm text-slate-400">
                قیمت فروش، قیمت قبل از تخفیف و قیمت خرید
              </p>
            </div>

            <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
              <label>
                <span className={labelClass}>قیمت فروش *</span>
                <input
                  required
                  type="number"
                  min="0"
                  step="0.0001"
                  value={form.price}
                  onChange={(e) => updateField("price", e.target.value)}
                  className={inputClass}
                  placeholder="0"
                />
              </label>

              <label>
                <span className={labelClass}>قیمت قبل از تخفیف</span>
                <input
                  type="number"
                  min="0"
                  step="0.0001"
                  value={form.compareAtPrice}
                  onChange={(e) =>
                    updateField("compareAtPrice", e.target.value)
                  }
                  className={inputClass}
                  placeholder="اختیاری"
                />
              </label>

              <label>
                <span className={labelClass}>قیمت خرید</span>
                <input
                  type="number"
                  min="0"
                  step="0.0001"
                  value={form.costPrice}
                  onChange={(e) => updateField("costPrice", e.target.value)}
                  className={inputClass}
                  placeholder="اختیاری"
                />
              </label>

              <label>
                <span className={labelClass}>واحد پول</span>
                <select
                  value={form.currencyCode}
                  onChange={(e) =>
                    updateField("currencyCode", e.target.value)
                  }
                  className={inputClass}
                >
                  <option value="IRT" className="bg-slate-900">
                    تومان (IRT)
                  </option>
                  <option value="IRR" className="bg-slate-900">
                    ریال (IRR)
                  </option>
                  <option value="USD" className="bg-slate-900">
                    دلار (USD)
                  </option>
                  <option value="EUR" className="bg-slate-900">
                    یورو (EUR)
                  </option>
                </select>
              </label>

              <label>
                <span className={labelClass}>وزن به گرم</span>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={form.weightGrams}
                  onChange={(e) => updateField("weightGrams", e.target.value)}
                  className={inputClass}
                  placeholder="اختیاری"
                />
              </label>
            </div>
          </section>

          <section className={sectionClass}>
            <div className="border-b border-slate-800 pb-4">
              <h2 className="text-lg font-bold text-white">
                وضعیت انتشار و تنوع
              </h2>
              <p className="mt-1 text-sm text-slate-400">
                فعال یا غیرفعال بودن محصول و تنوع پیش‌فرض
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-slate-700 bg-slate-950 p-4">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) =>
                    updateField("isActive", e.target.checked)
                  }
                  className="h-4 w-4 accent-cyan-400"
                />
                <span>
                  <span className="block text-sm font-medium text-slate-200">
                    محصول فعال باشد
                  </span>
                  <span className="mt-1 block text-xs text-slate-500">
                    محصول در وضعیت فعال قرار می‌گیرد.
                  </span>
                </span>
              </label>

              <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-slate-700 bg-slate-950 p-4">
                <input
                  type="checkbox"
                  checked={form.variantIsActive}
                  onChange={(e) =>
                    updateField("variantIsActive", e.target.checked)
                  }
                  className="h-4 w-4 accent-cyan-400"
                />
                <span>
                  <span className="block text-sm font-medium text-slate-200">
                    تنوع پیش‌فرض فعال باشد
                  </span>
                  <span className="mt-1 block text-xs text-slate-500">
                    این تنوع برای فروش قابل استفاده خواهد بود.
                  </span>
                </span>
              </label>
            </div>
          </section>

          <div className="sticky bottom-0 z-10 -mx-4 border-t border-slate-800 bg-slate-950/95 px-4 py-4 backdrop-blur sm:-mx-6 sm:px-6">
            <div className="mx-auto flex max-w-7xl flex-wrap justify-end gap-3">
              <Link
                href="/admin/products"
                className="rounded-xl border border-slate-700 px-5 py-3 text-sm text-slate-300 transition hover:bg-slate-800"
              >
                انصراف
              </Link>

              <button
                type="submit"
                disabled={saving || changingStatus}
                className="rounded-xl bg-cyan-500 px-7 py-3 text-sm font-bold text-slate-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {saving ? "در حال ذخیره..." : "ذخیره تغییرات محصول"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </main>
  );
}