import type { Resource } from "@/lib/rules/permissions";
import type { ImportKind } from "@/lib/rules/import";

/** What someone needs in order to import each kind, and where the result shows. */
export const NEEDS: Record<ImportKind, { resource: Resource; module?: string; back: string }> = {
  branches: { resource: "branches", back: "/branches" }, people: { resource: "users", module: "people", back: "/people" }, suppliers: { resource: "purchasing", module: "purchasing", back: "/purchasing?tab=suppliers" },
  items: { resource: "purchasing", module: "purchasing", back: "/purchasing?tab=suppliers" }, counts: { resource: "inventory", module: "stock", back: "/stock" }, sales: { resource: "sales", module: "royalties", back: "/royalties?tab=sales" }, daily: { resource: "sales", module: "royalties", back: "/royalties?tab=daily" },
};
