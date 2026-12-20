import { prisma as db } from '../integrations/prisma.js'

// Evaluate after a committed booking. A scheduled pass retries transient failures.
export async function releaseDue() {
  return db.$executeRaw`
 WITH metrics AS (
 SELECT p.id,p."projectId",p.sequence,p.status,p."autoReleasePercent",
 count(u.id) total,count(u.id) FILTER(WHERE u.status='BOOKED') sold
 FROM "ReleasePhase" p LEFT JOIN "Unit" u ON u."releasePhaseId"=p.id GROUP BY p.id
 ), targets AS (
 SELECT m.id,lag(total) OVER w AS previous, lag(sold) OVER w AS booked, lag(status) OVER w AS prior
 FROM metrics m WINDOW w AS (PARTITION BY m."projectId" ORDER BY sequence)
 )
 UPDATE "ReleasePhase" p SET status='RELEASED',"releasedAt"=clock_timestamp(),"updatedAt"=clock_timestamp(),"releaseMethod"='Automatic'
 FROM targets t WHERE p.id=t.id AND p.status='PENDING' AND t.prior='RELEASED' AND t.previous>0
 AND t.booked*100>=p."autoReleasePercent"*t.previous`
}
