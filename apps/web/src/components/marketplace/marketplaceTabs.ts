const MARKETPLACE_TABS = ["apps", "agents", "skills"] as const;
export type MarketplaceTab = (typeof MARKETPLACE_TABS)[number];
export interface MarketplaceSearch {
  readonly tab: MarketplaceTab;
}

export const readMarketplaceTab = (value: unknown): MarketplaceTab =>
  MARKETPLACE_TABS.find((tab) => tab === value) ?? "apps";
