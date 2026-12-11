-- WhatsApp messages sent by hand from an order: what went out and when, the offer, why an order was cancelled.
ALTER TABLE "Order" ADD COLUMN     "cancelMsgSentAt" TIMESTAMP(3),
ADD COLUMN     "cancelReason" TEXT,
ADD COLUMN     "cancelReasonNote" TEXT,
ADD COLUMN     "offerCouponCode" TEXT,
ADD COLUMN     "offerProductId" TEXT,
ADD COLUMN     "offerSentAt" TIMESTAMP(3);

ALTER TABLE "Settings" ADD COLUMN     "offerDiscountPercent" INTEGER NOT NULL DEFAULT 10;

CREATE TABLE "MessageTemplate" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "lastUsedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MessageTemplate_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "MessageTemplate_kind_isActive_idx" ON "MessageTemplate"("kind", "isActive");

CREATE INDEX "Order_status_cancelMsgSentAt_idx" ON "Order"("status", "cancelMsgSentAt");

-- The starting templates, six of each kind (editable in Settings → WhatsApp messages).
INSERT INTO "MessageTemplate" ("id", "kind", "body") VALUES
('tpl_confirm_1', 'CONFIRM', 'السلام عليكم {name}، معاك ElectroBrothers 👋 وصلاتنا الطلبية ديالك ({product} - {amount} درهم). واش نأكدوها ونصيفطوها لـ {city}؟'),
('tpl_confirm_2', 'CONFIRM', 'مرحبا {name} 😊 بغينا نأكدو معاك الطلبية ديال {product} بـ {amount} درهم، التوصيل لـ {city}. واش كلشي مزيان؟'),
('tpl_confirm_3', 'CONFIRM', 'سلام {name}، هنا ElectroBrothers. شكراً على الطلبية ديالك! {product} واجد، والمبلغ {amount} درهم. نصيفطوه لـ {city}؟'),
('tpl_confirm_4', 'CONFIRM', 'السلام {name} 🙏 غير باش نتأكدو: طلبتي {product} بـ {amount} درهم والتوصيل لـ {city}. واش نكملو؟'),
('tpl_confirm_5', 'CONFIRM', 'أهلاً {name}، معاك ElectroBrothers. الطلبية ديال {product} ({amount} درهم) جاهزة تمشي لـ {city}. غير أكد لينا وصافي ✅'),
('tpl_confirm_6', 'CONFIRM', 'مرحبا {name}! وصلنا الطلب ديالك: {product}، المجموع {amount} درهم. واش العنوان فـ {city} صحيح ونصيفطوه ليك؟'),
('tpl_review_1', 'REVIEW', 'السلام عليكم {name} 👋 معاك ElectroBrothers. نتمناو يكون عجبك {product}. إلا عندك دقيقة، رأيك كيعاونا بزاف: {link}'),
('tpl_review_2', 'REVIEW', 'مرحبا {name}، كيف داير مع {product}؟ 😊 إلا بغيتي تعطينا رأيك، ها الرابط: {link} شكراً بزاف'),
('tpl_review_3', 'REVIEW', 'سلام {name}، شكراً على الثقة ديالك فـ ElectroBrothers. شنو بان ليك فـ {product}؟ رأيك كيهمنا: {link}'),
('tpl_review_4', 'REVIEW', '{name}، نتمناو {product} خدام معاك مزيان ⭐ إلا عندك شوية د الوقت، قول لينا رأيك هنا: {link}'),
('tpl_review_5', 'REVIEW', 'السلام {name}، هنا ElectroBrothers. دابا ملي جربتي {product}، واش تقدر تكتب لينا رأيك؟ ما غاياخدش ليك أكثر من دقيقة: {link} 🙏'),
('tpl_review_6', 'REVIEW', 'أهلاً {name}! رأيك فـ {product} كيعاون زبناء آخرين يختارو مزيان. ها الرابط إلا بغيتي: {link}'),
('tpl_offer_1', 'OFFER', 'سلام {name} 🎁 بما أنك خديتي {product}، عندنا ليك {offer_product} بتخفيض {discount}% غير ليك، بالكود {code} حتى {expiry}: {link}'),
('tpl_offer_2', 'OFFER', 'السلام عليكم {name}، معاك ElectroBrothers. شكراً على الثقة ديالك! حضرنا ليك تخفيض {discount}% على {offer_product}، كيمشي مزيان مع {product}. الكود: {code} (صالح حتى {expiry}) {link}'),
('tpl_offer_3', 'OFFER', 'مرحبا {name} 😊 عرض خاص بيك: {offer_product} بـ -{discount}% بالكود {code}. صالح مرة وحدة حتى {expiry}. ها هو: {link}'),
('tpl_offer_4', 'OFFER', '{name}، كاين واحد المنتج كيكمل {product} ديالك: {offer_product}. درنا ليك {discount}% بالكود {code} حتى {expiry} 👉 {link}'),
('tpl_offer_5', 'OFFER', 'السلام {name}، هنا ElectroBrothers. بما أنك من الزبناء ديالنا، عندك {discount}% على {offer_product} بالكود {code}. العرض كيسالي {expiry}: {link}'),
('tpl_offer_6', 'OFFER', 'أهلاً {name}! إلا عجبك {product}، غادي يعجبك حتى {offer_product}. خصم {discount}% غير ليك بالكود {code}، حتى {expiry}. {link}'),
('tpl_cancel_1', 'CANCEL', 'السلام عليكم {name}، شفنا بلي الطلبية تلغات. واش كان شي مشكل نقدرو نعاونوك فيه؟ 🙏'),
('tpl_cancel_2', 'CANCEL', 'مرحبا {name}، معاك ElectroBrothers. لاحظنا بلي الطلبية ديال {product} تلغات. إلا كان المشكل فالثمن ولا فمدة التوصيل، قول لينا ونشوفو شنو نقدرو نديرو.'),
('tpl_cancel_3', 'CANCEL', 'سلام {name}، ماشي مشكل على الإلغاء 😊 غير بغينا نعرفو السبب باش نتحسنو. كان الثمن، التوصيل ولا المنتج راسو؟'),
('tpl_cancel_4', 'CANCEL', 'السلام {name}، هنا ElectroBrothers. الطلبية ديالك تلغات. إلا كان عندك شي سؤال على {product} ولا على التوصيل، حنا هنا نعاونوك.'),
('tpl_cancel_5', 'CANCEL', '{name}، شكراً حيت فكرتي فينا. واش ممكن تقول لينا علاش لغيتي الطلبية؟ إلا كانت شي حاجة نقدرو نحلّوها، غادي نديروها بكل فرح 🙏'),
('tpl_cancel_6', 'CANCEL', 'أهلاً {name}، الطلب ديال {product} تلغى. إلا كان الثمن ولا الوقت ديال التوصيل هو السبب، خبرنا، يمكن نلقاو ليك حل.');
