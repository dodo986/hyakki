import { createFileRoute } from "@tanstack/react-router";

import { MarketplacePage } from "../components/marketplace/MarketplacePage";
import {
  readMarketplaceTab,
  type MarketplaceSearch,
} from "../components/marketplace/marketplaceTabs";

export const Route = createFileRoute("/_chat/marketplace")({
  validateSearch: (raw: Record<string, unknown>): MarketplaceSearch => ({
    tab: readMarketplaceTab(raw.tab),
  }),
  component: MarketplacePage,
});
