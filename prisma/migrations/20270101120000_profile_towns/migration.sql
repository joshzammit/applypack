-- ADR 0071: a search may keep to some towns of a country. Empty is the whole
-- country, which is what every search stored before this one looks in.
ALTER TABLE "profile" ADD COLUMN "towns" TEXT[] DEFAULT ARRAY[]::TEXT[];
