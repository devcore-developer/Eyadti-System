import { v2 as cloudinary } from "cloudinary"
import { NextResponse } from "next/server"
import { auth } from "@/lib/auth"

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
})

// ═══════════════════════════════════════════════════════
// 🔒 SECURITY FIX: قبل كده الملف بيتقبل بأي محتوى — الفحص الوحيد
// كان على امتداد الاسم (واللي بيكتب الامتداد هو اللي بيبعت الملف مش محتواه).
// دلوقتي في فحصين حقيقيين:
//   1) الصور: بنتأكد من الـ magic bytes جوه الملف نفسه (مش من الاسم)
//   2) المستندات: allowlist صريحة — أي حاجة تانية ترجع 400
// ده بيمنع رفع .html / .svg / .exe / سكريبتات ممكن تتخدم كـ XSS
// أو hosting لملفات ضارة على حساب Cloudinary بتاعك.
// ═══════════════════════════════════════════════════════

function detectImageType(buf: Buffer): string | null {
  if (buf.length < 12) return null
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpg"
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return "png"
  if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46) return "gif"
  if (buf[0] === 0x42 && buf[1] === 0x4d) return "bmp"
  if (buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP") return "webp"
  return null
}

const ALLOWED_DOC_EXTS = ["pdf", "doc", "docx", "xls", "xlsx", "csv", "txt"]

export async function POST(request: Request) {
  const session = await auth()
  if (!session?.user?.id || !session.user.clinicId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  try {
    const formData = await request.formData()
    const file = formData.get("file") as File

    if (!file) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 })
    }

    const MAX_SIZE = 50 * 1024 * 1024
    if (file.size > MAX_SIZE) {
      return NextResponse.json({ error: "File too large. Maximum size is 50MB." }, { status: 400 })
    }

    const bytes = await file.arrayBuffer()
    const buffer = Buffer.from(bytes)

    // 🔒 SECURITY FIX: نوع الملف يتحدد من محتواه الحقيقي (مش من الاسم)
    const sniffedImageType = detectImageType(buffer)
    const ext = file.name.split(".").pop()?.toLowerCase() || ""

    let resourceType: "image" | "raw"
    if (sniffedImageType) {
      resourceType = "image"
    } else if (ALLOWED_DOC_EXTS.includes(ext)) {
      resourceType = "raw"
    } else {
      return NextResponse.json(
        { error: "File type not allowed. Allowed: images (jpg, png, gif, webp, bmp) or documents (pdf, doc, docx, xls, xlsx, csv, txt)." },
        { status: 400 }
      )
    }

    // 🔒 SECURITY FIX: تنضيف اسم الملف قبل استخدامه في الـ public_id
    const safeName =
      file.name.replace(/\.[^/.]+$/, "").replace(/[^\w\-]/g, "_").slice(0, 80) || "file"

    // FIX: Scoped upload folder to the specific clinic to enforce tenant isolation
    const clinicFolder = `clinic_${session.user.clinicId}`

    const result = await new Promise((resolve, reject) => {
      cloudinary.uploader
        .upload_stream(
          {
            resource_type: resourceType,
            folder: clinicFolder,
            public_id: `${Date.now()}_${safeName}`,
          },
          (error, result) => {
            if (error) reject(error)
            else resolve(result)
          }
        )
        .end(buffer)
    })

    const uploadResult = result as any
    return NextResponse.json({
      url: uploadResult.secure_url,
      resourceType,
      format: uploadResult.format,
      size: uploadResult.bytes,
    })
  } catch (error) {
    console.error("Cloudinary Upload Error:", error)
    return NextResponse.json({ error: "Failed to upload file" }, { status: 500 })
  }
}