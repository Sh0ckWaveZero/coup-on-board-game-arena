# Court of Ashes — v0.5.0

## มีอะไรใหม่

- การกระทำมีเอฟเฟกต์ไฟ วงเวทลุกไหม้ และรอยฟันของรัฐประหารกับลอบสังหาร พร้อมเสียงเข้าชุดกัน และลดการเคลื่อนไหวตามการตั้งค่าของเครื่อง
- เมื่อมีคนเล็งคุณ หน้าต่างเทิร์นบอกชัดว่าใครทำอะไร และแสดงเหรียญที่จะเสียให้เห็นก่อน
- ตราตระกูลสุ่มใหม่ทุกเกม และสลับที่นั่งในเกมแรกของโต๊ะ
- โต๊ะเกมขยายเต็มจอใหญ่ ส่วนบนมือถือปุ่มกดง่ายขึ้นและภาพปกโหลดเบาลง
- กรอกข้อมูลไม่ครบ คำเตือนจะขึ้นข้างช่องนั้น และใช้งานด้วยคีย์บอร์ดหรือโปรแกรมอ่านหน้าจอได้ง่ายขึ้น
- แชทไม่เลื่อนหนีระหว่างอ่านข้อความเก่า กดปุ่ม "มีข้อความใหม่" เพื่อไปยังข้อความล่าสุด

กติกาเหมือนเดิมทั้งหมด

## What's new

- Actions burn: fire circles, slashes for Coup and Assassinate, and sounds to match. Effects follow your device's reduced motion setting.
- When an action targets you, the turn dialog says so, shows the attacker and previews the coins you would lose.
- House crests are drawn at random every game, and seats are shuffled for a table's first game.
- The table fills large monitors. On phones, buttons are easier to tap and the cover image is lighter.
- Missing details are marked next to the field, and buttons are clearer for screen readers and keyboards.
- Chat no longer jumps while you read older messages. Tap New messages to catch up.

The rules are unchanged.

## Upgrade notes for self-hosting

- WebSocket connections without an `Origin` header are now refused with 403. Browsers always send it; scripts and health checks that open the socket must add it.
- Browsers now report Content Security Policy violations to `csp-report`, and the server logs each one once.
- Seats saved in a browser are forgotten after 7 days.

---

# Court of Ashes — v0.4.0

## มีอะไรใหม่

- เปิดเกมด้วยการสับไพ่ 8 แบบ แต่ละแบบมีเสียงของตัวเอง โหมดสุ่มจะเล่นครบทั้ง 8 แบบก่อนวนซ้ำ
- เลือกแบบ ดูตัวอย่าง หรือปิดการสับไพ่ได้จากปุ่มลำโพง ในห้องออนไลน์โฮสต์เลือกให้ทุกคน แต่ปิดเฉพาะเครื่องตัวเองได้
- การอ้างเก็บภาษีและแลกไพ่มีเสียงเฉพาะ ดนตรีเปลี่ยนตามสถานการณ์เมื่อคุณเหลือไพ่ใบสุดท้ายหรือเหลือผู้เล่นสองคน
- บนมือถือ ไพ่ตอนสับ หน้าตั้งค่าเสียง และรายการการกระทำไม่ล้นจอแล้ว
- เมื่อมีคนขอเข้าห้อง คำขอจะค้างไว้จนกว่าคุณจะตอบ

กติกาเหมือนเดิมทั้งหมด

## What's new

- Each game opens with one of 8 card shuffles, each with its own sound. Random plays all 8 before any repeats.
- Pick a shuffle, preview it or turn it off from the speaker button. In an online room the host picks for everyone, and you can still turn it off for yourself.
- Claiming Tax or Exchange has its own sound, and the music changes when you are down to your last card or only two players are left.
- On phones, shuffled cards, the sound settings and the action list no longer run off the screen.
- When someone asks to join your room, the request stays open until you answer it.

The rules are unchanged.

---

