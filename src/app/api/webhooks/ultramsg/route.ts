import { NextResponse } from "next/server";
import { createHmac, timingSafeEqual } from "crypto";

// ═══════════════════════════════════════════════════════
// 🔒 SECURITY FIX: الـ webhook كان مفتوح للعالم كلّه — أي حد يبعت POST
// بـ event مزيف ("message_received") كان يقدر يلعب في منطق الحجوزات
// ورسايل الواتساب من غير أي توثيق.
//
// الحل: التوكن السري:
//   1) حط في .env:       ULTRAMSG_WEBHOOK_TOKEN=قيمة_عشوائية_طويلة_جدا
//   2) سجّل الـ webhook عند UltraMsg بالشكل ده:
//        https://your-domain.com/api/webhooks/ultramsg?token=نفس_القيمة
// أي طلب مش معاه التوكن الصحيح هيرجع 401.
// ═══════════════════════════════════════════════════════

function tokenMatches(received: string, expected: string): boolean {
  // بنمرر الاتنين على HMAC عشان المقارنة تبقى timing-safe مهما كان الطول
  const a = createHmac("sha256", "ultramsg-webhook").update(received).digest();
  const b = createHmac("sha256", "ultramsg-webhook").update(expected).digest();
  return timingSafeEqual(a, b);
}

export async function POST(req: Request) {
  try {
    // 🔒 SECURITY FIX: فحص التوكن قبل أي قراءة للـ body
    const expected = process.env.ULTRAMSG_WEBHOOK_TOKEN;
    if (!expected) {
      console.error("[ULTRAMSG] ULTRAMSG_WEBHOOK_TOKEN is not configured — rejecting webhook");
      return NextResponse.json({ error: "Webhook not configured" }, { status: 500 });
    }
    const url = new URL(req.url);
    const receivedToken =
      url.searchParams.get("token") || req.headers.get("x-webhook-token") || "";
    if (!receivedToken || !tokenMatches(receivedToken, expected)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();

    // UltraMsg بيبعت Event اسمه message_received لما مريض يبعت رسالة
    if (body.event === "message_received") {
      const from = body.data.from; // رقم المريض
      const text = body.data.body; // نص الرسالة

      console.log(`Received WhatsApp message from ${from}: ${text}`);

      // TODO: هنا تقدر تعمل أي Logic
      // مثلاً: لو المريض بعت "تأكيد"، تغير حالة الحجز في الداتابيز
    }

    // لازم ترجع 200 عشان UltraMsg ميحاولش يبعت الرسالة تاني
    return NextResponse.json({ success: true }, { status: 200 });

  } catch (error) {
    console.error("UltraMsg Webhook Error:", error);
    return NextResponse.json({ error: "Webhook processing failed" }, { status: 500 });
  }
}

// الـ GET مش محتاجينه هنا، UltraMsg مش بيعمل Verification زي فيسبوك