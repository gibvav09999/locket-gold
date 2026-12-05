# Cài Locket (IPA) bằng Sideloadly trên một máy Windows bất kỳ

> File này tự chứa — copy sang máy Windows kia là làm được, **không cần Tailscale, không cần server `100.113.8.9`, không cần mạng LAN nhà**.

---

## 0. Cần đúng 5 thứ

| # | Thứ | Ghi chú |
|---|---|---|
| 1 | Máy Windows 10/11 64-bit **có quyền Administrator** | Bắt buộc — cài driver Apple cần admin. Không có admin thì bỏ qua file này, xem mục 7 |
| 2 | Cáp USB **có truyền dữ liệu** | Cáp sạc rẻ tiền chỉ có 2 chân nguồn → máy không thấy iPhone |
| 3 | `SideloadlySetup64.exe` (~49 MB) | Copy từ máy cũ, hoặc tải sideloadly.io |
| 4 | File `.ipa` | Copy qua USB / Google Drive |
| 5 | Apple ID | Dùng Apple ID nào cũng được, kể cả Apple ID phụ. **Không cần mua gì** |

**Không cần:** Tailscale · box `100.113.8.9` · Cloudflare Tunnel · iTunes bản cũ · jailbreak.

---

## 1. Cài driver Apple (bắt buộc, làm trước)

Sideloadly **không tự cài driver**. Thiếu bước này sẽ báo `Apple Mobile Device service not found`.

**Cách A — Microsoft Store (nhanh nhất):**

```powershell
winget install --id 9NP83LWLPZ9K --source msstore --accept-package-agreements --accept-source-agreements
```

Hoặc mở Microsoft Store → tìm **Apple Devices** → Get.

**Cách B — iTunes bản MSI (chắc ăn hơn nếu cách A lỗi):**

Tải `iTunes64Setup.exe` từ <https://www.apple.com/itunes/download/win64> → cài → khởi động lại Windows.

**Kiểm tra đã đủ driver:**

```powershell
Get-Service | Where-Object {$_.Name -match 'Apple|usbmux'} | Select Name,Status
```

Phải thấy **`Apple Mobile Device Service`** ở trạng thái `Running`. Không thấy = chưa cài đúng, làm lại cách B.

---

## 2. Cài Sideloadly

1. Chuột phải `SideloadlySetup64.exe` → **Run as administrator**.
2. Nếu hiện **"Windows protected your PC"** → bấm **More info** → **Run anyway**.
   (Installer này **không có chữ ký số** nên SmartScreen luôn chặn — không phải virus, nhưng cũng đừng lạ.)
3. Nếu file bị Windows đánh dấu tải từ Internet:
   ```powershell
   Unblock-File "$env:USERPROFILE\Downloads\SideloadlySetup64.exe"
   ```
4. Cài xong, Sideloadly nằm ở: `%LOCALAPPDATA%\Sideloadly\sideloadly.exe`

> Nếu bị **Smart App Control** chặn (Windows 11): `Windows Security → App & browser control → Smart App Control` phải **Off**. Bật lại không hồi được, cân nhắc trước.

---

## 3. Chuẩn bị iPhone (làm 1 lần)

### 3.1 Bật Chế độ nhà phát triển (iOS 16 trở lên — bắt buộc)

Thiếu bước này app cài xong **mở ra văng ngay**, không báo lỗi gì.

1. `Cài đặt` → `Quyền riêng tư & Bảo mật` (Privacy & Security)
2. Cuộn xuống **gần cuối trang** → `Chế độ nhà phát triển` (Developer Mode)
3. Bật công tắc → iOS hiện cảnh báo → `Khởi động lại` (Restart)
4. Máy khởi động lại → mở khoá → iOS hỏi **"Bật Chế độ nhà phát triển?"** → bấm `Bật` (Turn On) → nhập mật khẩu máy

**iOS 15 trở xuống:** không có mục này, không cần bật.

