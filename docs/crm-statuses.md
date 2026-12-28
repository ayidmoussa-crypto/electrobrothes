# ElectroBrothers — order statuses sent to the CRM

Every order is cash on delivery. `order_id` is the shop's order number (for example `EB-1042`).
The `status` field is always one of these seven values, in lower case:

| status | Meaning | Can move to |
|---|---|---|
| `new` | Order just placed on the site (or typed in by the shop). Not confirmed with the customer yet. | confirmed, cancelled |
| `confirmed` | The customer confirmed by phone or WhatsApp. The goods are set aside, ready to hand to the delivery company. | shipping, cancelled, new |
| `shipping` | The parcel is with the delivery company, on its way. | delivered, returning, returned, cancelled |
| `delivered` | The customer received the parcel and paid. | returning, returned |
| `returning` | The customer refused the parcel, or it is being sent back; it is on its way back to the shop. A second delivery try can still succeed. | returned, delivered |
| `returned` | The parcel is back at the shop. Final. | — |
| `cancelled` | Cancelled before delivery (by the customer or the shop). | new (reopened) |

Notes
- A new order is sent once with all its details and `status: "new"`. Every later change sends `{ order_id, status }` only.
- An order sold at the shop's counter goes `new` then straight to `delivered`; `utm_source` is then `shop`.
- An order can go back (`confirmed` → `new`, `cancelled` → `new`, `returning` → `delivered`), so the latest message is the current status.
- `utm_source` is where the shop saw the buyer come from, in lower case: `instagram`, `tiktok`, `facebook`, `youtube`, `seo` (Google search), `google_ads`, `meta_ads`, `tiktok_ads`, `whatsapp`, `phone`, `email`, `referral` (another site), `direct`, `other`, `shop`. `utm_campaign` is the ad campaign name or the referring site, when known. `utm_content` is not recorded by the shop and is always `null`.
- `unit_price` is in MAD (dirhams), after the order's discount.
