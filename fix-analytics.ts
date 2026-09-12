import { prisma } from "./src/lib/db"

async function main() {
  const result = await prisma.plan.updateMany({
    where: { slug: "standard" },
    data: { analyticsEnabled: false },
  })
  console.log(`Updated ${result.count} plan(s)`)
  await prisma.$disconnect()
}

main()