> **Không có lệnh/tool nào bật hộ được.** Đây là chốt bảo mật của Apple: máy tính kết nối cáp **không được phép** tự bật debug trên iPhone, nên chỉ bấm tay trên máy. `pymobiledevice3`, `libimobiledevice`, `devicectl` đều chỉ **đọc** được trạng thái (`DeveloperModeStatus`), không ghi. Chỉ máy đã jailbreak mới sửa được bằng root.

### 3.2 Không thấy mục "Chế độ nhà phát triển"

Mục này **bị ẩn** cho tới khi iOS phát hiện môi trường phát triển. Cách làm hiện ra:

| Cách | Làm gì |
|---|---|
| **A. Cài app dev trước** (dễ nhất) | Cứ chạy Sideloadly cài IPA như bình thường → cài xong mục sẽ xuất hiện → bật → restart → mở app |
| B. Cắm máy tính có Xcode | Kết nối iPhone với Mac cài Xcode, build 1 app bất kỳ |
| C. AltStore / SideStore | Cài AltStore, nó tự mount developer disk image → mục hiện ra |

Vẫn không thấy sau khi làm A → `Cài đặt → Cài đặt chung → Chuyển/Cài đặt lại`? **Đừng.** Thử: restart máy → cắm lại cáp → chạy Sideloadly lần nữa. Máy do công ty/quản lý (MDM/supervised) có thể **bị chặn vĩnh viễn** — kiểm tra `Cài đặt → Cài đặt chung → VPN & Quản lý thiết bị` xem có profile quản lý không.

### 3.3 Tin cậy máy tính

Cắm cáp vào máy Windows → iPhone hỏi **"Tin cậy máy tính này?"** → **Tin cậy** → nhập mật khẩu máy.

---

## 4. Soi IPA trước khi cài (30 giây, nên làm)

Cần Python 3.7+ (script `setup-windows.ps1` tự cài bản mới nhất: thử `Python.Python.3.14` → `3.13` → `3.12` → tải thẳng từ python.org nếu winget lỗi).

Cài tay nếu cần:

```powershell
winget install --id Python.Python.3.14 --source winget --accept-package-agreements --accept-source-agreements
# hoac tai tai python.org/downloads (nho tick "Add python.exe to PATH")
```

```powershell
python check_ipa.py "C:\duong\dan\Locket.ipa"
```

Đọc kết quả:

| Dòng | Ý nghĩa |
|---|---|
| `arch: arm64` | ✅ chạy được trên iPhone thật. Ra `x86_64`/`không phải Mach-O` → **đừng cài** |
| **`cryptid=1`** | ❌ **Bản App Store còn mã hoá FairPlay** — ký lại xong mở là văng. Bỏ, tìm bản đã decrypt |
| `cryptid=0` | ✅ Đã giải mã — cài được |
| `bundle id` | `com.locket.Locket` = bản gốc; có `.mod`/tên khác = bản re-sign |
| `profile hết hạn` | Ngày IPA được ký — Sideloadly sẽ ký lại nên không quan trọng |
| `host lạ trong binary` | Danh sách domain app sẽ gọi. Thấy `evil-*`, IP lạ, `ngrok`, `t.me` → **bỏ** |
| `dylib nhúng` | Tweak injection — bình thường với IPA mod, nhưng là bề mặt rủi ro |
| `[!!]` | Có lỗi chặn cài — đọc rồi quyết định |

---

## 5. Cài bằng Sideloadly

1. Mở `%LOCALAPPDATA%\Sideloadly\sideloadly.exe` (chuột phải → Run as administrator nếu bấm Start bị lỗi).
2. Cắm iPhone. Cột **iDevice** phải hiện tên máy + iOS version.
   - Không hiện → xem mục 6.
3. Kéo file `.ipa` vào ô **IPA**, hoặc bấm icon thư mục.
4. Ô **Apple account**: nhập Apple ID.
   - Có 2FA: cứ gõ mật khẩu, Sideloadly sẽ hiện ô nhập mã 6 số.
   - Nếu nó đòi app-specific password: vào <https://appleid.apple.com> → Sign-In and Security → App-Specific Passwords → tạo → dán `xxxx-xxxx-xxxx-xxxx`.
