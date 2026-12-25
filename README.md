# COUP — Court of Ashes (ราชสำนักแห่งเถ้าถ่าน)

เกมบอร์ดการ์ด **Coup** เวอร์ชันเว็บภาษาไทย / อังกฤษ สำหรับ **2–10 ผู้เล่น** (เล่นกับบอทหรือห้องออนไลน์) พัฒนาด้วย **Bun + React 19 + Three.js + LiveKit + TypeScript**

## ฟีเจอร์หลัก
- **โหมดการเล่น 2 แบบ**:
  - **Classic**: 5 บทบาท (Duke, Assassin, Captain, Ambassador, Contessa) — Ambassador สลับได้สูงสุด 2 ใบ
  - **Reformation (ภาคเสริม — เลือกเปิด/ปิดได้)**: ระบบแบ่งฝ่ายพร้อมการ์ด **Loyalist / Reformist** ประจำตัวผู้เล่น, คลังกลาง (Treasury Reserve), ท่าเปลี่ยนฝ่าย (`Convert`), ยักยอกคลังกลาง (`Embezzle`), และบทบาท **Inquisitor** พร้อมท่าตรวจสอบไพ่คู่แข่ง (`Examine`)
    - ผู้เล่นเริ่มก่อนเลือกฝ่าย จากนั้นแจกฝ่ายสลับกันตามลำดับ; ใช้ Inquisitor แทน Ambassador
    - หากถูกท้า Embezzle ผู้มี Duke ต้องเสียไพ่; ผู้ไม่มี Duke เลือกยอมเสียไพ่ หรือเปิดไพ่คว่ำทั้งหมดให้สับและจั่วทดแทน
- **บอทที่อ่านเกมได้**: บอทติดตามบทบาทที่แต่ละคนอ้าง ไพ่ที่ถูกจับได้ว่าโกหก และไพ่ที่ยังไม่ปรากฏ แล้วตัดสินใจด้วยการจำลองเกมล่วงหน้า ระดับ Hard ชนะบอทรุ่นเดิมราว 80% ในโต๊ะ 4 คน (วัดด้วย `bun run sim` ดูแนวคิดที่ `docs/ai-bots.md`)
- **3D Visuals & Audio**:
  - เหรียญทอง 3D แปดเหลี่ยม (Shared WebGL Renderer), พิธีแจกไพ่ 3D, เอฟเฟกต์โจมตี/ขโมย/ท้าทาย/บล็อก/ชนะด้วย Three.js
  - เสียงเหรียญและเพลงบรรยากาศ (**Ambient BGM**) จาก Pixabay ผสมเสียงประกอบสังเคราะห์สำหรับเอฟเฟกต์อื่น ๆ ปรับระดับเสียงแยก BGM / SFX ได้
  - ผู้เล่นกดสุ่มจั่วไพ่และแตะพลิกเปิดดูเองทั้งตอนเริ่มเกม, หลังพิสูจน์สำเร็จ, และตอนใช้ Ambassador / Inquisitor
- **ห้องออนไลน์ (Multiplayer)**:
  - รองรับ 2–10 คนตามกติกาจำนวนไพ่ 15 / 20 / 25 ใบ, เติมบอทในห้องออนไลน์, โอนหัวหน้าห้อง, นำผู้เล่นออก, เล่นรอบใหม่ในห้องเดิม (Rematch) พร้อม Scoreboard
  - ระบบ **AFK Auto-Bot** ตั้งเวลาต่อตาได้ใน Lobby (15 / 25 / 45 / 60 วิ / ไม่จำกัด, ค่าเริ่มต้น 45 วิ)
  - กล้องและไมค์ผ่าน **LiveKit**, แชตสั้นในห้อง, ปุ่ม Reaction บนโต๊ะ, บันทึกประวัติแมตช์ (Match History)
  - ซ่อนไพ่คว่ำคู่แข่งจากผู้เล่นที่ออกจากเกมจนกว่าจะมีผู้ชนะ
  - แชตและประวัติแมตช์เก็บในหน่วยความจำของห้อง และจะหายเมื่อห้องถูกล้างหรือเซิร์ฟเวอร์รีสตาร์ต
- **Deploy & Mobile**:
  - รองรับ subpath `/coup` (เช่น Cloudflare Tunnel `https://game.midseelee.com/coup/`), Dual-stack IPv4/IPv6 (`HOST=::`), Social Open Graph Meta (`1200×630`), และ PWA Manifest

## เครดิตเสียง

- “Coin drop metallic clink sound effect” โดย Universfield ผ่าน Pixabay, ใช้ภายใต้ Pixabay Content License: [ต้นฉบับ](https://pixabay.com/sound-effects/film-special-effects-coin-drop-229314/)
- “Ambient Soundscapes 003 - Space Atmosphere” โดย audiopapkin ผ่าน Pixabay, ใช้ภายใต้ Pixabay Content License: [ต้นฉบับ](https://pixabay.com/sound-effects/film-special-effects-ambient-soundscapes-003-space-atmosphere-303242/)

## การติดตั้งและรัน

```bash
bun install
cp .env.example .env
bun run build
bun run start
```

เซิร์ฟเวอร์จะรันที่ `http://localhost:3211` และ `http://localhost:3211/coup/`

### ตัวแปรสภาพแวดล้อม (`.env`)
| ตัวแปร | ค่าเริ่มต้น | คำอธิบาย |
|---|---|---|
| `PORT` | `3211` | พอร์ตของเซิร์ฟเวอร์ |
| `HOST` | `::` | Bind ทั้ง IPv4 และ IPv6 |
| `BASE_PATH` | `/coup` | พาธย่อยสำหรับ Reverse Proxy / Cloudflare Tunnel |
| `LIVEKIT_URL` | — | WebSocket URL ของ LiveKit (เช่น `wss://xxx.livekit.cloud`) |
| `LIVEKIT_API_KEY` | — | LiveKit API Key |
| `LIVEKIT_API_SECRET` | — | LiveKit API Secret |
| `AFK_ACTION_MS` | `45000` | เวลาต่อตาเริ่มต้น (มิลลิวินาที) |
| `ALLOWED_ORIGINS` | — | โฮสต์หรือ origin เพิ่มเติม (คั่นด้วยจุลภาค) ที่เปิด WebSocket ได้ นอกเหนือจากของเว็บเอง ถ้าใส่ `https://` ต้องตรงทั้ง scheme |
| `FRAME_ANCESTORS` | — | origin เพิ่มเติมที่ฝังเกมใน iframe ได้ (ค่าเริ่มต้นอนุญาตเฉพาะเว็บตัวเอง) |

## รันด้วย Docker

```bash
cp .env.example .env
docker compose up -d --build
```

## คำสั่งพัฒนาและทดสอบ

```bash
bun run dev     # Build แล้วเปิด Bun server ที่พอร์ต 3211
bun run check   # TypeScript typecheck
bun test        # รัน unit & WebSocket integration tests
bun run sim     # วัดฝีมือบอทใหม่เทียบกับบอทรุ่นเดิม (--players=5 --reformation --difficulty=normal --games=200)
bun run build   # Build production bundle ลง dist/
```
