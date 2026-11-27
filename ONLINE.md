# เล่นออนไลน์กับเพื่อนต่างจังหวัด / ต่างประเทศ (ฟรี)

## ทางที่ 1: เร็วสุด ใช้คอมที่บ้านเป็นเซิร์ฟเวอร์ (ไม่ต้องสมัครอะไร)

ข้อจำกัด: คอมต้องเปิดไว้ตลอดที่เล่น และลิงก์จะเปลี่ยนทุกครั้งที่เปิดใหม่

1. เปิดเกมตามปกติ: ใน Command Prompt ที่ `C:\racing-game` พิมพ์ `node server.js`
2. ดาวน์โหลดไฟล์ `cloudflared-windows-amd64.exe` จาก
   https://github.com/cloudflare/cloudflared/releases/latest
   แล้วย้ายไปไว้ใน `C:\racing-game` เปลี่ยนชื่อเป็น `cloudflared.exe`
3. เปิด Command Prompt อีกหน้าต่าง ที่ `C:\racing-game` แล้วพิมพ์

   ```
   cloudflared tunnel --url http://localhost:8080
   ```

4. รอสักครู่จะเห็นลิงก์แบบ `https://xxxx-xxxx.trycloudflare.com` ส่งลิงก์นี้ให้เพื่อน เปิดในมือถือได้เลย
5. เลิกเล่นกด Ctrl+C ทั้งสองหน้าต่าง

## ทางที่ 2: ลิงก์ถาวร ไม่ต้องเปิดคอม (GitHub + Render ฟรี)

### ก. เอาไฟล์เกมขึ้น GitHub
1. สมัครฟรีที่ https://github.com/signup
2. กดปุ่ม `+` มุมขวาบน > `New repository` ตั้งชื่อ `racing-game` เลือก `Public` กด `Create repository`
3. ในหน้าถัดไป กดลิงก์ `uploading an existing file`
4. แตกไฟล์ `racing-game-online.zip` แล้วลากของข้างใน (`server.js`, `package.json`, `README.md`, `ONLINE.md` และโฟลเดอร์ `public`) ไปวางในหน้าเว็บ
5. เลื่อนลงกด `Commit changes`

### ข. เปิดเซิร์ฟเวอร์ที่ Render
1. ไปที่ https://render.com กด `Get Started` แล้วเลือกสมัครด้วย GitHub
2. กด `New +` > `Web Service` > เลือก repo `racing-game` (ถ้าไม่เห็น กด `Configure GitHub` แล้วอนุญาต repo นี้)
3. ตั้งค่า:
   - Region: `Singapore` (ใกล้ไทยสุด)
   - Language: `Node`
   - Build Command: `npm install`
   - Start Command: `npm start`
   - Instance Type: `Free`
4. กด `Deploy Web Service` รอ 2-3 นาที จนขึ้นว่า `Live`
5. ลิงก์อยู่ด้านบน แบบ `https://racing-game-xxxx.onrender.com` ส่งให้เพื่อนได้เลย ลิงก์นี้ใช้ได้ตลอด

ข้อจำกัดของแบบฟรี:
- ถ้าไม่มีใครเล่น 15 นาที เซิร์ฟเวอร์จะหลับ คนแรกที่เปิดลิงก์ต้องรอประมาณ 1 นาทีให้ตื่น
- ทุกคนที่เปิดลิงก์อยู่ห้องเดียวกัน สูงสุด 8 คน
- เพื่อนที่อยู่ไกลมาก (เช่น ยุโรป อเมริกา) อาจเห็นรถเพื่อนกระตุกนิดหน่อย
- ถ้า Render ขอบัตรเครดิต ให้หยุดก่อนแล้วบอก Claude

เวลาเกมมีอัปเดต: อัปโหลดไฟล์ใหม่ทับใน GitHub แบบเดิม Render จะอัปเดตเว็บให้เองภายในไม่กี่นาที
