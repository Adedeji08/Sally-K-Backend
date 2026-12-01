-- CreateEnum
CREATE TYPE "SketchRenderStatus" AS ENUM ('PROCESSING', 'COMPLETED', 'FAILED');

-- CreateTable
CREATE TABLE "sketches" (
    "id" TEXT NOT NULL,
    "sellerId" TEXT NOT NULL,
    "clientId" TEXT,
    "name" TEXT NOT NULL,
    "notes" TEXT,
    "imageUrl" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sketches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sketch_renders" (
    "id" TEXT NOT NULL,
    "sketchId" TEXT NOT NULL,
    "style" TEXT NOT NULL,
    "description" TEXT,
    "status" "SketchRenderStatus" NOT NULL DEFAULT 'PROCESSING',
    "providerJobId" TEXT,
    "resultImageUrl" TEXT,
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sketch_renders_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "sketches_sellerId_idx" ON "sketches"("sellerId");

-- CreateIndex
CREATE INDEX "sketch_renders_sketchId_idx" ON "sketch_renders"("sketchId");

-- AddForeignKey
ALTER TABLE "sketches" ADD CONSTRAINT "sketches_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "seller_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sketches" ADD CONSTRAINT "sketches_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "measurement_clients"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sketch_renders" ADD CONSTRAINT "sketch_renders_sketchId_fkey" FOREIGN KEY ("sketchId") REFERENCES "sketches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
