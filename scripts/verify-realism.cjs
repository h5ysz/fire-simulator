const { PrismaClient } = require('@prisma/client');
const db = new PrismaClient();
(async () => {
  const rows = await db.fireScenario.findMany({
    where: { deletedAt: null },
    include: { stages: { orderBy: { order: 'asc' }, include: { media: true, audio: true } }, media: true },
  });
  for (const r of rows) {
    const withMedia = r.stages.filter((s) => s.mediaId || s.audioMediaId).length;
    const outcomes = await db.scenarioAnswer.count({
      where: { question: { stage: { scenarioId: r.id } }, outcomeMediaId: { not: null } },
    });
    console.log(`${r.code} | media=${r.media.length} | stages=${withMedia}/${r.stages.length} | outcomes=${outcomes} | scene=${r.sceneVideoUrl}`);
  }
  await db.$disconnect();
})().catch((e) => { console.error(e); process.exit(1); });
