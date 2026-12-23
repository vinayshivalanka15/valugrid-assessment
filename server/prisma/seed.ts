import { PrismaClient, Prisma } from '../src/generated/prisma/client.js'
import { PrismaPg } from '@prisma/adapter-pg'
import { databaseUrl } from '../src/config/database.js'
import { hash } from 'bcryptjs'
import { z } from 'zod'

const dbHost = new URL(databaseUrl).hostname
if (process.env.NODE_ENV === 'production' || !['localhost', '127.0.0.1'].includes(dbHost)) {
 throw new Error('The fictional demo seed is only for a local, non-production database.')
}

const privatePassword = z.string().min(12).refine(v=>Buffer.byteLength(v)<=72)
const adminAddress = 'admin@example.com'
const demoIds = [
 [adminAddress, 'ADMIN', 'VG_SEED_ADMIN_PASSWORD'],
 ['manager@example.com', 'MANAGER', 'VG_SEED_MANAGER_PASSWORD'],
 ['sales1@example.com', 'SALES_REP', 'VG_SEED_SALES1_PASSWORD'],
 ['sales2@example.com', 'SALES_REP', 'VG_SEED_SALES2_PASSWORD'],
 ['sales3@example.com', 'SALES_REP', 'VG_SEED_SALES3_PASSWORD'],
] as const
const accounts = await Promise.all(demoIds.map(async ([email, role, key]) => {
 const result = privatePassword.safeParse(process.env[key])
 if (!result.success) throw new Error('Set ' + key + ' privately in .env (at least 12 characters, at most 72 bytes).')
 return {email, role, passwordHash: await hash(result.data, 12)}
}))
const client = new PrismaClient({adapter:new PrismaPg({connectionString:databaseUrl})})
const dec=(n:number|string)=>new Prisma.Decimal(n)
try {
 const count = await client.$transaction(async db => {
  for (const account of accounts) {
   const row = await db.user.upsert({where:{email:account.email},update:{},create:account})
   if (row.role !== account.role) throw new Error('Existing demo account has a different role: ' + account.email)
  }
 const project=await db.project.upsert({where:{code:'PRJ-001'},update:{},create:{code:'PRJ-001',name:'Aurora Heights',location:'Guwahati, Assam',developer:'Aurora Developers'}})
 for(const {number,name} of [{number:1,name:'The Horizon'},{number:2,name:'The Summit'}]){
  const tower=await db.tower.upsert({where:{projectId_number:{projectId:project.id,number}},update:{},create:{projectId:project.id,number,name,baseRate:dec(6000),threshold:2,stepRate:dec(250),floorRise:dec(10),towerPremium:dec(50),cornerPremium:dec(25000),viewPremiums:{river:'50000',garden:'25000',city:'10000'}}})
 for(const phase of [{sequence:1,name:'Phase 1'},{sequence:2,name:'Phase 2'}])await db.releasePhase.upsert({where:{projectId_sequence:{projectId:project.id,sequence:phase.sequence}},update:{},create:{projectId:project.id,...phase,status:'PENDING',autoReleasePercent:phase.sequence===2?'70':null}})
  const [p1,p2]=await Promise.all([1,2].map(sequence=>db.releasePhase.findUniqueOrThrow({where:{projectId_sequence:{projectId:project.id,sequence}}})))
  const units=[]
  for(let floor=1;floor<=10;floor++)for(let n=1;n<=10;n++){
   const code='T'+number+'-'+String(floor).padStart(2,'0')+String(n).padStart(2,'0')
   const bhk=n<=4?'2.0':n<=8?'3.0':'4.0'
   const area=bhk==='2.0'?850+floor*5+n*2:bhk==='3.0'?1200+floor*7+n*3:1650+floor*8+n*4
   units.push({projectId:project.id,towerId:tower.id,releasePhaseId:(n<=5?p1:p2).id,code,floorNumber:floor,unitNumber:n,bhk:dec(bhk),carpetArea:dec(area),facing:['North','South','East','West'][(floor+n)%4],view:['River','Garden','City'][(floor+n)%3],isCorner:n===1||n===10,status:n===10?'BLOCKED' as const:'AVAILABLE' as const})
  }
  await db.unit.createMany({data:units,skipDuplicates:true})
 }
 await db.chargeRule.upsert({where:{id:1},update:{},create:{id:1,parking:dec(100000),gst:dec(5),stamp:dec(6),registration:dec(25000)}})
 await db.discountPolicy.upsert({where:{id:1},update:{},create:{id:1,sales:dec(1),manager:dec(3),administrator:dec(10)}})
  return db.unit.count({where:{projectId:project.id}})
 }, {timeout:30000})
 console.log('Aurora Heights seed complete: ' + count + ' units; demo administrator ' + adminAddress + '.')
} finally {
 await client.$disconnect()
}
