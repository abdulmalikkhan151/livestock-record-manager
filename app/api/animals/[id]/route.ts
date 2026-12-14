import { createAdminClient } from "@/lib/supabase/admin";
import { canEditFarmData, editorOrOwnerOnly, getCurrentUser, unauthorized } from "@/lib/server/current-user";
import { mapAnimal } from "@/lib/server/mappers";
import { signedFileUrl, uploadAnimalFile } from "@/lib/server/storage";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();
  const { id } = await context.params;
  const admin = createAdminClient();
  const { data: animal } = await admin.from("animals").select("*").eq("id", id).eq("farm_id", user.farmId).maybeSingle();
  if (!animal) return Response.json({ error: "Animal not found." }, { status: 404 });

  const [weightsResult, healthResult, expensesResult, salesResult, filesResult] = await Promise.all([
    admin.from("weight_records").select("*").eq("animal_id", id).eq("farm_id", user.farmId).order("measured_at", { ascending: false }),
    admin.from("health_records").select("*").eq("animal_id", id).eq("farm_id", user.farmId).order("event_date", { ascending: false }),
    admin.from("expense_records").select("*").eq("animal_id", id).eq("farm_id", user.farmId).order("expense_date", { ascending: false }),
    admin.from("sale_records").select("*").eq("animal_id", id).eq("farm_id", user.farmId).order("sale_date", { ascending: false }),
    admin.from("attachments").select("*").eq("animal_id", id).eq("farm_id", user.farmId).order("uploaded_at", { ascending: false }),
  ]);
  const failed = [weightsResult, healthResult, expensesResult, salesResult, filesResult].find(result => result.error);
  if (failed) return Response.json({ error: "Animal history could not be loaded." }, { status: 500 });
  const files = filesResult.data || [];

  return Response.json({
    animal: mapAnimal(animal, await signedFileUrl(animal.photo_path)),
    weights: (weightsResult.data || []).map((row) => ({ id: row.id, weightKg: row.weight_kg, measuredAt: row.measured_at, notes: row.notes, createdBy: row.created_by_email, createdAt: row.created_at })),
    health: (healthResult.data || []).map((row) => ({ id: row.id, category: row.category, title: row.title, eventDate: row.event_date, veterinarian: row.veterinarian, cost: row.cost, nextDueDate: row.next_due_date, notes: row.notes })),
    expenses: (expensesResult.data || []).map((row) => ({ id: row.id, category: row.category, amount: row.amount, expenseDate: row.expense_date, notes: row.notes })),
    sales: (salesResult.data || []).map((row) => ({ id: row.id, saleDate: row.sale_date, salePrice: row.sale_price, saleWeightKg: row.sale_weight_kg, buyerName: row.buyer_name, buyerPhone: row.buyer_phone, notes: row.notes })),
    attachments: await Promise.all(files.map(async (file) => ({ id: file.id, fileName: file.file_name, category: file.category, fileUrl: await signedFileUrl(file.file_path) }))),
  });
}

function textValue(data: FormData, key: string) {
  const value = data.get(key);
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function numberValue(data: FormData, key: string) {
  const value = textValue(data, key);
  if (value === null) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();
  if (!canEditFarmData(user)) return editorOrOwnerOnly();
  const { id } = await context.params;
  const admin = createAdminClient();
  const { data: existing } = await admin.from("animals").select("*").eq("id", id).eq("farm_id", user.farmId).maybeSingle();
  if (!existing) return Response.json({ error: "Animal not found." }, { status: 404 });

  const data = await request.formData();
  const tagNumber = textValue(data, "tagNumber");
  const species = textValue(data, "species");
  const sex = textValue(data, "sex");
  const status = textValue(data, "status");
  if (!tagNumber || !["Cow", "Buffalo", "Goat", "Camel"].includes(species || "") || !["Female", "Male"].includes(sex || "") || !["Active", "Sold", "Deceased"].includes(status || "")) {
    return Response.json({ error: "Tag number, type, sex and status are required." }, { status: 400 });
  }
  const { data: duplicate } = await admin.from("animals").select("id").eq("farm_id", user.farmId).eq("tag_number", tagNumber).neq("id", id).maybeSingle();
  if (duplicate) return Response.json({ error: "This tag number already exists." }, { status: 409 });

  const saleDate = textValue(data, "saleDate");
  const salePriceText = textValue(data, "salePrice");
  const salePrice = numberValue(data, "salePrice");
  if ((saleDate || salePriceText) && (!saleDate || !/^\d{4}-\d{2}-\d{2}$/.test(saleDate) || salePrice === null || !Number.isSafeInteger(salePrice) || salePrice < 0 || status !== "Sold")) {
    return Response.json({ error: "Enter a valid sale date and whole PKR sale price with Sold status." }, { status: 400 });
  }
  const sale = saleDate && salePrice !== null ? { saleDate, salePrice, saleId: textValue(data, "saleId") } : null;
  const photo = data.get("photo");
  const storedPhoto = photo instanceof File && photo.size > 0 ? await uploadAnimalFile(photo, user.farmId, id, "photos") : null;
  const now = new Date().toISOString();
  const updates = {
    tag_number: tagNumber, name: textValue(data, "name"), species, breed: textValue(data, "breed"), sex, status,
    date_of_birth: textValue(data, "dateOfBirth"), color: textValue(data, "color"), location: textValue(data, "location"),
    seller_name: textValue(data, "sellerName"), seller_phone: textValue(data, "sellerPhone"), purchase_date: textValue(data, "purchaseDate"),
    purchase_price: numberValue(data, "purchasePrice"), purchase_weight_kg: numberValue(data, "purchaseWeightKg"),
    record_source: textValue(data, "recordSource"), notes: textValue(data, "notes"),
    ...(storedPhoto ? { photo_path: storedPhoto.path, photo_name: storedPhoto.name } : {}),
    updated_at: now,
  };
  const { data: updated, error } = await admin.rpc("livestock_edit_animal", { p_farm: user.farmId, p_animal: id, p_actor: user.id, p_email: user.email, p_updates: updates, p_sale: sale });
  if (error || !updated) {
    if (storedPhoto) await admin.storage.from("animal-files").remove([storedPhoto.path]);
    return Response.json({ error: error?.message || "Animal could not be updated." }, { status: 400 });
  }
  if (storedPhoto && existing.photo_path && existing.photo_path !== storedPhoto.path) await admin.storage.from("animal-files").remove([existing.photo_path]);
  return Response.json({ animal: mapAnimal(updated, await signedFileUrl(updated.photo_path)) });
}
