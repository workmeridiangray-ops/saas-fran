"use server";
import { revalidatePath } from "next/cache";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";

/** Adds or removes one page. Only addresses inside the app are kept. */
export async function setFavourite(href: string, label: string, on: boolean): Promise<void> {
  const ctx = await requireCtx(); if (!/^\/[^/\\]/.test(href) || href.length > 300) return; const name = label.trim().slice(0, 120) || href;
  await asUser(ctx.user.id, (db) => on ? db.q("insert into favourites(company_id, user_id, href, label) select $1,$2,$3,$4 where (select count(*) from favourites where company_id = $1 and user_id = $2) < 30 on conflict do nothing", [ctx.companyId, ctx.user.id, href, name]) : db.q("delete from favourites where company_id = $1 and user_id = $2 and href = $3", [ctx.companyId, ctx.user.id, href]));
  revalidatePath("/", "layout");
}