# Court of Ashes — v0.3.0

## มีอะไรใหม่

- การ์ดการกระทำและไพ่ในหน้าบล็อกหรือหน้าโดนท้าทาย บอกชัดว่าคุณถือไพ่นั้นจริงหรือกำลังบลัฟ
- ก่อนขโมย เห็นเลยว่าจะได้กี่เหรียญจากแต่ละคน
- เล่นกับบอทแล้วจั่วไพ่ทดแทน บอทจะรอจนคุณเก็บไพ่เข้ามือก่อน
- เล่นกับบอทแล้วกดเล่นอีกรอบ จะเริ่มโต๊ะใหม่ทันที ใช้การตั้งค่าเดิม
- บนจอคอมพิวเตอร์ ปุ่มทั้งหมดอยู่บนแถบด้านบน ไม่ต้องเปิดเมนู

ขโมยจากผู้เล่นที่ไม่มีเหรียญไม่ได้แล้ว ถ้ามีแค่ 1 เหรียญยังขโมยได้ 1 เหรียญ กติกาอื่นเหมือนเดิม

## What's new

- Action cards and the cards in the block and challenge dialogs show whether you hold the role or are bluffing.
- Before you steal, see how many coins each player would give up.
- When you play against bots and draw a replacement card, the bots wait until you add it to your hand.
- Against bots, Play again starts a new table at once with the same settings.
- On a computer, every control sits in the top bar, so you no longer open a menu.

You can no longer steal from a player with no coins. A player with 1 coin still gives up that coin. All other rules are unchanged.

---

# Court of Ashes — v0.2.0

## มีอะไรใหม่

- หน้าตอบคำถามบอกชัดว่าเลือกแต่ละข้อแล้วเกิดอะไรขึ้น อยากอ่านละเอียดกดปุ่มคำอธิบาย
- จัดหน้าจอมือถือใหม่ โต๊ะกว้างขึ้น ปุ่มตอบอยู่ด้านล่างเสมอ
- ภาพใหม่สำหรับเหรียญ การกระทำ และตราประจำตระกูลทั้ง 10 แบบ
- จั่วไพ่ทดแทนแบบใหม่ จั่ว เปิด แล้วเก็บเข้ามือ
- ใช้คีย์บอร์ดเล่นได้ลื่นขึ้น และตัวหนังสืออ่านง่ายขึ้น

ถ้าถูกท้าทายแล้วไม่มีไพ่ที่อ้าง จะแพ้การท้าทายทันที ไม่ต้องกดยอมรับก่อน กติกาอื่นเหมือนเดิม

## What's new

- Each question shows what every answer leads to. Use the details button to read more.
- Phones have a new layout with more room for the table, and the answer buttons stay at the bottom.
- See new artwork for coins, actions and the ten house crests.
- Draw your replacement card, turn it over, then add it to your hand.
- Keyboard play is smoother and text is easier to read.

If you are challenged without the card you claimed, you now lose the challenge at once. All other rules are unchanged.

---

# Court of Ashes — v0.1.0

## มีอะไรใหม่

- ดูได้ว่าใครจะเล่นต่อ และแตะรูปผู้เล่นเพื่อดูประวัติการเล่นของคนนั้นในเกมนี้
- ตัวละครทั้ง 6 มีตราทองประจำตัวแบบใหม่บนไพ่ หน้าขยาย และคู่มือ
- ปรับภาพ Inquisitor หลังไพ่ ไพ่ฝ่าย Loyalist และ Reformist รวมถึงไอคอนเกมให้เข้าชุดกัน

กติกาและความสามารถของตัวละครยังเหมือนเดิม

## What's new

- See who plays next and select a player’s avatar to review their actions in the current match.
- Look for six new gold role emblems on cards, in the card viewer, and in the role reference.
- See the new Inquisitor portrait, card back, Loyalist and Reformist artwork, and game icon.

Rules and role abilities are unchanged.
