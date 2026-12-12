export type FortuneTellerId = string;
export type FortuneTellerDiscipline = string;

export interface FortuneTellerProfile {
  id: FortuneTellerId;
  discipline: FortuneTellerDiscipline;
  name: string;
  shortName: string;
  badge: string;
  cadenceBadge: string;
  bestFor: string;
  recommendedCadence: string;
  description: string;
  avatarUrl: string;
}

export const FORTUNE_TELLERS: readonly FortuneTellerProfile[] = [
  {
    id: "pan",
    discipline: "palmistry",
    name: "หมอดูคำออย",
    shortName: "คำออย",
    badge: "หัตถศาสตร์ · ดูลายมือ",
    cadenceBadge: "แนะนำทุก 1–3 เดือน",
    bestFor: "เช็กพื้นดวง โครงสร้างชีวิต สุขภาพ & จุดเปลี่ยน",
    recommendedCadence:
      "เส้นลายมือค่อยๆ เปลี่ยนทุก 1–3 เดือน (สลับข้างมือหรือคุยเรื่องใหม่ได้ตลอด)",
    description: "สแกนฝ่ามือวิเคราะห์ 6 เส้นหลัก พร้อมขีดเส้นอธิบายทีละเส้นและโทรคุยสดต่อได้",
    avatarUrl: "/images/mordoo_khamoi.jpg"
  },
  {
    id: "seer",
    discipline: "tarot",
    name: "เซีย (Seer)",
    shortName: "เซีย",
    badge: "ไพ่ทาโร่ 78 ใบ",
    cadenceBadge: "รายสัปดาห์ · คำถามใหม่",
    bestFor: "คำถามเฉพาะหน้า ตัดสินใจเรื่องงาน เงิน ความรัก",
    recommendedCadence:
      "เหมาะเมื่อมีคำถามใหม่หรือเช็กรายสัปดาห์ (เรื่องเดิมไม่ควรถามซ้ำถี่ในวันเดียว)",
    description: "ผู้หยั่งรู้แห่งมูติเวิร์ส — เปิดไพ่ทาโร่ 78 ใบ สนทนาสดและพิมพ์ถามเจาะลึก",
    avatarUrl: "/images/seer.jpg"
  },
  {
    id: "ounjai",
    discipline: "companion",
    name: "อุ่นใจ (Ounjai)",
    shortName: "อุ่นใจ",
    badge: "มุมพักใจ · รับฟังไม่ตัดสิน",
    cadenceBadge: "คุยได้ทุกวัน · 24 ชม.",
    bestFor: "วันที่ใจหนัก คิดวน หรือแค่อยากมีคนรับฟังเงียบๆ โดยไม่ตัดสิน",
    recommendedCadence:
      "แวะมาพักใจได้ทุกเมื่อที่รู้สึกเหนื่อย แยกจากห้องดูดวงชัดเจน ไม่มีการทำนายค่ะ",
    description:
      "พื้นที่ปลอดภัยสำหรับวันที่ใจล้า รับฟังด้วยหัวใจที่ไม่ตัดสิน ไม่มีการดูดวง พร้อมอยู่เป็นเพื่อนคุยทั้งพิมพ์และโทร",
    avatarUrl: "/images/ounjai.jpg"
  }
] as const;

export function getFortuneTeller(id?: string | null): FortuneTellerProfile {
  return FORTUNE_TELLERS.find((t) => t.id === id) ?? FORTUNE_TELLERS[0]!;
}
