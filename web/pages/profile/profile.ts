import { createContext, useContext, type Accessor } from 'solid-js';
import type { Shop, ShopContext, ShopItem } from './shop.ts';

export type ShopModal =
  | { kind: 'buy'; item: ShopItem }
  | { kind: 'ball'; item: ShopItem; picked?: string }
  | { kind: 'family'; base: string; focus: string }
  | { kind: 'rename'; name: string }
  | { kind: 'renamed'; oldName: string };

export interface ProfileShop {
  context: Accessor<ShopContext>;
  open(modal: ShopModal): void;
  openFamily(base: string, focus?: string | null): void;
  close(): void;
  refresh(next: Shop): void;
  equip(item: ShopItem): Promise<void>;
}

export const ProfileShopContext = createContext<ProfileShop | null>(null);

export function useProfileShop(): ProfileShop {
  const profile = useContext(ProfileShopContext);
  if (!profile) throw new Error('useProfileShop fuera de ProfileShopContext');
  return profile;
}