5. Bấm **Start**. Log sẽ chạy: `Signing…` → `Installing…` → `done.` (2–5 phút).
6. Trên iPhone: `Cài đặt → Cài đặt chung → VPN & Quản lý thiết bị → <Apple ID> → Tin cậy`.
7. Mở app.

---

## 6. Lỗi và cách sửa

| Lỗi | Nguyên nhân | Sửa |
|---|---|---|
| `Apple Mobile Device service not found` | Thiếu driver | Cài iTunes MSI (mục 1 cách B) → **restart Windows** |
| `Unable to connect to device` | Cáp / cổng / chưa Trust / chưa Developer Mode | Đổi cáp + cổng USB sau mainboard, Trust lại, bật Developer Mode |
| `Provision.cpp:81` · `maximum number of App IDs` | Apple ID free: tối đa 3 app, 10 App ID/tuần | Xoá app sideload cũ, chờ 7 ngày, hoặc dùng Apple ID khác |
| `Failed to verify code signature` | IPA hỏng / framework ký sai | Tải lại IPA, hoặc thử bản khác |
| `Please sign in with an app-specific password` | Apple ID bật 2FA | Tạo app-specific password (mục 5.4) |
| App mở ra văng ngay | iOS < `MinimumOSVersion`, hoặc IPA thiếu arm64 | Dùng IPA khác / cập nhật iOS |
| `AMDeviceSecureStartService` / `Could not start service` | Driver lỗi sau update Windows | Gỡ Apple Devices + iTunes → cài lại → restart |
| Sideloadly treo ở `Signing…` | Mạng chặn `developerservices2.apple.com` | Đổi DNS 1.1.1.1, tắt VPN/proxy, thử mạng khác |

---

## 7. Nếu máy Windows kia cũng không có admin

Sideloadly **bắt buộc** admin để cài driver → không có admin là hết đường, đừng cố.

Ba đường thay thế:

1. **Không cần máy tính — MITM** (khuyến nghị, server đã chạy sẵn):
   - iPhone cài **Shadowrocket** → dán module:
     `https://ending-priest-doe-charity.trycloudflare.com/locket_gold.sgmodule`
   - Không ký app, không hết hạn, không cần admin.
2. **TrollStore** — chỉ đúng máy + iOS còn lỗ hổng CoreTrust (≈14.0–16.6.1, một số bản 17.0). Cần máy tính 1 lần để cài TrollStore Helper.
3. **ESign / Feather / GBox** — cài trực tiếp trên iPhone bằng cert có sẵn, nhưng cert hay bị thu hồi, rủi ro malware cao.

---

## 8. Sau khi cài: chuyện 7 ngày

- Apple ID free → app chết sau **7 ngày**, không kéo dài được.
- Gia hạn = mở Sideloadly trên **bất kỳ máy Windows nào** + cùng Apple ID + cắm cáp → Start lại. Dữ liệu app giữ nguyên (cùng bundle id).
- Muốn **tự gia hạn không cần cáp**: cài **AltServer** trên một máy **cùng mạng LAN với iPhone** (hoặc cùng tailnet), rồi AltStore trỏ tới máy đó.
  - Máy Windows không có Tailscale → dùng AltServer **ngay trên máy Windows đó**, miễn iPhone và máy cùng WiFi.
  - Box `100.113.8.9` chỉ dùng được nếu iPhone cũng nằm trong tailnet.

---

## 9. Checklist copy sang máy kia

```
[ ] SideloadlySetup64.exe
[ ] Locket.ipa
[ ] check_ipa.py        (tùy chọn nhưng nên có)
[ ] File hướng dẫn này
```

Thứ tự làm: **mục 1 → 2 → 3 → 4 → 5**. Đừng bỏ mục 1.
