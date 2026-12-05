# Locket Gold — phân tích repo & hướng dẫn cài iOS / Android / self-host

> Nguồn gốc: [`tqm250409-blip/locket-gold-server`](https://github.com/tqm250409-blip/locket-gold-server)
> (tạo 2026-11-06, 5 KB, không README, 0 star — repo cá nhân, không phải dự án chính thức).
> Bản trong thư mục này là bản dựng lại đã sửa lỗi + bổ sung phần self-host.

---

## 0. TL;DR

| Câu hỏi | Trả lời ngắn |
|---|---|
| Repo này là gì? | **Không phải** backend Locket. Nó là 1 server Express giả lập API RevenueCat (`/v1/subscribers/...`) + 1 script MITM chặn response của `api.revenuecat.com` / `api.locketcamera.com` để ghi đè cờ Gold. |
| Cài iOS? | App Locket **chính chủ từ App Store** + app proxy (Surge / Shadowrocket / Loon / Stash / Quantumult X) + module trong repo này. Không cần IPA mod. |
| Cài Android? | App Locket chính chủ từ Play + MITM (mitmproxy / HTTP Toolkit / Reqable + CA hệ thống), **hoặc** cài APK mod (Locket Gold APK). |
| TestFlight? | **Không có trong repo này.** TestFlight chỉ nhận build do chính chủ tài khoản Apple Developer upload. IPA đã patch của người khác không lên được TestFlight. |
| Tự host? | Được — 3 mức: (0) chỉ dùng script MITM, (1) host `server.js` rồi redirect `api.revenuecat.com` sang, (2) clone toàn bộ backend Locket (Firebase) — mức 2 là dự án riêng, rất lớn. |
| Chứng chỉ 7 ngày? | Không kéo dài được profile free. Muốn "vô hạn": **MITM (không ký gì)**, **TrollStore**, hoặc **SideStore + server luôn bật tự refresh**. Xem mục 9. |

---

## 0.1 Cài tự động trên Windows (1 lệnh)

Trên máy Windows bất kỳ (có quyền Administrator):

```powershell
# tải repo
git clone https://github.com/gibvav09999/locket-gold.git
cd locket-gold

# cài + fix mọi thứ: driver Apple -> Sideloadly -> Python -> kiểm tra iPhone
powershell -ExecutionPolicy Bypass -File .\setup-windows.ps1

# chỉ kiểm tra, không cài gì
powershell -ExecutionPolicy Bypass -File .\setup-windows.ps1 -DoctorOnly

# cài xong soi luôn IPA
powershell -ExecutionPolicy Bypass -File .\setup-windows.ps1 -IpaPath "C:\duong\dan\Locket.ipa"
```

Script tự: xin quyền admin (UAC) → cài `Apple Mobile Device Support` (fallback iTunes → Apple Devices) → tải + cài Sideloadly (bỏ Mark-of-the-Web để SmartScreen không chặn) → cài Python (**thử 3.14 → 3.13 → 3.12 → tải thẳng python.org nếu winget lỗi**, bỏ qua được) → dò iPhone → in bảng **KẾT QUẢ** + lỗi cần sửa. Chạy lại nhiều lần vô hại.

**Không muốn clone?** Chạy thẳng 1 dòng trên máy Windows kia (PowerShell):

```powershell
irm https://raw.githubusercontent.com/gibvav09999/locket-gold/main/setup-windows.ps1 -OutFile "$env:TEMP\setup-locket.ps1"; powershell -ExecutionPolicy Bypass -File "$env:TEMP\setup-locket.ps1"
```

**Module iPhone dùng ngay (không cần sửa gì):**

```
https://raw.githubusercontent.com/gibvav09999/locket-gold/main/locket_gold.sgmodule
```

---

## 0.2 IPA tải sẵn (đã kiểm tra dùng được)

**Tải:** https://github.com/gibvav09999/locket-gold/releases/download/v2.9.0-gold/Locket_2.9.0_Gold.ipa

| Thuộc tính | Giá trị |
|---|---|
| Bundle id | `com.locket.Locket` |
| Version | 2.9.0 (build 1) · min iOS 14.1 · arm64 |
| **FairPlay** | **`cryptid=0` — đã giải mã, ký lại chạy được** |
| Kích thước | 135.57 MB (142.152.317 bytes) |
| SHA-256 | `A5E528E64DF941B8A221F1196A698C884D482011277628F249C0003B2786962B` |
| Tweak nhúng | `AutoRevenueCat.dylib` (fake Gold), `blatantsPatch.dylib` |

> File > 100 MB nên **không nằm trong git** (GitHub chặn) — nó là **Release asset** (giới hạn 2 GB/file).
> Trước khi cài, chạy lại `python check_ipa.py Locket_2.9.0_Gold.ipa` và xác nhận `cryptid=0`.
> Nguồn gốc: archive.org item `locket-2.9.0-gold`.

---

## 1. Repo gốc có đúng 4 file — đây là nội dung thật

| File | Kích thước | Chức năng |
|---|---|---|
| `server.js` | 1640 B | Express, 2 route: `GET /v1/subscribers/:app_user_id` trả entitlement `gold` hết hạn năm 2100; `GET /v1/config` trả `maxVideoDuration: 60, isGold, isPlus`. Có vòng `setInterval` 10 phút tự ping `http://localhost:PORT/v1/config`. |
| `hack.js` | 1157 B | Script Surge/Shadowrocket: parse JSON response, set `isGold/isPlus = true`, `subscription = "gold_premium"`, ép `maxVideoDuration = 30`, fake AI icon. |
| `locket_gold.sgmodule` | 352 B | Module nối script trên + khai báo MITM `api.revenuecat.com, api.locketcamera.com`. |
| `package.json` | 189 B | Chỉ phụ thuộc `express ^4.18.2`. |
| `hack,js` | 1157 B | **Bản sao y hệt `hack.js`** — lỗi đặt tên file (dấu phẩy thay vì dấu chấm). Vô dụng. |

### Lỗi / điểm yếu của bản gốc (đã sửa trong bản này)

1. **Tự ping localhost không giữ server Render free thức.** Render chỉ tính "hoạt động" khi có request **từ Internet** vào. `setInterval` gọi `localhost` là lưu lượng nội bộ → server vẫn ngủ sau 15 phút. Phải dùng cron ngoài (cron-job.org / UptimeRobot) đập vào `/health`.
2. **Không nhất quán độ dài video:** `server.js` trả `60`, `hack.js` ép `30`.
3. **`hack.js` chỉ vá khi response có `obj.result`.** Response RevenueCat thật có dạng `{"subscriber":{...}}`, **không có** `.result` → nhánh `if (obj.result)` bị bỏ qua, chỉ có `maxVideoDuration` ngoài cùng được vá. Gold có thể không bật.
4. **Không xử lý được mảng / nested sâu**, không tạo `entitlements.gold` nếu thiếu.
5. **Server trả Gold cho mọi `app_user_id`, không auth.** Ai biết domain là lấy được. Nếu public nên chặn theo path hoặc thêm token.
6. **Thiếu endpoint**: SDK RevenueCat còn gọi `POST /v1/receipts`, `/offerings`, `/attribution`. Thiếu → SDK log lỗi, có bản còn reset state về free.

---

## 2. Sự thật về "Locket Gold qua TestFlight"

TestFlight **không phải** kênh cài app lậu. Cơ chế:

- Build phải do **chính tài khoản Apple Developer Program (99 USD/năm)** ký và upload lên App Store Connect.
- Apple **notarize** từng build; bundle ID + provisioning profile + team ID phải khớp.
- Mỗi build **hết hạn sau 90 ngày**; tối đa 10.000 tester ngoài qua public link, 100 tester nội bộ.
- **Không thể** đưa IPA đã patch của người khác lên: chữ ký không khớp team của bạn, và Apple từ chối binary không do bạn build từ source.

Hệ quả:

- Link TestFlight "Locket Gold" lan truyền trên mạng chỉ tồn tại khi **một dev khác tự build lại app dưới bundle ID của họ** rồi mời bạn. Link đó do người đó phát hành, **không nằm trong repo này**, và **chết sau 90 ngày**.
- Muốn **tự** làm TestFlight thì phải có source Locket (không public) → không khả thi. Chỉ khả thi nếu bạn tự viết client của mình.

### Vậy cài iOS bằng gì?

| Cách | Cần gì | Hạn dùng | Đánh giá |
|---|---|---|---|
| **A. App Store + module MITM** | App proxy trả phí (Surge ~$50, Shadowrocket ~$3) | Vĩnh viễn | ✅ Nên dùng. Không revoke, cập nhật bình thường, Gold bật/tắt bằng 1 công tắc. |
| B. Sideload IPA mod (Sideloadly / AltStore / SideStore) | Apple ID free hoặc dev account | 7 ngày (free) / 1 năm (paid) | Chấp nhận được, phải refresh định kỳ, tối đa 3 app. |
| C. TrollStore | iOS có lỗ hổng CoreTrust (≈ ≤ 17.0 tùy bản) | Vĩnh viễn | Chỉ đúng máy đúng iOS. |
| D. ESign / Feather / GBox + cert doanh nghiệp | Cert của bên thứ 3 | Vài tuần → bị thu hồi | ❌ Hay chết app, rủi ro malware. |
| E. TestFlight | Dev account + source | 90 ngày | ❌ Không làm được với app của người khác. |

---

## 3. iOS — cài lên iPhone (làm đúng thứ tự, ~15 phút)

### 3.0 Chuẩn bị

| Thứ | Ghi chú |
|---|---|
| iPhone | iOS 15+ là thoải mái. **Không cần jailbreak.** |
| App Locket | Tải **chính chủ trên App Store**, đăng nhập sẵn, lướt feed 1 lần |
| App proxy | **Shadowrocket** (~3 USD, phổ biến nhất) · Surge · Loon · Stash · Quantumult X |
| Nơi chứa `locket_gold.js` | 1 URL HTTPS. Có 2 cách: **host `server.js` này** (nó tự phục vụ script + module), hoặc đẩy file lên GitHub/Gist lấy raw URL |
| Apple ID mua app | Shadowrocket bán ở store US → cần Apple ID US hoặc gift card |

### 3.1 Đường nhanh nhất — server tự phục vụ module (1 URL)

Nếu bạn đã deploy `server.js` (mục 5.2 / 5.3), trên iPhone mở:

```
https://gold.example.com/install
```

Trang này in sẵn 2 URL:

| URL | Dùng khi |
|---|---|
| `https://gold.example.com/locket_gold.sgmodule` | Có server → request bị đẩy sang server bạn |
| `https://gold.example.com/locket_gold.sgmodule?mode=script` | **Không cần server** → chỉ vá response tại máy |
| `https://gold.example.com/locket_gold.js` | Script thô, để dán tay |

Module sinh ra tự động, đúng domain, không phải sửa `YOUR_HOST` gì cả.

### 3.2 Cài trên Shadowrocket (từng bước)

1. **App Store** → mua/cài **Shadowrocket** → mở app, cho phép tạo **VPN profile** (iOS hỏi "Shadowrocket muốn thêm cấu hình VPN" → Allow).
2. Tab **Config** (biểu tượng bánh răng/cấu hình) → mục **Module** → dấu **+** ở góc trên → dán URL module (mục 3.1) → **Download**.
   - Nếu Shadowrocket bản cũ không có Module: mở file config đang dùng → **Edit in Text Mode** → dán nguyên khối `[Script]` + `[MITM]` ở cuối file → Save.
3. Bật **MITM / HTTPS decryption**:
   - Shadowrocket → tab **Settings** → **Certificate** → **Install CA Certificate** → iOS hỏi cài profile → **Cho phép** → nhập mật khẩu máy → **Install**.
4. **Bật tin cậy cert** (bước ai cũng quên, thiếu là không ăn):
   `Cài đặt → Cài đặt chung → Giới thiệu → Cài đặt tin cậy chứng chỉ` → bật công tắc cho **Shadowrocket Certificate**.
5. Bật proxy: quay lại Shadowrocket → công tắc **Connect** trên cùng → iOS hiện chữ VPN ở góc.
6. **Kill app Locket** (vuốt lên khỏi đa nhiệm) rồi mở lại → vào phần **Gold/Premium** → đã là Gold, quay được video dài.
7. Kiểm tra bằng chứng:
   - Server: `docker compose logs -f gold` → thấy `[GOLD] check VIP -> <uid>`.
   - Hoặc mở `https://gold.example.com/health`.

### 3.3 Nếu không mua được Shadowrocket

| Cách | Việc phải làm |
|---|---|
| **Surge** (đắt hơn) | `Modules → Install from URL` → dán URL module → cài CA như bước 3–4 |
| **Loon / Stash / Quantumult X** | Mục `Module` / `Rewrite` tương đương; Loon dùng `[Rewrite]` + `[Script]`, QX dùng `[rewrite_local]` + `[task_local]` |
| **Không có app proxy nào** | Dùng **Sideloadly** + IPA mod (xem 3.4) — nhưng phải refresh 7 ngày/lần |
| **Có Mac/PC** | Chạy `mitmproxy` trên máy, iPhone trỏ WiFi proxy về IP máy, cài CA mitmproxy, dùng addon Python rewrite |

### 3.4 Đường sideload bằng Sideloadly (Windows)

**Bắt buộc trước khi mở Sideloadly:**

| Việc | Cách làm |
|---|---|
| Apple Mobile Device Service | Cài **Apple Devices** từ Microsoft Store (`winget install 9NP83LWLPZ9K`) hoặc iTunes bản MSI. Thiếu cái này Sideloadly báo *"Apple Mobile Device service not found"* |
| Bật Developer Mode (iOS 16+) | `Cài đặt → Quyền riêng tư & Bảo mật → Chế độ nhà phát triển` → bật → khởi động lại máy |
| Tin cậy máy tính | Cắm cáp → iPhone hỏi **Tin cậy máy tính này?** → Tin cậy → nhập mật khẩu |

**Các bước:**

1. Chạy `SideloadlySetup64.exe` → cài (mặc định Next → Install).
2. Soi IPA **trước** khi cài:
   ```bash
   python check_ipa.py "C:\duong\dan\Locket.ipa"
   ```
   Script in ra: bundle id, version, min iOS, arch (phải có **arm64**), ngày hết hạn của `embedded.mobileprovision`, host/IP lạ nhúng trong binary, dylib lạ. Có `[!!]` thì đừng cài.
3. Mở Sideloadly → cắm iPhone → cột **iDevice** phải hiện tên máy (không hiện = thiếu Apple Devices hoặc chưa Trust).
4. Kéo file `.ipa` vào ô **IPA**, hoặc bấm biểu tượng file.
5. Nhập **Apple ID** ở ô *Apple account*. Nếu có 2FA: gõ mật khẩu bình thường, Sideloadly sẽ hỏi mã 6 số (hoặc dùng **app-specific password** tạo ở appleid.apple.com).
6. Bấm **Start**. Log chạy: `Signing...` → `Installing...` → `done.` (2–5 phút).
7. Trên iPhone: `Cài đặt → Cài đặt chung → VPN & Quản lý thiết bị → <Apple ID của bạn> → Tin cậy`.
8. Mở app. Hết hạn sau **7 ngày** → cắm lại máy bấm Start lần nữa (hoặc dùng AltStore/SideStore + AltServer trên box `100.113.8.9` để tự refresh).

**Lỗi thường gặp:**

| Lỗi | Nguyên nhân / cách sửa |
|---|---|
| `Apple Mobile Device service not found` | Chưa cài Apple Devices/iTunes → cài rồi **khởi động lại** Windows |
| `Unable to connect to device` | Cáp lỗi / cổng USB / chưa Trust / chưa bật Developer Mode |
| `Provision.cpp:81` / `max App IDs` | Apple ID free chỉ giữ 3 app + 10 App ID/tuần → xoá bớt app cũ, chờ 7 ngày |
| `Failed to verify code signature` | IPA bị hỏng khi tải, hoặc app có framework ký sai → tải lại bản khác |
| App mở ra văng ngay | iOS cũ hơn `MinimumOSVersion` trong IPA, hoặc thiếu arm64 |
| `Please sign in with an app-specific password` | Apple ID bật 2FA → tạo app-specific password ở appleid.apple.com |

**Không dùng được TestFlight** cho IPA mod — xem mục 2.

### 3.5 Không ăn thì kiểm tra theo thứ tự này

1. Cert đã bật **Full Trust** chưa? (bước 4 — nguyên nhân số 1)
2. Module đã **Enabled** trong danh sách Module chưa?
3. App có đi qua proxy không? → mở `https://gold.example.com/health` bằng Safari trên iPhone; nếu log server không nhảy thì proxy chưa bật.
4. App đã bị kill & mở lại chưa? Locket cache entitlement lúc khởi động.
5. Vẫn không ăn → app có thể **pin certificate** → cần bản Locket cũ hơn, hoặc dùng đường sideload 3.4.
6. Đổi `mode=script` (không rewrite) để loại trừ lỗi server.

> Muốn dùng **server tự host** thay vì script → xem mục 5 (đổi `[URL Rewrite]` trỏ về domain bạn).

---

## 4. Android — 2 đường

### Đường A (khuyến nghị): app chính chủ + MITM

Android 7+ **không tin CA người dùng** cho app thường, nên:

- **Có root (Magisk):** cài module `MagiskTrustUserCerts` / `movecert` để đẩy CA vào system store → sau đó dùng mitmproxy / Reqable / HTTP Toolkit bình thường.
- **Không root:** dùng **HTTP Toolkit** (VPN nội bộ + hướng dẫn cài CA), hoặc **Reqable**, hoặc **PCAPdroid** (mode decrypt).
- Nếu app **pin certificate** → cần Frida + `frida-multiple-unpinning` / objection `android sslpinning disable`, hoặc LSPosed + `TrustMeAlready` / `JustTrustMe`.

Sau đó import `locket_gold.js` vào công cụ (mitmproxy dùng `mitmdump -s` với bản Python, hoặc dùng rule rewrite của Reqable tương đương logic trong file JS).

### Đường B: APK mod ("Locket Gold APK")

1. Cài đặt → cho phép **nguồn không xác định**.
2. **Gỡ bản Play Store trước** (signature khác → không update chồng được).
3. Cài APK mod. Kiểm tra: `apksigner verify --print-certs app.apk` — cert phải là của bên mod, không phải Locket Inc.
4. Hệ quả: mất auto-update, không dùng được Play Protect, rủi ro malware/stealer (APK mod là vector phổ biến). Nếu chỉ cần Gold → đường A an toàn hơn nhiều.

---

## 5. Tự host — 3 mức, chọn đúng mức

### Mức 0 — Không host gì cả (chỉ script)

Dùng `locket_gold.sgmodule` + `locket_gold.js`. Chạy 100% trên máy. **Đây là cách repo gốc muốn bạn dùng.**

### Mức 1 — Host "fake entitlement server" (chính là `server.js`)

Chỉ thay đúng 1 host: `api.revenuecat.com`. Server trả JSON quyền lợi.

> ⚠️ **Đừng** redirect `api.locketcamera.com` về server này. Host đó còn phục vụ feed/bạn bè/ảnh → app sẽ trắng bảng tin.

#### 5.1 Chạy local (test)

```bash
npm install
npm start            # http://localhost:3000
curl http://localhost:3000/health
curl http://localhost:3000/v1/subscribers/test-user
curl http://localhost:3000/v1/config
curl http://localhost:3000/locket_gold.sgmodule   # module tự sinh, đúng domain
```

> `PUBLIC_HOST=gold.example.com` — đặt khi chạy sau reverse proxy để module sinh ra đúng domain HTTPS
> (không đặt thì server tự đoán từ `X-Forwarded-Proto` + `Host`).

#### 5.2 VPS + Docker + Caddy (TLS tự động)

```bash
# trên VPS Ubuntu, domain đã trỏ A record về IP
git clone <repo-cua-ban> locketgold && cd locketgold
# sửa Caddyfile: gold.example.com -> domain của bạn
docker compose up -d --build
curl https://gold.example.com/health
```

`Caddyfile` đã cấu hình `reverse_proxy gold:3000` + Let's Encrypt tự động.

#### 5.3 Render / Railway / Fly (free)

- Render: đẩy repo lên GitHub → New → Blueprint → có `render.yaml` sẵn.
- Free tier **ngủ sau 15 phút** không có request ngoài → tạo cron `https://<app>.onrender.com/health` mỗi 10 phút trên cron-job.org.

#### 5.4 Nối app vào server của bạn

**iOS (Surge/Shadowrocket) — URL Rewrite (sạch nhất):**

```
[URL Rewrite]
^https?:\/\/api\.revenuecat\.com\/(.*)$ https://gold.example.com/$1 302
```

Đã đóng gói trong `locket_gold_selfhost.sgmodule` (sửa `YOUR_HOST`).

**iOS — ép host (không rewrite path):**

```
[MITM]
hostname = api.revenuecat.com
skip-server-cert-verify = true
[Host]
api.revenuecat.com = gold.example.com
```

`skip-server-cert-verify` là bắt buộc: server bạn không có cert cho `api.revenuecat.com`, proxy sẽ terminate TLS rồi mở kết nối mới tới server bạn.

**Android — DNS rewrite + CA:**

- Root: sửa `/system/etc/hosts` (Magisk systemless) → `1.2.3.4 api.revenuecat.com` + CA vào system store.
- Không root: **AdGuard Home** (DNS rewrite `api.revenuecat.com → IP server`) hoặc NextDNS, + CA hệ thống như mục 4.
- Nhớ: hosts/DNS chỉ đổi IP, **không đổi SNI** → vẫn cần CA tin cậy + server chấp nhận hostname lạ.

### Mức 2 — Clone toàn bộ backend Locket (dự án riêng, lớn)

Locket chạy trên **Firebase**: Auth (Google/Apple), Firestore (feed, friend, reaction), Storage (ảnh), FCM (push), + `api.locketcamera.com` (Cloud Functions/REST). Muốn "self-host Locket" thật sự phải:

1. Dựng Firebase project của bạn (hoặc Supabase/Appwrite thay thế) với schema: `users`, `friends`, `posts`, `reactions`, `notifications`.
2. Viết lại Cloud Functions tương đương endpoint của `api.locketcamera.com`.
3. **Patch app**: thay `GoogleService-Info.plist` (iOS) / `google-services.json` (Android), đổi base URL API, đổi bundle id.
4. Re-sign (iOS: Sideloadly/TrollStore; Android: apktool + `apksigner`).
5. Push notification: FCM phải trỏ về project mới → phải build lại app, không dùng bản store được.

Đây là lý do các "Locket server" thật sự trên GitHub đều kèm **app đã mod**, không chỉ kèm server.

---

## 6. Kiểm tra đã ăn chưa

```bash
# server sống?
curl -s https://gold.example.com/health

# trả đúng entitlement?
curl -s https://gold.example.com/v1/subscribers/abc123 | jq '.subscriber.entitlements'

# app có gọi tới không? xem log server
docker compose logs -f gold
# [GOLD] check VIP -> <firebase-uid>
```

Nếu log **không** có dòng `check VIP` → app không đi qua proxy / MITM chưa bật / chưa rewrite.

### Đã kiểm chứng trong bản này

```
npm test          ->  10 pass, 0 fail   (RevenueCat free -> gold, Locket free -> gold,
                                        nested/array, AI icon, body không phải JSON)
GET  /health      ->  {"ok":true,"uptime":3,"gold":true}
GET  /v1/subscribers/uid123
                  ->  subscriber.entitlements.gold.expires_date = 2100-01-01T00:00:00Z
GET  /v1/config   ->  {"maxVideoDuration":60,"isGold":true,"isPlus":true,...}
POST /v1/receipts ->  subscriber gold
GET  /v1/whatever ->  200 {"ok":true,...}   (catch-all, SDK không thấy 404)
```

---

## 7. Giới hạn kỹ thuật (biết trước khi kỳ vọng)

- **Chỉ là client-side.** RevenueCat/Locket có thể xác thực receipt ở server → cờ Gold có thể bị server thật ghi đè lại khi refresh.
- **Đổi endpoint là chết.** App update đổi host/path → phải sửa pattern.
- **Không mở khoá được thứ server-side**: video dài hơn giới hạn server, AI icon do server render, tính năng cần quyền ở backend.
- **MITM làm chậm + pin cert có thể chặn**; một số bản Locket dùng pinning → cần unpinning.
- **Server mức 1 không có auth** → đừng public domain kèm dữ liệu thật; chỉ trả cờ, không log token.

---

## 8. Cấu trúc thư mục này

```
server.js                    # fake entitlement server + tự phục vụ script/module/trang /install
test-rewrite.js              # test logic rewrite bằng VM giả lập proxy (10 case, đã pass)
package.json
locket_gold.js               # script MITM (đệ quy, không phụ thuộc .result)
locket_gold.sgmodule         # module chỉ dùng script (không cần server)
locket_gold_selfhost.sgmodule# module redirect sang server tự host
Dockerfile / docker-compose.yml / Caddyfile / render.yaml
README.md
```

---

## 9. Chứng chỉ iOS: 7 ngày → "vô hạn" (sự thật)

**Không có cách nào kéo dài profile 7 ngày của Apple ID free.** Đó là hạn chế phía Apple: iOS kiểm tra `embedded.mobileprovision` + chữ ký mỗi lần app khởi động, hết hạn là app chết ngay, patch app không qua được (trừ khi phá code signing).

| Cách | Hạn | Chi phí | Thực tế |
|---|---|---|---|
| Apple ID free (Sideloadly/AltStore) | **7 ngày** | 0 | Phải cắm máy refresh |
| **SideStore / AltStore + server luôn bật** | 7 ngày nhưng **tự refresh** | 0 | ✅ Coi như vô hạn: điện thoại tự gia hạn khi cùng mạng (Tailscale cũng tính) |
| Apple Developer Program | **1 năm**, gia hạn mỗi năm | 99 USD/năm | Ổn định, hợp lệ |
| Enterprise cert (bên thứ 3 bán) | Vài tuần → bị **revoke** | 5–20 USD | ❌ Chết app giữa chừng |
| **TrollStore** | **Vĩnh viễn** | 0 | ✅ Nhưng chỉ đúng máy + iOS còn lỗ hổng CoreTrust (≈ 14.0–16.6.1, một số bản 17.0) |
| Jailbreak + AppSync Unified | Vĩnh viễn | 0 | Chỉ máy jailbreak được |
| **MITM (App Store + module)** | **Vĩnh viễn** | 0 | ✅ Không ký gì cả → không có gì hết hạn |

### Kết luận: muốn "vô hạn" thì đừng ký app

- Đường **MITM**: app tải từ App Store do **Apple ký**, Apple tự gia hạn → không bao giờ hết hạn, không bị revoke, cập nhật bình thường. Đây là câu trả lời đúng cho "chứng chỉ vô hạn".
- Nếu buộc phải sideload (IPA mod có tính năng khác): dựng **AltServer trên máy chủ luôn bật** (chính là box `100.113.8.9`) + iPhone cài **Tailscale** → điện thoại và server chung một mạng ảo → AltStore/SideStore refresh 7 ngày **tự động, không cần cắm cáp**.
  ```bash
  # trên box Ubuntu (không cần sudo cho phần này)
  wget -qO- https://raw.githubusercontent.com/NyaMisty/AltServer-Linux/master/install.sh | bash
  # hoặc: tải AltServer-Linux binary + netmuxd, chạy nền
  ```
  Điều kiện: iPhone bật Tailscale, AltStore trỏ tới server (AltStore → Settings → AltServer → nhập `100.113.8.9`).

---

## 10. Deploy thực tế đã chạy trên box `100.113.8.9`

Đã dựng bằng Docker Compose tại `/home/admin/locketgold`:

```
locketgold-gold     # server.js, cổng nội bộ 3000, map ra LAN 3100
locketgold-tunnel   # cloudflared quick tunnel -> https://<random>.trycloudflare.com
```

### 3 đường truy cập (dùng cái nào cũng được)

| Đường | URL | Ai dùng được | Ổn định |
|---|---|---|---|
| Tailscale IP | `http://100.113.8.9:3100` | Thiết bị đã cài Tailscale | ✅ Vĩnh viễn |
| MagicDNS | `http://ubuntu.tail99b61f.ts.net:3100` | Thiết bị trong tailnet | ✅ Vĩnh viễn |
| Cloudflare Tunnel | `https://<random>.trycloudflare.com` | **Mọi máy, không cần Tailscale** | ⚠️ Đổi khi container restart |

### URL công khai hiện tại

```bash
# xem trên box
ssh minipc "cat /home/admin/locketgold/current-url.txt"
```

Hoặc mở trên **bất kỳ thiết bị nào** (kể cả không có Tailscale) — một "địa chỉ cố định" để tra URL mới nhất:

```
https://ntfy.sh/f114f98ce6b1
```

`url-watch.sh` chạy mỗi 5 phút (cron): phát hiện URL tunnel đổi → ghi `current-url.txt` + đẩy thông báo lên topic ntfy trên. Đổi topic: sửa `ntfy-topic.txt`.

### Lệnh quản trị

```bash
ssh minipc
cd /home/admin/locketgold
docker compose ps
docker compose logs -f gold          # xem app có gọi không
docker compose logs -f tunnel        # xem URL
docker compose restart tunnel        # đổi URL (nhớ đọc lại current-url.txt)
docker compose down && docker compose up -d --build
```

### Vì sao không có domain "riêng" miễn phí?

- `trycloudflare.com` là **quick tunnel**: miễn phí, không cần tài khoản, nhưng subdomain **ngẫu nhiên và đổi mỗi lần restart**.
- Muốn **tên cố định** (`gold.tenban.com`) thì cần **named tunnel** + một zone trên Cloudflare. Cloudflare cho tunnel miễn phí, nhưng **domain thì phải có** (rẻ nhất ~1–3 USD/năm cho .xyz/.top). Không có domain miễn phí chính thống nào cấp zone cho Cloudflare.
- Nếu **mọi thiết bị đều cài Tailscale** → khỏi cần domain: dùng `http://100.113.8.9:3100`, cố định vĩnh viễn, không lộ ra Internet.

### Nâng lên named tunnel khi có domain

```bash
docker run -it --rm -v /home/admin/.cloudflared:/home/nonroot/.cloudflared \
  cloudflare/cloudflared:latest tunnel login          # mở link, chọn domain
docker run -it --rm -v /home/admin/.cloudflared:/home/nonroot/.cloudflared \
  cloudflare/cloudflared:latest tunnel create locketgold
# sửa docker-compose.yml: command: tunnel --no-autoupdate run --token <TOKEN>
# thêm Public Hostname: gold.tenban.com -> http://gold:3000  (trong dashboard Cloudflare)
```

