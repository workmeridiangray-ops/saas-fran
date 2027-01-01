/** The parts a company can be divided into: where each is kept, which column of a branch points at it, and how lists are narrowed to it. */
export const ORG_KINDS = {
  brands: { table: "brands", column: "brand_id", place: "brand", title: "Brands", one: "A concept the company operates." },
  regions: { table: "regions", column: "region_id", place: "region", title: "Regions", one: "A group of branches managed together." },
  entities: { table: "legal_entities", column: "legal_entity_id", place: null, title: "Legal entities", one: "A company responsible for contracts and billing." },
  departments: { table: "departments", column: null, place: "dept", title: "Departments", one: "Work can be given to a department, and people can be limited to one." },
  partners: { table: "franchise_partners", column: "partner_id", place: null, title: "Franchise partners", one: "An independent operator of some of your branches." },
} as const;
export type OrgKind = keyof typeof ORG_KINDS;
