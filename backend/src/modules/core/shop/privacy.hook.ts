import type { PrivacyHook } from '../../../common/privacy/privacy-hook';

// Datenschutz: Spalten mit Bezug auf users, Export und Verhalten bei Kontoloeschung (common/privacy/privacy-hook.ts)
export const shopPrivacyHook: PrivacyHook = {
    module: 'shop',
    columns: {
        'shop_orders.user_id': { onDelete: 'open', exported: false, note: 'Rechnungen § 147 AO; buyer_email (kein FK) bleibt ebenfalls' },
        'shop_orders.decided_by': { onDelete: 'keep-actor', exported: false },
        'shop_order_items.seller_id': { onDelete: 'open', exported: false },
        'shop_order_events.actor_id': { onDelete: 'keep-actor', exported: false },
        'shop_products.seller_id': { onDelete: 'open', exported: false },
        'shop_reviews.user_id': { onDelete: 'open', exported: false },
        'shop_cases.opened_by': { onDelete: 'open', exported: false },
        'shop_cases.against_user_id': { onDelete: 'open', exported: false },
        'shop_cases.seller_id': { onDelete: 'open', exported: false },
        'shop_cases.assigned_to': { onDelete: 'keep-actor', exported: false },
        'shop_cases.resolved_by': { onDelete: 'keep-actor', exported: false },
        'shop_case_messages.author_id': { onDelete: 'open', exported: false },
        'shop_codes.redeemed_by': { onDelete: 'open', exported: false },
        'shop_codes.revoked_by': { onDelete: 'keep-actor', exported: false },
        'shop_user_blocks.user_id': { onDelete: 'open', exported: false },
        'shop_user_blocks.blocked_by': { onDelete: 'keep-actor', exported: false },
    },
};
