import type { Database } from "@/db";
import type { SerializedCategory, SerializedWallet } from "@/domain/ledger-types";
import { buildListCategoriesQuery, serializeCategory } from "./categories";
import { buildSuperAdminLookupQuery } from "./invitations";
import {
  buildPushStatusFromCount,
  buildPushSubscriptionCountQuery,
  type PushStatus,
} from "./push";
import { buildListWalletsQuery, serializeWallet } from "./wallets";

export interface SettingsOverview {
  isSuperAdmin: boolean;
  wallets: SerializedWallet[];
  categories: SerializedCategory[];
  pushStatus: PushStatus;
}

// Single Neon HTTP db.batch([...]) round-trip; super_admins is still read live from PostgreSQL
export async function getSettingsOverview(
  db: Database,
  userId: string,
): Promise<SettingsOverview> {
  const [superAdminRows, walletRows, categoryRows, pushCountRows] = await db.batch([
    buildSuperAdminLookupQuery(db, userId),
    buildListWalletsQuery(db, userId, { includeInactive: true }),
    buildListCategoriesQuery(db, userId),
    buildPushSubscriptionCountQuery(db, userId),
  ]);

  return {
    isSuperAdmin: userId.trim() !== "" && superAdminRows.length > 0,
    wallets: walletRows.map(serializeWallet),
    categories: categoryRows.map(serializeCategory),
    pushStatus: buildPushStatusFromCount(Number(pushCountRows[0]?.total ?? 0)),
  };
}
