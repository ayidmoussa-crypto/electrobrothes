-- The admin assistant can also copy products, change their settings, remove a colour, move orders and create coupons.
ALTER TYPE "AssistantActionKind" ADD VALUE 'PRODUCT_COPY';
ALTER TYPE "AssistantActionKind" ADD VALUE 'PRODUCT_SETTINGS';
ALTER TYPE "AssistantActionKind" ADD VALUE 'COLOR_REMOVE';
ALTER TYPE "AssistantActionKind" ADD VALUE 'ORDER_STATUS';
ALTER TYPE "AssistantActionKind" ADD VALUE 'COUPON';
