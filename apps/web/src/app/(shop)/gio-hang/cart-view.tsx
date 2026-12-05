'use client';

import { useRouter } from 'next/navigation';
import { CartView } from '@/components/cart/CartView';
import { useMarketplace } from '@/components/marketplace/MarketplaceContext';
import { StoreFrame } from '@/components/marketplace/StoreFrame';
import { routes } from '@/components/marketplace/routes';

export function CartPageView() {
  const router = useRouter();
  const shop = useMarketplace();

  return (
    <StoreFrame>
      <CartView
        items={shop.cartItems}
        onUpdateQuantity={shop.updateCartQuantity}
        onRemoveItem={shop.removeFromCart}
        onBackToShopping={() => router.push(routes.home())}
        onClearCart={shop.clearCart}
        onOpenLoginModal={() => shop.openLogin()}
        onViewBuyerDashboard={shop.openBuyer}
      />
    </StoreFrame>
  );
}
